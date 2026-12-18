import unittest, tempfile, pathlib, json, copy, os
from unittest.mock import patch, Mock
from decimal import Decimal as D
import hcx
from test_hcx import BASE, response

def router_response():
    return {'id':'mock-router','model':hcx.ROUTER_MODEL,'provider':'OpenAI','choices':[{'finish_reason':'stop','message':{'content':json.dumps({'route':'S04','decision':'hypothesis','refs':['E1'],'reply':'模拟候选，待补证'})}}],'usage':{'prompt_tokens':100,'completion_tokens':50,'cost':.0028}}

class RouterTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.db=pathlib.Path(self.tmp.name)/'db.sqlite'
    def tearDown(self): self.tmp.cleanup()
    def call(self, **kw):
        opts=dict(channel='openrouter',live=True,approved=True,key='mock',db_path=self.db,sender=lambda b,k:router_response()); opts.update(kw); return hcx.run(BASE,**opts)
    def test_router_request(self):
        def send(b,k):
            self.assertEqual(b['model'],hcx.ROUTER_MODEL); self.assertEqual(b['provider']['only'],['OpenAI']); self.assertFalse(b['provider']['allow_fallbacks']); self.assertTrue(b['provider']['zdr']); self.assertEqual(b['provider']['data_collection'],'deny'); self.assertTrue(b['provider']['require_parameters']); self.assertNotIn('tools',b); self.assertTrue(b['response_format']['json_schema']['strict']); return router_response()
        r=self.call(sender=send); self.assertEqual(r['reported_cost_usd'],.0028); self.assertEqual(r['channel'],'openrouter')
    def test_offline(self): self.assertEqual(hcx.run(BASE,channel='openrouter')['model_target'],hcx.ROUTER_MODEL)
    def test_unknown_channel(self):
        with self.assertRaises(hcx.Block): self.call(channel='custom')
    def test_wrong_provider(self):
        with self.assertRaises(hcx.Block): self.call(sender=lambda b,k:dict(router_response(),provider='Amazon Bedrock'))
    def test_wrong_model(self):
        with self.assertRaises(hcx.Block): self.call(sender=lambda b,k:dict(router_response(),model='openai/gpt-6.2'))
    def test_missing_provider(self):
        r=router_response(); del r['provider']
        with self.assertRaises(hcx.Block): self.call(sender=lambda b,k:r)
    def test_versioned_model(self): self.assertTrue(self.call(sender=lambda b,k:dict(router_response(),model=hcx.ROUTER_MODEL+'-20261211'))['model_called'])
    def test_truncated(self):
        r=router_response(); r['choices'][0]['finish_reason']='length'
        with self.assertRaises(hcx.Block): self.call(sender=lambda b,k:r)
    def test_tool_call(self):
        r=router_response(); r['choices'][0]['message']['tool_calls']=[{'id':'mock'}]
        with self.assertRaises(hcx.Block): self.call(sender=lambda b,k:r)
    def test_bad_ref(self):
        r=router_response(); r['choices'][0]['message']['content']=json.dumps({'route':'S04','decision':'hypothesis','refs':['E999'],'reply':'unknown'})
        with self.assertRaises(hcx.Block): self.call(sender=lambda b,k:r)
    def test_unapproved(self):
        with self.assertRaises(hcx.Block): self.call(approved=False)
    def test_no_retry(self):
        calls=[]
        def send(b,k): calls.append(1); raise hcx.Block('network')
        with self.assertRaises(hcx.Block): self.call(sender=send)
        self.assertEqual(calls,[1])
    def test_shared_budget(self):
        cap=hcx.estimate(hcx.payload(hcx.validate(BASE)[0],2000,'openrouter'))+D('.000001'); self.call(budget=cap)
        with self.assertRaises(hcx.Block): self.call(channel='openai',budget=cap,sender=lambda b,k:response())
    def test_env_key_selection(self):
        with patch.dict(os.environ,{'OPENROUTER_API_KEY':'router-test','OPENAI_API_KEY':'direct-test'},clear=True):
            self.assertEqual(hcx.load_key('openrouter'),'router-test'); self.assertEqual(hcx.load_key('openai'),'direct-test')
    def test_keychain_read(self):
        with patch('hcx.platform.system',return_value='Darwin'),patch('hcx.subprocess.run',return_value=Mock(returncode=0,stdout='mock-key\n')) as run:
            self.assertEqual(hcx.load_key('openrouter',True),'mock-key'); self.assertIn('openrouter-api-key',run.call_args.args[0])
    def test_transport_fixed_url(self):
        with patch('hcx.urllib.request.build_opener') as op:
            ctx=op.return_value.open.return_value.__enter__.return_value; ctx.read.return_value=json.dumps(router_response()).encode(); hcx.transport(hcx.payload('test',256,'openrouter'),'mock','openrouter'); req=op.return_value.open.call_args.args[0]; self.assertEqual(req.full_url,hcx.ROUTER_URL)
    def test_transport_wrong_model(self):
        with self.assertRaises(hcx.Block): hcx.transport({'model':'other'},'mock','openrouter')
    def test_no_redirect(self): self.assertIsNone(hcx.NoRedirect().redirect_request(None,None,None,None,None,None))
