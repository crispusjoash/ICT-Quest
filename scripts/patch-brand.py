"""Welcome-screen background pass for mainMenu.swf.

The original full-frame 1014x653 JPEG already contains the heading, the pink border/top band, the pink bottom
strip and the Fusion Universal logo. This pass changes only its pixels:

1. every pink/magenta UI pixel is moved to the purple hue (HSL saturation/lightness preserved);
2. the bottom-left Fusion Universal logo area is covered with the surrounding white.

No heading, border, strip, logo or other artwork is drawn, and no vector/stage UI is added. Only the one
DefineBitsJPEG2 tag is replaced; every other tag (including all ActionScript) is copied byte-for-byte and the
result is verified before it is written.

Usage: python patch-brand.py [repo_root]
"""
import io
import os
import struct
import sys
import zlib

from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import swfcolor

# Inclusive box that contains only the baked-in Fusion Universal signature; the bottom pink strip starts at
# y=635 in the original JPEG, so the last covered row is 634.
LOGO_BOX = (0, 560, 160, 635)
WHITE = (255, 255, 255)
JPEG_QUALITY = 95


def create_branded_menu_char1(jpeg_data):
    """Return recoloured JPEG bytes: pink UI -> purple, Fusion logo region -> matching white."""
    im = Image.open(io.BytesIO(jpeg_data)).convert("RGB")
    px = im.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            nr, ng, nb = swfcolor.remap_shape_color(r, g, b)
            if (nr, ng, nb) != (r, g, b):
                px[x, y] = (nr, ng, nb)

    # White is the measured local background around the signature (255,255,255 in the source JPEG).
    ImageDraw.Draw(im).rectangle(
        [LOGO_BOX[0], LOGO_BOX[1], LOGO_BOX[2] - 1, LOGO_BOX[3] - 1], fill=WHITE)

    buf = io.BytesIO()
    im.save(buf, format="JPEG", quality=JPEG_QUALITY, subsampling=0)
    return buf.getvalue()


def iter_tags_h(body):
    """Yield (code, header_start, data_start, length); stops after End."""
    p = swfcolor.rect_end(body, 0) + 4
    while p < len(body):
        start = p
        h = struct.unpack('<H', body[p:p + 2])[0]
        p += 2
        code, ln = h >> 6, h & 0x3F
        if ln == 0x3F:
            ln = struct.unpack('<I', body[p:p + 4])[0]
            p += 4
        yield code, start, p, ln
        p += ln
        if code == 0:
            return


def tag_bytes(code, payload):
    if len(payload) < 63:
        return struct.pack('<H', (code << 6) | len(payload)) + payload
    return struct.pack('<HI', (code << 6) | 0x3F, len(payload)) + payload


def find_jpeg2(body, char_id):
    for code, _start, p, ln in iter_tags_h(body):
        data = body[p:p + ln]
        if code == 21 and len(data) >= 2 and struct.unpack('<H', data[:2])[0] == char_id:
            return data[2:]
    raise ValueError('DefineBitsJPEG2 char_id=%d not found' % char_id)


def verify_tag_stream(orig_body, new_body, replaced):
    """Refuse any change outside the explicitly replaced JPEG2 payloads."""
    def parse(body):
        tags = []
        for code, start, p, ln in iter_tags_h(body):
            tags.append((code, start, p, ln, body[start:p + ln]))
        return tags

    a, b = parse(orig_body), parse(new_body)
    if len(a) != len(b):
        raise ValueError('tag count changed (%d -> %d)' % (len(a), len(b)))
    for ta, tb in zip(a, b):
        ca, sa, pa, la, ra = ta
        cb, sb, pb, lb, rb = tb
        if ca != cb:
            raise ValueError('tag type changed at offset %d (%d -> %d)' % (sa, ca, cb))
        if ca == 21 and la >= 2:
            cid = struct.unpack('<H', orig_body[pa:pa + 2])[0]
            if cid in replaced:
                if struct.unpack('<H', new_body[pb:pb + 2])[0] != cid:
                    raise ValueError('replaced JPEG2 char id changed')
                continue
        if la != lb or orig_body[sa:pa + la] != new_body[sb:pb + lb]:
            raise ValueError('unexpected change in tag %d at offset %d' % (ca, sa))
    # Preserve any bytes after End unchanged (normally none).
    def tail(body):
        last = 0
        for _code, _start, p, ln in iter_tags_h(body):
            last = p + ln
        return body[last:]
    if tail(orig_body) != tail(new_body):
        raise ValueError('trailing bytes changed')


def patch_swf_file(src_swf_path, dest_swf_path, jpeg_replacements):
    """Replace only selected DefineBitsJPEG2 payloads and verify the whole tag stream."""
    with open(src_swf_path, 'rb') as f:
        raw = f.read()

    sig, ver = raw[:3], raw[3]
    was_compressed = (sig == b'CWS')
    body = zlib.decompress(raw[8:]) if was_compressed else raw[8:]
    out = bytearray(body[:swfcolor.rect_end(body, 0) + 4])
    replaced = set()
    last = len(out)

    for code, start, p, ln in iter_tags_h(body):
        if code == 21 and ln >= 2:
            cid = struct.unpack('<H', body[p:p + 2])[0]
            if cid in jpeg_replacements:
                out += tag_bytes(21, struct.pack('<H', cid) + jpeg_replacements[cid])
                replaced.add(cid)
                last = p + ln
                continue
        out += body[start:p + ln]
        last = p + ln

    out += body[last:]
    missing = set(jpeg_replacements) - replaced
    if missing:
        raise ValueError('requested JPEG2 char ids not found: %s' % sorted(missing))
    new_body = bytes(out)
    verify_tag_stream(body, new_body, replaced)

    os.makedirs(os.path.dirname(dest_swf_path), exist_ok=True)
    if was_compressed:
        compressed = zlib.compress(new_body, 9)
        with open(dest_swf_path, 'wb') as f:
            f.write(b'CWS')
            f.write(struct.pack('B', ver))
            f.write(struct.pack('<I', len(new_body) + 8))
            f.write(compressed)
    else:
        with open(dest_swf_path, 'wb') as f:
            f.write(b'FWS')
            f.write(struct.pack('B', ver))
            f.write(struct.pack('<I', len(new_body) + 8))
            f.write(new_body)

    print('Generated menu SWF: %s (%d bytes)' % (dest_swf_path, os.path.getsize(dest_swf_path)))


def run_patching(trial_root):
    courses_dir = os.path.join(trial_root, 'app', 'courses')
    branded_dir = os.path.join(trial_root, 'app', 'courses-branded')
    orig_menu = os.path.join(courses_dir, 'mainMenu.swf')
    dest_menu = os.path.join(branded_dir, 'mainMenu.swf')

    with open(orig_menu, 'rb') as f:
        raw = f.read()
    body = zlib.decompress(raw[8:]) if raw[:3] == b'CWS' else raw[8:]
    orig_jpeg = find_jpeg2(body, 1)
    branded_jpeg = create_branded_menu_char1(orig_jpeg)
    print('[mainMenu.swf] recoloured full-frame JPEG and cleared Fusion logo area')
    patch_swf_file(orig_menu, dest_menu, {1: branded_jpeg})


if __name__ == '__main__':
    root = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
    run_patching(root)
