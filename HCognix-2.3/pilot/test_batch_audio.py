"""Offline regression checks, no external services."""
from array import array
import json
import math
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import wave

if __package__:
    from . import batch_audio as a
else:
    import batch_audio as a

ROOT = Path(__file__).resolve().parent
PACK = ROOT/'audio100'
KEY = PACK/'synthetic_key.jsonl'

def signal(duration=3, hz=250):
    return array('h',(int(500*math.sin(2*math.pi*i*hz/a.SR)) for i in range(a.SR*duration)))

def save(path, pcm, rate=a.SR):
    data = array('h',pcm)
    if sys.byteorder!='little':
        data.byteswap()
    with wave.open(str(path),'wb') as f:
        f.setparams((1,2,rate,0,'NONE',''))
        f.writeframes(data.tobytes())

def write(path, rows):
    path.write_bytes(''.join(map(a.line,rows)).encode())

class Batch(unittest.TestCase):
    def setUp(self):
        ctx = tempfile.TemporaryDirectory(dir=ROOT)
        self.addCleanup(ctx.cleanup)
        self.root = Path(ctx.name)
        self.out = self.root/'run'
        self.report = self.root/'report'
        self.manifest = self.root/'list.jsonl'

    def local(self, n=1):
        for i in range(n):
            save(self.root/f'private-{i}.wav',signal(hz=250+i*50))
        a.prepare(self.root,self.manifest)
        return list(a.records(self.manifest.read_bytes()).values())

    def no_partials(self):
        self.assertFalse(self.out.exists())
        self.assertFalse(self.report.exists())
        self.assertFalse(list(self.root.glob('.hc-audio-*')))

    def test_smoke_and_card_contract(self):
        def without_answers(path,limit):
            self.assertTrue(path.name=='manifest.jsonl' or path.suffix=='.wav')
            return reader(path,limit)
        reader = a.limited
        with patch.object(a,'limited',without_answers):
            summary = a.predict(PACK/'manifest.jsonl',self.out)
        self.assertEqual(summary['quality'],{'pass':10,'reject':2})
        truth = a.records(KEY.read_bytes())
        report = a.score(self.out,KEY,self.report)
        self.assertEqual((report['n'],report['matches'],report['rejected']),(12,12,2))
        self.assertEqual(report,json.loads((self.report/'score.json').read_bytes()))
        for k,t in truth.items():
            g = json.loads((self.out/'cards'/f'{k}.json').read_bytes())
            self.assertEqual(set(g),set('schema source id durationSec quality observation observationZh events issues sha256'.split()))
            self.assertEqual((g['id'],g['schema'],g['source']),(k,'hcognix.audio/1','synthetic'))
            self.assertEqual(g['quality']=='pass',t['quality']=='pass')
            markers = t['event_times_s'] or ([t['change_start_s']] if t['change_start_s'] is not None else [])
            self.assertEqual(len(g['events']),len(markers))
            for event,expected in zip(g['events'],markers):
                self.assertTrue(0<=event['start']<event['end']<=g['durationSec'])
                self.assertAlmostEqual(event['start'],expected,delta=.15)

    def test_quality_gate(self):
        for pcm,obs in [([0]*48000,'silence'),([2500]*48000,'silence'),([32767,-32768]*24000,'clipped')]:
            result = a.observe(pcm)
            self.assertEqual((result['quality'],result['observation'],result['events']),('reject',obs,[]))
            self.assertTrue(result['issues'])

    def test_two_peaks_uncertain(self):
        pcm = signal()
        for i in (a.SR,2*a.SR):
            pcm[i:i+200] = array('h',[9000,-9000]*100)
        result = a.observe(pcm)
        self.assertEqual(result['observation'],'unknown')
        self.assertTrue(result['issues'])

    def test_frequency_change(self):
        changed = signal(2,350)+signal(2,1300)
        result = a.observe(changed)
        self.assertEqual(result['observation'],'tonal_change')
        self.assertAlmostEqual(result['events'][0]['start'],2,delta=.15)

    def test_local_cli_and_scoring_guard(self):
        row = self.local()[0]
        proc = subprocess.run([sys.executable,'-B',str(ROOT/'batch_audio.py'),'predict',
                               str(self.manifest),str(self.out)],capture_output=True,check=True)
        self.assertEqual(json.loads(proc.stdout)['n'],1)
        content = (self.out/'predictions.jsonl').read_bytes()
        self.assertNotIn(b'private',content)
        self.assertEqual(json.loads(content)['source'],'local_unverified')
        fake = self.root/'key'
        write(fake,[dict(id=row['id'],truth_scope='generator_only',quality='pass',observation='steady')])
        with self.assertRaises(ValueError):
            a.score(self.out,fake,self.report)
        self.assertFalse(self.report.exists())

    def test_bad_second_input_discards_first(self):
        rows = self.local(2)
        rows[1]['sha256'] = '0'*64
        write(self.manifest,rows)
        with self.assertRaises(ValueError):
            a.predict(self.manifest,self.out)
        self.no_partials()

    def test_manifest_validation(self):
        row = self.local()[0]
        for change in [dict(observation='clipped'),dict(id='../x'),dict(duration_s=11),
                       dict(file='../outside.wav'),dict(file=str(self.root/row['file'])),
                       dict(source='verified'),dict(sample_rate_hz=8000)]:
            with self.subTest(change=change),self.assertRaises(ValueError):
                write(self.manifest,[{**row,**change}])
                a.predict(self.manifest,self.out)
            self.no_partials()
        for k in (row['id'],row['id'].lower(),'different'):
            write(self.manifest,[row,{**row,'id':k}])
            with self.assertRaises(ValueError):
                a.predict(self.manifest,self.out)
            self.no_partials()

    def test_audio_validation_and_prepare_rollback(self):
        path = self.root/'x.wav'
        for seconds,rate in [(2,16000),(12,16000),(3,8000),(3,16000)]:
            save(path,signal(seconds),rate)
            if (seconds,rate)==(3,16000):
                path.write_bytes(path.read_bytes()[:-40])
            with self.assertRaises(ValueError):
                a.prepare(self.root,self.manifest)
            self.assertFalse(self.manifest.exists())

    def test_existing_destination(self):
        self.local()
        with self.assertRaises(FileExistsError):
            a.prepare(self.root,self.manifest)
        self.out.mkdir()
        sentinel = self.out/'keep'
        sentinel.write_bytes(b'data')
        with self.assertRaises(ValueError):
            a.predict(self.manifest,self.out)
        self.assertEqual(sentinel.read_bytes(),b'data')

    def test_changed_result_or_mismatched_key(self):
        a.predict(PACK/'manifest.jsonl',self.out)
        key = self.root/'key'
        write(key,list(a.records(KEY.read_bytes()).values())[1:])
        with self.assertRaises(ValueError):
            a.score(self.out,key,self.report)
        for f in [self.out/'predictions.jsonl',next((self.out/'cards').glob('*.json'))]:
            old = f.read_bytes()
            f.write_bytes(old+b' ')
            with self.assertRaises(ValueError):
                a.score(self.out,KEY,self.report)
            self.assertFalse(self.report.exists())
            f.write_bytes(old)

if __name__=='__main__':
    unittest.main()
