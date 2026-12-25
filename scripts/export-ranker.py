"""Export MiniLM-L2 weights for MLX without shipping ONNX graph tooling."""
from pathlib import Path
import sys,os
sys.path.insert(0,os.getenv('FIELD_MLX_DIR','.build/metal'))
import numpy as np
import onnx
root=Path('runtime/rerank')
graph=onnx.load(str(root/'model_quantized.onnx')).graph
w={x.name:onnx.numpy_helper.to_array(x) for x in graph.initializer}
def decode(key):
    return ((w[key+'_quantized'].astype('f4')-w[key+'_zero_point'])*w[key+'_scale']).astype('f2')
params={k.removeprefix('bert.'):v.astype('f2') for k,v in w.items() if k.endswith(('.bias','.weight'))}
for node in graph.node:
    if node.op_type=='MatMulInteger':
        key=node.name.rsplit('/',1)[0].strip('/').replace('/','.').removeprefix('bert.')
        params[key+'.weight']=decode(node.input[1].removesuffix('_quantized'))
for kind in ('word','position','token_type'):
    key='embeddings.'+kind+'_embeddings.weight'
    params[key]=decode('bert.'+key)
for i in range(2):
    k=f'encoder.layer.{i}.attention.self.'
    for suffix in ('.weight','.bias'):
        params[k+'qkv'+suffix]=np.concatenate([params.pop(k+key+suffix) for key in ('query','key','value')],axis=-1)
np.savez(root/'metal.npz',**params)
