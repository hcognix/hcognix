"""在临时副本复跑内置 Node 回归、独立功能测试及 HTML 构建。Python 3.10+，Node.js 22+。"""
from pathlib import Path
import argparse, os, shutil, subprocess, sys, tempfile, hashlib

qa = Path(__file__).resolve().parent
cli = argparse.ArgumentParser(description=__doc__)
cli.add_argument('source', nargs='?', type=Path, default=qa.parent, help='包含 core/、ui/、build.py、checks/ 的 HCognix 目录')
args = cli.parse_args()
root = args.source.resolve()
if not (root/'build.py').is_file():
    cli.error('请指定已解压的源码目录')
result = []
with tempfile.TemporaryDirectory(prefix='hcognix-offline-') as tmp:
    folder = Path(tmp)
    dest = folder/'app'
    # Copy only the app and regression directories into a private temporary workspace.
    dest.mkdir()
    for entry in ['core','ui','checks','examples','pilot']:
        if (root/entry).is_dir():
            shutil.copytree(root/entry,dest/entry,ignore=shutil.ignore_patterns('__pycache__'))
    for glob in ['build.py','HCognix-2.4.html']:
        for f in root.glob(glob):
            shutil.copy2(f,dest/f.name)
    release = dest/'HCognix-2.4.html'
    original = hashlib.sha256(release.read_bytes()).hexdigest()
    print('Target',release.name,'SHA-256',original)
    print('Python',sys.version.split()[0],'Synthetic records only. Network calls via standard test transports are disabled.')
    # Python audit hooks also apply to child Python processes throughout the bundled tests.
    (folder/'sitecustomize.py').write_text('''import sys
def block_external(event,args):
    if event in ("socket.connect","socket.getaddrinfo","socket.sendto"):
        raise RuntimeError("Network is disabled during offline QA")
sys.addaudithook(block_external)
''',encoding='utf8')
    env={k:os.environ[k] for k in ['PATH','SystemRoot','SYSTEMROOT','COMSPEC','PATHEXT','LANG'] if k in os.environ}
    env.update(TMPDIR=tmp,TEMP=tmp,TMP=tmp,HOME=tmp,USERPROFILE=tmp,PYTHONPATH=tmp,PYTHONDONTWRITEBYTECODE='1',PYTHONUTF8='1')
    # Stop standard test transports before any request can leave the process.
    # This checks common regressions. It is not an OS-level network sandbox.
    hook=folder/'offline.cjs'
    hook.write_text('''let attempts=0
function offline(){ attempts++; throw new Error("Network transport is disabled during QA") }
for(const name of ['node:http','node:https']) {
  const module = require(name)
  module.request = module.get = offline
}
require('node:net').Socket.prototype.connect = offline
require('node:dgram').Socket.prototype.send = offline
globalThis.fetch = globalThis.WebSocket = offline
process.on('exit',()=>{if(attempts){console.error('Network attempts',attempts);process.exitCode=1}})
''',encoding='utf8')
    def run(name,cmd):
        if cmd[0]=='node':
            cmd=['node','--require',str(hook),*cmd[1:]]
        print('\n---',name,'---',flush=True)
        proc=subprocess.run(cmd,cwd=dest,env=env)
        result.append((name,proc.returncode))
    run('Independent functional checks',['node',str(qa/'accept.cjs'),str(dest)])
    checks=sorted((dest/'checks').glob('*.cjs'))
    needed={'desk.cjs','edgecases.cjs','hearing.cjs','motion.cjs','report.cjs'}
    missing=needed-{p.name for p in checks}
    if missing:
        cli.error('缺少内置回归脚本 '+', '.join(sorted(missing)))
    for check in checks:
        run(check.name,['node',str(check.relative_to(dest))])
    release.unlink() # Remove only the temporary copy before rebuilding.
    run('Build',[sys.executable,'-B','build.py'])
    digest = hashlib.sha256(release.read_bytes()).hexdigest() if release.is_file() else None
    print('Rebuilt SHA-256',digest)
    result.append(('Standalone HTML rebuild',0 if original==digest else 1))
    print()
    for name,status in result:
        print('PASS' if status==0 else 'FAIL',name)
    sys.exit(1 if any(s for _,s in result) else 0)
