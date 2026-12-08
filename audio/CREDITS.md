# 白噪音音源说明

本目录全部是**真实录音**（mp3），供 `ambient.js` 的播放引擎使用。
v2.4.0 起程序合成的噪声引擎已整条删除，没有任何「文件缺席时自动合成」的兜底——
录音拿不到就安静，不再用噪声伪装。

## 入库清单（27 条，约 27 MB）

全部为 44.1 kHz / 立体声 / 128→96 kbps 的 mp3，统一约 **−22 LUFS**、峰值 ≤ −1.5 dBFS。
时长是转码后的实际长度；体积按 96 kbps 计。

| 界面音轨 | 文件 | 原曲目 | 时长 | 体积 |
|---|---|---|---|---|
| 白噪音 | `noise/white-noise.mp3` | white-noise | 9.5 s | 112 KB |
| 吊扇 | `things/ceiling-fan.mp3` | ceiling-fan | 15.6 s | 183 KB |
| 时钟 | `things/clock.mp3` | clock | 16.0 s | 187 KB |
| 风铃 | `things/wind-chimes.mp3` | wind-chimes | 83.0 s | 973 KB |
| 雨声·窗外 | `rain/rain-on-window.mp3` | rain-on-window | 33.2 s | 389 KB |
| 雨声·小雨 | `rain/light-rain.mp3` | light-rain | 149.9 s | 1.7 MB |
| 雨声·大雨 | `rain/heavy-rain.mp3` | heavy-rain | 21.8 s | 256 KB |
| 雨声·打窗 | `rain/heavy-rain-on-glass.mp3` | heavy-rain-on-glass | 39.3 s | 461 KB |
| 雨声·屋檐 | `rain/rain-on-eaves.mp3` | rain-on-eaves | 41.0 s | 480 KB |
| 雨声·伞上 | `rain/rain-on-umbrella.mp3` | rain-on-umbrella | 26.6 s | 311 KB |
| 雨声·帐篷 | `rain/rain-on-tent.mp3` | rain-on-tent | 82.6 s | 968 KB |
| 雨声·叶上 | `rain/rain-on-leaves.mp3` | rain-on-leaves | 42.3 s | 495 KB |
| 雨声·雷雨 | `rain/thunder.mp3` | thunder | 68.6 s | 803 KB |
| 河流 | `nature/river.mp3` | river | 113.5 s | 1.3 MB |
| 湖泊 | `nature/lake.mp3` | lake | 41.5 s | 487 KB |
| 海浪 | `nature/waves.mp3` | waves | 98.7 s | 1.2 MB |
| 篝火 | `nature/campfire.mp3` | campfire | 125.4 s | 1.5 MB |
| 风吹树林 | `nature/wind.mp3` | wind | 73.5 s | 861 KB |
| 呼啸的风 | `nature/howling-wind.mp3` | howling-wind | 52.8 s | 620 KB |
| 田野 | `nature/field.mp3` | field | 6 分 38 秒 | 4.7 MB |
| 丛林 | `nature/jungle.mp3` | jungle | 4 分 27 秒 | 3.1 MB |
| 水滴 | `nature/droplets.mp3` | droplets | 51.8 s | 607 KB |
| 雪 | `nature/walk-in-snow.mp3` | walk-in-snow | 36.7 s | 430 KB |
| 行走·落叶 | `nature/walk-on-leaves.mp3` | walk-on-leaves | 20.6 s | 241 KB |
| 行走·碎石 | `nature/walk-on-gravel.mp3` | walk-on-gravel | 70.9 s | 830 KB |
| 图书馆 | `places/library.mp3` | library | 176.6 s | 2.1 MB |
| 道路 | `urban/road.mp3` | road | 102.4 s | 1.2 MB |

全部按需加载（进 Service Worker 的媒体缓存，不预装整包）。

## 来源与许可

- 大部分录音：**moodist**（https://github.com/remvze/moodist，MIT）的
  `public/sounds/` mp3 原件。
- 补齐的六条（`white-noise` / `howling-wind` / `lake` / `field` /
  `heavy-rain-on-glass` / `rain-on-eaves`）：moodist 仓库里没有（或只有 LFS 指针），
  取自 **XMSLEEP**（https://github.com/Tosencen/XMSLEEP，MIT）的 Ogg 版，本地转 mp3。
- 选择 mp3 而不是 Ogg：Safari / iOS 只认 mp3 与 m4a，Ogg 在苹果设备上会直接哑掉。
- 余下可提取的清单见 `INVENTORY.md`（XMSLEEP 全部 113 条）。

## 做过的处理

只做响度对齐与转码，不改变音色与循环结构（循环用 `AudioBufferSourceNode(loop)`，
原文件本身就是按无缝循环制作的）：

1. 逐条测整体响度（`ffmpeg -af loudnorm=…:print_format=json`），统一拉到约 **−22 LUFS**。
   原文件差异极大：雨打窗 −16.6 LUFS、吊扇 −44.4 LUFS，相差近 28 dB。
2. 太轻的（图书馆 −43.5、叶上雨 −42.8）把增益封顶在 +18 dB，避免把底噪一起抬起来；
   稀疏的音效（时钟、水滴、行走）按听感再压低 2~4 dB，不跟连续雨声抢。
3. 篝火动态特别大（峰值 +0.2 dBFS、整体 −36.6 LUFS）：先过
   `acompressor=threshold=0.05:ratio=3` 再提 18 dB，否则提上来全是爆点。
4. 统一过 `alimiter`（峰值 ≤ −1.5 dBFS），避免 mp3 解码后的过冲削波。
5. 重编码：`libmp3lame -b:a 96k -ar 44100 -ac 2`。

`ffmpeg` 用完即弃，不进仓库（临时用 `npm i @ffmpeg-installer/ffmpeg` 取二进制）。

```bash
# 通用：按测得的 I 值算增益，再限峰
ffmpeg -i in.mp3 -af "volume=-5.5dB,alimiter=limit=0.84:attack=5:release=80:level=false" \
       -c:a libmp3lame -b:a 96k -ar 44100 -ac 2 out.mp3

# 篝火（动态大，先压缩再提）
ffmpeg -i campfire.mp3 \
  -af "acompressor=threshold=0.05:ratio=3:attack=15:release=250,volume=+18dB,alimiter=limit=0.84:attack=5:release=80:level=false" \
  -c:a libmp3lame -b:a 96k -ar 44100 -ac 2 out.mp3
```
