# 用 scripts/icon-source.jpg 生成安卓启动图标（自适应 + 传统 + 圆形）
#   python scripts/make-icon.py
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "android/app/src/main/res"
SRC = ROOT / "scripts/icon-source.jpg"

DENSITIES = {"mdpi": 1.0, "hdpi": 1.5, "xhdpi": 2.0, "xxhdpi": 3.0, "xxxhdpi": 4.0}
SS = 4  # 超采样倍数，让圆角/圆形边缘不毛糙


def square_crop(im: Image.Image) -> Image.Image:
    w, h = im.size
    side = min(w, h)
    left = (w - side) // 2
    # 稍微往上取一点，让脸更居中
    top = max(0, (h - side) // 2 - int(side * 0.02))
    return im.crop((left, top, left + side, top + side))


def rounded(im: Image.Image, radius_ratio: float) -> Image.Image:
    size = im.size[0] * SS
    big = im.resize((size, size), Image.LANCZOS).convert("RGBA")
    mask = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=int(size * radius_ratio), fill=255)
    big.putalpha(mask)
    return big.resize(im.size, Image.LANCZOS)


def circle(im: Image.Image) -> Image.Image:
    size = im.size[0] * SS
    big = im.resize((size, size), Image.LANCZOS).convert("RGBA")
    mask = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(mask)
    d.ellipse([0, 0, size - 1, size - 1], fill=255)
    big.putalpha(mask)
    return big.resize(im.size, Image.LANCZOS)


def main():
    with Image.open(SRC) as raw:
        base = square_crop(raw.convert("RGB"))

    made = []
    for name, scale in DENSITIES.items():
        d = RES / f"mipmap-{name}"
        if not d.exists():
            continue

        # 自适应图标：整张图铺满前景层，由系统遮罩裁形状
        fg_size = int(108 * scale)
        base.resize((fg_size, fg_size), Image.LANCZOS).save(d / "ic_launcher_foreground.png")
        made.append(f"{name}/ic_launcher_foreground.png")

        legacy = int(48 * scale)
        art = base.resize((legacy, legacy), Image.LANCZOS)
        rounded(art, 0.22).save(d / "ic_launcher.png")
        circle(art).save(d / "ic_launcher_round.png")
        made += [f"{name}/ic_launcher.png", f"{name}/ic_launcher_round.png"]

    print(f"已生成 {len(made)} 个图标文件")


if __name__ == "__main__":
    main()
