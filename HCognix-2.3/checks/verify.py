"""Run CI checks offline in the source or extracted release."""
from pathlib import Path
import argparse,hashlib,sys,subprocess,tempfile,json
base=Path(__file__).resolve().parents[1]
def run(args,cwd=base):
    print('$',*map(str,args),flush=True)
    subprocess.run(args,cwd=cwd,check=True)
def py(*args,cwd=base):
    run([sys.executable,'-B',*args],cwd=cwd)
def check(browser):
    release=base/'HCognix-2.3.html'
    original=hashlib.sha256(release.read_bytes()).hexdigest()
    py('build.py')
    if original!=hashlib.sha256(release.read_bytes()).hexdigest():
        raise ValueError('Standalone release differs from sources')
    print('Built HTML matches',original)
    py('-m','unittest','discover','-s','tests')
    py('test_batch_audio.py',cwd=base/'pilot')
    py('review_local.py','examples/workbench.json','examples/review-answer.json')
    for path in sorted((base/'checks').glob('*.cjs')):run(['node',path.relative_to(base)])
    with tempfile.TemporaryDirectory() as tmp:
        dest=Path(tmp)
        py('pilot/batch_audio.py','predict','pilot/audio100/manifest.jsonl',dest/'trial')
        py('pilot/batch_audio.py','score',dest/'trial','pilot/audio100/synthetic_key.jsonl',dest/'report')
        result=json.loads((dest/'report/score.json').read_bytes())
        if result['matches']!=12 or result['rejected']!=2:raise ValueError('unexpected synthetic results')
    if browser:py('checks/browser.py')
    print('PASS  |  Offline regression only  |  browser:',browser)
if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--browser',action='store_true')
    check(parser.parse_args().browser)
