"""Build-only Metal encoder for the pinned BGE Small v1.5 graph."""
from embedding import np, ROOT, Tokenizer
from pathlib import Path
import sys, os
sys.path.append(str(Path(os.environ.get("FIELD_MLX_DIR",".build/metal")).resolve()))
import mlx.core as mx
import onnx

def encoder(budget,batch_size=2):
    if batch_size not in (2,4,8,16):raise ValueError('Unsupported Metal batch size')
    if not mx.metal.is_available():raise RuntimeError('Metal unavailable')
    mx.set_default_device(mx.gpu)
    mx.set_memory_limit(budget)
    mx.set_cache_limit(8*1024**2)
    graph=onnx.load(str(ROOT/'model_quantized.onnx')).graph
    w={x.name:onnx.numpy_helper.to_array(x) for x in graph.initializer}
    def dequantize(name):
        values=w[name+'_quantized'].astype(np.float32)
        return mx.array((values-w[name+'_zero_point'])*w[name+'_scale'],dtype=mx.float16)
    params={name:mx.array(a,dtype=mx.float16) for name,a in w.items() if name.endswith(('.bias','.weight'))}
    for node in graph.node:
        if node.op_type=='MatMulInteger':
            name=node.name.rsplit('/',1)[0].strip('/').replace('/','.')
            params[name+'.weight']=dequantize(node.input[1].removesuffix('_quantized'))
    for kind in ('word','token_type','position'):
        name='embeddings.'+kind+'_embeddings.weight'
        params[name]=dequantize(name)
    for i in range(12):
        k=f'encoder.layer.{i}.attention.self.'
        for suffix in ('.weight','.bias'):
            params[k+'qkv'+suffix]=mx.concatenate([params.pop(k+key+suffix) for key in ('query','key','value')],axis=-1)
    mx.eval(*params.values())
    tok=Tokenizer.from_file(str(ROOT/'tokenizer.json'))
    tok.enable_truncation(max_length=384)
    tok.enable_padding()
    def norm(x,name):
        return mx.fast.layer_norm(x,params[name+'.weight'],params[name+'.bias'],1e-12)
    def dense(x,name):
        return mx.addmm(params[name+'.bias'],x,params[name+'.weight'])
    widths={}
    def encode(text):
        if len(text)>batch_size:
            return np.concatenate([encode(text[i:i+batch_size]) for i in range(0,len(text),batch_size)])
        batch=tok.encode_batch(text)
        ids=mx.array([t.ids for t in batch])
        b,n=ids.shape
        if n>128 and b>1:
            mid=b//2
            return np.concatenate([encode(text[:mid]),encode(text[mid:])])
        widths[b]=widths.get(b,0)+1
        mask=mx.array([t.attention_mask for t in batch])[:,None,None,:].astype(mx.bool_)
        x=params['embeddings.word_embeddings.weight'][ids]+params['embeddings.token_type_embeddings.weight'][0]
        x=norm(x+params['embeddings.position_embeddings.weight'][:n],'embeddings.LayerNorm')
        for i in range(12):
            k=f'encoder.layer.{i}.'
            qkv=dense(x,k+'attention.self.qkv')
            q,key,v=[a.reshape(b,n,12,32).transpose(0,2,1,3) for a in mx.split(qkv,3,axis=-1)]
            att=mx.fast.scaled_dot_product_attention(q,key,v,scale=32**-.5,mask=mask)
            att=att.transpose(0,2,1,3).reshape(b,n,384)
            x=norm(x+dense(att,k+'attention.output.dense'),k+'attention.output.LayerNorm')
            if i==11:x=x[:,:1]
            h=dense(x,k+'intermediate.dense')
            h=h*(.5*(1+mx.erf(h*(2**-.5))))
            x=norm(x+dense(h,k+'output.dense'),k+'output.LayerNorm')
            if n>128 or i%3==2:mx.eval(x)
        out=x[:,0,:].astype(mx.float32)
        result=np.array(out/mx.linalg.norm(out,axis=1,keepdims=True))
        if mx.get_peak_memory()>budget:raise SystemExit("Metal memory budget exceeded")
        return result
    encode.batch_size=batch_size
    encode.metrics=lambda:dict(widths=widths,active=round(mx.get_active_memory()/2**20,2),
        cache=round(mx.get_cache_memory()/2**20,2),peak=round(mx.get_peak_memory()/2**20,2))
    return encode
