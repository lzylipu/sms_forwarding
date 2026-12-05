#!/usr/bin/env python3
"""把 scripts/glass/glass.css 同步进固件里的三个页面字符串。

改过 glass.css 之后跑一次：

    python3 scripts/sync_glass_css.py

为什么需要这一步：页面是 C++ raw string 字面量（web_html.cpp 的控制台页、
web_pages_a.cpp 的登录页和配网页），CSS 只能内联，没有独立 .css 可请求——
ESP32 上多一个请求就多一份内存和一次握手。所以 glass.css 是唯一源，
这个脚本负责把它刷进三处 /* ===== 液态玻璃外壳 ===== 到 </style> 之间。

玻璃库 JS 是另一条线：scripts/gen_glass.py 生成 code/web_glass.h。
壁纸：scripts/gen_wallpaper.py + scripts/gen_wallpaper_header.py。
"""
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
CSS = ROOT / "scripts" / "glass" / "glass.css"
TARGETS = [ROOT / "code" / "web_html.cpp", ROOT / "code" / "web_pages_a.cpp"]
MARK = "/* ===== 液态玻璃外壳 ====="


def main() -> None:
    css = CSS.read_text(encoding="utf-8").strip()
    total = 0
    for path in TARGETS:
        s = path.read_text(encoding="utf-8")
        n = 0
        pos = 0
        while True:
            start = s.find(MARK, pos)
            if start < 0:
                break
            end = s.find("</style>", start)
            if end < 0:
                sys.exit(f"{path.name} 第 {n + 1} 处找不到 </style>")
            s = s[:start] + css + "\n" + s[end:]
            pos = start + len(css)
            n += 1
        if n == 0:
            sys.exit(f"{path.name} 里没有 {MARK!r}，页面结构没注入？")
        path.write_text(s, encoding="utf-8")
        total += n
        print(f"{path.relative_to(ROOT)}: {n} 处已同步")
    print(f"共 {total} 处，CSS {len(css)} B")


if __name__ == "__main__":
    main()
