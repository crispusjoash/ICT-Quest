"""Apply the length-preserving pink->ICT Learning colour remap to every course SWF.

Reads app/courses (originals, never modified). If app/courses-branded already holds a JPEG-patched copy
(see patch-brand.py) that copy is the input for that file. Writes changed files to app/courses-branded.
Each output is structurally verified against its input; a failing file is NOT written (original is kept).
Usage: python brand-all.py [--only REL_PATH ...]
"""
import hashlib
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import swfcolor

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SRC = os.path.join(ROOT, 'app', 'courses')
OUT = os.path.join(ROOT, 'app', 'courses-branded')


def main(only):
    report = {'changed': 0, 'unchanged': 0, 'failed': [], 'edits': 0}
    for dp, _, fs in os.walk(SRC):
        for f in fs:
            if not f.lower().endswith('.swf'):
                continue
            src = os.path.join(dp, f)
            rel = os.path.relpath(src, SRC)
            if only and rel.replace('\\', '/') not in only:
                continue
            dst = os.path.join(OUT, rel)
            inp = dst if os.path.exists(dst) else src
            raw = open(inp, 'rb').read()
            try:
                out, n = swfcolor.transform(raw)
                bad = swfcolor.verify(raw, out)
            except Exception as e:  # any surprise => keep the original untouched
                bad, n, out = 'exception: %s' % e, 0, None
            if bad:
                report['failed'].append([rel, bad])
                continue
            if n == 0:
                report['unchanged'] += 1
                continue
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            open(dst, 'wb').write(out)
            report['changed'] += 1
            report['edits'] += n
    print(json.dumps(report, indent=1))
    return 1 if report['failed'] else 0


if __name__ == '__main__':
    args = sys.argv[1:]
    only = set(args[1:]) if args[:1] == ['--only'] else None
    sys.exit(main(only))
