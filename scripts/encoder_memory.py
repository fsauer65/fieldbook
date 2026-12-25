"""Bound temporary arrays during Metal model loading and token batching."""
from embedding import np

def unpack_weights(values,zero,scale):
    # Use the original float32 arithmetic before rounding to FP16. The largest
    # embedding table otherwise requires multiple full float32 temporaries.
    out=np.empty(values.shape,dtype=np.float16)
    block=max(1,262144//max(1,values.shape[-1]))
    for start in range(0,len(values),block):
        rows=slice(start,start+block)
        scratch=values[rows].astype(np.float32)
        scratch-=zero
        scratch*=scale
        out[rows]=scratch
    return out

def token_groups(batch):
    # Split in the same order as recursive encoding. Padding belongs to
    # each final group, not the longest item in the original batch.
    width=max(len(item) for item in batch)
    if width>128 and len(batch)>1:
        middle=len(batch)//2
        yield from token_groups(batch[:middle])
        yield from token_groups(batch[middle:])
        return
    ids=np.zeros((len(batch),width),dtype=np.int32)
    mask=np.zeros(ids.shape,dtype=np.bool_)
    for i,item in enumerate(batch):
        ids[i,:len(item)]=item.ids
        mask[i,:len(item)]=item.attention_mask
    yield ids,mask
