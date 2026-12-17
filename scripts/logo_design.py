"""ICT Quest premium logo panel (rendered 8x supersampled, downsampled to the preloader bitmap size)."""
import math
from PIL import Image, ImageDraw, ImageFont, ImageFilter

FONTS = {
    'bold': ('C:/Windows/Fonts/seguibl.ttf', 'C:/Windows/Fonts/segoeuib.ttf', 'C:/Windows/Fonts/arialbd.ttf', 'DejaVuSans-Bold.ttf'),
    'semi': ('C:/Windows/Fonts/seguisb.ttf', 'C:/Windows/Fonts/segoeuib.ttf', 'C:/Windows/Fonts/arialbd.ttf', 'DejaVuSans-Bold.ttf'),
    'reg': ('C:/Windows/Fonts/segoeui.ttf', 'C:/Windows/Fonts/arial.ttf', 'DejaVuSans.ttf'),
}


def font(kind, size):
    for n in FONTS[kind]:
        try:
            return ImageFont.truetype(n, size)
        except OSError:
            pass
    return ImageFont.load_default()


def spaced(d, xy, text, f, fill, track, anchor_x='l'):
    widths = [d.textlength(c, font=f) for c in text]
    total = sum(widths) + track * (len(text) - 1)
    x, y = xy
    if anchor_x == 'm':
        x -= total / 2
    for c, w in zip(text, widths):
        d.text((x, y), c, font=f, fill=fill, anchor='ls')
        x += w + track
    return total


def star(d, cx, cy, r, fill):
    pts = []
    for i in range(8):
        a = math.pi / 4 * i - math.pi / 2
        rr = r if i % 2 == 0 else r * 0.28
        pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    d.polygon(pts, fill=fill)


def logo(w, h, S=8):
    W, H = w * S, h * S
    # deep violet vertical gradient with a soft glow top-left
    base = Image.new('RGB', (W, H))
    px = base.load()
    top, bot = (58, 20, 104), (26, 10, 54)
    for y in range(H):
        t = y / (H - 1)
        row = tuple(int(top[i] + (bot[i] - top[i]) * t) for i in range(3))
        for x in range(W):
            px[x, y] = row
    glow = Image.new('RGB', (W, H), (0, 0, 0))
    ImageDraw.Draw(glow).ellipse((-W * 0.2, -H * 0.9, W * 0.7, H * 0.6), fill=(88, 40, 150))
    glow = glow.filter(ImageFilter.GaussianBlur(S * 16))
    base = Image.blend(base, Image.eval(glow, lambda v: v), 0.0)
    from PIL import ImageChops
    base = ImageChops.add(base, Image.eval(glow, lambda v: int(v * 0.55)))
    d = ImageDraw.Draw(base)

    gold, gold2, white = (244, 200, 92), (255, 226, 150), (248, 244, 255)
    # double hairline frame (gold outer, faint inner)
    m = 3 * S
    d.rounded_rectangle((m, m, W - m, H - m), radius=7 * S, outline=gold, width=max(1, int(S * 0.9)))
    m2 = 6 * S
    d.rounded_rectangle((m2, m2, W - m2, H - m2), radius=5 * S, outline=(120, 80, 190), width=max(1, int(S * 0.5)))

    # emblem: compass ring with quest star, left
    cx, cy, r = 30 * S, 36 * S, 14 * S
    d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=gold, width=int(S * 1.4))
    d.ellipse((cx - r + 3 * S, cy - r + 3 * S, cx + r - 3 * S, cy + r - 3 * S), outline=(147, 197, 253), width=int(S * 0.6))
    for i in range(12):
        a = math.pi / 6 * i
        r0, r1 = r + 0.6 * S, r + (2.4 * S if i % 3 == 0 else 1.5 * S)
        d.line((cx + r0 * math.cos(a), cy + r0 * math.sin(a), cx + r1 * math.cos(a), cy + r1 * math.sin(a)), fill=gold, width=int(S * 0.8))
    star(d, cx, cy, r * 0.82, gold2)
    d.ellipse((cx - S, cy - S, cx + S, cy + S), fill=(23, 37, 84))

    # wordmark: ICT (heavy white) + QUEST (gold, tracked)
    f_ict = font('bold', 27 * S)
    d.text((52 * S, 46 * S), 'ICT', font=f_ict, fill=white, anchor='ls')
    ict_w = d.textlength('ICT', font=f_ict)
    f_q = font('semi', 11 * S)
    spaced(d, (52 * S + ict_w + 4 * S, 46 * S), 'QUEST', f_q, gold, 1.3 * S)
    # divider and tagline
    d.line((52 * S, 54 * S, W - 14 * S, 54 * S), fill=(150, 105, 220), width=max(1, int(S * 0.5)))
    f_t = font('reg', 6.2 * S)
    spaced(d, (W / 2 + 18 * S, 64 * S), 'EXPLORE · LEARN · PRACTICE', f_t, (214, 196, 245), 0.7 * S, 'm')
    # little stars accent
    star(d, W - 16 * S, 17 * S, 3 * S, gold2)
    star(d, W - 24 * S, 23 * S, 1.6 * S, gold)
    return base.resize((w, h), Image.Resampling.LANCZOS)


if __name__ == '__main__':
    import sys
    logo(196, 89).save(sys.argv[1] if len(sys.argv) > 1 else 'logo.png')


def emblem(size=256, S=3):
    """App icon: gold compass-star on a violet rounded tile."""
    N = size * S
    im = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    tile = Image.new('RGB', (N, N))
    tp = tile.load()
    for y in range(N):
        t = y / (N - 1)
        c = tuple(int(a + (b - a) * t) for a, b in zip((37, 99, 235), (23, 37, 84)))
        for x in range(N):
            tp[x, y] = c
    mask = Image.new('L', (N, N), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, N - 1, N - 1), radius=int(N * 0.22), fill=255)
    im.paste(tile, (0, 0), mask)
    gold, gold2 = (244, 200, 92), (255, 226, 150)
    cx = cy = N / 2
    r = N * 0.34
    d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=gold, width=int(N * 0.028))
    d.ellipse((cx - r * 0.78, cy - r * 0.78, cx + r * 0.78, cy + r * 0.78), outline=(147, 197, 253), width=int(N * 0.012))
    for i in range(12):
        a = math.pi / 6 * i
        r1 = r + N * (0.05 if i % 3 == 0 else 0.03)
        d.line((cx + (r + N * 0.01) * math.cos(a), cy + (r + N * 0.01) * math.sin(a), cx + r1 * math.cos(a), cy + r1 * math.sin(a)), fill=gold, width=int(N * 0.014))
    star(d, cx, cy, r * 0.84, gold2)
    d.ellipse((cx - N * 0.02, cy - N * 0.02, cx + N * 0.02, cy + N * 0.02), fill=(23, 37, 84))
    return im.resize((size, size), Image.Resampling.LANCZOS)
