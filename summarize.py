"""Extract a few source sentences locally. No persistence or shared search index."""
import json, sys, re, math
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from embedding import encoder,np

def summarize(text,encode):
    text=re.sub(r'[ \t]+',' ',text.replace('\r','\n'))
    text=re.sub(r'(?<![.!?:\n])\n(?=[a-z])',' ',text)
    lines=list(dict.fromkeys(' '.join(s.split()) for s in re.split(r'(?<=[.!?])\s+|\n+',text)))
    lines=[s for s in lines if 24<=len(s)<=550 and sum(c.isalpha() for c in s)>=14]
    if len(lines)<4:return {'error':'Too little readable text for a useful summary.'}
    if len(lines)<=240:return {'quotes':select(lines,encode)}
    # Keep each inference pass bounded, with coverage across the entire document.
    def groups(items,n):
        for i in range(n):yield items[i*len(items)//n:(i+1)*len(items)//n]
    parts=math.ceil(len(lines)/180)
    candidates=[select(chunk,encode) for chunk in groups(lines,parts)]
    quotes=[]
    for group in groups(candidates,min(8,parts)):
        pool=[line for chunk in group for line in chunk]
        while len(pool)>180:
            pool=[line for chunk in groups(pool,math.ceil(len(pool)/180)) for line in select(chunk,encode)]
        quotes.extend(select(pool,encode,2 if parts<=4 else 1))
    return {'quotes':quotes,'parts':parts}

def select(lines,encode,limit=5):
    hints=['Represent this sentence for searching relevant passages: What are the main facts, decisions, instructions, requirements and deadlines in this document?']
    hints+=['Important decision, change, obligation, warning or deadline.','Instructions for what to do next and what to avoid.','Background context, acknowledgements, greetings and routine administrative details.']
    vectors=np.vstack([encode((hints+lines)[i:i+6]) for i in range(0,len(lines)+len(hints),6)])
    items=vectors[len(hints):]
    centrality=items@items.mean(axis=0)
    def scale(a):
        return (a-a.min())/max(float(np.ptp(a)),.01)
    relevance=items@vectors[:3].mean(0)-.65*(items@vectors[3])
    importance=.33*scale(relevance)+.18*scale(centrality)
    for i,line in enumerate(lines):
        importance[i]+=.12*math.exp(-i/4)+.25*bool(re.search(r'\d',line))
        if re.search(r'\b(must|shall|requires?|due|deadline|will|should|before|until|closed|prohibited|avoid|never|do not|approved|voted|agreed|expires?|effective|immediately)\b',line,re.I):importance[i]+=.36
        if re.search(r'\b(thank you|all rights reserved|unsubscribe|page \d+ of|printed on|more information|well attended)\b',line,re.I):importance[i]-=.5
    picks=[]
    for _ in range(min(limit,max(3,math.ceil(len(lines)/5)))):
        scores=importance.copy()
        if picks:
            overlap=(items@items[picks].T).max(axis=1)
            scores-=.14*scale(overlap)
            scores[overlap>.94]=-10
        i=int(scores.argmax())
        if scores[i]<-1 or (len(picks)>=2 and scores[i]<.4):break
        picks.append(i)
    return [lines[i] for i in sorted(picks)]

if __name__=='__main__':
    print(json.dumps(summarize(sys.stdin.read(),encoder(1))))
