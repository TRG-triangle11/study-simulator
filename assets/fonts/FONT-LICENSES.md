# 引导页词云字体：来源与授权

`intro.js` 的词云会用到中 / 英 / 日 / 韩四种文字、衬线与黑体两类风格。
为了保证**别的设备打开也能显示成同一个样子**，本项目自托管了 13 个字形子集；
同时把本机装过的商业字体写进 Canvas 字体栈，装了就用原版、没装自动回退。

## 一、随项目分发的文件（都在本目录）

| 文件 | 来源字体 | 授权 |
| --- | --- | --- |
| `intro-serif-cn-300/400/500/700/900.woff2` | Noto Serif SC（由 `NotoSerifSC-VF.ttf` 实例化 5 档字重） | SIL OFL 1.1 —— `OFL-noto-cjk.txt` |
| `intro-sans-cn-300/500/700.woff2` | 阿里妈妈方圆体（由 `AlimamaFangYuanTiVF` 实例化 3 档字重） | 阿里妈妈官方「免费商用」授权 |
| `intro-serif-jp-400/700.woff2` | Noto Serif JP | SIL OFL 1.1 —— `OFL-noto-cjk.txt` |
| `intro-sans-jp-400.woff2` | Noto Sans JP | SIL OFL 1.1 —— `OFL-noto-cjk.txt` |
| `intro-serif-kr-400.woff2` | Noto Serif KR | SIL OFL 1.1 —— `OFL-noto-cjk.txt` |
| `intro-sans-kr-400.woff2` | Noto Sans KR | SIL OFL 1.1 —— `OFL-noto-cjk.txt` |

这些文件都是用 `tests/tools/subset-intro-fonts.py` 生成的**字形子集**：只保留
`intro.js` 词库里实际出现的 370 余字，不修改字形轮廓。全量 Noto Serif SC 有 25MB，
整份塞进网页会拖死首屏；子集后每个文件只有几十 KB，13 个合计约 596KB。

阿里妈妈方圆体的用户协议允许免费商用（含嵌入网页），但不允许单独售卖字体文件本身。
本项目只把它当作网页排版的一部分使用，不提供原字体下载。

## 二、只在字体栈里引用、不随项目分发的字体

以下字体都是各厂商的商业字体（或来源不明的试用版），随公开网页分发字体文件会侵权，
因此只在 `intro.js` 的 `FAM` 字体栈里写系统字体名：**用户本机装了就用原版字形，
没装的设备自动回退到上面第一部分的开源子集**，效果不会 404、也不会掉成默认宋体。

| 字体 | 字体栈里的名字 | 用在哪一档 |
| --- | --- | --- |
| 华文中宋 | `STZhongsong` / `华文中宋` | 中文衬线首选 |
| 方正大标宋简体 | `FZDaBiaoSong-B06S` | 中文衬线 |
| 汉仪玄宋 55S | `HYXuanSong 55S` | 中文衬线 |
| 也字工厂港风宋 | `YEFONTGangFengSong` | 中文衬线 |
| 经典粗宋简 | `经典粗宋简` | 中文衬线 |
| 康熙字典体（TypeLand 试用版） | `TpldKangXiDictTrial` | 中文衬线（点缀） |
| 瀞ノグリッチ明朝 H1 | `ToronoGlitchSerif H1 Heavy` | 日文衬线首选 |
| TT Commons | `TT Commons` | 英文无衬线首选 |
| Times New Roman | `Times New Roman` | 英文衬线（各平台系统自带） |
| Batang / Malgun Gothic | `Batang` / `Malgun Gothic` | 韩文衬线 / 黑体（Windows、macOS 自带） |

## 三、改了词库之后

词库在 `intro.js` 的 `CN / EN / JP / KR` 四个数组里。加词、删词之后必须重新生成子集，
否则新字在没装对应字体的设备上会掉成系统默认字体：

```bash
python tests/tools/subset-intro-fonts.py
```

脚本会读 `intro.js` 的词库、提取字符集，再从系统里的
`C:/Windows/Fonts/NotoSerifSC-VF.ttf` 与本机字体目录取源字体。
换机器跑之前把 `FONT_SRC`（放 Noto CJK 静态 OTF 的临时目录）准备好即可，
脚本顶部注释里写了需要的 5 个文件。
