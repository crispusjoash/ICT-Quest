"""Bitmap pass for the course SWFs (only image tags are rewritten; everything else is copied byte-for-byte).

1. Fusion logo bitmaps (matched by payload hash, see LOGO_HASHES) are replaced by ICT Learning wordmarks of the
   same pixel size (alpha preserved for JPEG3).
2. Pink/magenta pixels in remaining bitmaps are re-tinted to the amber palette (hue band + saturation gate, so
   skin tones, blues and greys are not touched). Lossless palettes are remapped in place; JPEG/ARGB are re-encoded.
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

from PIL import Image, ImageChops, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import swfcolor

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SRC = os.path.join(ROOT, 'app', 'courses')
OUT = os.path.join(ROOT, 'app', 'courses-branded')

PURPLE, AMBER, CREAM = swfcolor.PURPLE, swfcolor.AMBER, swfcolor.CREAM
# md5[:10] of the image payload (bytes after the 2-byte character id) -> (kind, w, h)
LOGO_HASHES = {
    '1d0c119e1d': ('small', 106, 47),   # white "fusion universal" header logo (IIE menu/main/help/glossary...)
    '220e058f6f': ('small', 106, 47),   # same logo in UNIT_1.x menus
    '125b41ec7f': ('splash', 196, 89),  # pink logo on white (IIE/main.swf preloader)
}
H_LO, H_HI = 202, 248  # 285..350 degrees on Pillow's 0..255 hue scale
SAT_MIN, VAL_MIN = 0.12, 0.25


def font(size):
    for name in ('arialbd.ttf', 'segoeuib.ttf', 'DejaVuSans-Bold.ttf'):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def logo_small(w, h):
    """Deep-purple 'ICT Learning' on transparent (sits on the amber header). Returns (RGB, alpha)."""
    a = Image.new('L', (w * 4, h * 4), 0)
    d = ImageDraw.Draw(a)
    # single line, upper half: the header crops the lower part of this bitmap on some screens
    d.text((w * 2, h * 4 * 0.36), 'ICT Learning', fill=255, font=font(h * 4 * 0.34), anchor='mm')
    a = a.resize((w, h), Image.LANCZOS)
    return Image.new('RGB', (w, h), PURPLE), a


def logo_splash(w, h):
    im = Image.new('RGB', (w, h), (255, 255, 255))
    d = ImageDraw.Draw(im)
    d.rectangle([2, 2, w - 3, h - 3], fill=PURPLE, outline=AMBER, width=3)
    d.text((w / 2, h * 0.36), 'ICT', fill=AMBER, font=font(h * 0.30), anchor='mm')
    d.text((w / 2, h * 0.68), 'Learning', fill=CREAM, font=font(h * 0.19), anchor='mm')
    return im


def retint(rgb):
    """Pillow RGB image -> RGB image with pink pixels moved to amber tints. Returns (img, changed_pixels>0)."""
    h, s, v = rgb.convert('HSV').split()
    mask = ImageChops.multiply(
        ImageChops.multiply(h.point(lambda x: 255 if H_LO <= x <= H_HI else 0),
                            s.point(lambda x: 255 if x >= SAT_MIN * 255 else 0)),
        v.point(lambda x: 255 if x >= VAL_MIN * 255 else 0))
    if mask.getbbox() is None:
        return rgb, False
    k = v.point(lambda x: int(255 * min(1.0, x / 255 / 0.9)))
    out = []
    for i, band in enumerate(rgb.split()):
        tint = s.point(lambda x, c=AMBER[i]: int(255 - (255 - c) * min(1.0, x / 255 / 0.8)))
        out.append(Image.composite(ImageChops.multiply(tint, k), band, mask))
    return Image.merge('RGB', out), True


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


def transform_tag(code, data, stats):
    """Return new payload bytes for an image tag, or None to keep it."""
    cid = data[:2]
    body = data[2:]
    key = hashlib.md5(body).hexdigest()[:10]
    if code in (21, 35) and key in LOGO_HASHES:
        kind, w, h = LOGO_HASHES[key]
        if code == 35 and kind == 'small':
            rgb, alpha = logo_small(w, h)
            stats['logos'] += 1
            j = jpeg_bytes(rgb)
            return cid + struct.pack('<I', len(j)) + j + zlib.compress(alpha.tobytes(), 9)
        if code == 21 and kind == 'splash':
            stats['logos'] += 1
            return cid + jpeg_bytes(logo_splash(w, h))
        return None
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
