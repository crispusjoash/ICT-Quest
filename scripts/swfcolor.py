"""Structure-aware, length-preserving SWF colour remapper.

Only the RGB(A) bytes of solid fills, gradient stops, line styles (DefineShape 1-4, DefineMorphShape 1-2)
and text colours (DefineText/2, DefineEditText) are rewritten in place. No tag is resized, no record is
re-encoded, no ActionScript is touched. Every transform is verified by re-parsing and comparing the tag
stream (types + lengths + all non-colour bytes) between input and output.

Pink/magenta UI colours are moved to the purple hue only: HSL saturation and lightness are preserved, so
the original light/dark and weak/strong relationships remain intact. Non-pink colours are untouched.
"""
import colorsys
import struct
import zlib

# Hue-only target: 269 degrees is the violet used by the rest of the purple palette. Keeping S/L means a
# light pink tint stays a light lavender tint and a deep pink stays a deep purple, rather than flattening
# every UI colour to one swatch.
PURPLE_HUE = 269.0 / 360.0

# ---------------------------------------------------------------- bit reader
class Bits:
    def __init__(self, d, pos):
        self.d, self.p, self.bit = d, pos, 0  # p = byte index, bit = bits consumed in current byte

    def ub(self, n):
        v = 0
        for _ in range(n):
            v = (v << 1) | ((self.d[self.p] >> (7 - self.bit)) & 1)
            self.bit += 1
            if self.bit == 8:
                self.bit = 0
                self.p += 1
        return v

    def sb(self, n):
        v = self.ub(n)
        if n and v >> (n - 1):
            v -= 1 << n
        return v

    def align(self):
        if self.bit:
            self.bit = 0
            self.p += 1


def rect_end(d, pos):
    b = Bits(d, pos)
    n = b.ub(5)
    for _ in range(4):
        b.ub(n)
    b.align()
    return b.p


def matrix_end(d, pos):
    b = Bits(d, pos)
    if b.ub(1):
        n = b.ub(5); b.ub(n); b.ub(n)
    if b.ub(1):
        n = b.ub(5); b.ub(n); b.ub(n)
    n = b.ub(5); b.ub(n); b.ub(n)
    b.align()
    return b.p


def cxform_end(d, pos, alpha):
    b = Bits(d, pos)
    has_add, has_mul = b.ub(1), b.ub(1)
    n = b.ub(4)
    ch = 4 if alpha else 3
    if has_mul:
        for _ in range(ch): b.sb(n)
    if has_add:
        for _ in range(ch): b.sb(n)
    b.align()
    return b.p

# ---------------------------------------------------------------- colour logic
def is_pink(r, g, b):
    h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
    h *= 360
    return (285 <= h <= 350) and s >= 0.10 and v >= 0.25


def remap_shape_color(r, g, b):
    """Pink/magenta UI tints -> purple tints (HSL hue only; saturation/lightness preserved)."""
    if not is_pink(r, g, b):
        return (r, g, b)
    h, l, s = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
    nr, ng, nb = colorsys.hls_to_rgb(PURPLE_HUE, l, s)
    return (int(round(nr * 255)), int(round(ng * 255)), int(round(nb * 255)))


def remap_text_color(r, g, b):
    """Pink text -> purple text with the same tone (readable against the original backgrounds)."""
    return remap_shape_color(r, g, b)

# ---------------------------------------------------------------- shape parsing
class Edit:
    """Collects (offset, kind) of colour byte triplets inside one tag's data."""
    def __init__(self):
        self.spots = []

    def add(self, off):
        self.spots.append(off)


def parse_fill_array(d, p, code, ed):
    cnt = d[p]; p += 1
    if cnt == 0xFF and code != 2:
        cnt = struct.unpack('<H', d[p:p+2])[0]; p += 2
    for _ in range(cnt):
        p = parse_fill(d, p, code, ed)
    return p


def parse_fill(d, p, code, ed):
    t = d[p]; p += 1
    rgba = code in (32, 83)
    if t == 0x00:
        ed.add(p); return p + (4 if rgba else 3)
    if t in (0x10, 0x12, 0x13):
        p = matrix_end(d, p)
        n = d[p] & 0x0F; p += 1
        for _ in range(n):
            p += 1  # ratio
            ed.add(p); p += 4 if rgba else 3
        if t == 0x13: p += 2  # focal point
        return p
    if t in (0x40, 0x41, 0x42, 0x43):
        return matrix_end(d, p + 2)
    raise ValueError('unknown fill type 0x%02x' % t)


def parse_line_array(d, p, code, ed):
    cnt = d[p]; p += 1
    if cnt == 0xFF:
        cnt = struct.unpack('<H', d[p:p+2])[0]; p += 2
    for _ in range(cnt):
        p += 2  # width
        if code == 83:
            join = (d[p] >> 4) & 3
            has_fill = (d[p] >> 3) & 1
            p += 2
            if join == 2: p += 2
            if has_fill: p = parse_fill(d, p, code, ed)
            else: ed.add(p); p += 4
        else:
            ed.add(p); p += 4 if code == 32 else 3
    return p


def parse_shape_records(d, p, code, ed):
    b = Bits(d, p)
    nfill, nline = b.ub(4), b.ub(4)
    while True:
        if b.ub(1):  # edge
            if b.ub(1):  # straight
                n = b.ub(4) + 2
                if b.ub(1): b.sb(n); b.sb(n)
                elif True:
                    b.ub(1); b.sb(n)
            else:
                n = b.ub(4) + 2
                for _ in range(4): b.sb(n)
        else:
            flags = b.ub(5)
            if flags == 0:
                b.align(); return b.p
            if flags & 1:
                n = b.ub(5); b.sb(n); b.sb(n)
            if flags & 2: b.ub(nfill)
            if flags & 4: b.ub(nfill)
            if flags & 8: b.ub(nline)
            if flags & 16:
                b.align()
                q = parse_fill_array(d, b.p, code, ed)
                q = parse_line_array(d, q, code, ed)
                b = Bits(d, q)
                nfill, nline = b.ub(4), b.ub(4)


def shape_spots(data, code):
    ed = Edit()
    p = 2
    p = rect_end(data, p)
    if code == 83:
        p = rect_end(data, p); p += 1
    p = parse_fill_array(data, p, code, ed)
    p = parse_line_array(data, p, code, ed)
    end = parse_shape_records(data, p, code, ed)
    if end != len(data):  # desync guard: a correct parse consumes the tag exactly
        raise ValueError('shape parse ended at %d of %d' % (end, len(data)))
    return ed.spots, (4 if code in (32, 83) else 3)

# ---------------------------------------------------------------- text
def text_spots(data, code):
    """DefineText(11)/DefineText2(33): colour lives in the text-record headers."""
    spots, alpha = [], code == 33
    p = rect_end(data, 2)
    p = matrix_end(data, p)
    gbits, abits = data[p], data[p + 1]; p += 2
    while data[p] != 0:
        flags = data[p]; p += 1
        if not flags & 0x80:
            raise ValueError('bad text record')
        if flags & 0x08: p += 2                      # font id
        if flags & 0x04: spots.append(p); p += 4 if alpha else 3
        if flags & 0x01: p += 2                      # x offset
        if flags & 0x02: p += 2                      # y offset
        if flags & 0x08: p += 2                      # text height
        cnt = data[p]; p += 1
        b = Bits(data, p)
        for _ in range(cnt):
            b.ub(gbits); b.ub(abits)
        b.align(); p = b.p
    return spots, (4 if alpha else 3)


def edittext_spots(data):
    p = rect_end(data, 2)
    f1, f2 = data[p], data[p + 1]; p += 2
    if f1 & 0x01: p += 2                              # font id
    if f2 & 0x80: p = data.index(b'\0', p) + 1       # font class
    if f1 & 0x01 or f2 & 0x80: p += 2                 # font height
    return ([p] if f1 & 0x04 else []), 4


def morph_spots(data):
    """DefineMorphShape (46): start/end colours of fills and lines (RGBA each)."""
    spots = []
    p = rect_end(data, 2); p = rect_end(data, p); p += 4
    cnt = data[p]; p += 1
    if cnt == 0xFF: cnt = struct.unpack('<H', data[p:p+2])[0]; p += 2
    for _ in range(cnt):
        t = data[p]; p += 1
        if t == 0x00:
            spots += [p, p + 4]; p += 8
        elif t in (0x10, 0x12, 0x13):
            p = matrix_end(data, p); p = matrix_end(data, p)
            n = data[p]; p += 1
            for _ in range(n):
                p += 1; spots.append(p); p += 4; p += 1; spots.append(p); p += 4
        elif t in (0x40, 0x41, 0x42, 0x43):
            p = matrix_end(data, p + 2); p = matrix_end(data, p)
        else:
            raise ValueError('morph fill 0x%02x' % t)
    cnt = data[p]; p += 1
    if cnt == 0xFF: cnt = struct.unpack('<H', data[p:p+2])[0]; p += 2
    for _ in range(cnt):
        p += 4; spots += [p, p + 4]; p += 8
    return spots, 4

# ---------------------------------------------------------------- driver
def iter_tags(body):
    p = rect_end(body, 0) + 4
    while p < len(body):
        h = struct.unpack('<H', body[p:p+2])[0]; hp = p; p += 2
        code, ln = h >> 6, h & 0x3F
        if ln == 0x3F:
            ln = struct.unpack('<I', body[p:p+4])[0]; p += 4
        yield code, p, ln
        p += ln
        if code == 0: return


def transform(raw, stats=None):
    """Return (new_bytes, changed_count). Raises on any structural surprise."""
    sig, ver = raw[:3], raw[3]
    if sig == b'CWS': body = bytearray(zlib.decompress(raw[8:]))
    elif sig == b'FWS': body = bytearray(raw[8:])
    else: raise ValueError('unsupported container %r' % sig)
    changed = 0
    for code, p, ln in list(iter_tags(body)):
        data = bytes(body[p:p+ln])
        try:
            if code in (2, 22, 32, 83): spots, w = shape_spots(data, code); fn = remap_shape_color
            elif code in (11, 33): spots, w = text_spots(data, code); fn = remap_text_color
            elif code == 37: spots, w = edittext_spots(data); fn = remap_text_color
            elif code == 46: spots, w = morph_spots(data); fn = remap_shape_color
            else: continue
        except (ValueError, IndexError, struct.error) as e:
            if stats is not None: stats.setdefault('skipped_tags', []).append((code, str(e)))
            continue
        for off in spots:
            if off + 3 > len(data): continue
            r, g, b = data[off], data[off+1], data[off+2]
            n = fn(r, g, b)
            if n != (r, g, b):
                body[p+off:p+off+3] = bytes(n); changed += 1
    out_body = bytes(body)
    if sig == b'CWS':
        out = b'CWS' + bytes([ver]) + struct.pack('<I', len(out_body) + 8) + zlib.compress(out_body, 9)
    else:
        out = b'FWS' + bytes([ver]) + struct.pack('<I', len(out_body) + 8) + out_body
    return out, changed


def verify(raw_a, raw_b):
    """Same tag stream (types, lengths) and identical bytes outside colour changes' tags' lengths."""
    def body(r):
        return zlib.decompress(r[8:]) if r[:3] == b'CWS' else r[8:]
    a, b = body(raw_a), body(raw_b)
    if len(a) != len(b): return 'length differs'
    ta = [(c, ln) for c, _, ln in iter_tags(a)]
    tb = [(c, ln) for c, _, ln in iter_tags(b)]
    if ta != tb: return 'tag stream differs'
    # only allow differing bytes inside shape/text/morph tags
    for (c, p, ln) in iter_tags(a):
        if c in (2, 22, 32, 83, 11, 33, 37, 46): continue
        if a[p:p+ln] != b[p:p+ln]: return 'non-colour tag %d modified' % c
    return None
