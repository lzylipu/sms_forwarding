#!/usr/bin/env python3
"""从一张原始徽章图派生全站要用的 logo 尺寸。

用法：
    python3 scripts/gen_logo.py /path/to/徽章.png

产物（都会覆盖，别手改）：
    assets/logo.png         512×512 透明底，README 顶部 / 文档用
    assets/logo-256.png     256×256，保底给第三方引用的静态地址
    assets/logo-mark.png    256×256，圆形主体（切掉横幅），头像/图标用
    assets/logo-mark-96.png 96×96，UI 品牌位 + favicon 的源文件
    assets/logo-social.png  1280×640，GitHub 仓库社交预览图（Settings → Social preview）
    code/logo_png.h         /logo.png 路由的字节（UI 品牌位 + favicon，96×96）

为什么要在固件里塞一枚 96×96：ESP32-C3 的 app 区只剩 328KB，但 favicon 和
左上角品牌位是"每次打开都要请求"的东西，放外链既不现实（设备在局域网里、
可能没外网）也不安全。96×96 的调色板 PNG 只有几 KB，两处共用一个文件。
96 而不是 32/48：浏览器标签页要 32，品牌位要 2x 的 60px，96 一档全覆盖，
再多存一份纯属浪费 flash。
"""
import pathlib
import sys

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
HEADER = ROOT / "code" / "logo_png.h"

# 96×96：品牌位 36px @2x = 72，favicon 32 也够，留一点余量
UI_SIZE = 96


def cut_background(src: Image.Image) -> Image.Image:
    """把连到画布边缘的近白像素（以及它们连着的整片白底）挖成透明。

    不能用"白色一律透明"：猫脸、手机屏幕、网页窗口、文字都是白的，一刀切会把
    主体挖出窟窿。只做四边泛洪，只有和画布边缘连通的白才是背景。
    再向内收 1px 并羽化，避免原图抗锯齿留下的浅色毛边在深色主题上显成白圈。
    """
    from collections import deque

    im = src.convert("RGBA")
    w, h = im.size
    px = im.load()

    def near_white(p, tol=16):
        return p[0] > 255 - tol and p[1] > 255 - tol and p[2] > 255 - tol

    seen = bytearray(w * h)
    q = deque()
    seeds = [(x, 0) for x in range(w)] + [(x, h - 1) for x in range(w)]
    seeds += [(0, y) for y in range(h)] + [(w - 1, y) for y in range(h)]
    for x, y in seeds:
        if not seen[y * w + x] and near_white(px[x, y]):
            seen[y * w + x] = 1
            q.append((x, y))
    while q:
        x, y = q.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < w and 0 <= ny < h and not seen[ny * w + nx] and near_white(px[nx, ny]):
                seen[ny * w + nx] = 1
                q.append((nx, ny))

    for y in range(h):
        row = y * w
        for x in range(w):
            if seen[row + x]:
                px[x, y] = (0, 0, 0, 0)

    # 收边：alpha 通道 1px 腐蚀，压掉原图的白色抗锯齿环（深色主题上会显成白圈）
    from PIL import ImageFilter

    im.putalpha(im.getchannel("A").filter(ImageFilter.MinFilter(3)))
    return im.crop(im.getbbox())


def circle_only(im: Image.Image) -> Image.Image:
    """只留徽章主体，切掉底部那条"ESP 短信转发器"横幅。

    为什么要切：36px 的品牌位和 favicon 里，那行小字只剩 1~2 像素高，
    必然糊成白色噪点还占掉三分之一高度。带横幅的完整版留给 README 和社交预览图。

    几何是相对量，换图也能用：先按"最宽的那一行"算出徽章圆的圆心和半径 R，
    再取半径 0.664R、圆心略微上移 0.07R 的内切圆——圆的下缘正好落进横幅之前，
    切在卫衣和开发板边缘，看上去是正常的圆形头像，不会切出横线或残留文字。
    """
    from PIL import ImageDraw, ImageFilter

    w, h = im.size
    a = im.getchannel("A").load()
    best_y, best = 0, (0, 0)
    for y in range(h):
        xs = [x for x in range(w) if a[x, y] > 8]
        if xs and xs[-1] - xs[0] > best[1] - best[0]:
            best_y, best = y, (xs[0], xs[-1])
    cx = (best[0] + best[1]) / 2
    R = (best[1] - best[0]) / 2
    r = R * 0.664
    cy = best_y - R * 0.07
    box = (int(cx - r), int(cy - r), int(cx + r), int(cy + r))
    out = im.crop(box).convert("RGBA")

    mask = Image.new("L", out.size, 0)
    ImageDraw.Draw(mask).ellipse((0, 0, out.size[0] - 1, out.size[1] - 1), fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(1.2))  # 边缘羽化，避免硬锯齿
    out.putalpha(Image.composite(out.getchannel("A"), Image.new("L", out.size, 0), mask))
    return out


def save_png(im: Image.Image, path: pathlib.Path, size: int, colors: int | None = None) -> int:
    out = im.resize((size, size), Image.LANCZOS)
    if colors:
        # FASTOCTREE 是唯一能保住 alpha 的量化方式：扁平插画 256 色肉眼无差，
        # 512px 从 376KB 掉到 62KB。MEDIANCUT 会把透明区压成实心，别用。
        out = out.quantize(colors=colors, method=Image.FASTOCTREE, dither=Image.FLOYDSTEINBERG)
    out.save(path, "PNG", optimize=True)
    return path.stat().st_size


def social(logo: Image.Image) -> pathlib.Path:
    """GitHub 社交预览图 1280×640：左 logo 右标题，深蓝渐变底。"""
    from PIL import ImageDraw

    W, H = 1280, 640
    canvas = Image.new("RGB", (W, H))
    d = ImageDraw.Draw(canvas)
    for y in range(H):
        t = y / (H - 1)
        d.line([(0, y), (W, y)], fill=(int(10 + 18 * t), int(26 + 40 * t), int(58 + 60 * t)))

    icon = logo.resize((420, 420), Image.LANCZOS)
    canvas.paste(icon, (90, (H - 420) // 2), icon)

    def text(xy, s, size, fill):
        # 本机没装字体也能出图：直接找系统里任一中文字体
        from PIL import ImageFont

        for cand in (
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            "/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc",
            "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
        ):
            if pathlib.Path(cand).exists():
                d.text(xy, s, font=ImageFont.truetype(cand, size), fill=fill)
                return
        d.text(xy, s, font=ImageFont.load_default(size), fill=fill)

    text((570, 210), "ESP SMS Forwarder", 56, (255, 255, 255))
    text((572, 292), "ESP 短信转发器 — 短信自动转发到微信 / TG / 邮件", 30, (176, 200, 236))
    text((572, 348), "Web UI  ·  10 种推送通道  ·  OTA 双槽回滚  ·  液态玻璃界面", 26, (140, 170, 214))
    p = ROOT / "assets" / "logo-social.png"
    canvas.convert("RGB").quantize(colors=256, method=Image.MEDIANCUT, dither=Image.FLOYDSTEINBERG).save(
        p, "PNG", optimize=True
    )
    return p


def header(png: pathlib.Path) -> None:
    data = png.read_bytes()
    lines = []
    for i in range(0, len(data), 20):
        lines.append("  " + ",".join(str(b) for b in data[i:i + 20]) + ",")
    HEADER.write_text(
        f"""// 自动生成，别手改：python3 scripts/gen_logo.py <徽章图>
// 源：assets/logo-{UI_SIZE}.png，直接以 image/png 发送（见 handleLogo）。
#ifndef LOGO_PNG_H
#define LOGO_PNG_H

#include <stdint.h>

#define LOGO_PNG_LEN {len(data)}
#define LOGO_PNG_SIZE {UI_SIZE}

static const uint8_t LOGO_PNG[] PROGMEM = {{
{chr(10).join(lines)}
}};

#endif
""",
        encoding="utf-8",
    )
    print(f"code/logo_png.h: {len(data)} B")


def main() -> None:
    if len(sys.argv) < 2:
        sys.exit("用法: python3 scripts/gen_logo.py <徽章图.png>")
    src = Image.open(sys.argv[1])
    ASSETS.mkdir(exist_ok=True)
    logo = cut_background(src)
    print("裁剪后", logo.size)

    for size, name, colors in ((512, "logo.png", 256), (256, "logo-256.png", 192)):
        n = save_png(logo, ASSETS / name, size, colors)
        print(f"assets/{name}: {n} B")

    mark = circle_only(logo)
    print("圆形主体", mark.size)
    for size, name, colors in ((256, "logo-mark.png", 192), (UI_SIZE, f"logo-mark-{UI_SIZE}.png", 96)):
        n = save_png(mark, ASSETS / name, size, colors)
        print(f"assets/{name}: {n} B")

    header(ASSETS / f"logo-mark-{UI_SIZE}.png")


if __name__ == "__main__":
    main()
