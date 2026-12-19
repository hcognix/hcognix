import re,json,pathlib
p=pathlib.Path(__file__).parent
s=(p/'legacy/HCognix-2.1-Beta.html').read_text()
config=json.loads(re.search(r'const config=("(?:\\.|[^"\\])*")',s).group(1))
(p/'legacy_rules.md').write_text(config)
