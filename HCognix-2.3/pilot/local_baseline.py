from pathlib import Path
import sys, json, math, statistics, struct, wave
p=Path(sys.argv[1])
def read(f):
 with wave.open(str(f),'rb') as w:
  n=w.getnframes()
  assert (w.getframerate(),w.getnchannels(),w.getsampwidth())==(16000,1,2)
  return struct.unpack(f'<{n}h',w.readframes(n))
def rms(x):
 return math.sqrt(sum(v*v for v in x)/len(x))
def predict(y):
 if sum(x in (-32768,32767) for x in y)/len(y)>.01:
  return 'clipped'
 rms20=[rms(y[i:i+320]) for i in range(0,len(y),320)]
 med=statistics.median(rms20)
 high=[j for j,v in enumerate(rms20) if v>2.2*med]
 groups=[]
 for j in high:
  if groups and j-groups[-1][-1]<=5: groups[-1].append(j)
  else: groups.append([j])
 short=sum((g[-1]-g[0])<=7 for g in groups)
 if short>=3:return 'repeated_impulse'
 if short==1:return 'single_impulse'
 early=rms(y[:32000]); late=rms(y[-32000:])
 if late/early>1.8:return 'gain_change'
 def hf(v): return rms([b-a for a,b in zip(v,v[1:])])/rms(v)
 if hf(y[-32000:])/hf(y[:32000])>1.3:return 'tonal_change'
 return 'steady'
results={a['id']:predict(read(p/a['file'])) for a in map(json.loads,(p/'manifest.jsonl').read_text().splitlines())}
labels={a['id']:a['observation'] for a in map(json.loads,(p/'synthetic_key.jsonl').read_text().splitlines())}
print(json.dumps({'n':len(results),'matches':sum(results[k]==v for k,v in labels.items()),'results':{k:[v,labels[k]] for k,v in results.items()}},ensure_ascii=False))

