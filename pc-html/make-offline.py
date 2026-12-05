#!/usr/bin/env python3
"""Build a single self-contained offline HTML (fonts inlined as base64) from web/index.html."""
import base64, os, re, sys
here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # repo root
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, 'pc-html', 'build', 'circuit-calculator-pc.html')
fdir = os.path.join(here, 'fonts')
css = open(os.path.join(fdir, 'fonts.css'), encoding='utf-8').read()
def inline(m):
    data = base64.b64encode(open(os.path.join(fdir, m.group(1)), 'rb').read()).decode()
    return f'url(data:font/woff2;base64,{data})'
css = re.sub(r'url\(([^)]+\.woff2)\)', inline, css)
src = open(os.path.join(here, 'web', 'index.html'), encoding='utf-8').read().splitlines()
body = '\n'.join(l for l in src if 'fonts.googleapis.com' not in l and 'fonts.gstatic.com' not in l)
html = ('<!doctype html><html lang="ko"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
        f'<style>{css}</style><style>:root{{box-sizing:border-box}}body{{margin:0;padding:0}}img{{max-width:100%}}[hidden]{{display:none!important}}</style>'
        f'</head><body>\n{body}\n</body></html>\n')
assert not re.search(r'https?://(?!www\.w3\.org)', html.replace('http://www.w3.org', '')), 'external URL left in page'
os.makedirs(os.path.dirname(out), exist_ok=True)
open(out, 'w', encoding='utf-8').write(html)
print(out, len(html))
