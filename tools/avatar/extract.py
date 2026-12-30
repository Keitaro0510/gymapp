# zip から必要な OBJ だけを、専用のフォルダへ取り出す（名前は FJ番号.obj だけを許す）
import sys, zipfile, re, os
src, dst = sys.argv[1], sys.argv[2]
z = zipfile.ZipFile(src)
n = 0
for i in z.infolist():
    m = re.fullmatch(r'[^/]+/(FJ\d+M?)\.obj', i.filename)
    if not m: continue
    with z.open(i) as f, open(os.path.join(dst, m.group(1) + '.obj'), 'wb') as g:
        g.write(f.read())
    n += 1
print('extracted', n)
