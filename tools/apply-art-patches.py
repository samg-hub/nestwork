#!/usr/bin/env python3
"""Apply art-wave patch files to web/gl/atlas.js.

Each patch file holds complete replacement functions preceded by a marker
line:  // === functionName ===
Existing functions are replaced by brace matching; new helper functions
are inserted before buildAtlas. Fails loudly on duplicates/missing.
"""
import pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
ATLAS = ROOT / 'web/gl/atlas.js'
PATCH_DIR = ROOT / 'work/art-wave/patches'

def split_patch(text):
    parts = re.split(r'^// === (\w+) ===\s*$', text, flags=re.M)
    # parts: [pre, name, body, name, body...]
    out = {}
    for i in range(1, len(parts), 2):
        name, body = parts[i], parts[i + 1].strip('\n')
        if name in out:
            raise SystemExit(f'duplicate function in patches: {name}')
        if not re.search(rf'\bfunction {name}\s*\(', body):
            raise SystemExit(f'patch block {name} has no function {name}()')
        out[name] = body.rstrip() + '\n'
    return out

def find_function(src, name):
    m = re.search(rf'^function {name}\s*\(', src, flags=re.M)
    if not m:
        return None
    i = src.index('{', m.start())
    depth, j, instr = 0, i, None
    while j < len(src):
        ch = src[j]
        if instr:
            if ch == '\\':
                j += 1
            elif ch == instr:
                instr = None
        elif ch in '\'"`':
            instr = ch
        elif ch == '/' and j + 1 < len(src) and src[j + 1] == '/':
            j = src.index('\n', j)
        elif ch == '/' and j + 1 < len(src) and src[j + 1] == '*':
            j = src.index('*/', j) + 1
        elif ch == '{':
            depth += 1
        elif ch == '}':
            depth -= 1
            if depth == 0:
                return m.start(), j + 1
        j += 1
    raise SystemExit(f'unbalanced braces in {name}')

def main():
    patches = {}
    for f in sorted(PATCH_DIR.glob('*.js')):
        for name, body in split_patch(f.read_text()).items():
            if name in patches:
                raise SystemExit(f'{name} patched by two groups')
            patches[name] = body
        print(f'{f.name}: ok')
    src = ATLAS.read_text()
    replaced, inserted = [], []
    for name, body in patches.items():
        span = find_function(src, name)
        if span:
            src = src[:span[0]] + body.rstrip('\n') + src[span[1]:]
            replaced.append(name)
        else:
            anchor = src.index('export function buildAtlas()')
            src = src[:anchor] + body + '\n' + src[anchor:]
            inserted.append(name)
    ATLAS.write_text(src)
    print(f'replaced {len(replaced)}: {", ".join(sorted(replaced))}')
    print(f'inserted helpers {len(inserted)}: {", ".join(sorted(inserted))}')

if __name__ == '__main__':
    main()
