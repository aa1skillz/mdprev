#!/usr/bin/env python3
"""Sinh favicon từ outline đã lưu. Truyền thư mục SVG của thiết kế để nhập outline mới."""
import argparse
import json
from pathlib import Path
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[1]
COMPONENTS = ROOT / 'src/components'
SVG_NS = {'svg': 'http://www.w3.org/2000/svg'}


def import_outline(source, target):
    svg = ElementTree.parse(source).getroot()
    group = svg.find('svg:g', SVG_NS)
    outline = {
        'viewBox': svg.attrib['viewBox'],
        'paths': [path.attrib for path in group.findall('svg:path', SVG_NS)],
    }
    if 'transform' in group.attrib:
        outline['transform'] = group.attrib['transform']
    target.write_text(json.dumps(outline, indent=2) + '\n', encoding='utf-8')


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('source', type=Path, nargs='?', help='Thư mục chứa mark.svg và wordmark.svg')
args = parser.parse_args()
if args.source:
    for name in ('mark', 'wordmark'):
        import_outline(args.source / f'{name}.svg', COMPONENTS / f'brand-{name}.json')

mark = json.loads((COMPONENTS / 'brand-mark.json').read_text(encoding='utf-8'))
paths = ''.join(f'<path d="{path["d"]}" transform="{path["transform"]}"/>' for path in mark['paths'])
favicon = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="{mark['viewBox']}" role="img" aria-labelledby="title">
  <title id="title">mdprev</title>
  <style>
    .disc {{ fill: #5e3f7c }} .letter {{ fill: #fcfcfc }}
    @media (prefers-color-scheme: dark) {{ .disc {{ fill: #c4aae4 }} .letter {{ fill: #181613 }} }}
  </style>
  <circle class="disc" cx="16" cy="16" r="16"/>
  <g class="letter" fill-rule="evenodd" transform="translate(1.92 1.92) scale(.88)">{paths}</g>
</svg>
'''
(ROOT / 'public/favicon.svg').write_text(favicon, encoding='utf-8')
