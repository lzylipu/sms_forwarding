#!/usr/bin/env python3
"""重新生成 code/web_glass.h（液态玻璃库的 gzip 形式）。

改过 scripts/glass/liquidglass.js 或 scripts/glass/glass-init.js 之后跑一次：

    python3 scripts/gen_glass.py

为什么要 gzip：ESP32-C3 只有 4MB flash，app 区 1,835,008 B，固件本体约 1.43MB，
只剩约 390KB 余量。库原文 104KB，gzip 后约 32KB，占 1/4。
页面用 <script type="module" src="/glass.js"> 加载，固件那边按
Content-Encoding: gzip 直接发这段字节（见 code/web_handlers.cpp 的 handleGlassJs）。
"""
import gzip
import hashlib
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "scripts" / "glass"
OUT = ROOT / "code" / "web_glass.h"


def main() -> None:
    bundle = SRC.joinpath("liquidglass.js").read_bytes() + b"\n" + SRC.joinpath("glass-init.js").read_bytes()
    packed = gzip.compress(bundle, 9, mtime=0)  # mtime=0：同样输入得到同样字节，CI 可复现

    lines = []
    for i in range(0, len(packed), 20):
        lines.append("  " + ",".join(str(b) for b in packed[i:i + 20]) + ",")

    OUT.write_text(
        f"""// 自动生成，别手改：python3 scripts/gen_glass.py
// 源：scripts/glass/liquidglass.js + scripts/glass/glass-init.js
// 原始 {len(bundle)} B → gzip {len(packed)} B，浏览器按 Content-Encoding: gzip 解压。
#ifndef WEB_GLASS_H
#define WEB_GLASS_H

#include <stdint.h>

#define GLASS_JS_GZ_LEN {len(packed)}
#define GLASS_JS_MD5 "{hashlib.md5(bundle).hexdigest()}"

static const uint8_t GLASS_JS_GZ[] PROGMEM = {{
{chr(10).join(lines)}
}};

#endif
""",
        encoding="utf-8",
    )
    print(f"{OUT.relative_to(ROOT)}: bundle {len(bundle)} B -> gzip {len(packed)} B")


if __name__ == "__main__":
    main()
