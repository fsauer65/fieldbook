"""Build-only Metal encoder for the pinned BGE Small v1.5 graph."""
from embedding import np, ROOT, Tokenizer
from pathlib import Path
import sys, os
sys.path.append(str(Path(os.environ.get("FIELD_MLX_DIR",".build/metal")).resolve()))
import mlx.core as mx
import onnx
from encoder_memory import unpack_weights,token_groups

def encoder(budget,batch_size=2):
    if batch_size not in (2,4,8,16):raise ValueError('Unsupported Metal batch size')
    if not mx.metal.is_available():raise RuntimeError('Metal unavailable')
    mx.set_default_device(mx.gpu)
    mx.set_memory_limit(budget)
    mx.set_cache_limit(8*1024**2)
    graph=onnx.load(str(ROOT/'model_quantized.onnx')).graph
    # Only materialize the initializer in use, avoiding a second model copy.
    w={x.name:x for x in graph.initializer}
    def array(name):return onnx.numpy_helper.to_array(w[name])
    def dequantize(name):
        return mx.array(unpack_weights(array(name+'_quantized'),array(name+'_zero_point'),array(name+'_scale')))
    params={name:mx.array(array(name),dtype=mx.float16) for name in w if name.endswith(('.bias','.weight'))}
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
    del node,w,graph
    tok=Tokenizer.from_file(str(ROOT/'tokenizer.json'))
    tok.enable_truncation(max_length=384)
    tok.no_padding()
    def norm(x,name):
        return mx.fast.layer_norm(x,params[name+'.weight'],params[name+'.bias'],1e-12)
    def dense(x,name):
        return mx.addmm(params[name+'.bias'],x,params[name+'.weight'])
    widths={}
    def encode(text):
        if len(text)>batch_size:
            return np.concatenate([encode(text[i:i+batch_size]) for i in range(0,len(text),batch_size)])
        results=[forward(ids,mask) for ids,mask in token_groups(tok.encode_batch(text))]
        return results[0] if len(results)==1 else np.concatenate(results)
    def forward(ids,mask):
        ids=mx.array(ids)
        b,n=ids.shape
        widths[b]=widths.get(b,0)+1
        mask=mx.array(mask)[:,None,None,:]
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
            # Bound live activations on large batches without shrinking the batch.
            if n>128 or (i+1)%(2 if b*n>1024 else 3)==0:mx.eval(x)
        out=x[:,0,:].astype(mx.float32)
        result=np.array(out/mx.linalg.norm(out,axis=1,keepdims=True))
        if mx.get_peak_memory()>budget:raise SystemExit("Metal memory budget exceeded")
        return result
    encode.batch_size=batch_size
    encode.metrics=lambda:dict(widths=widths,active=round(mx.get_active_memory()/2**20,2),
        cache=round(mx.get_cache_memory()/2**20,2),peak=round(mx.get_peak_memory()/2**20,2))
    return encode
