"""Portable HTML builder. Python 3.9+, stdlib only."""
from pathlib import Path
import base64,hashlib,json
root=Path(__file__).resolve().parent
def read(name):
    return (root/name).read_text('utf-8')
def b64(data):
    return base64.b64encode(data).decode('ascii')
demo={k:json.loads(read('examples/motion/EdgeMotion-'+k+'.json')) for k in ['AF301','disturbed']}
sample=(root/'pilot/audio100/audio/SYN-A003.wav').read_bytes()
demo['sound']=b64(sample)
demo['hash']=hashlib.sha256(sample).hexdigest()
src=['core/'+k+'.js' for k in ['signal-engine','acoustic','wav','hearing','motion','guard','triage','desk','book','report']]
js='\n;\n'.join([read(p) for p in src]+['const DEMO='+json.dumps(demo,ensure_ascii=False),read('ui/app.js')])
assert '</script' not in js.lower()
html=read('ui/page.tpl').replace('%%CSS%%',read('ui/style.css')).replace('%%DIGEST%%',b64(hashlib.sha256(js.encode()).digest())).replace('%%JS%%',js)
(root/'HCognix-2.4.html').write_bytes(html.encode())
