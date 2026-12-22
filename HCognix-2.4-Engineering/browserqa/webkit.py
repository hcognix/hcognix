"""Offline black-box test through a real GTK 3 WebKit web view.

Run on Linux with a graphical session, WebKitGTK 4.1 with evaluate_javascript,
and Python 3.10+. No third-party Python modules required.

  python3 webkit.py /path/to/HCognix-2.4.html --fixtures /path/to/engineering

Only synthetic samples supplied by this test and built-in examples are used.
The test never evaluates product internals. File picker selections are supplied
as in-memory File objects or via the WebKit file chooser API. Downloads are received via the actual WebKit GUI
download API and re-read from a temporary directory. No server or model.
"""
import argparse
import base64
import ctypes as c
from ctypes import c_char_p as s, c_int as i, c_void_p as p
import hashlib
import json
from pathlib import Path
import tempfile
import time
from urllib.parse import urlsplit
args = argparse.ArgumentParser(description=__doc__)
args.add_argument('html', type=Path)
args.add_argument('--images', type=Path, help='Optional screenshots of synthetic records only')
args.add_argument('--fixtures', type=Path, help='Optional engineering root with EdgeMotion and synthetic WAV examples')
opt = args.parse_args()
page = opt.html.resolve(strict=True)
if opt.images:
    opt.images.mkdir(exist_ok=True, parents=True)
lib = c.CDLL('libwebkit2gtk-4.1.so.0')

def bind(name, rt, *argtypes):
    f = getattr(lib, name)
    f.argtypes = argtypes
    f.restype = rt
    return f

def wrap(name, rt, *args):
    globals()[name] = bind(name, rt, *args)
wrap('gtk_init', None, p, p)
wrap('gtk_window_new', p, i)
wrap('gtk_container_add', None, p, p)
wrap('gtk_window_set_default_size', None, p, i, i)
wrap('gtk_window_resize', None, p, i, i)
wrap('gtk_widget_show_all', None, p)
wrap('gtk_main_iteration_do', i, i)
wrap('webkit_web_view_new', p)
wrap('webkit_web_view_load_uri', None, p, s)
wrap('webkit_web_view_is_loading', i, p)
wrap('webkit_web_view_get_title', s, p)
wrap('webkit_web_view_evaluate_javascript', None, p, s, c.c_long, s, s, p, p, p)
wrap('webkit_web_view_evaluate_javascript_finish', p, p, p, p)
wrap('jsc_value_to_string', p, p)
wrap('g_free', None, p)
wrap('g_object_unref', None, p)
gtk_init(None, None)
w = gtk_window_new(0)
gtk_window_set_default_size(w, 1300, 960)
v = webkit_web_view_new()
gtk_container_add(w, v)
gtk_widget_show_all(w)
wrap('webkit_web_view_get_context', p, p)
wrap('g_signal_connect_data', c.c_ulong, p, s, p, p, p, i)
wrap('webkit_uri_request_get_uri', s, p)
wrap('webkit_download_set_destination', None, p, s)
signals = []

def signal(obj, name, rt, *types):
    """Keep Python callbacks alive until WebKit finishes delivering the signals."""

    def register(fn):
        callback = c.CFUNCTYPE(rt, p, *types, p)(fn)
        signals.append(callback)
        g_signal_connect_data(obj, name.encode(), callback, None, None, 0)
        return callback
    return register
resources = []
remote = []
downloads = []
failures = []
folder = tempfile.TemporaryDirectory(prefix='hcognix-ui-')

@signal(v, 'resource-load-started', None, p, p)
def resource_started(_view, res, request, data):
    uri = webkit_uri_request_get_uri(request).decode()
    protocol = urlsplit(uri).scheme
    resources.append(protocol)
    if protocol not in ('file', 'blob', 'data', 'about'):
        remote.append(protocol)

@signal(webkit_web_view_get_context(v), 'download-started', None, p)
def download_started(_context, download, data):

    @signal(download, 'decide-destination', i, s)
    def decide(download, name, data):
        path = Path(folder.name) / ('export-%02d' % len(downloads))

        @signal(download, 'finished', None)
        def complete(_download, data):
            if path.is_file():
                downloads.append((name.decode(), path.read_bytes()))
            else:
                failures.append('empty download')
        webkit_download_set_destination(download, path.as_uri().encode())
        return 1
wrap('webkit_file_chooser_request_cancel', None, p)
wrap('webkit_file_chooser_request_select_files', None, p, c.POINTER(s))
next_file = []

@signal(v, 'run-file-chooser', i, p)
def cancel_native_chooser(_view, request, data):
    if next_file:
        result = (s * 2)(bytes(next_file.pop()), None)
        webkit_file_chooser_request_select_files(request, result)
    else:
        webkit_file_chooser_request_cancel(request)
    return 1
webkit_web_view_load_uri(v, page.as_uri().encode('utf-8'))

def wait(ok=lambda: False, timeout=3):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        gtk_main_iteration_do(False)
        if ok():
            return True
        time.sleep(0.003)
    return ok()

def js(expr):
    """Evaluate UI actions in the web view, awaiting the native completion callback."""
    status = []

    @c.CFUNCTYPE(None, p, p, p)
    def sent(v, r, *_):
        o = webkit_web_view_evaluate_javascript_finish(v, r, None)
        if not o:
            status.append(None)
        else:
            st = jsc_value_to_string(o)
            status.append(c.string_at(st).decode())
            g_free(st)
            g_object_unref(o)
    webkit_web_view_evaluate_javascript(v, expr.encode(), -1, None, None, None, sent, None)
    if not wait(lambda: status, timeout=8):
        raise RuntimeError('timeout:' + expr[:80])
    return status[0]
if not wait(lambda: not webkit_web_view_is_loading(v), timeout=6):
    raise RuntimeError('failed loading')
wrap('gtk_widget_get_window', p, p)
wrap('gtk_widget_get_allocated_width', i, p)
wrap('gtk_widget_get_allocated_height', i, p)
wrap('gdk_pixbuf_get_from_window', p, p, i, i, i, i)
wrap('gdk_pixbuf_savev', i, p, s, s, p, p, p)

def capture(path):
    wait(timeout=0.9)
    image = gdk_pixbuf_get_from_window(gtk_widget_get_window(w), 0, 0, gtk_widget_get_allocated_width(w), gtk_widget_get_allocated_height(w))
    if not image:
        raise RuntimeError('no capture')
    try:
        if not gdk_pixbuf_savev(image, str(path).encode(), 'png'.encode(), None, None, None):
            raise RuntimeError('save failed')
    finally:
        g_object_unref(image)

def check(ok, subject):
    if not ok:
        raise AssertionError(subject)

def screenshot(name):
    if opt.images:
        capture(opt.images / (name + '.png'))

def text(sel='body', visible=True):
    return js('document.querySelector(' + json.dumps(sel) + ').' + ('innerText' if visible else 'textContent')) or ''

def count(sel):
    return int(js('document.querySelectorAll(' + json.dumps(sel) + ').length'))

def action(sel):
    return 'document.querySelector(' + json.dumps(sel) + ')'

def click(sel):
    check(js(action(sel) + '.click(); true') == 'true', 'click failed: ' + sel)

def act(name):
    click('[data-act="' + name + '"]')

def fill(sel, value):
    stmt = action(sel) + '.value = ' + json.dumps(value) + '; ' + action(sel) + '.dispatchEvent(new Event("input",{bubbles:true})); ' + action(sel) + '.dispatchEvent(new Event("change",{bubbles:true})); ' + action(sel) + '.value'
    check(js(stmt) == value, 'fill failed: ' + sel)

def upload(sel, data, name):
    """Supply an in-memory File object to the HTML control, without opening a system picker."""
    raw = base64.b64encode(data).decode()
    script = "(()=>{const input=document.querySelector(%s), dt=new DataTransfer();\n dt.items.add(new File([Uint8Array.from(atob('%s'),c=>c.charCodeAt(0))],%s));\n input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));return input.files.length;})()" % (json.dumps(sel), raw, json.dumps(name))
    check(js(script) in ('1', '0'), 'failed to set file ' + sel)

def download(sel, confirm=True):
    """Click a control and wait for WebKit's download-finished signal and bytes."""
    n = len(downloads)
    click(sel)
    if confirm:
        check(count('#confirm[open]') == 1, 'missing download confirmation at ' + sel)
        check(len(downloads) == n, 'download without consent')
        click('#yes')
    check(wait(lambda: len(downloads) > n or failures, timeout=4) and (not failures), 'download failed: ' + sel + ' ' + str(failures))
    name, data = downloads[-1]
    check(bool(data), 'empty download')
    return (name, data)

def viewport(width):
    gtk_window_resize(w, width, 844 if width < 600 else 960)
    check(wait(lambda: js('window.innerWidth') == str(width)), 'window resize ' + str(width))
    wait(timeout=0.07)

def fit(label):
    x = json.loads(js('JSON.stringify([innerWidth, document.documentElement.scrollWidth, document.body.scrollWidth])'))
    check(x[1] <= x[0] + 1 and x[2] <= x[0] + 1, 'root overflow ' + label + ' ' + str(x))

def multimodal(root):
    """Exercise the batch reader, independent baselines and WAV reattachment."""
    motion = root / 'examples' / 'motion' / 'EdgeMotion-batch-station.json'
    sound = root / 'pilot' / 'audio100' / 'audio' / 'SYN-A003.wav'
    baseline = sound.with_name('SYN-A001.wav')
    click('#new')
    fill('#title', '合成记录 · 多源核对')
    click('#advanced > summary')
    upload('#motion', motion.read_bytes(), motion.name)
    check(wait(lambda: count('#runIndex option') > 2), 'batch not parsed')
    click('#authorized')
    click('#submit')
    check('选择' in text('#entryError'), 'batch run required')
    fill('#runIndex', '0')
    upload('#sound', sound.read_bytes(), sound.name)
    click('#advanced details summary')
    upload('#reference', baseline.read_bytes(), baseline.name)
    fill('#log', 'time_ms,level,code,message\n1950,WARN,AC,模拟接触')
    click('#sync')
    fill('#audioMs', '-243')
    click('#submit')
    check(wait(lambda: not count('#create[open]'), timeout=8), 'multimodal input error ' + text('#entryError'))
    act('tab1')
    check(all((value in text('#pane') for value in ['12 ms', '频谱距离', '原 2.205 s'])), 'multimodal evidence')
    _, blob = download('[data-act=json]')
    data = json.loads(blob)['cases'][0]['input']
    check(len(data['motion']['runs']) == 1 and data['runIndex'] == 0, 'unselected batch leaked')
    for key, src in [('sha256', sound), ('referenceSha256', baseline)]:
        check(hashlib.sha256(src.read_bytes()).hexdigest() == data['audio'][key], 'incorrect WAV digest')
    check(len(blob) < 65000, 'unexpected backup inflation')
    click('#empty')
    click('#yes')
    upload('#load', blob, 'qa-multi.json')
    check(wait(lambda: count('#confirm[open]')), 'restore multimodal case')
    click('#yes')
    check(count('[data-act=attach]') and (not count('[data-act=play]')), 'restored unexpected audio')
    next_file.append(baseline)
    act('attach')
    check(wait(lambda: '摘要不符' in text('#toast')), 'expected wrong-file warning missing')
    next_file.append(sound)
    act('attach')
    check(wait(lambda: count('[data-act=play]')), 'correct recording not reattached')
    act('extend')
    check(js('document.querySelector("#asset").readOnly') == 'true', 'related equipment must be fixed')
    click('#authorized')
    click('#submit')
    check(wait(lambda: not count('#create[open]')) and count('.unit') == 2, 'simulation linkage blocked: ' + text('#entryError'))
    check('演练' in text('#case') or '含仿真材料' in text('#case'), 'simulation lost in supplement')
    print('PASS 10 · optional synthetic fixtures / batch selection / two WAV digests / 12 ms / original 2.205 s / restore + reattach + supplement')

def run():
    ver = '.'.join((str(bind('webkit_get_' + part + '_version', i)()) for part in ('major', 'minor', 'micro')))
    print('Linux WebKitGTK ' + ver + ' / file:// / in-process DOM actions / synthetic input')
    print('SHA256 ' + hashlib.sha256(page.read_bytes()).hexdigest())
    print('Detected local resource schemes', resources)
    check(js('window.innerWidth') == '1300', 'desktop viewport unavailable')
    check('2.4' in text('header') and count('[data-act=demo]') and (not count('.unit')), 'boot 2.4 in clean state')
    check("connect-src 'none'" in js('document.querySelector("meta[http-equiv]").content'), 'offline CSP')
    fit('entry desktop')
    screenshot('welcome')
    viewport(360)
    fit('entry narrow')
    screenshot('welcome-360')
    viewport(1300)
    _, template = download('[data-act=template]', confirm=False)
    check(template.decode('utf-8-sig').strip() == 'time_ms,level,code,message', 'CSV template must contain only the documented header')
    act('demo')
    if count('#confirm[open]'):
        click('#yes')
    check(count('.unit') == 5 and 'AF301' in text('#pane'), 'five examples')
    act('tab1')
    check('12 ms' in text('#pane'), 'time link')
    print('PASS 01 · empty startup / blank CSV / 5 examples / 12 ms cross-source link / 360 px and 1300 px')
    click('[data-id=HC-0002]')
    act('tab1')
    check(count('.event') == 7, 'audio events')
    click('[data-id=HC-0004]')
    check('NET2' in text('#pane') and 'L1-3' in text('#pane') and ('810 ms' in text('#pane')), 'field exercise mismatch')
    click('[data-id=HC-0005]')
    act('tab2')
    check(count('#decision option') == 1 and '转交安全负责人' in text('#decision'), 'risk demo')
    _, demo = download('#backup')
    check(all((x['example'] for x in json.loads(demo)['cases'])), 'demo flag in backup')
    click('#new')
    check(count('#confirm[open]') == 1, 'no consent before switching queues')
    click('#confirm [data-close=confirm]')
    check(count('.unit') == 5 and (not count('#create[open]')), 'cancel switch')
    click('#new')
    click('#yes')
    check(count('#create[open]') and (not count('.unit')), 'clean trial queue')
    print('PASS 02 · audio events / NET2 exercise / safety-only option / demo backup / switch cancel and confirm')
    fill('#title', '合成记录 · 工步异常核查')
    fill('#asset', 'TEST-403')
    fill('#notes', '合成用于联调，未验证设备状态。')
    click('#submit')
    check(count('#create[open]') and js('document.querySelector("#authorized").validity.valueMissing') == 'true', 'authorization gate')
    click('#authorized')
    oversize = '\n'.join(['x' * 300] * 240 + ['急停无效'])
    check(len(oversize) == 72244, 'fixture size')
    check(js('document.querySelector("#log").focus();document.execCommand("insertText",false,' + json.dumps(oversize) + ')') == 'true', 'native editing command')
    check(js('document.querySelector("#log").value') == oversize, 'native input lost trailing risk marker')
    click('#submit')
    check(count('#create[open]') and (not count('.unit')) and ('65000' in text('#entryError')), 'oversize log truncated silently')
    for bad in ('password=FICTION666', '地址 192.168.3.4', 'demo@example.invalid'):
        fill('#log', bad)
        click('#submit')
        check(count('#create[open]') and text('#entryError') and (bad not in text('#entryError')), 'sensitive material rejection')
    fill('#log', 'time_ms,level,code,message\nnot-a-number,ERROR,C2,无效时标')
    click('#submit')
    check(count('#create[open]') and text('#entryError'), 'bad CSV')
    upload('#logfile', template, 'blank.csv')
    check(wait(lambda: js('document.querySelector("#log").value') == '' and '已清除' in text('#entryError')), 'failed replacement retained prior log')
    click('#submit')
    check(count('#create[open]') and text('#entryError'), 'silent fallback to previous log')
    print('PASS 03 · authorization required / 72,244 chars rejected intact / three privacy blocks / malformed and empty CSV stopped')
    fixture = 'time_ms,level,code,message\n100,INFO,S1,进入工步\n\n310,ERROR,QX42,信号确认失败\n310,ERROR,QX42,信号确认失败\n270,WARN,REV,采集时标待查\n500,INFO,S9,结束 <img src=x onerror=alert(9)>'
    upload('#logfile', fixture.encode(), 'synthetic.csv')
    check(wait(lambda: js('document.querySelector("#log").value') == fixture), 'CSV load')
    screenshot('form')
    click('#submit')
    check(wait(lambda: not count('#create[open]')), 'create failed: ' + text('#entryError'))
    fit('triage desktop')
    screenshot('triage')
    summary = text('#pane')
    check('L1-2' in summary and 'QX42' in summary and ('第4行' in ''.join(summary.split())), 'first alarm and line')
    check('重复' in summary and '倒序' in summary, 'quality indicators')
    check(count('.unit') == 1 and '演练' not in text('#queue'), 'queue content')
    act('tab1')
    check(count('.event') == 5 and '<img' in text('#pane') and (count('img') == 0), 'text escaping and event retention')
    print('PASS 04 · file import / exact L1-2 physical line 4 / duplicate + reversed timestamp / 5 records / markup as text')
    for key in ('tab0', 'tab1', 'tab2'):
        act(key)
        viewport(360)
        fit(key)
        if key == 'tab0':
            screenshot('triage-360')
        for width in (390, 768, 1024, 1300):
            viewport(width)
            fit(key)
    fill('#who', 'REVIEW-DEMO')
    fill('#basis', '复核依据样例，缺少独立旁证。')
    act('tab0')
    check(count('#review') and js('document.querySelector("#who").value') == 'REVIEW-DEMO', 'draft lost on tab switch')
    act('json')
    check(not count('#confirm[open]') and count('#review'), 'draft not protected at export')
    click('#review button')
    check(not count('.record') and text('#reviewError'), 'missing evidence rejection')
    fill('#eventRef', 'L1-2')
    check(js('document.querySelector("[name=cite][value=L1]").checked') == 'true', 'reference did not select its source')
    click('[name=cite][value=L1]')
    click('[name=cite][value=N1]')
    click('#review button')
    check(not count('.record') and 'L1' in text('#reviewError'), 'unrelated citation accepted')
    click('[name=cite][value=N1]')
    click('[name=cite][value=L1]')
    click('#review button')
    check(count('.record') == 1 and 'REVIEW-DEMO' in text('.record') and ('L1-2' in text('.record')), 'event reference visible')
    print('PASS 05 · 3 tabs at 360, 390, 768, 1024, 1300 px / draft retained / missing and unrelated citations rejected / event stored')
    n = len(downloads)
    act('json')
    click('#confirm [data-close=confirm]')
    wait(timeout=0.12)
    check(len(downloads) == n, 'cancelled plaintext download')
    _, single = download('[data-act=json]')
    d = json.loads(single)
    check(d['schema'] == 'hcognix.workspace/2.4' and len(d['cases']) == 1, 'backup shape')
    original = d['cases'][0]
    check(original['input']['authorized'] is True and original['history'][0]['eventRef'] == 'L1-2', 'restorable event citation')
    _, full = download('[data-act=report]')
    check(all((t in full.decode() for t in ['QX42', 'REVIEW-DEMO', '复核依据样例', 'L1-2', '&lt;img'])), 'full report content')
    check(b'<script' not in full.lower() and b'<img' not in full.lower(), 'active content in report')
    _, brief = download('[data-act=brief]')
    for field in ('QX42', 'HC-0001', 'TEST-403', '复核依据样例', 'REVIEW-DEMO', '信号确认失败', '工步异常核查', '合成用于联调', '<img'):
        check(field not in brief.decode(), 'brief leaked ' + field)
    print('PASS 06 · cancel export / actual JSON, static HTML, minimized summary downloads / field omission')

    def restore(blob):
        upload('#load', blob, 'qa-backup.json')
        check(wait(lambda: count('#confirm[open]')), 'restore confirmation')
        click('#yes')

    def empty():
        click('#empty')
        click('#yes')
        check(js('Array.from(document.querySelectorAll("#entry input[type=file],#entry textarea,#entry input[type=text],#asset,#title,#query")).every(x=>!x.value)') == 'true', 'form contents still present')
        check(not count('.unit') and 'QX42' not in text() and ('REVIEW-DEMO' not in text()), 'uncleared display')
    empty()
    restore(single)
    check('QX42' in text('#pane') and 'TEST-403' in text('#case'), 'restore single')
    act('tab2')
    check(count('.record') == 1 and 'REVIEW-DEMO' in text('.record') and ('L1-2' in text('.record')), 'restore event and reviewer')
    d['cases'][0]['history'][0]['eventRef'] = 'L1-999'
    upload('#load', json.dumps(d).encode(), 'invalid.json')
    check(wait(lambda: '引用事件不存在' in text('#toast')), 'bad citation not diagnosed')
    check(not count('#confirm[open]') and count('.record') == 1 and ('L1-2' in text('.record')), 'modified citation restore not rejected')
    print('PASS 07 · clear queue and hidden form / restore from downloaded JSON / invalid restored citation blocked')
    act('extend')
    if not js('document.querySelector("#authorized").checked') == 'true':
        click('#authorized')
    click('#submit')
    check(wait(lambda: not count('#create[open]')) and count('.unit') == 2, 'related case')
    act('tab2')
    check(count('.record') == 0, 'inherited reviewer')
    fill('#who', 'REVIEW-DEMO')
    fill('#basis', '安全门故障，需要安全复核。')
    click('[name=cite][value=L1]')
    click('#review button')
    check(count('.record') == 0 and text('#reviewError'), 'unsafe routine note')
    fill('#decision', '转交安全负责人')
    click('#review button')
    check(not count('#review') and '锁定' in text('#pane') and (not count('[data-act=extend]')), 'manual lock')
    act('tab0')
    check('候选解释' not in text('#pane') and '安全' in text('#pane'), 'manual lock hides analysis')
    print('PASS 08 · independent supplement / risky note refused / manual handoff locks ordinary analysis')
    click('#new')
    fill('#title', '历史风险样例')
    fill('#asset', 'TEST-GUARD')
    fill('#log', '急停无效')
    click('#authorized')
    click('#submit')
    check(wait(lambda: not count('#create[open]')) and '安全升级' in text('#case'), 'automatic stop')
    act('tab2')
    check(count('#decision option') == 1 and '转交安全负责人' in text('#decision'), 'safety handoff only')
    _, multi = download('#backup')
    empty()
    restore(multi)
    check(count('.unit') == 3 and '安全升级' in text('#case'), 'multi backup')
    click('#new')
    fill('#title', '手动标记材料')
    fill('#asset', 'SYN-DECLARE')
    fill('#notes', '仅测试流程，未作判断。')
    click('#training')
    click('#authorized')
    click('#submit')
    check(count('#create[open]') and count('.unit') == 3 and ('演练' in text('#entryError')), 'mixed manually flagged demo and trial queue')
    click('#create [data-close=create]')
    empty()
    click('#new')
    fill('#title', '流程标记测试')
    fill('#asset', 'SYN-FLAGS')
    fill('#log', '等待下一工步')
    click('#training')
    click('#riskFlag')
    click('#authorized')
    click('#submit')
    check(wait(lambda: not count('#create[open]')) and '安全升级' in text('#case') and ('演练' in text('#case')), 'manual flags')
    act('tab2')
    check(count('#decision option') == 1 and '转交安全负责人' in text('#decision') and count('[name=cite][value=N1]'), 'manual risk flag route')
    _, flagged = download('[data-act=json]')
    tagged = json.loads(flagged)['cases'][0]
    check(tagged['input']['riskFlag'] and tagged['input']['training'], 'flags not saved')
    empty()
    restore(flagged)
    check('安全升级' in text('#case') and '演练' in text('#case'), 'manual flags not restored')
    empty()
    restore(demo)
    check(count('.unit') == 5 and '演练' in text('#case') and (not count('[data-act=gateway]')), 'preserved example provenance')
    print('PASS 09 · automatic safety stop / manual risk + training flags / queue isolation / three-case restore / five-demo restore / source retained')
    if opt.fixtures:
        empty()
        multimodal(opt.fixtures.resolve())
    else:
        print('SKIP 10 · optional motion and WAV fixtures not provided')
    empty()
    legacy = {'schema': 'hcognix.workspace/2.3', 'cases': [{'id': 'HC-0032', 'input': {'title': '历史演练', 'asset': 'OLD-TEST', 'log': '通信超时'}, 'history': [], 'example': True}]}
    restore(json.dumps(legacy).encode())
    check('演练' in text('#case') and 'OLD-TEST' in text('#case'), 'older demo did not remain marked')
    empty()
    viewport(360)
    for name, export, wanted in [('summary', brief, '试用流程摘要'), ('full', full, 'QX42')]:
        path = Path(folder.name) / (name + '.html')
        path.write_bytes(export)
        webkit_web_view_load_uri(v, path.as_uri().encode())
        check(wait(lambda: not webkit_web_view_is_loading(v) and wanted in text()), 'static report: ' + name)
        fit(name)
        check(count('script') == 0 and count('img') == 0, 'unexpected active output')
        screenshot(name + '-360')
    print('PASS 11 · v2.3 demo restoration / brief and full exports reopened, 360 px')
    check(not failures and (not remote), 'download or network issue')
    print('PASS 12 · observed resource schemes', resources, '/ HTTP(S) resource starts', len(remote), '/ completed downloads', len(downloads))
    print('PASS · offline UI only. No customer, controller, credentials, model or paid services used.')
if __name__ == '__main__':
    try:
        run()
    except Exception:
        print('Visible on failure:', text()[:1300])
        screenshot('failure')
        raise
    finally:
        folder.cleanup()
