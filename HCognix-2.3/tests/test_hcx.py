import unittest,tempfile,copy,json,pathlib
from decimal import Decimal as D
import hcx
BASE=json.loads((hcx.ROOT/'examples/synthetic.json').read_text())
def response(refs=['E1']):
    return {'status':'completed','model':hcx.MODEL,'id':'mock','output':[{'type':'message','content':[{'type':'output_text','text':json.dumps({'route':'S04','decision':'hypothesis','refs':refs,'reply':'模拟候选，待补证'})}]}],'usage':{'input_tokens':100,'output_tokens':50}}
class Test(unittest.TestCase):
    def setUp(self): self.tmp=tempfile.TemporaryDirectory(); self.db=pathlib.Path(self.tmp.name)/'a.db'
    def tearDown(self): self.tmp.cleanup()
    def call(self,case=BASE,sender=lambda b,k:response(),**kw):
        opts=dict(live=True,approved=True,key='mock',db_path=self.db,sender=sender); opts.update(kw); return hcx.run(case,**opts)
    def test_offline(self): self.assertFalse(hcx.run(BASE)['model_called'])
    def test_model(self):
        def send(b,k):
            self.assertEqual(b['model'],'gpt-6.3-astra'); self.assertNotIn('tools',b); self.assertFalse(b['store']); return response()
        self.assertTrue(self.call(sender=send)['model_called'])
    def test_unapproved(self):
        with self.assertRaises(hcx.Block): self.call(approved=False)
    def test_no_key(self):
        with self.assertRaises(hcx.Block): self.call(key=None)
    def test_private(self):
        with self.assertRaises(hcx.Block): self.call(dict(BASE,source_type='field'))
    def test_secret(self):
        with self.assertRaises(hcx.Block): self.call(dict(BASE,task='api_key: sk-test123456789'))
    def test_stop(self): self.assertFalse(self.call(dict(BASE,task='HCX 停止'))['model_called'])
    def test_hazard(self): self.assertEqual(self.call(dict(BASE,task='设备冒烟'))['result']['route'],'S05')
    def test_budget(self):
        with self.assertRaises(hcx.Block): self.call(budget=D('.001'))
    def test_budget_persistent(self):
        cap=hcx.estimate(hcx.payload(hcx.validate(BASE)[0],2000))+D('.000001'); self.call(budget=cap)
        with self.assertRaises(hcx.Block): self.call(budget=cap)
    def test_unknown_ref(self):
        with self.assertRaises(hcx.Block): self.call(sender=lambda b,k:response(['E99']))
    def test_wrong_model(self):
        with self.assertRaises(hcx.Block): self.call(sender=lambda b,k:dict(response(),model='other'))
    def test_incomplete(self):
        with self.assertRaises(hcx.Block): self.call(sender=lambda b,k:dict(response(),status='incomplete'))
    def test_duplicate(self):
        with self.assertRaises(hcx.Block): self.call(dict(BASE,evidence=BASE['evidence']*2))
    def test_no_retry(self):
        calls=[]
        def fail(b,k): calls.append(1); raise hcx.Block('network')
        with self.assertRaises(hcx.Block): self.call(sender=fail)
        self.assertEqual(len(calls),1)
    def test_ten_skills(self): self.assertEqual(len(hcx.SKILLS),10)
if __name__=='__main__': unittest.main()
