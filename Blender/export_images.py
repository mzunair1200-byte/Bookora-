"""
Turn the Cycles renders into web-ready images for the app.

    python export_images.py     (after make_scenes.py)

Writes progressive JPEGs at two sizes to Frontend/assets/images and prints each photo's
average colour (paste it as `tint` in Frontend/src/theme/photos.js so the first paint matches).
Needs Pillow.
"""
import os

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "renders")
DST = os.path.join(os.path.dirname(HERE), "Frontend", "assets", "images")

JOBS = [
    # render file, output name, widths
    ("desk.png", "hero-desk", (2400, 1200)),
    ("shelf.png", "auth-shelf", (1200, 600)),
]


def main():
    os.makedirs(DST, exist_ok=True)
    for src, name, widths in JOBS:
        img = Image.open(os.path.join(SRC, src)).convert("RGB")
        for w in widths:
            h = round(img.height * w / img.width)
            out = img if w == img.width else img.resize((w, h), Image.LANCZOS)
            path = os.path.join(DST, f"{name}-{w}.jpg")
            # 4:4:4 chroma keeps the thin gold lines and coloured spines crisp
            out.save(path, "JPEG", quality=84, optimize=True, progressive=True, subsampling=0)
            print(f"{path}  {w}x{h}  {os.path.getsize(path) // 1024} KB")
        avg = img.resize((1, 1), Image.BOX).getpixel((0, 0))
        print(f"  {name} average colour: #{avg[0]:02X}{avg[1]:02X}{avg[2]:02X}")


if __name__ == "__main__":
    main()
