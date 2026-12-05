# 📨 短信转发器 / SMS Forwarder

<p align="center">
  <img src="assets/logo.png" width="180" alt="ESP 短信转发器">
</p>

<p align="center">
  <b>一块 ESP32-C3 + 一张流量卡，把手机短信自动推到微信 / 邮件 / Webhook。</b><br>
  An ESP32-C3 board with a 4G module that forwards incoming SMS to WeChat, email or any webhook.
</p>

<p align="center">
  <a href="README_EN.md">English</a> ·
  <a href="#-简介--overview">简介</a> ·
  <a href="#-快速开始--quick-start">快速开始</a> ·
  <a href="#-故障排查--troubleshooting">故障排查</a>
</p>

![status](https://img.shields.io/badge/status-active-success)
![license](https://img.shields.io/badge/license-MIT-blue)
![platform](https://img.shields.io/badge/platform-ESP32--C3-red)
![firmware](https://img.shields.io/badge/firmware-2.3.1-brightgreen)
![ui](https://img.shields.io/badge/UI-liquid--glass-4299e1)

![首页 / Dashboard](assets/home.png)

---

## 📖 简介 / Overview

**中文**

整机成本不到 30 块：ESP32-C3 负责联网和网页控制台，ML307R-DC 负责驻网收短信。设备把收到的短信推到微信（PushPlus / Server酱 / 企业微信机器人）、邮件、Bark、飞书、钉钉或任意 HTTP 接口，同时存一份到本地收件箱。

不需要装 Arduino IDE：从 Releases 下载**单个 `.bin`**，一条 `esptool` 命令写到 `0x0` 即可；之后的升级在设备网页里上传同一个 `.bin` 就行，配置和收件箱都不丢，出问题自动回滚。

**English**

Under $5 of hardware: an ESP32-C3 runs the web console and WiFi, an ML307R-DC module holds the SIM and receives SMS. Every incoming message is forwarded to WeChat (PushPlus / ServerChan / WeCom bot), email, Bark, Feishu, DingTalk or any HTTP endpoint, and archived locally.

No Arduino IDE required — flash it from the browser, then upgrade by uploading a single `.bin` in the device's own web UI. Config and inbox survive upgrades, failed boots roll back automatically.

---

## ✨ 特性 / Features

- 📲 **免 IDE 刷机** — 整机固件是**单个 `.bin`**，`0x0` 一次写完全部分区；不需要 Arduino IDE，也不需要额外下载 bootloader / 分区表
- 🔄 **双系统槽 OTA** — 网页上传 `.bin` 即升级（整包与纯应用镜像自动识别），保留 WiFi / 推送 / 邮件 / 收件箱；连续 3 次启动失败自动回滚
- 📶 **真配网流程** — 首刷后设备是空配置，开无密码热点并启动强制门户（captive portal），手机连上自动弹配网页
- 🧠 **短信不丢** — 单串口调度器（URC 与 AT 响应不抢缓冲区）、长短信合并、模组存储自动归档清空
- ⚡ **主循环不卡** — 推送与邮件在独立后台任务里发，发短信是状态机；慢网络也不会让网页转圈或丢短信
- 🗂️ **本地收件箱** — LittleFS 存 300 条，支持分页、搜索、已读标记、删除
- 🔀 **10 种推送方式** — 5 个通道可同时启用，字段随类型自动切换，每个通道带「发送测试消息」
- 📮 **邮件转发** — SMTP（ReadyMail），支持 SSL/STARTTLS
- 🖥️ **玻璃拟态控制台** — 首页聚合全部状态 + 快捷操作 + 直接发短信，其余功能独立分页；深浅双主题，手机端自适应
- 🔐 **页面登录** — Cookie 会话（HttpOnly，7 天）+ CSRF 双提交校验，不再弹浏览器原生认证框
- 🛡️ **可选证书校验** — 填了 TLS 根证书就真校验证书链（SMTP / HTTPS 推送），不填也会在页面上写明风险
- 📩 **远程管理** — 管理员号码发 `STATUS` / `WIFI` / `LOG` / `SMS:` / `RESET` / `HELP`，结果邮件回执
- 🧪 **网络自测** — 模组侧 `AT+MPING` 实测连通性，默认 `223.5.5.5`，可自定义目标与次数
- 🛠️ **CI 出包** — GitHub Actions 锁定版本编译，打 tag 自动发 Release

---

## 🚀 快速开始 / Quick Start

### 1️⃣ 准备硬件 / BOM

| 部件 | 型号 | 必需 |
|---|---|---|
| 主控 | ESP32-C3 SuperMini（4MB Flash） | ✅ |
| 4G 模组 | ML307R-DC 核心板（板载 Nano SIM 槽） | ✅ |
| 天线 | 4G FPC 天线，接模组 IPEX 座 | ✅ |
| SIM 卡 | 移动 / 联通 / 电信，开通短信功能即可 | ✅ |

> 💡 不需要流量套餐也能收短信；但「网络自测」和模组侧查询会走一点点流量，介意的话把数据连接关掉（固件默认 `AT+CGACT=0,1` 已关闭数据）。

### 2️⃣ 接线 / Wiring

```
┌───────────────────────────────────────────────┐
│   ESP32-C3 SuperMini      ML307R-DC 核心板     │
│ ┌───────────────────┐    ┌─────────────────┐  │
└─┼─ GPIO5 (MODEM_EN) │    │                 │  │
  │       GPIO3 (TX) ─┼───►│ RX              │  │
  │                   │    │             EN ─┼──┘
  │       GPIO4 (RX) ◄┼────┤ TX              │
  │              GND ─┼────┤ GND             │
  │               5V ─┼────┤ VCC (5V)        │
  └───────────────────┘    └─────────────────┘
```

ESP32 通过 USB 供电和刷机；模组跑出厂 AT 固件，不用动。

### 3️⃣ 刷固件 / Flash

**方式 A — 命令行（推荐）**

```bash
# 1. 从 Releases 下载 sms_forwarding.bin
#    https://github.com/lzylipu/sms_forwarding/releases/latest
# 2. 一条命令写完整片（Windows 串口如 COM4，Linux/macOS 如 /dev/ttyACM0）
esptool --chip esp32c3 -p COM4 -b 460800 write-flash 0x0 sms_forwarding.bin
```

`sms_forwarding.bin` 是**整包**：bootloader、分区表、应用都在里面，从 `0x0` 一次写完，不需要再单独刷其他文件。

> 💡 首次刷写会覆盖设备原有全部内容；之后在设备网页里「固件升级」上传同一个 `.bin`，只写应用槽，配置和收件箱都保留。

**方式 B — Arduino CLI（自行编译）**

```bash
arduino-cli core install esp32:esp32@3.3.10
arduino-cli lib install "pdulib@0.5.11" "ReadyMail@0.4.2"
arduino-cli compile --fqbn esp32:esp32:makergo_c3_supermini \
  --build-property "upload.maximum_size=1835008" --output-dir out ./code
```

### 4️⃣ 配网 / Provision

刷完是「空机」——里面没有任何 WiFi 信息：

1. 上电后设备**立刻**开无密码热点 `SMS-FWD-XXXX`
2. 手机连上会自动弹「登录网络」，点开就是配网页；没弹就直接开 `http://192.168.4.1`
3. 页面进来自动扫描，选一个 **2.4G** 网络 → 填密码 → 连接并保存
4. 成功后设备重启连上路由器，热点关闭，页面显示新 IP

![配网页 / Provisioning](assets/provision.png)

> ⚠️ 只支持 2.4G 频段。5G SSID 扫得到但连不上。

### 5️⃣ 登录 / Sign in

浏览器打开设备 IP → 跳转登录页，默认账号 `admin`，默认密码 `admin123`。

**第一次登录后请立刻到「账号」页改掉。** 会话存在 RAM，设备重启需重新登录。

![登录页 / Login](assets/login.png)

### 6️⃣ 配一条推送 / Add a channel

「推送通道」→ 选方式（比如 PushPlus）→ 只填它要的字段（Token）→ 点该通道的「**发送测试消息**」。

页面会先静默保存，再让设备真发一条测试消息，直接给成功/失败结论——不用等真短信来验证。

测试消息的标题是「**[测试] 推送通道「通道1」连通正常**」，不会伪装成真实短信；真实短信的标题是「短信来自: 号码」，正文带「短信时间」。想预览真实短信在手机上长什么样，可以调 `POST /push/test?ch=0&async=1&raw=1`（见 [API 文档](docs/API.md)）。

![推送通道 / Push channels](assets/push.png)

---

## 🖥️ 设备网页 / Web Console

**首页**把所有状态聚在一屏：蜂窝信号、收件箱、运行时长、空闲内存、运营商 / SIM / 制式 / CSQ / RSRP / RSRQ / TAC / 小区 / 模组时间、转发与存储占用、6 个快捷操作、直接发短信、最近 3 条短信。

其余功能各自独立分页：**收件箱 / 推送通道 / 邮件通知 / 管理员&黑名单 / 网络与信号 / WiFi 配网 / 模组控制 / 系统日志 / 固件升级 / 账号**。

![WiFi 页 / WiFi](assets/wifi.png)

- 浅色 / 深色双主题，液态玻璃外壳：材质由 WebGL 折射层绘制（不是 `backdrop-filter` 毛玻璃），22px 圆角
- 背景壁纸在浏览器里用 canvas 现画（0 字节固件成本）：斜向光带 + 山脊剪影 + 低太阳，透镜扫过时能看出折射
- 玻璃库 gzip 后 ~32KB 存进固件，页面用 `<script type="module" src="/glass.js">` 加载
- 按钮统一 `auto-fit` 网格，不会出现「三个挤一排、第四个单独换行」
- 手机端导航变成横向可滑动文字条，卡片单列；导航条和选中项是同一套玻璃透镜

---

## 📮 推送与转发 / Push & Email

| 方式 | 需要配置 | 备注 |
|---|---|---|
| POST JSON | 推送地址 | 通用接口，body 为 `{sender,message,timestamp}` |
| Bark | Bark 地址（含 key） | iOS 推送 |
| GET 请求 | 完整请求地址 | 参数自动 URL 编码 |
| 钉钉机器人 | Webhook 地址 +（可选）加签 Secret | 文本消息 |
| PushPlus | Token +（可选）渠道 wechat/extension/app | 微信推送，HTML 正文 |
| Server酱 | SendKey | 微信推送，Markdown 正文 |
| Telegram Bot | Chat ID + Bot Token | — |
| Gotify | 服务器地址 + 应用 Token | 自建推送 |
| 飞书机器人 | Webhook 地址 | 文本消息 |
| 自定义模板 | 推送地址 + 请求体模板 | `{sender}` `{message}` `{timestamp}` |

**邮件**：支持 SMTP + SSL/STARTTLS，四个字段（服务器 / 端口 / 账号 / 授权码）+ 收件地址配齐后自动启用，配置不全自动跳过并写日志。

**TLS 证书校验（可选）**：「邮件通知」页底部有个「TLS 根证书（PEM）」框，SMTP 与 HTTPS 推送共用：

- 留空 → 只加密、不校验证书。适合家用局域网，页面会明确写出这个风险。
- 粘贴 CA 的 PEM → 走 `setCACert()` 真正校验证书链，防中间人。

> 想让 https 推送严格可信就把证书填上；只关心能不能收到消息的话留空即可。

**管理员远程指令**（从已登记的管理员号码发短信给本机）：

| 指令 | 作用 |
|---|---|
| `SMS:号码:内容` | 让设备替你发一条短信 |
| `STATUS` | 运行状态摘要（在线时长、内存、信号、收件箱） |
| `WIFI` | 当前 WiFi 与 IP |
| `LOG` | 最近 20 条设备日志 |
| `RESET` | 重启设备 |
| `HELP` | 列出全部指令 |

所有指令的执行结果都**通过邮件回执**，不回复短信（避免扣费）。所以远程管理依赖 SMTP 配好。

---

## 🧪 硬件能力实测 / Hardware Capability

在真实设备（ESP32-C3 SuperMini + ML307R-DC，模组固件 `ML307R-DC-MBRH0S00`）上逐条 `AT+XXX=?` 探测：

| 能力 | 结论 | 说明 |
|---|---|---|
| 短信收发 / PDU 模式 | ✅ 已用 | 长短信自动合并 |
| 模组侧短信存储 180 条 | ✅ 已用 | 后台自动归档清空 |
| 状态报告 `+CDS` | ✅ 可用 | 默认关闭 |
| 小区 / 跟踪区 / 制式 | ✅ 已用 | `+CEREG=2` 主动上报 |
| 模组时钟 `+CCLK` | ✅ 已用 | UTC + 时区换算成本地时间 |
| 芯片温度 | ⚠️ 不可用 | `+MCHIPINFO="temp"` 返回 `-1`，这版硬件无传感器 |
| `MADC` 两路 ADC | ✅ 可用 | 可接电池电压 / 热敏电阻 |
| `MGPIO` 4 个 IO | ✅ 可用 | 可接继电器、门磁 |
| `MLED` | ✅ 可用 | 模组板载 LED |
| `MNTP` / `MHTTP` / `MQTT` | ✅ 可用 | 模组侧可直接联网 |
| 模组 FOTA | ✅ 可用 | 支持差分与回滚，本项目未采用 |
| USSD（`*100#`） | ❌ 不支持 | `+CUSD` 返回 ERROR |
| 语音 / 来电显示 | ❌ 不支持 | `+CLIP` `+CLCC` `+CCWA` 全部 ERROR |
| LBS / 基站定位 | ❌ 不支持 | 仅 OpenCPU 方案才有 |
| GNSS / GPS | ❌ 不支持 | 该型号无定位硬件 |
| `AT+CLAC` 列出全部指令 | ❌ 不支持 | 只能逐条探测 |

> 📌 本项目**只做短信接收转发**。多卡、通话、拨号、开放外网接口等不在范围内。

---

## 📁 项目结构 / Structure

```
sms_forwarding/
├── code/                    # Arduino 固件
│   ├── code.ino             # 入口：初始化顺序 + 路由注册 + 主循环任务
│   ├── modem.cpp/.h         # 模组串口调度、AT 收发、URC 解析、短信取回
│   ├── sms_process.cpp/.h   # PDU 解码、长短信合并、转发分发
│   ├── sms_store.cpp/.h     # LittleFS 收件箱（JSONL + 去重 + 压缩）
│   ├── push.cpp/.h          # 10 种推送通道 + SMTP 邮件
│   ├── wifi_manager.cpp/.h  # NVS 凭据、AP/STA 切换、断线重连、看门狗
│   ├── portal.cpp/.h        # 强制门户：通配 DNS + 探测路径跳转
│   ├── ota.cpp/.h           # 双槽 OTA、启动计数、自动回滚
│   ├── web_handlers.cpp/.h  # 路由与接口实现、会话认证、分块渲染
│   ├── web_html.cpp         # 控制台页面（内联 CSS/JS，无 CDN）
│   ├── web_pages_a.cpp      # 登录页 / 配网页
│   ├── web_glass.h          # 自动生成：液态玻璃库 gzip 字节（scripts/gen_glass.py）
│   ├── web_wall.h           # 自动生成：背景壁纸 JPEG 字节（scripts/gen_wallpaper_header.py）
│   └── partitions.csv       # 双系统槽分区表
├── scripts/
│   ├── package.sh           # 编译产物 → 单个 sms_forwarding.bin
│   ├── gen_glass.py         # 重新生成 code/web_glass.h
│   ├── gen_wallpaper.py     # 程序化生成 scripts/glass/wallpaper.jpg（33KB，无版权素材）
│   ├── gen_wallpaper_header.py  # 壁纸 JPEG → code/web_wall.h
│   ├── sync_glass_css.py    # glass.css → 三个页面字符串（改样式后必跑）
│   ├── patch_glass_edge.py  # 给 liquidglass.js 打"去双层描边"补丁（幂等）
│   ├── gen_logo.py          # 徽章图 → assets/logo*.png + code/logo_png.h
│   └── glass/               # liquidglass.js + glass-init.js + glass.css + wallpaper.jpg（改样式改这里）
├── docs/
│   ├── ARCHITECTURE.md      # 架构与模块说明
│   ├── API.md               # HTTP 接口文档
│   └── REVIEW.md            # 代码审查报告（缺陷清单 + 验证证据 + 已知限制）
├── assets/                  # 文档截图 + logo（logo.png / logo-mark.png / logo-social.png）
└── .github/workflows/build.yml
```

---

## ⚙️ 构建与发版 / Build & Release

```bash
# 本地出包（产物是单个 .bin，0x0 整片可刷，也能直接给设备 OTA）
bash scripts/package.sh out 2.1.6 dist
```

CI（`.github/workflows/build.yml`）：

- 锁定 `esp32:esp32@3.3.10` / `pdulib@0.5.11` / `ReadyMail@0.4.2`
- 每次 push 编译出 `sms_forwarding.bin` 作为 artifact
- 打 `v*` tag → 创建 Release，**只挂这一个 `.bin`**（下载即可 `0x0` 直刷）

改界面的正确顺序（漏一步就是"改了代码但页面没变"）：

```bash
# 1. 改样式：scripts/glass/glass.css（唯一源，别直接改 .cpp 里的 CSS）
python3 scripts/sync_glass_css.py        # → 刷进 3 个页面字符串
# 2. 改材质参数/逻辑：scripts/glass/glass-init.js
python3 scripts/gen_glass.py             # → code/web_glass.h（gzip）
# 3. 改壁纸：scripts/gen_wallpaper.py
python3 scripts/gen_wallpaper_header.py  # → code/web_wall.h
# 4. 库本身有 bug：patch_glass_edge.py（幂等），再回到第 2 步
```

---

## 🔧 故障排查 / Troubleshooting

### 界面踩坑记录（液态玻璃）

| 现象 | 真正的原因 | 改法 |
|---|---|---|
| 侧栏右边缘一条**刺眼的白边**，左/上/下都没有 | 不是 CSS 边框。玻璃 SHADER 在斜面处按 `refraction` 偏移采样，侧栏窄、右边缘正好越过采样边界，最后一截被画成 3px 纯白（255）不透明像素。把 `refraction` 调 0 白边立刻消失，`edgeHighlight` 怎么扫都扫不掉——**先怀疑 refraction，再怀疑 edgeHighlight** | 侧栏单独降到 `refraction:1.5`（面板保持 3.4），再把 `edgeHighlight` 从 0.45 收到 0.15（深色 0.18）。峰值 255 → 205，和左/上边缘的 208 平齐 |
| 边缘像"双层描边"、里面一道细黑线 | 库默认 `innerStroke` + `rim` + `innerGlow` + 被裁的投影垫片叠了四层 | `scripts/patch_glass_edge.py`（幂等）：`innerStroke=0`、描边带限宽 12px、rim 2.5px ×0.60、内发光 3px |
| 切主题**先闪一下白**（亮切暗）或**先黑一下** | ① 壁纸 `filter` 上有 CSS `transition`，中间帧被烘进 canvas；② `getComputedStyle(img).filter` 在 `data-theme` 翻转后**慢一帧** | 去掉 transition；JS 里把 filter 内联到 `<img>`，并让库 `mediaEl.style.filter || computed.filter` 优先读内联值 |
| 切主题颜色**压根不变**，必须刷新才生效 | 全屏压暗层 `.lg-scrim` 是个 DOM 元素，被库当成静态子节点 html-to-image 缓存成位图，改 CSS 变量不会让它失效 | 删掉这个 div（`display:none`），所有压暗都走 `<img>` 的 filter。验收方式：切主题后的截图 **vs 全新加载同一主题**，逐像素差 < 0.05 |
| 手机上点选项卡"不跟手" | 页面里有两个 `<script>` 各自 `new LiquidGlass()` → 12 张画布、每帧画两遍 | 只加载一个 bundle；导航点击只 `mark()` 矩形变了的那个透镜，空闲 1 秒应 0 次重绘 |
| 改了 `glass.css` 页面没变化 | CSS 是内联在三个 `.cpp` 的 raw string 里，不是独立文件 | `python3 scripts/sync_glass_css.py` |
| 浅色主题"亮瞎眼" | 照片壁纸被硬提亮，天光本来就 230，再乘 1.35 就削平到 255 | 用 `tone_map(lo,hi)` 压进固定亮度带，别用 `brightness` 乘法 |
| 面板像"罩了一层白纱"、背景糊 | `blurAmount` 过大（0.10 在大面板上糊掉整张壁纸） | 大面板 0.05，细条（导航/顶栏）0.07~0.09 |

### 图标与 favicon

页面左上角品牌位和浏览器标签页共用同一个 `/logo.png`（96×96 圆形成体，4KB，编在 `code/logo_png.h` 里，由 `handleLogo()` 发）。完整带横幅的徽章只放仓库 `assets/logo.png`（512px，README 顶部用）和 `assets/logo-social.png`（1280×640，GitHub 仓库社交预览图）。

改图流程：

```bash
python3 scripts/gen_logo.py /path/to/新徽章.png   # 自动抠白底、圆形裁切、生成各尺寸 + 刷 logo_png.h
# 然后正常编译即可（web_handlers.cpp 已 include logo_png.h）
```

裁切规则写在脚本里：用"最宽一行"定徽章圆心与半径，取 0.664R 的内切圆，圆下缘刚好落在横幅之前——横幅那行小字在 36px 下必然糊成白点，留着只会显脏。

### 运行问题

| 现象 / Issue | 原因与解决 / Cause & Fix |
|---|---|
| `esptool` 报 `could not open port` | 串口被占用：关掉串口监控 / Arduino IDE / 其他烧录工具；Linux 下确认当前用户在 `dialout` 组 |
| 刷完不进系统、串口一直重启 | 确认写的是 Releases 里的**整包**并且偏移是 `0x0`；不要只写应用镜像到 `0x0` |
| 连上热点不弹配网页 | 部分安卓机不主动探测。手动开 `http://192.168.4.1`，或打开任意 http 网址（门户 DNS 会把它指过来） |
| 扫描不到 WiFi | 只支持 2.4G；也可以直接手输 SSID。若在 AP 模式下扫描不到，先确认固件 ≥ 2.1.1 |
| 登录成功但页面回到登录页 | 固件 < 2.1.2 的 bug（请求头未采集，Cookie 读不到），升级到最新版 |
| 推送收不到 | 用该通道的「发送测试消息」按钮，再点「系统日志」看 `[通道N] 响应码` 与平台返回体；常见是 Token 错、平台额度用完 |
| 明明有短信但页面没收到 | 看「模组短信存储」是否接近 180；满了运营商会拒收，固件会自动归档清空，升级后观察 |
| 微信收不到 PushPlus | 正确填写的是 Token（不是 Topic），渠道填 `wechat` |
| 模组温度显示「不支持」 | 该型号无温度传感器，属正常 |
| 升级后配置丢了 | 只有「整片刷写」（0x0 写入）会清 NVS。用网页「固件升级」上传 `.bin` 不会丢 |
| 发短信提示「网络超时（332）」 | 运营商层面没给回执，最常见是**号码欠费停机**或运营商限流，不是固件问题。给 SIM 充值后立刻恢复；可对照「首页 → 模组短信存储」上方日志里的 `[模组] 短信中心` 是否读到 |
| 写操作返回 403「会话令牌已失效」 | 2.1.6 的 CSRF 保护：页面停留太久或手工用 curl。刷新页面重试；脚本调用要带 `X-CSRF-Token`（值等于 `sid`） |
| 网页点保存没反应、后台日志报「通知队列忙」 | 有短信正在推送/发邮件，等几秒再试。连续积压超过 4 条会丢最早一条，日志有记录 |

---

## 🗺️ 路线图 / Roadmap

- [x] 推送 / 邮件改为异步队列，不再阻塞主循环（2.1.6）
- [x] 主动发短信改异步状态机（2.1.6）
- [x] 接口加 CSRF token，HTTPS 可选证书校验（2.1.6）
- [x] 日志缓冲区加上限（2.1.5）
- [x] 管理员远程指令扩展（2.1.6）
- [ ] WebSocket 替代 3 秒轮询
- [ ] 呼吸灯/蜂鸣器表示未读状态

---

## 🤝 贡献 / Contributing

欢迎 issue 和 PR。提交前请确认：

1. `arduino-cli compile` 通过（板型 `esp32:esp32:makergo_c3_supermini`）
2. 不提交任何真实 WiFi 凭据、Token、内网地址（`code/wifi_config.h` 只放占位符）
3. 前端改动附截图（桌面 + 手机各一张）

---

## 📄 许可证 / License

[MIT](LICENSE)。可自由使用、修改、商用，保留版权声明即可。

---

## 🙏 鸣谢 / Acknowledgments

- 硬件与 AT 指令参考了 ML307R-DC 官方手册
- 依赖开源库：[pdulib](https://github.com/mgaman/PDUlib)（PDU 编解码）、[ReadyMail](https://github.com/mobizt/ReadyMail)（SMTP）、[arduino-esp32](https://github.com/espressif/arduino-esp32)
- 最早版本的思路来自开源项目 [chenxuuu/sms_forwarding](https://github.com/chenxuuu/sms_forwarding)（MIT），本项目在其基础上做了重写（UI、配网、OTA、收件箱、稳定性），按 MIT 保留原作者版权声明，详见 `LICENSE`
