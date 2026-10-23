"""Classify a screenshot: BLANK if it has almost no distinct colours (flat background)."""
import sys
from PIL import Image
for p in sys.argv[1:]:
    im = Image.open(p).convert('RGB').resize((200, 130))
    n = len(set(im.getdata()))
    print(('BLANK' if n < 40 else 'ok   '), n, p)
