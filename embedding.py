"""Local BGE embeddings. Append-only int8 rows, packed sign shortlist, atomic progress."""
import os,sys,re,hashlib,html
from pathlib import Path
os.environ['TOKENIZERS_PARALLELISM']='false'
sys.path.insert(0,str(Path('runtime/embedders').resolve()))
import numpy as np
from tokenizers import Tokenizer
import libzim
MODEL='bge-small-en-v1.5-ea104dace-cls-1'
DATA=Path(os.environ.get('FIELD_ARCHIVES','runtime/archives'))/'Data'
if not DATA.is_dir():DATA=Path('runtime')
ROOT=DATA/'embed'
def encoder(threads):
    import onnxruntime as ort
    opts=ort.SessionOptions()
    opts.intra_op_num_threads=threads
    opts.inter_op_num_threads=1
    opts.add_session_config_entry('session.intra_op.allow_spinning','0')
    session=ort.InferenceSession(str(ROOT/'model_quantized.onnx'),opts,providers=['CPUExecutionProvider'])
    tok=Tokenizer.from_file(str(ROOT/'tokenizer.json'))
    tok.enable_truncation(max_length=384)
    tok.enable_padding()
    def encode(text):
        batch=tok.encode_batch(text)
        feed={k:np.asarray([getattr(t,a) for t in batch],dtype=np.int64)
              for k,a in [('input_ids','ids'),('attention_mask','attention_mask'),('token_type_ids','type_ids')]}
        x=session.run(None,feed)[0][:,0,:]
        return x/np.maximum(np.linalg.norm(x,axis=1,keepdims=True),1e-8)
    return encode

from texts import lead,read
def sqlite_id(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
