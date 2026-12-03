#!/usr/bin/env python3
"""Build compact data for Bible Night Sky.
Inputs: kjv.json (scrollmapper/bible_databases, KJV 1769, public domain)
        cross_references.txt (OpenBible.info, CC-BY, derived from Treasury of Scripture Knowledge)
Outputs: ../data/bible.json, ../data/books.json, ../data/links.bin, ../data/manifest.json
books.json is the book list alone (names and verses per chapter), so the sky can draw before the verse text arrives.
"""
import json, struct, collections, hashlib, os
MIN_VOTES = 10
OUT = os.path.join(os.path.dirname(__file__), '..', 'data')
NAMES = {'I Samuel':'1 Samuel','II Samuel':'2 Samuel','I Kings':'1 Kings','II Kings':'2 Kings',
 'I Chronicles':'1 Chronicles','II Chronicles':'2 Chronicles','I Corinthians':'1 Corinthians',
 'II Corinthians':'2 Corinthians','I Thessalonians':'1 Thessalonians','II Thessalonians':'2 Thessalonians',
 'I Timothy':'1 Timothy','II Timothy':'2 Timothy','I Peter':'1 Peter','II Peter':'2 Peter',
 'I John':'1 John','II John':'2 John','III John':'3 John','Revelation of John':'Revelation'}
OB = 'Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts Rom 1Cor 2Cor Gal Eph Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev'.split()
src = json.load(open(os.path.join(os.path.dirname(__file__), 'raw', 'kjv.json')))
assert len(src['books']) == 66
books, text, index = [], [], {}
for bi, b in enumerate(src['books']):
    chs = []
    for c in b['chapters']:
        chs.append(len(c['verses']))
        for v in c['verses']:
            index[(OB[bi], c['chapter'], v['verse'])] = len(text)
            text.append(' '.join(v['text'].split()))
    books.append({'name': NAMES.get(b['name'], b['name']), 'chapters': chs})
best, total_rows, unresolved = {}, 0, 0
def ref(s):
    s = s.split('-')[0]; bk, c, v = s.split('.'); return index.get((bk, int(c), int(v)))
for line in open(os.path.join(os.path.dirname(__file__), 'raw', 'cross_references.txt')):
    if line.startswith('From'): continue
    f, t, votes = line.rstrip('\n').split('\t'); total_rows += 1
    a, b = ref(f), ref(t)
    if a is None or b is None: unresolved += 1; continue
    votes = int(votes)
    if votes < MIN_VOTES or a == b: continue
    k = (min(a, b), max(a, b))
    if votes > best.get(k, -1): best[k] = votes
links = sorted(best.items(), key=lambda kv: -kv[1])
buf = bytearray()
for (a, b), v in links: buf += struct.pack('<HHH', a, b, min(v, 65535))
os.makedirs(OUT, exist_ok=True)
open(os.path.join(OUT, 'links.bin'), 'wb').write(buf)
bj = json.dumps({'books': books, 'text': text}, ensure_ascii=False, separators=(',', ':')).encode()
open(os.path.join(OUT, 'bible.json'), 'wb').write(bj)
bk = json.dumps({'books': books}, ensure_ascii=False, separators=(',', ':')).encode()
open(os.path.join(OUT, 'books.json'), 'wb').write(bk)
man = {'verses': len(text), 'books': len(books), 'links': len(links), 'minVotes': MIN_VOTES,
 'xrefRowsInSource': total_rows, 'xrefRowsUnresolved': unresolved,
 'linkFormat': 'little-endian uint16 triples (verseA, verseB, votes), undirected, deduped, sorted by votes desc',
 'sha256': {'bible.json': hashlib.sha256(bj).hexdigest(), 'books.json': hashlib.sha256(bk).hexdigest(), 'links.bin': hashlib.sha256(buf).hexdigest()},
 'sources': {'text': {'name': 'King James Bible (1769)', 'from': 'github.com/scrollmapper/bible_databases (formats/json/KJV.json)', 'license': 'Public domain'},
   'crossrefs': {'name': 'OpenBible.info Cross References', 'from': 'https://a.openbible.info/data/cross-references.zip', 'derivedFrom': 'Treasury of Scripture Knowledge', 'license': 'CC BY (Creative Commons Attribution)'}}}
json.dump(man, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)
print(json.dumps({k: man[k] for k in ['verses', 'books', 'links', 'xrefRowsInSource', 'xrefRowsUnresolved']}))
