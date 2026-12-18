"""HCognix Audio 2.3. Offline PCM16 CPU baseline. No deployment or network calls."""
import argparse
from array import array
import cmath
from collections import Counter
from contextlib import contextmanager
import hashlib
import io
import json
import math
from pathlib import Path
import re
import statistics
import sys
import tempfile
import time
import wave

SR = 16000
MAX_ITEMS = 1000
WAV_LIMIT = 2 * 1024**2
LIST_LIMIT = 8 * 1024**2
FIELDS = {'id','source','file','sample_rate_hz','duration_s','sha256'}
LABELS = {
    'steady':'稳定背景', 'single_impulse':'单次冲击', 'repeated_impulse':'重复冲击',
    'gain_change':'整体音量变化', 'tonal_change':'窄带音调变化', 'clipped':'明显削波',
    'silence':'电平不足', 'unknown':'证据不足'
}
def check(ok, why):
    if not ok:
        raise ValueError(why)

def sha(b):
    return hashlib.sha256(b).hexdigest()

def limited(path, limit):
    check(path.is_file() and not path.is_symlink(), '需要普通文件')
    with path.open('rb') as f:
        data = f.read(limit+1)
    check(0 < len(data) <= limit, '文件为空或过大')
    return data

def json_record(text):
    def unique(pairs):
        d = dict(pairs)
        check(len(d)==len(pairs), 'JSON 含重复键')
        return d
    def invalid(_):
        raise ValueError('禁止非有限数')
    obj = json.loads(text, object_pairs_hook=unique, parse_constant=invalid)
    check(isinstance(obj,dict), '须为 JSON 对象')
    return obj

def records(raw):
    rows = {}
    for line in raw.decode('utf-8-sig').splitlines():
        row = json_record(line)
        k = row['id']
        check(isinstance(k,str) and re.fullmatch('[A-Za-z0-9][A-Za-z0-9_-]{0,63}',k),
              '样本编号须为字母或数字起头的短标识')
        check(k not in rows and len(rows)<MAX_ITEMS, '编号重复或超出数量上限')
        rows[k] = row
    check(rows and len({k.lower() for k in rows})==len(rows), '样本为空或编号混淆')
    return rows

def line(obj):
    return json.dumps(obj,ensure_ascii=False,sort_keys=True,allow_nan=False)+'\n'

@contextmanager
def stage(path):
    check(path.parent.is_dir() and not (path.exists() or path.is_symlink()), '输出须为已有目录中的新路径')
    with tempfile.TemporaryDirectory(prefix='.hc-audio-',dir=path.parent) as tmp:
        folder = Path(tmp)/'result'
        folder.mkdir()
        yield folder
        check(not (path.exists() or path.is_symlink()), '目标已存在，未覆盖')
        folder.rename(path)

def load_pcm(raw):
    check(len(raw)>=44 and raw[:4]==b'RIFF' and raw[8:12]==b'WAVE'
          and int.from_bytes(raw[4:8],'little')+8==len(raw), 'WAV 头或长度错误')
    with wave.open(io.BytesIO(raw),'rb') as f:
        n = f.getnframes()
        check(f.getnchannels()==1 and f.getsampwidth()==2 and f.getframerate()==SR and
              f.getcomptype()=='NONE','需 16 kHz 单声道、16 位 PCM WAV')
        check(3*SR<=n<=11*SR,'请先截取 3–11 秒片段')
        data = f.readframes(n)
        check(len(data)==n*2,'WAV 样本截断')
    pcm = array('h',data)
    if sys.byteorder!='little':
        pcm.byteswap()
    return pcm

# 64 ms Hann window. Half-spectrum normalization permits level-independent comparison.
N = 1024
W = [0.5-0.5*math.cos(2*math.pi*j/N) for j in range(N)]
REV = [int(f'{j:010b}'[::-1],2) for j in range(N)]
ROOT = [cmath.exp(-2j*math.pi*j/N) for j in range(N//2)]
def spectrum(block):
    z = [block[j]*W[j] for j in REV]
    half = 1
    while half<N:
        stride = N//(2*half)
        for j in range(half):
            factor = ROOT[j*stride]
            for i in range(j,N,half*2):
                second = z[i+half]*factor
                z[i],z[i+half] = z[i]+second,z[i]-second
        half *= 2
    p = [abs(a)**2 for a in z[:N//2]]
    p[:3] = [0]*3
    total = sum(p) or 1
    return [v/total for v in p]

def stronger_tone(pcm):
    step = SR//10
    count = len(pcm)//step
    def trial(j):
        start = j*step+(step-N)//2
        return spectrum(pcm[start:start+N])
    def average(frames):
        m = [statistics.median(v) for v in zip(*(trial(i) for i in frames))]
        return [sum(m[k-1:k+2]) if k>=4 else 0 for k in range(N//2)]
    head,tail = average(range(8)),average(range(count-8,count))
    k = max(range(4,N//2), key=lambda i:abs(tail[i]-head[i]))
    change = tail[k]-head[k]
    if abs(change)<.10:
        return None
    # Locate a sustained increase OR decrease in normalized narrow-band power.
    start = None
    for i in range(count):
        band = sum(trial(i)[k-1:k+2])
        if (band-head[k])/change >= .5:
            if start is None:start = i
            if i-start>=3:return start/10
        else:
            start = None
    return None

def observe(pcm):
    """Blind feature extraction. This function sees samples only."""
    n = len(pcm)
    duration = n/SR
    def result(label, times=(), issue=None):
        return dict(quality='reject' if label in ('clipped','silence') else 'pass',
                    observation=label,observationZh=LABELS[label],
                    events=[dict(kind=LABELS[label],start=a,end=b) for a,b in times],
                    issues=[issue] if issue else [])
    if sum(abs(v)>=32670 for v in pcm)>.005*n:
        return result('clipped',issue='近满幅采样占比超过 0.5%，不做声型推断。')
    dc = sum(pcm)/n
    y = [v-dc for v in pcm]
    frame = SR//50
    levels = [math.sqrt(sum(v*v for v in y[i:i+frame])/frame) for i in range(0,n-frame+1,frame)]
    if sum(v>18 for v in levels)<len(levels)*.25 or sum(v*v for v in levels)<(41**2)*len(levels):
        return result('silence',issue='音量过低或有效声段过少，无法可靠分析。')
    median = statistics.median(levels)
    groups = []
    for i,v in enumerate(levels):
        if v>2.2*median:
            if groups and i-groups[-1][1]<=5:
                groups[-1][1]=i
            else:
                groups.append([i,i])
    short = [(i/50,(j+1)/50) for i,j in groups if j-i<8]
    if len(short)>=3:
        return result('repeated_impulse',short)
    if len(short)==1:
        return result('single_impulse',short)
    if len(short)==2:
        return result('unknown',issue='见两次短促电平突增，当前规则不足以归类。')
    early,late = statistics.median(levels[:40]),statistics.median(levels[-40:])
    if min(early,late)<=18:
        return result('unknown',issue='起止背景信号不足，无法比较。')
    if max(late,early)>1.8*min(early,late):
        midpoint = math.sqrt(late*early)
        for k in range(len(levels)-9):
            if all((v-midpoint)*(late-early)>0 for v in levels[k:k+10]):
                return result('gain_change',[(k/50,duration)])
    changed = stronger_tone(y)
    if changed is not None:
        return result('tonal_change',[(changed,duration)])
    if max(levels)>1.6*median or min(levels)<.55*median:
        return result('unknown',issue='电平波动不符合稳定背景或现有事件规则。')
    return result('steady')

def prepare(folder, out):
    root = folder.resolve(strict=True)
    check(root.is_dir() and out.parent.resolve()==root,'本地清单必须保存在 WAV 所在目录中')
    files = sorted(p for p in root.iterdir() if p.suffix.lower()=='.wav')
    check(1<=len(files)<=MAX_ITEMS,'WAV 数量须为 1–1000')
    lines = []
    hashes = set()
    for i,p in enumerate(files,1):
        raw = limited(p,WAV_LIMIT)
        pcm = load_pcm(raw)
        digest = sha(raw)
        check(digest not in hashes, '请去重后重新登记')
        hashes.add(digest)
        lines.append(line(dict(id=f'LOC-{i:04d}',file=p.name,source='local_unverified',
                               sample_rate_hz=SR,duration_s=len(pcm)/SR,sha256=digest)))
    # Create the final file only after all inputs validate. Hard-link publication refuses an existing target.
    with tempfile.TemporaryDirectory(dir=root) as d:
        stage_file = Path(d)/'manifest'
        stage_file.write_text(''.join(lines),encoding='utf8')
        out.hardlink_to(stage_file)
    return dict(entries=len(lines),source='local_unverified')

def predict(manifest,out):
    payload = limited(manifest,LIST_LIMIT)
    items = records(payload)
    root = manifest.parent.resolve()
    done = set()
    cards = []
    begin = time.monotonic()
    with stage(out) as tmp:
        (tmp/'cards').mkdir()
        for k,row in items.items():
            check(FIELDS<=row.keys()<=FIELDS|{'split'},'清单缺字段或包含额外信息，如答案标签')
            check(row['source'] in ('synthetic','local_unverified'),'来源无效')
            check(row['sample_rate_hz']==SR and type(row['duration_s']) in (int,float),'采样参数不正确')
            rel = Path(row['file'])
            check(not rel.is_absolute() and '..' not in rel.parts and rel.suffix.lower()=='.wav',
                  '清单须使用目录内 WAV 相对路径')
            target = root/rel
            check(target.resolve(strict=True).is_relative_to(root),'路径超出素材目录')
            raw = limited(target,WAV_LIMIT)
            digest = sha(raw)
            check(digest==row['sha256'] and digest not in done,'音频摘要不匹配或录音重复')
            done.add(digest)
            pcm = load_pcm(raw)
            check(abs(len(pcm)/SR-row['duration_s'])<=1e-6,'时长与清单不一致')
            card = dict(schema='hcognix.audio/1',source=row['source'],id=k,durationSec=len(pcm)/SR,
                        sha256=digest,**observe(pcm))
            (tmp/'cards'/f'{k}.json').write_bytes(line(card).encode())
            cards.append(card)
        data = ''.join(map(line,cards)).encode()
        (tmp/'predictions.jsonl').write_bytes(data)
        summary = dict(schema='hcognix.predictions/1',engine='cpu_rules_v2',n=len(cards),
                       quality=dict(Counter(c['quality'] for c in cards)),
                       observations=dict(Counter(c['observation'] for c in cards)),
                       wall_seconds=round(time.monotonic()-begin,4),
                       manifest_sha256=sha(payload),predictions_sha256=sha(data))
        (tmp/'summary.json').write_bytes(line(summary).encode())
    return summary

def score(predictions,key,out):
    raw = limited(predictions/'predictions.jsonl',LIST_LIMIT*6)
    meta = json_record(limited(predictions/'summary.json',LIST_LIMIT).decode())
    check(meta['schema']=='hcognix.predictions/1' and sha(raw)==meta['predictions_sha256'],'预测结果校验失败')
    guesses = records(raw)
    check(len(guesses)==meta['n'],'预测数量不一致')
    truth_raw = limited(key,LIST_LIMIT)
    truth = records(truth_raw)
    check(truth.keys()==guesses.keys(),'答案与预测的样本编号不一致')
    confusion = Counter()
    quality = Counter()
    rows = []
    for k,g in guesses.items():
        check(limited(predictions/'cards'/f'{k}.json',LIST_LIMIT)==line(g).encode(),'独立卡片已改变')
        t = truth[k]
        check(g['schema']=='hcognix.audio/1' and g['source']=='synthetic' and t['truth_scope']=='generator_only','评分仅支持合成器标签')
        check(g['observation'] in LABELS and t['observation'] in LABELS,'无法识别的声型标签')
        check(t['quality'] in ('pass','reject_clipping','reject_silence'),'未知质量标签')
        expected = 'pass' if t['quality']=='pass' else 'reject'
        confusion[t['observation'],g['observation']]+=1
        quality[expected,g['quality']]+=1
        rows.append(dict(id=k,expected=t['observation'],predicted=g['observation'],matched=t['observation']==g['observation']))
    def matrix(counts):
        return [dict(expected=a,predicted=b,count=n) for (a,b),n in sorted(counts.items())]
    matches = sum(r['matched'] for r in rows)
    report = dict(schema='hcognix.smoke/1',scope='synthetic_pipeline_only',n=len(rows),matches=matches,
                  rejected=sum(v for (a,b),v in quality.items() if b=='reject'),
                  truth_sha256=sha(truth_raw),predictions_sha256=sha(raw),confusion=matrix(confusion),quality=matrix(quality),
                  caution='仅为合成流程检查，未验证工业故障准确率。')
    with stage(out) as tmp:
        (tmp/'score.json').write_bytes(line(report).encode())
        (tmp/'comparisons.jsonl').write_bytes(''.join(map(line,rows)).encode())
    return report

def main():
    parser=argparse.ArgumentParser(description='HCognix 离线声音批处理。只描述声学现象。')
    sub=parser.add_subparsers(dest='operation',required=True)
    for name,args in [('prepare',['folder','out']),('predict',['manifest','out']),('score',['predictions','key','out'])]:
        cmd=sub.add_parser(name)
        for arg in args:cmd.add_argument(arg,type=Path)
    args=vars(parser.parse_args())
    op=args.pop('operation')
    try:
        print(line({'prepare':prepare,'predict':predict,'score':score}[op](**args)),end='')
    except (ValueError,TypeError,KeyError,OverflowError,OSError,RuntimeError,wave.Error,EOFError) as e:
        parser.exit(1,'批处理已停止。'+(str(e) if isinstance(e,ValueError) and not isinstance(e,UnicodeError) else '请检查文件、清单和输出路径。')+'\n')

if __name__=='__main__':
    main()
