# 生成 Android 启动图标与启动图（不需要设计稿）
#   python scripts/make-assets.py
# 图形：深色底 + 金色四芒星，与应用内 brand-mark 一致。
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "android/app/src/main/res"

GOLD = (233, 192, 105)
GOLD_LIGHT = (247, 224, 168)
DARK = (16, 18, 25)
DARK_2 = (27, 31, 44)

DENSITIES = {"mdpi": 1.0, "hdpi": 1.5, "xhdpi": 2.0, "xxhdpi": 3.0, "xxxhdpi": 4.0}


def star_polygon(cx: float, cy: float, r: float):
    """四芒星：斜向收腰，比正菱形更像游戏里的星形标记"""
    k = r * 0.26
    return [
        (cx, cy - r),
        (cx + k, cy - k),
        (cx + r, cy),
        (cx + k, cy + k),
        (cx, cy + r),
        (cx - k, cy + k),
        (cx - r, cy),
        (cx - k, cy - k),
    ]


def radial_glow(size: int, color, alpha: int, radius_ratio: float) -> Image.Image:
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    r = size * radius_ratio
    cx = cy = size / 2
    steps = 26
    for i in range(steps, 0, -1):
        rr = r * i / steps
        a = int(alpha * (1 - i / steps) ** 1.6)
        d.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], fill=color + (a,))
    return layer.filter(ImageFilter.GaussianBlur(size * 0.04))


def icon(size: int, rounded: bool) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    shape = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(shape)
    box = [0, 0, size - 1, size - 1]
    if rounded:
        d.ellipse(box, fill=DARK_2 + (255,))
    else:
        d.rounded_rectangle(box, radius=int(size * 0.24), fill=DARK_2 + (255,))
    # 纵向渐变
    grad = Image.new("RGBA", (size, size))
    gd = ImageDraw.Draw(grad)
    for y in range(size):
        t = y / max(1, size - 1)
        c = tuple(int(DARK_2[i] + (DARK[i] - DARK_2[i]) * t) for i in range(3))
        gd.line([(0, y), (size, y)], fill=c + (255,))
    img.paste(grad, (0, 0), shape)
    img.alpha_composite(radial_glow(size, GOLD, 70, 0.42))

    d = ImageDraw.Draw(img)
    d.polygon(star_polygon(size / 2, size / 2, size * 0.29), fill=GOLD_LIGHT + (255,))
    d.polygon(star_polygon(size / 2, size / 2, size * 0.19), fill=(255, 255, 255, 60))
    return img


def foreground(size: int) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    img.alpha_composite(radial_glow(size, GOLD, 90, 0.34))
    d = ImageDraw.Draw(img)
    d.polygon(star_polygon(size / 2, size / 2, size * 0.26), fill=GOLD_LIGHT + (255,))
    return img


def splash(w: int, h: int) -> Image.Image:
    img = Image.new("RGBA", (w, h), DARK + (255,))
    gd = ImageDraw.Draw(img)
    for y in range(h):
        t = y / max(1, h - 1)
        c = tuple(int(DARK_2[i] + (DARK[i] - DARK_2[i]) * t) for i in range(3))
        gd.line([(0, y), (w, y)], fill=c + (255,))
    s = min(w, h)
    glow = radial_glow(s, GOLD, 80, 0.30)
    img.alpha_composite(glow, (int((w - s) / 2), int((h - s) / 2)))
    d = ImageDraw.Draw(img)
    d.polygon(star_polygon(w / 2, h / 2, s * 0.16), fill=GOLD_LIGHT + (255,))
    return img.convert("RGB")


def main():
    made = 0
    for name, scale in DENSITIES.items():
        d = RES / f"mipmap-{name}"
        if not d.exists():
            continue
        for fname, size, rounded in (
            ("ic_launcher.png", int(48 * scale), False),
            ("ic_launcher_round.png", int(48 * scale), True),
        ):
            icon(size, rounded).save(d / fname)
            made += 1
        fg = d / "ic_launcher_foreground.png"
        if fg.exists():
            foreground(int(108 * scale)).save(fg)
            made += 1

    for splash_png in sorted(RES.glob("drawable*/*splash.png")) + sorted(RES.glob("drawable/splash.png")):
        with Image.open(splash_png) as im:
            w, h = im.size
        splash(w, h).save(splash_png)
        made += 1

    print(f"已生成 {made} 个图片资源")


if __name__ == "__main__":
    main()
