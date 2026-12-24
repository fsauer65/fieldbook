"""Local cross-encoder. One JSON line per request, no network or model downloads."""
from pathlib import Path
import sys, os, json
os.environ['TOKENIZERS_PARALLELISM']='false'
sys.path.insert(0,str(Path('runtime/embedders').resolve()))
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

options=ort.SessionOptions()
options.intra_op_num_threads=3
options.inter_op_num_threads=1
options.add_session_config_entry('session.intra_op.allow_spinning','0')
session=ort.InferenceSession('runtime/rerank/model_quantized.onnx',options,providers=['CPUExecutionProvider'])
tokenizer=Tokenizer.from_file('runtime/rerank/tokenizer.json')
tokenizer.enable_truncation(max_length=256)
tokenizer.enable_padding()

def score(request):
    q=request['q'][:350]
    texts=request['texts'][:16]
    order=sorted(range(len(texts)),key=lambda i:len(texts[i]))
    scores=[None]*len(texts)
    for start in range(0,len(order),4):
        ids=order[start:start+4]
        batch=tokenizer.encode_batch([(q,texts[i]) for i in ids])
        data={key:np.asarray([getattr(t,attr) for t in batch],dtype=np.int64)
              for key,attr in [('input_ids','ids'),('attention_mask','attention_mask'),('token_type_ids','type_ids')]}
        values=session.run(['logits'],data)[0].reshape(-1)
        for i,val in zip(ids,values):scores[i]=float(val)
    return scores

print('ready',flush=True)
for raw in sys.stdin:
    try:print(json.dumps(score(json.loads(raw)),allow_nan=False),flush=True)
    except Exception:print('null',flush=True)
