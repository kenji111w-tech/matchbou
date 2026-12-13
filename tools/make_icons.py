"""マッチ棒パズルのアイコン（オリジナルの図形）: python3 tools/make_icons.py"""
from PIL import Image, ImageDraw
import os
S = 1024
img = Image.new("RGBA", (S, S))
d = ImageDraw.Draw(img)
top, bot = (20, 17, 14), (42, 33, 24)
for y in range(S):
    t = y / S
    d.line([0, y, S, y], fill=tuple(int(top[i] + (bot[i] - top[i]) * t) for i in range(3)))


def stick(cx, cy, length, vertical, angle=0, lifted=False):
    w, h = (length, 54) if not vertical else (54, length)
    layer = Image.new("RGBA", (S, S))
    ld = ImageDraw.Draw(layer)
    x0, y0 = cx - w // 2, cy - h // 2
    sh = 28 if lifted else 10
    ld.rounded_rectangle([x0 + sh, y0 + sh, x0 + w + sh, y0 + h + sh], radius=27, fill=(0, 0, 0, 120))
    ld.rounded_rectangle([x0, y0, x0 + w, y0 + h], radius=27, fill=(230, 204, 154, 255))
    if vertical:
        ld.ellipse([cx - 38, y0 - 6, cx + 38, y0 + 74], fill=(201, 71, 47, 255))
    else:
        ld.ellipse([x0 + w - 74, cy - 38, x0 + w + 6, cy + 38], fill=(201, 71, 47, 255))
    if angle:
        layer = layer.rotate(angle, center=(cx, cy), resample=Image.BICUBIC)
    img.alpha_composite(layer)


# 「＋」の たてを つまみあげて「−」に（1本動かす）
stick(330, 560, 360, False)
stick(330, 560, 360, True)
stick(720, 470, 340, False)
stick(720, 650, 340, False)
stick(660, 250, 300, True, angle=-28, lifted=True)
d = ImageDraw.Draw(img)
d.rectangle([0, S - 70, S, S], fill=(10, 8, 6))
d.rectangle([0, S - 70, S, S - 62], fill=(232, 165, 75))
out = os.path.join(os.path.dirname(__file__), "..", "icons")
os.makedirs(out, exist_ok=True)
rgb = img.convert("RGB")
for n in (180, 192, 512):
    rgb.resize((n, n), Image.LANCZOS).save(os.path.join(out, f"icon-{n}.png"), optimize=True)
print("ok")
