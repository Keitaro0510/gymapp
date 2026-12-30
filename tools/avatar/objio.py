# OBJ を読む（頂点と三角形だけ）。信頼できないデータなので、数値としてだけ扱う
import numpy as np
def load_obj(path):
    vs, fs = [], []
    with open(path, 'r', encoding='ascii', errors='replace') as f:
        for line in f:
            if line.startswith('v '):
                p = line.split()
                vs.append((float(p[1]), float(p[2]), float(p[3])))
            elif line.startswith('f '):
                p = [int(t.split('/')[0]) for t in line.split()[1:]]
                for k in range(1, len(p) - 1):
                    fs.append((p[0] - 1, p[k] - 1, p[k + 1] - 1))
    return np.array(vs, float), np.array(fs, np.int64)
