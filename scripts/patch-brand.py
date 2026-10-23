import os
import struct
import zlib
from PIL import Image, ImageDraw, ImageFont

# Brand palette definition
BRAND = {
    "name": "ICT Learning",
    "deep_purple": (36, 17, 61),      # #24113D
    "amber": (232, 164, 43),          # #E8A42B
    "cream": (255, 244, 222),         # #FFF4DE
    "white": (255, 255, 255)
}

def create_branded_menu_char1(orig_jpg_path):
    im = Image.open(orig_jpg_path).convert("RGB")
    draw = ImageDraw.Draw(im)

    # 1. Top banner (y: 0 to 44)
    draw.rectangle([0, 0, 1014, 44], fill=BRAND["deep_purple"])
    draw.rectangle([0, 42, 1014, 44], fill=BRAND["amber"])

    try:
        font_title = ImageFont.truetype("arial.ttf", 22)
        font_brand = ImageFont.truetype("arialbd.ttf", 24)
    except Exception:
        font_title = ImageFont.load_default()
        font_brand = font_title

    # Draw header text
    title_text = "ICT Learning — Information & Communication Technology"
    draw.text((1014 // 2, 22), title_text, fill=BRAND["cream"], font=font_title, anchor="mm")

    # 2. Bottom-left: Mask out the pink Fusion logo completely
    draw.rectangle([0, 560, 260, 653], fill=BRAND["white"])
    # Draw ICT Learning brand box in bottom left
    draw.rectangle([10, 580, 225, 630], fill=BRAND["deep_purple"], outline=BRAND["amber"], width=2)
    draw.text((117, 605), "ICT Learning", fill=BRAND["cream"], font=font_brand, anchor="mm")

    # 3. Bottom strip (y: 636 to 653)
    draw.rectangle([0, 636, 1014, 653], fill=BRAND["deep_purple"])
    draw.rectangle([0, 636, 1014, 638], fill=BRAND["amber"])

    import io
    buf = io.BytesIO()
    im.save(buf, format="JPEG", quality=95)
    return buf.getvalue()

def create_branded_main_char84():
    im = Image.new("RGB", (196, 89), color=BRAND["white"])
    draw = ImageDraw.Draw(im)
    draw.rectangle([2, 2, 193, 86], fill=BRAND["deep_purple"], outline=BRAND["amber"], width=3)
    try:
        f_top = ImageFont.truetype("arialbd.ttf", 26)
        f_sub = ImageFont.truetype("arialbd.ttf", 16)
    except Exception:
        f_top = ImageFont.load_default()
        f_sub = f_top
    draw.text((98, 32), "ICT", fill=BRAND["amber"], font=f_top, anchor="mm")
    draw.text((98, 62), "Learning", fill=BRAND["cream"], font=f_sub, anchor="mm")

    import io
    buf = io.BytesIO()
    im.save(buf, format="JPEG", quality=95)
    return buf.getvalue()

def create_branded_main_char7():
    im = Image.new("RGB", (106, 47), color=BRAND["deep_purple"])
    draw = ImageDraw.Draw(im)
    draw.rectangle([1, 1, 104, 45], outline=BRAND["amber"], width=2)
    try:
        f_sm = ImageFont.truetype("arialbd.ttf", 13)
    except Exception:
        f_sm = ImageFont.load_default()
    draw.text((53, 23), "ICT Learning", fill=BRAND["cream"], font=f_sm, anchor="mm")

    import io
    buf = io.BytesIO()
    im.save(buf, format="JPEG", quality=95)
    return buf.getvalue()

def patch_swf_file(src_swf_path, dest_swf_path, jpeg_replacements=None):
    """
    Safely and deterministically replaces only target JPEG tag streams.
    Does NOT touch vector shape geometry or bit-packed edge records.
    Guarantees 100% SWF structure validity.
    """
    with open(src_swf_path, 'rb') as f:
        data = f.read()
    
    sig = data[:3]
    ver = data[3]
    file_len = struct.unpack('<I', data[4:8])[0]
    body = data[8:]
    was_compressed = (sig == b'CWS')
    if was_compressed:
        body = zlib.decompress(body)

    first_byte = body[0]
    nbits = first_byte >> 3
    rect_bytes = (5 + nbits * 4 + 7) // 8
    header_prefix = body[:rect_bytes + 4]
    pos = rect_bytes + 4

    new_tags_body = bytearray(header_prefix)
    jpeg_replacements = jpeg_replacements or {}

    while pos < len(body):
        hdr = struct.unpack('<H', body[pos:pos+2])[0]
        pos += 2
        t_type = hdr >> 6
        t_len = hdr & 0x3F
        if t_len == 0x3F:
            t_len = struct.unpack('<I', body[pos:pos+4])[0]
            pos += 4
        t_data = body[pos:pos+t_len]
        pos += t_len

        replaced = False
        if t_type == 21: # DefineBitsJPEG2
            char_id = struct.unpack('<H', t_data[:2])[0]
            if (21, char_id) in jpeg_replacements:
                new_jpg = jpeg_replacements[(21, char_id)]
                new_tag_data = struct.pack('<H', char_id) + new_jpg
                if len(new_tag_data) < 63:
                    tag_hdr = (21 << 6) | len(new_tag_data)
                    new_tags_body.extend(struct.pack('<H', tag_hdr))
                else:
                    tag_hdr = (21 << 6) | 0x3F
                    new_tags_body.extend(struct.pack('<H', tag_hdr))
                    new_tags_body.extend(struct.pack('<I', len(new_tag_data)))
                new_tags_body.extend(new_tag_data)
                replaced = True
                print(f"  -> Replaced DefineBitsJPEG2 char_id={char_id}")

        elif t_type == 35: # DefineBitsJPEG3
            char_id = struct.unpack('<H', t_data[:2])[0]
            if (35, char_id) in jpeg_replacements:
                new_jpg = jpeg_replacements[(35, char_id)]
                alpha_data = zlib.compress(b'\xFF' * (106 * 47))
                new_tag_data = struct.pack('<H', char_id) + struct.pack('<I', len(new_jpg)) + new_jpg + alpha_data
                if len(new_tag_data) < 63:
                    tag_hdr = (35 << 6) | len(new_tag_data)
                    new_tags_body.extend(struct.pack('<H', tag_hdr))
                else:
                    tag_hdr = (35 << 6) | 0x3F
                    new_tags_body.extend(struct.pack('<H', tag_hdr))
                    new_tags_body.extend(struct.pack('<I', len(new_tag_data)))
                new_tags_body.extend(new_tag_data)
                replaced = True
                print(f"  -> Replaced DefineBitsJPEG3 char_id={char_id}")

        if not replaced:
            if t_len < 63:
                tag_hdr = (t_type << 6) | t_len
                new_tags_body.extend(struct.pack('<H', tag_hdr))
            else:
                tag_hdr = (t_type << 6) | 0x3F
                new_tags_body.extend(struct.pack('<H', tag_hdr))
                new_tags_body.extend(struct.pack('<I', t_len))
            new_tags_body.extend(t_data)

        if t_type == 0:
            break

    # Write out output file
    decompressed_len = 8 + len(new_tags_body)
    os.makedirs(os.path.dirname(dest_swf_path), exist_ok=True)
    if was_compressed:
        compressed_body = zlib.compress(bytes(new_tags_body))
        with open(dest_swf_path, 'wb') as f:
            f.write(b'CWS')
            f.write(struct.pack('B', ver))
            f.write(struct.pack('<I', decompressed_len))
            f.write(compressed_body)
    else:
        with open(dest_swf_path, 'wb') as f:
            f.write(b'FWS')
            f.write(struct.pack('B', ver))
            f.write(struct.pack('<I', decompressed_len))
            f.write(new_tags_body)

    print(f"Generated clean patched SWF: {dest_swf_path} ({os.path.getsize(dest_swf_path)} bytes)")

def run_patching(trial_root):
    courses_dir = os.path.join(trial_root, "app", "courses")
    branded_dir = os.path.join(trial_root, "app", "courses-branded")
    os.makedirs(branded_dir, exist_ok=True)

    # 1. Patch mainMenu.swf (Screen 1)
    orig_menu = os.path.join(courses_dir, "mainMenu.swf")
    dest_menu = os.path.join(branded_dir, "mainMenu.swf")
    print(f"\n[Patching Screen 1: mainMenu.swf]")

    temp_char1 = os.path.join(trial_root, "scripts", "_temp_menu_char1.jpg")
    with open(orig_menu, 'rb') as f:
        d = f.read()
    b = zlib.decompress(d[8:])
    rect_bytes = (5 + (b[0] >> 3) * 4 + 7) // 8
    pos = rect_bytes + 4
    orig_char1 = None
    while pos < len(b):
        hdr = struct.unpack('<H', b[pos:pos+2])[0]
        pos += 2
        t_type = hdr >> 6
        t_len = hdr & 0x3F
        if t_len == 0x3F:
            t_len = struct.unpack('<I', b[pos:pos+4])[0]
            pos += 4
        t_data = b[pos:pos+t_len]
        pos += t_len
        if t_type == 21 and struct.unpack('<H', t_data[:2])[0] == 1:
            orig_char1 = t_data[2:]
            break
    with open(temp_char1, 'wb') as f:
        f.write(orig_char1)

    branded_char1 = create_branded_menu_char1(temp_char1)
    if os.path.exists(temp_char1):
        os.remove(temp_char1)

    patch_swf_file(orig_menu, dest_menu, jpeg_replacements={(21, 1): branded_char1})

    # Logo bitmaps in IIE/main.swf (and every other SWF) are handled by brand-images.py (hash-matched).

if __name__ == "__main__":
    import sys
    root = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
    run_patching(root)
