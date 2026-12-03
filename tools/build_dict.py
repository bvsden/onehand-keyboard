# 生成 dict.txt：jieba 0.42.1 词频 (MIT) + pypinyin 0.55.0 读音 (MIT)
import re, sys, collections
import jieba, os
from pypinyin import lazy_pinyin, pinyin, Style
src = os.path.join(os.path.dirname(jieba.__file__), 'dict.txt')
han = re.compile('^[一-鿿]+$')
words = []
chars = {}
for line in open(src, encoding='utf8'):
    w, f, *rest = line.split()
    f = int(f)
    if not han.match(w): continue
    if len(w) == 1: chars[w] = f
    elif len(w) <= 5 and not (rest and rest[0] in ('nr', 'nrt', 'ns') and f < 300): words.append((f, w))
words.sort(reverse=True)
words = words[:75000]
extra = {}
for line in open('extra.txt', encoding='utf8'):
    p = line.split()
    if p: extra[p[0]] = int(p[1]) if len(p) > 1 else 3000
table = collections.defaultdict(dict)
def add(key, w, f):
    if not all(re.fullmatch('[a-z]+', s) for s in key): return
    k = "'".join(key); table[k][w] = max(table[k].get(w, 0), f)
for f, w in words: add(lazy_pinyin(w), w, f)
for w, f in extra.items():
    if len(w) > 1: add(lazy_pinyin(w), w, f)
for hi in range(0xB0, 0xF8):
    for lo in range(0xA1, 0xFF):
        try: c = bytes([hi, lo]).decode('gb2312')
        except Exception: continue
        f = max(chars.get(c, 1), extra.get(c, 0))
        ps = []
        for p in pinyin(c, style=Style.NORMAL, heteronym=True, v_to_u=False)[0]:
            if p not in ps: ps.append(p)
        main = lazy_pinyin(c)[0]
        for p in ps: add([p.replace('ü', 'v')], c, f if p == main else max(1, f // 12))
n = 0
with open('dict.txt', 'w', encoding='utf8', newline='\n') as o:
    for k in sorted(table):
        it = sorted(table[k].items(), key=lambda x: -x[1]); n += len(it)
        o.write(k + '\t' + ' '.join(f'{w} {f}' for w, f in it) + '\n')
print(len(table), 'keys', n, 'words', os.path.getsize('dict.txt'), 'bytes')
