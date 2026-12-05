#!/usr/bin/env python3
"""生成抽象沙丘壁纸（macOS 风格），供液态玻璃采样。

为什么是"生成"而不是打包照片：固件 app 区只剩 360KB，一张 1280×720 的照片
q52 就要 115KB；同样尺寸的平滑渐变图 q80 只要 40KB 上下。玻璃只需要"有结构的
大色块 + 硬边山脊"来显出折射，照片级的细节是浪费 flash。

用法：python3 scripts/gen_wallpaper.py [输出目录]
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

W, H = 1280, 720


def vgrad(size, top, bottom):
    w, h = size
    img = Image.new("RGB", (1, h))
    d = ImageDraw.Draw(img)
    for y in range(h):
        t = y / max(1, h - 1)
        d.point((0, y), tuple(round(top[i] + (bottom[i] - top[i]) * t) for i in range(3)))
    return img.resize((w, h), Image.Resampling.BILINEAR)


def dgrad(size, left, right):
    w, h = size
    img = Image.new("RGB", (w, 1))
    d = ImageDraw.Draw(img)
    for x in range(w):
        t = x / max(1, w - 1)
        d.point((x, 0), tuple(round(left[i] + (right[i] - left[i]) * t) for i in range(3)))
    return img.resize((w, h), Image.Resampling.BILINEAR)


def ridge_points(base, amp, phase, freq, h=H):
    pts = []
    for x in range(-20, W + 20, 6):
        y = (base
             + amp * (0.62 * __import__("math").sin((x + phase) * freq)
                      + 0.30 * __import__("math").sin((x + phase) * freq * 3.7 + 1.1)
                      + 0.18 * __import__("math").sin((x + phase) * freq * 8.3 + 2.3)))
        pts.append((x, y))
    pts += [(W + 20, h + 40), (-20, h + 40)]
    return pts


def dune(canvas, base, amp, phase, freq, top, bottom, shade=(1.0, 1.0), rim=(255, 246, 228), rim_a=110):
    pts = ridge_points(base, amp, phase, freq)
    mask = Image.new("L", (W, H), 0)
    ImageDraw.Draw(mask).polygon(pts, fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(0.7))
    fill = vgrad((W, H), top, bottom)
    # 横向明暗：让每条沙脊一侧受光、一侧进阴影，折射扫过时能看出体积
    shadeL = tuple(round(c * shade[0]) for c in top)
    shadeR = tuple(round(c * shade[1]) for c in bottom)
    vol = dgrad((W, H), shadeL, shadeR)
    fill = Image.blend(fill, Image.blend(fill, vol, 0.55), 0.75)
    canvas.paste(fill, (0, 0), mask)

    # 脊线受光：沿山脊画一条亮边。玻璃只在有硬边的地方显出折射，
    # 一条清晰的亮脊线比整片渐变有用得多，也是 macOS 沙丘壁纸的关键质感。
    line = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ld = ImageDraw.Draw(line)
    ld.line(pts[:len(pts) - 2], fill=rim + (rim_a,), width=3, joint="curve")
    line = line.filter(ImageFilter.GaussianBlur(1.2))
    canvas.paste(Image.alpha_composite(canvas.convert("RGBA"), line).convert("RGB"), (0, 0))


def main():
    # 默认写到 scripts/glass/，跟 liquidglass.js / glass.css 放一起；
    # 生成后跑 scripts/gen_wallpaper_header.py 把字节编进 code/web_wall.h。
    out = Path(sys.argv[1] if len(sys.argv) > 1 else "scripts/glass")
    out.mkdir(parents=True, exist_ok=True)

    img = vgrad((W, H), (186, 214, 240), (247, 231, 203))
    # 天际暖光
    glow = Image.new("RGB", (W, H), (0, 0, 0))
    gd = ImageDraw.Draw(glow)
    cx, cy, r = int(W * 0.78), int(H * 0.10), int(W * 0.42)
    for i in range(24, 0, -1):
        a = i / 24
        gd.ellipse([cx - r * a, cy - r * a * 0.8, cx + r * a, cy + r * a * 0.8],
                   fill=(int(255 * (1 - a) * 0.20), int(240 * (1 - a) * 0.16), int(210 * (1 - a) * 0.10)))
    img = Image.blend(img, Image.new("RGB", (W, H), (255, 244, 224)), 0.0)
    img = Image.composite(img, Image.blend(img, glow, 0.55), Image.new("L", (W, H), 255))

    dune(img, H * 0.42, 30, 340, 0.0042, (226, 200, 166), (192, 160, 120), (1.10, 0.84), rim_a=95)
    dune(img, H * 0.52, 34, 40, 0.0036, (216, 184, 142), (172, 134, 92), (1.15, 0.78), rim_a=120)
    dune(img, H * 0.64, 38, 720, 0.0031, (198, 158, 110), (144, 106, 66), (1.17, 0.72), rim_a=135)
    dune(img, H * 0.78, 34, 1300, 0.0027, (172, 128, 82), (108, 76, 46), (1.19, 0.68), rim_a=150)
    dune(img, H * 0.92, 26, 2100, 0.0022, (136, 96, 60), (74, 50, 32), (1.20, 0.66), rim_a=90)

    # 曝光：壁纸本身要压到 p90≈195。玻璃的 brightness 是直乘法，
    # 壁纸 216 再 +10% 就顶到 255，整块面板变成白片（这坑在 jav-subtitle 上踩过）。
    img = img.point([round(v * 0.86) for v in range(256)] * 3)

    # 细颗粒：压掉 8bit 渐变的色带
    px = img.load()
    rnd = __import__("random").Random(7)
    for y in range(H):
        for x in range(0, W, 2):
            n = rnd.randint(-3, 3)
            c = px[x, y]
            r, g, b = c[0], c[1], c[2]
            px[x, y] = (max(0, min(255, r + n)), max(0, min(255, g + n)), max(0, min(255, b + n)))

    p = out / "wallpaper.jpg"
    img.save(p, "JPEG", quality=82, optimize=True, progressive=True)
    print(p, p.stat().st_size)


if __name__ == "__main__":
    main()
