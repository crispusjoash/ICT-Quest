"""Bitmap pass for the course SWFs (only image tags are rewritten; everything else is copied byte-for-byte).

1. Fusion Universal logo bitmaps (matched by payload hash) are removed. Alpha-capable JPEG3 images become
   fully transparent at their original dimensions. The opaque 196x89 preloader image keeps its original white
   rectangle and shows a centred ICT Quest name in place of the removed logo.
2. Pink/magenta pixels in the remaining bitmaps are moved to the purple hue with their HSL saturation and
   lightness preserved. The original hue band + saturation/value gate still protects skin tones and photos.
   Lossless palettes are remapped in place; JPEG/ARGB are re-encoded at their original dimensions/alpha.

Reads courses-branded/<rel> when present (earlier pass output) else courses/<rel>. Writes courses-branded/<rel>.
Usage: python brand-images.py [--only REL ...]
"""
import hashlib
import io
import json
import os
import struct
import sys
import zlib
from collections import Counter

from PIL import Image, ImageChops, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import swfcolor

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SRC = os.path.join(ROOT, 'app', 'courses')
OUT = os.path.join(ROOT, 'app', 'courses-branded')

# md5[:10] of the image payload (bytes after the 2-byte character id) -> (width, height)
LOGO_HASHES = {
    '1d0c119e1d': (106, 47),   # white "fusion universal" header logo (IIE menu/main/help/glossary...)
    '220e058f6f': (106, 47),   # same logo in UNIT_1.x menus
    '125b41ec7f': (196, 89),   # pink logo on white (IIE/main.swf preloader)
}
H_LO, H_HI = 202, 248          # 285..350 degrees on Pillow's 0..255 hue scale
SAT_MIN, VAL_MIN = 0.12, 0.25


def jpeg_bytes(im):
    b = io.BytesIO()
    im.save(b, 'JPEG', quality=93, subsampling=0)
    return b.getvalue()


def open_jpeg(data):
    return Image.open(io.BytesIO(data)).convert('RGB')


def tag_bytes(code, payload):
    if len(payload) < 63:
        return struct.pack('<H', (code << 6) | len(payload)) + payload
    return struct.pack('<HI', (code << 6) | 0x3F, len(payload)) + payload


def retint(rgb):
    """Pillow RGB image -> RGB image with pink pixels moved to purple. Returns (img, changed)."""
    h, s, v = rgb.convert('HSV').split()
    mask = ImageChops.multiply(
        ImageChops.multiply(h.point(lambda x: 255 if H_LO <= x <= H_HI else 0),
                            s.point(lambda x: 255 if x >= SAT_MIN * 255 else 0)),
        v.point(lambda x: 255 if x >= VAL_MIN * 255 else 0))
    box = mask.getbbox()
    if box is None:
        return rgb, False

    src, msk = rgb.load(), mask.load()
    out = rgb.copy()
    dst = out.load()
    changed = False
    x0, y0, x1, y1 = box
    for y in range(y0, y1):
        for x in range(x0, x1):
            if msk[x, y]:
                c = src[x, y]
                n = swfcolor.remap_shape_color(*c)
                if n != c:
                    dst[x, y] = n
                    changed = True
    return out, changed


def neutral_border(im):
    """Most common colour on the image border (the local background behind an opaque logo)."""
    w, h = im.size
    px = im.load()
    samples = [px[x, 0] for x in range(w)] + [px[x, h - 1] for x in range(w)]
    samples += [px[0, y] for y in range(1, h - 1)] + [px[w - 1, y] for y in range(1, h - 1)]
    try:
        return Counter(samples).most_common(1)[0][0]
    except IndexError:
        return (255, 255, 255)


def splash_wordmark(w, h, bg):
    """Premium ICT Quest logo panel, within the original preloader bitmap's dimensions."""
    import logo_design
    return logo_design.logo(w, h)


def remove_logo(code, body, cid, w, h, stats):
    """Return an image-tag payload with the logo erased, or None if this tag cannot represent it."""
    if code == 35:  # JPEG + zlib alpha: transparent at the original size
        im = Image.new('RGB', (w, h), swfcolor.remap_shape_color(0xEE, 0x26, 0x90))
        j = jpeg_bytes(im)
        stats['logos'] += 1
        return cid + struct.pack('<I', len(j)) + j + zlib.compress(b'\x00' * (w * h), 9)
    if code == 21:  # opaque preloader JPEG: same white rectangle, now with the app name
        bg = neutral_border(open_jpeg(body))
        im = splash_wordmark(w, h, bg) if (w, h) == (196, 89) else Image.new('RGB', (w, h), bg)
        stats['logos'] += 1
        return cid + jpeg_bytes(im)
    if code == 36:  # premultiplied ARGB lossless: fully transparent, same dimensions/format
        stats['logos'] += 1
        return cid + body[:5] + zlib.compress(b'\x00' * (w * h * 4), 9)
    return None


def transform_tag(code, data, stats):
    """Return new payload bytes for an image tag, or None to keep it."""
    cid = data[:2]
    body = data[2:]
    key = hashlib.md5(body).hexdigest()[:10]
    if code in (21, 35, 36) and key in LOGO_HASHES:
        w, h = LOGO_HASHES[key]
        new = remove_logo(code, body, cid, w, h, stats)
        if new is not None:
            return new
    if code == 21:
        im, ch = retint(open_jpeg(body))
        if not ch:
            return None
        stats['recolored'] += 1
        return cid + jpeg_bytes(im)
    if code == 35:
        alen = struct.unpack('<I', body[:4])[0]
        im, ch = retint(open_jpeg(body[4:4 + alen]))
        if not ch:
            return None
        stats['recolored'] += 1
        j = jpeg_bytes(im)
        return cid + struct.pack('<I', len(j)) + j + body[4 + alen:]
    if code in (20, 36):
        fmt = body[0]
        w, h = struct.unpack('<HH', body[1:5])
        if fmt == 3:
            n = body[5] + 1
            raw = bytearray(zlib.decompress(body[6:]))
            step = 3 if code == 20 else 4
            fn = swfcolor.remap_shape_color
            ch = False
            for i in range(n):
                o = i * step
                r, g, b = raw[o], raw[o + 1], raw[o + 2]
                if code == 36 and raw[o + 3] not in (0, 255):  # premultiplied: undo before judging hue
                    a = raw[o + 3]
                    r, g, b = (min(255, c * 255 // a) for c in (r, g, b))
                nr = fn(r, g, b)
                if nr != (r, g, b):
                    if code == 36 and raw[o + 3] not in (0, 255):
                        a = raw[o + 3]
                        nr = tuple(c * a // 255 for c in nr)
                    raw[o:o + 3] = bytes(nr); ch = True
            if not ch:
                return None
            stats['recolored'] += 1
            return cid + body[:6] + zlib.compress(bytes(raw), 9)
        if fmt == 5:
            raw = zlib.decompress(body[5:])
            if len(raw) != w * h * 4:
                return None
            if code == 20:  # xRGB
                im = Image.frombytes('RGB', (w, h), raw, 'raw', 'XRGB')
                im2, ch = retint(im)
                if not ch:
                    return None
                r2, g2, b2 = im2.split()
                out = Image.merge('RGBA', (Image.new('L', (w, h), 255), r2, g2, b2)).tobytes()  # byte order A,R,G,B
            else:  # premultiplied ARGB
                pre = Image.frombytes('RGBA', (w, h), raw, 'raw', 'ARGB')
                a = pre.getchannel('A')
                un = Image.frombytes('RGBa', (w, h), pre.tobytes()).convert('RGBA')
                rgb2, ch = retint(un.convert('RGB'))
                if not ch:
                    return None
                back = Image.merge('RGBA', (*rgb2.split(), a))
                back = back.convert('RGBa')
                r2, g2, b2, a2 = back.split()
                out = Image.merge('RGBA', (a2, r2, g2, b2)).tobytes()  # byte order A,R,G,B
            stats['recolored'] += 1
            return cid + body[:5] + zlib.compress(out, 9)
    return None


def iter_tags_h(body):
    """Like swfcolor.iter_tags but also yields the tag header start."""
    p = swfcolor.rect_end(body, 0) + 4
    while p < len(body):
        start = p
        h = struct.unpack('<H', body[p:p + 2])[0]; p += 2
        code, ln = h >> 6, h & 0x3F
        if ln == 0x3F:
            ln = struct.unpack('<I', body[p:p + 4])[0]; p += 4
        yield code, start, p, ln
        p += ln
        if code == 0:
            return


def process(raw, stats):
    sig = raw[:3]
    body = zlib.decompress(raw[8:]) if sig == b'CWS' else raw[8:]
    pos = swfcolor.rect_end(body, 0) + 4
    out = bytearray(body[:pos])
    for code, hdr_start, p, ln in iter_tags_h(body):
        original = body[hdr_start:p + ln]
        if code in (20, 21, 35, 36):
            try:
                new = transform_tag(code, body[p:p + ln], stats)
            except Exception as e:  # keep original tag on any decoding surprise
                stats["image_errors"] += 1; print("  image error", code, repr(e), file=sys.stderr)
                new = None
            out += tag_bytes(code, new) if new is not None else original
        else:
            out += original
    out = bytes(out)
    if sig == b'CWS':
        return b'CWS' + raw[3:4] + struct.pack('<I', len(out) + 8) + zlib.compress(out, 9)
    return b'FWS' + raw[3:4] + struct.pack('<I', len(out) + 8) + out


def non_image_tags_identical(a, b):
    def body(r):
        return zlib.decompress(r[8:]) if r[:3] == b'CWS' else r[8:]
    A, B = body(a), body(b)
    ta = [(c, bytes(A[p:p + ln])) for c, p, ln in swfcolor.iter_tags(A) if c not in (20, 21, 35, 36)]
    tb = [(c, bytes(B[p:p + ln])) for c, p, ln in swfcolor.iter_tags(B) if c not in (20, 21, 35, 36)]
    ia = [c for c, p, ln in swfcolor.iter_tags(A)]
    ib = [c for c, p, ln in swfcolor.iter_tags(B)]
    return ta == tb and ia == ib


def main(only):
    tot = {'files': 0, 'changed': 0, 'logos': 0, 'recolored': 0, 'image_errors': 0, 'failed': []}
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
            tot['files'] += 1
            st = {'logos': 0, 'recolored': 0, 'image_errors': 0}
            try:
                new = process(raw, st)
                ok = non_image_tags_identical(raw, new)
            except Exception as e:
                tot['failed'].append([rel, 'exception: %s' % e]); continue
            tot['image_errors'] += st['image_errors']
            if not ok:
                tot['failed'].append([rel, 'non-image tag changed']); continue
            if st['logos'] or st['recolored']:
                os.makedirs(os.path.dirname(dst), exist_ok=True)
                open(dst, 'wb').write(new)
                tot['changed'] += 1; tot['logos'] += st['logos']; tot['recolored'] += st['recolored']
    print(json.dumps(tot, indent=1))
    return 1 if tot['failed'] else 0


if __name__ == '__main__':
    a = sys.argv[1:]
    sys.exit(main(set(a[1:]) if a[:1] == ['--only'] else None))
