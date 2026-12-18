# 辰笺图标索引（1 / 2 / 3）

> 用户说「图标 1 / 2 / 3」即指下面三套。后续要换图标、改色或取备案，按本表找文件。

## 轮廓（三套完全一致）

缺口环钟：圆环外径 512 画布内半径 169、环宽 54；**右上 1/4（12 点 → 3 点，角度 270°–360°）由彩色段填满**，
段中心线弧长 211.5 + 圆头收口（`stroke-dasharray="211.5 850.4"`、`rotate(279.15 256 256)`），最终是完整闭合的圆环；
指针 12 点与 4 点（stroke 24 圆头，中心圆点 r 18）。maskable 版内容整体缩到 92%，背景满出血。

## 1 · 墨夜（深色模式 / 当前主图标）

- 文件：`../app-icon-512.png`、`../app-icon-192.png`、`../app-icon-maskable-512.png`、`../apple-touch-icon-180.png`、`../app-icon.svg`（矢量源）
- 配色：底 `#1C3D31 → #0A1814`（深墨绿渐变）｜环 `#F1ECDD`（月白）｜右上 1/4 段 `#E9B15F`（琥珀）｜指针 `#FBF7EC`（暖白）｜中心点 `#E9B15F`
- 用途：manifest 图标、桌面 / 安装图标、深色系统下关于页图标（默认）。

## 2 · 素笺（浅色模式）

- 文件：`../app-icon-light-512.png`、`../app-icon-light-192.png`、`../app-icon-light-maskable-512.png`、`../apple-touch-icon-light-180.png`、`../app-icon-light.svg`（矢量源）
- 配色：底 `#F7F1E5 → #E7DCC6`（暖纸渐变）｜环 `#24312B`（墨绿黑）｜右上 1/4 段 `#C0523A`（朱砂）｜指针 `#C0523A`｜中心点 `#C0523A`
- 用途：系统浅色模式（`prefers-color-scheme: light`）下关于页图标动态切换（`app.js` `applyAboutIcon()` / `initAboutIcon()`，初始 `src` 仍是 1 的 `app-icon-192.png`），浅色 apple-touch-icon 链接。

## 3 · 青段（备案，未启用）

- 文件：`icon-3-cyan-512.png`、`icon-3-cyan-192.png`、`icon-3-cyan-maskable-512.png`、`icon-3-cyan-180.png`、`icon-3-cyan.svg`（矢量源）
- 配色：底 `#1C3D31 → #0A1814`（深墨绿渐变）｜环 `#F1ECDD`（月白）｜右上 1/4 段 `#6FC9B9`（青瓷）｜指针 `#E9B15F`（琥珀）｜中心点 `#E9B15F`
- 状态：用户保留作备案（原「A 方案」），不进 manifest / SW 预缓存；要启用时把对应 PNG 覆盖主图标同名文件并同步 `app-icon.svg`。

## 换色 / 重出

SVG 源直接改 `stop-color` / `stroke` / `fill` 即可；改完用无头 Chrome 按 512 / 192 / 180 / 512(maskable) 渲染，
maskable 版给内容组加 `transform="translate(256 256) scale(0.92) translate(-256 -256)"`。
