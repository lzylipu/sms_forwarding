#!/usr/bin/env python3
"""重新生成 code/web_wall.h（液态玻璃背景壁纸的固件内嵌形式）。

改过壁纸之后跑一次：

    python3 scripts/gen_wallpaper.py      # 先重画 JPEG
    python3 scripts/gen_wallpaper_header.py

为什么不 gzip：JPEG 本身已经是熵编码压缩过的字节流，gzip 只能再挤出 1~2%，
而浏览器解压一张全屏图要额外耗电。固件里 33KB 的裸字节比 32KB 的 gzip 更划算，
所以这里直接按 image/jpeg 原样发（见 code/web_handlers.cpp 的 handleWallpaper）。

为什么只有一张图：ESP32-C3 app 区 1,835,008 B，固件本体已经占 1.5MB。
浅色主题=原图，深色主题=同一张图叠 CSS filter brightness(.30)，
库会把 computed filter 一起画进采样纹理，所以一张图能撑两套主题。
"""
import hashlib
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "scripts" / "glass" / "wallpaper.jpg"
OUT = ROOT / "code" / "web_wall.h"


def main() -> None:
    jpg = SRC.read_bytes()
    lines = []
    for i in range(0, len(jpg), 20):
        lines.append("  " + ",".join(str(b) for b in jpg[i:i + 20]) + ",")

    OUT.write_text(
        f"""// 自动生成，别手改：python3 scripts/gen_wallpaper_header.py
// 源：scripts/glass/wallpaper.jpg（由 scripts/gen_wallpaper.py 程序化生成）
// 原始 {len(jpg)} B，直接以 image/jpeg 发送，不 gzip。
#ifndef WEB_WALL_H
#define WEB_WALL_H

#include <stdint.h>

#define WALL_JPEG_LEN {len(jpg)}
#define WALL_JPEG_MD5 "{hashlib.md5(jpg).hexdigest()}"

static const uint8_t WALL_JPEG[] PROGMEM = {{
{chr(10).join(lines)}
}};

#endif
""",
        encoding="utf-8",
    )
    print(f"{OUT.relative_to(ROOT)}: jpeg {len(jpg)} B")


if __name__ == "__main__":
    main()
