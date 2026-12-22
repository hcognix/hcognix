"""Smoke-test packaged HTML in Chromium, using file:// only.
Optional: CHROMIUM=/path/to/browser python3 -B checks/browser.py
"""
import json,os,subprocess,sys,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
base=Path(__file__).resolve().parents[1]
demo=base/'HCognix-2.3.html'
motion=base/'examples/motion'
audio=base/'pilot/audio100/audio'
def run(w,tmp):
    events,remote=[],[]
    b=w.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=['--disable-gpu'])
    p=b.new_page(viewport={'width':1440,'height':940},accept_downloads=True)
    p.set_default_timeout(4000)
    p.on('pageerror',lambda e:events.append(str(e)[:160]))
    p.on('console',lambda m:events.append(m.text[:160]) if m.type=='error' else None)
    p.on('request',lambda req:remote.append(req.url[:100]) if req.url.startswith(('http:', 'https:')) else None)
    p.goto(demo.as_uri())
    l=p.locator
    def click(s):l(s).first.click()
    def act(s):click('[data-act="'+s+'"]')
    def unit(n):click('[data-id="HC-%04d"]'%n)
    def save(selector,f):
        with p.expect_download() as d:click(selector)
        d.value.save_as(tmp/f)
        return tmp/f
    def visible(sel,txt):expect(l(sel)).to_contain_text(txt)
    def narrow(width=390):
        p.set_viewport_size({'width':width,'height':844})
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),p.evaluate('document.documentElement.scrollWidth')
    def wide():p.set_viewport_size({'width':1440,'height':940})
    def create(title='台架导入',asset='LAB-01'):
        click('#new')
        l('#title').fill(title)
        l('#asset').fill(asset)
    def submit():click('#submit');expect(l('#create')).not_to_be_visible()
    visible('#pane','AF301')
    visible('#pane','0.552')
    example=save('[data-act="report"]','sheet.html')
    content=example.read_text()
    assert '0.552' in content and '<script' not in content.lower()
    report=b.new_page(viewport={'width':375,'height':844})
    report.goto(example.as_uri());assert report.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    report.close()
    if 'HC_EXPORT_EXAMPLES' in os.environ:
        (base/'HCognix-Review.html').write_bytes(example.read_bytes())
    for n in range(1,5):
        unit(n)
        out=save('[data-act="gateway"]','demo%d.json'%n)
        pre=json.loads(subprocess.check_output([sys.executable,'-B',str(base/'hcx.py'),str(out)],cwd=base))
        assert pre['model_called']==False
        if n==1 and 'HC_EXPORT_EXAMPLES' in os.environ:
            (base/'examples/workbench.json').write_bytes(out.read_bytes())
    unit(1);act('events');visible('#pane','12 ms');visible('#pane','0.002745')
    for n in range(1,6):
        unit(n)
        for tab in ['tab0','tab1','tab2']:
            act(tab);narrow(375);wide()
    assert l('#decision option').count()==1 and l('#decision').input_value()=='转交安全负责人'
    assert not l('[data-act="gateway"]').count()
    unit(2);act('play');visible('[data-act="play"]','停止试听');act('play')
    act('events');assert l('.event').count()==7;act('clip-2')
    unit(3);visible('#pane','0.264271')
    unit(1);act('review');l('#who').fill('RE-01');l('#basis').fill('参考工具记录，缺少转角。')
    click('#review button');visible('#reviewError','须引用')
    l('[name=cite]').first.check();click('#review button')
    visible('.record','RE-01')
    s=save('[data-act="report"]','checked.html')
    assert 'RE-01' in s.read_text()
    act('extend');submit();visible('#case','补充');assert not l('[data-act="gateway"]').count()
    act('tab2');assert not l('.record').count()
    create()
    l('#motion').set_input_files(motion/'EdgeMotion-batch-station.json')
    expect(l('#runIndex')).to_be_visible()
    click('#submit');visible('#entryError','选择')
    l('#runIndex').select_option('0')
    l('#sound').set_input_files(audio/'SYN-A003.wav')
    l('#entry details summary').click()
    l('#reference').set_input_files(audio/'SYN-A001.wav')
    l('#log').fill('time_ms,level,code,message\n1950,WARN,AC,模拟接触')
    l('#sync').check();l('#audioMs').fill('-243')
    submit();act('events');visible('#pane','12 ms');visible('#pane','0 ms');visible('#pane','频谱距离')
    visible('#pane','原 2.205 s')
    assert not l('[data-act="gateway"]').count()
    one=save('[data-act="json"]','case.json')
    assert len(one.read_bytes())<65000
    raw=json.loads(one.read_text())['cases'][0]['input']['audio']
    assert len(raw['sha256'])==len(raw['referenceSha256'])==64
    create()
    l('#motion').set_input_files(motion/'AxisFlow-AF301.json');expect(l('#runIndex')).to_be_visible()
    submit();act('events');visible('#pane','跟随误差')
    create()
    l('#sound').set_input_files(base/'pilot/trial/cards/SYN-A004.json')
    submit();visible('#case','需重新采样')
    create()
    l('#log').fill('token=xxxxxxxxxxx')
    click('#submit');visible('#entryError','凭据')
    l('#log').fill('通信超时\n<img src=x onerror="alert(1)">')
    submit();act('events');visible('#pane','<img');assert l('img').count()==0
    create('安全门失效')
    l('#notes').fill('未确认');submit()
    visible('#case','安全升级')
    act('tab2');l('#who').fill('RE-02');l('#basis').fill('交给负责人核实。')
    l('[name=cite]').first.check();click('#review button')
    visible('#pane','已锁定')
    n=l('.unit').count()
    doc=save('#backup','test.json')
    click('#empty');click('#yes')
    visible('main','第一张')
    l('#load').set_input_files(doc);click('#yes')
    assert l('.unit').count()==n
    unit(1);act('tab2');visible('.record','RE-01');assert not l('[data-act="gateway"]').count()
    l('#load').set_input_files(base/'examples/synthetic.json');visible('#case','网关输入')
    narrow(360);click('#openMenu');unit(2);visible('#pane','重复冲击');assert not l('[data-act="play"]').count()
    act('attach')
    l('#attach').set_input_files(audio/'SYN-A002.wav')
    visible('#toast','摘要不符')
    assert not l('[data-act="play"]').count()
    act('attach')
    l('#attach').set_input_files(audio/'SYN-A003.wav')
    visible('[data-act="play"]','试听片段')
    click('#help');expect(l('#manual')).to_be_visible();click('#manual button')
    assert not events and not remote,(events,remote)
    print('Browser OK · '+b.version+' · 5 demos / 15 tab layouts / exports / no HTTP / imported reports / alignment / citations / safety / backup / legacy / gate preview')
    b.close()
if __name__=='__main__':
    with sync_playwright() as w,tempfile.TemporaryDirectory() as d:
        run(w,Path(d))
