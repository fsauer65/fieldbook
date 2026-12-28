"""Optional Metal inference. CPU is always available for portable builds."""
import os,sys,ctypes,fcntl,functools
from pathlib import Path
from embedding import np,DATA

def _owns_lock(path):
    if 'COMPARE_FD' not in os.environ:return False
    fd=int(os.environ['COMPARE_FD'])
    if not os.path.samestat(os.fstat(fd),path.stat()):return False
    fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
    return True

def idle():
    path=Path('/private/tmp')/('fieldbook-index-'+str(os.getuid()))/'lock'
    if path.exists() and not _owns_lock(path):
        with path.open('rb') as f:
            fcntl.flock(f,fcntl.LOCK_SH|fcntl.LOCK_NB)
    level=ctypes.c_int()
    size=ctypes.c_size_t(ctypes.sizeof(level))
    result=ctypes.CDLL(None).sysctlbyname(b'kern.memorystatus_vm_pressure_level',
        ctypes.byref(level),ctypes.byref(size),None,0)
    return result==0 and level.value==1 and os.getloadavg()[0]<=6

def device(stage):return _device(stage,os.getenv("FIELD_GPU","auto"))
@functools.lru_cache(None)
def _device(stage,mode):

    if sys.platform!='darwin' or os.uname().machine!='arm64':return
    if mode not in ('auto','all',stage):return
    try:
        if mode=='auto' and stage=='search':return
        if not idle():raise RuntimeError('Memory pressure')
        sys.path.append(str(Path(os.getenv('FIELD_MLX_DIR','runtime/metal')).resolve()))
        import mlx.core as mx
        if not mx.metal.is_available():raise RuntimeError('No Metal device')
        mx.set_default_device(mx.gpu)
        mx.set_memory_limit(128*1024**2)
        mx.set_cache_limit(8*1024**2)
        return mx
    except Exception:
        if os.getenv('FIELD_GPU_STRICT'):raise

def cosine(v,q):
    mx=device('search')
    if mx:
        try:
            if not idle():raise RuntimeError('Resource guard')
            x=mx.array(v)
            scores=np.array((x@mx.array(q))/mx.maximum(mx.linalg.norm(x,axis=1),1e-8))
            if not np.isfinite(scores).all():raise ValueError('Invalid Metal scores')
            return scores
        except Exception:
            if os.getenv('FIELD_GPU_STRICT'):raise
    return (v@q)/np.maximum(np.linalg.norm(v,axis=1),1e-8)

def ranker():
    try:
        mx=device('rerank')
        if mx is None:return
        with np.load(str(DATA/'rerank/metal.npz')) as source:
            w={name:mx.array(source[name]) for name in source.files}
        mx.eval(*w.values())
    except Exception:
        if os.getenv('FIELD_GPU_STRICT'):raise
        return
    def norm(x,k):return mx.fast.layer_norm(x,w[k+'.weight'],w[k+'.bias'],1e-12)
    def dense(x,k):return mx.addmm(w[k+'.bias'],x,w[k+'.weight'])
    def predict(data):
        if not idle():raise RuntimeError('Resource guard')
        ids=mx.array(data['input_ids'].astype('i4'))
        types=mx.array(data['token_type_ids'].astype('i4'))
        b,n=ids.shape
        mask=mx.array(data['attention_mask'].astype(bool))[:,None,None,:]
        x=w['embeddings.word_embeddings.weight'][ids]+w['embeddings.token_type_embeddings.weight'][types]
        x=norm(x+w['embeddings.position_embeddings.weight'][:n],'embeddings.LayerNorm')
        for i in range(2):
            k=f'encoder.layer.{i}.'
            qkv=dense(x,k+'attention.self.qkv')
            q,key,v=[a.reshape(b,n,12,32).transpose(0,2,1,3) for a in mx.split(qkv,3,axis=-1)]
            att=mx.fast.scaled_dot_product_attention(q,key,v,scale=32**-.5,mask=mask)
            att=att.transpose(0,2,1,3).reshape(b,n,384)
            x=norm(x+dense(att,k+'attention.output.dense'),k+'attention.output.LayerNorm')
            if i==1:x=x[:,:1]
            h=dense(x,k+'intermediate.dense')
            h=h*(.5*(1+mx.erf(h*(2**-.5))))
            x=norm(x+dense(h,k+'output.dense'),k+'output.LayerNorm')
            mx.eval(x)
        logits=dense(mx.tanh(dense(x[:,0,:],'pooler.dense')),'classifier')
        scores=np.array(logits.astype(mx.float32)).reshape(-1)
        if not np.isfinite(scores).all():raise ValueError('Invalid Metal logits')
        return scores
    return predict
