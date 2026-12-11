"""Bereitet die Impulsfragen fürs öffentliche Repository vor:
ersetzt den Namen der Tochter durch den Platzhalter {kind}.
Aufruf: python3 tools/fragen-vorbereiten.py QUELLE.json data/impulsfragen.json NAME"""
import json, re, sys
src, dst, name = sys.argv[1], sys.argv[2], sys.argv[3]
d = json.load(open(src, encoding='utf-8'))
for f in d['fragen']:
    f['text'] = re.sub(r'\b' + re.escape(name) + r'(?=s?\b)', '{kind}', f['text'])
json.dump(d, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(sum('{kind}' in f['text'] for f in d['fragen']), 'Fragen mit {kind}')
