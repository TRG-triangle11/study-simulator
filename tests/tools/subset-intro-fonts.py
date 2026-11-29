"""
subset-intro-fonts.py — 按引导动画（intro.js）实际用到的字符生成字体子集

为什么子集化：Noto Serif SC 全量 25MB、日/韩各 5-10MB，而引导词云只显示
词库里那几百个字。pyftsubset 只保留用到的字符，每个文件缩到几十 KB，
随网页分发才不会拖慢首屏。

生成的文件（assets/fonts/）：
  intro-serif-cn-{300,400,500,700,900}.woff2   ← Noto Serif SC（可变字体实例化）
  intro-sans-cn-{300,500,700}.woff2            ← 阿里妈妈方圆体（可变字体实例化）
  intro-serif-jp-{400,700}.woff2               ← Noto Serif JP
  intro-sans-jp-400.woff2                      ← Noto Sans JP
  intro-serif-kr-400.woff2                     ← Noto Serif KR
  intro-sans-kr-400.woff2                      ← Noto Sans KR

授权：
  Noto 系列（Serif SC / Serif JP / Sans JP / Serif KR / Sans KR）→ SIL OFL 1.1
  阿里妈妈方圆体 → 阿里妈妈官方「免费商用」授权
  华文中宋 / 方正大标宋 / 汉仪玄宋 / 也字工厂港风宋 / 经典粗宋 / 康熙字典体 /
  TT Commons / Times New Roman 都是各厂商的商业字体，**不在这里子集化**，
  只在 intro.js 的字体栈里引用系统名（本机装了就用原版，不随网页分发）。

用法：python tests/tools/subset-intro-fonts.py
依赖：pip install fonttools brotli
"""
import os
import re
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'assets', 'fonts')
INTRO = os.path.join(ROOT, 'intro.js')

WIN_FONTS = 'C:/Windows/Fonts'
USR_FONTS = os.path.join(os.environ.get('LOCALAPPDATA', ''), 'Microsoft', 'Windows', 'Fonts')
TMP = os.path.join(tempfile.gettempdir(), 'fontsrc')
os.makedirs(TMP, exist_ok=True)

BASE = set('0123456789:.,·—-–/()[]{}&%+*=<>#@!?\'" ')
BASE |= set('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz')


def pool_chars(src, name):
    m = re.search(r'var %s = \[(.*?)\n  \];' % name, src, re.S)
    if not m:
        raise SystemExit('在 intro.js 里找不到词库 ' + name)
    chars = set()
    for word in re.findall(r"'([^']*)'", m.group(1)):
        chars |= set(word)
    return chars


def run(args):
    r = subprocess.run(args, capture_output=True, text=True)
    if r.returncode != 0:
        sys.stdout.write(r.stdout + '\n' + r.stderr + '\n')
        raise SystemExit('命令失败：' + ' '.join(args[:4]))
    return r


def instantiate(src, wght, out):
    run([sys.executable, '-m', 'fontTools.varLib.instancer', src,
         'wght=%d' % wght, '-o', out, '--quiet'])
    return out


def subset(src, chars, out):
    txt = os.path.join(TMP, 'chars.txt')
    with open(txt, 'w', encoding='utf-8', newline='\n') as f:
        f.write(''.join(sorted(chars)))
    run([sys.executable, '-m', 'fontTools.subset', src,
         '--text-file=' + txt,
         '--flavor=woff2',
         '--layout-features=',
         '--name-IDs=*',
         '--drop-tables+=DSIG',
         '--output-file=' + out])
    return out


def kb(p):
    return os.path.getsize(p) / 1024.0


def main():
    with open(INTRO, encoding='utf-8') as f:
        src = f.read()

    cn = pool_chars(src, 'CN') | BASE
    en = pool_chars(src, 'EN') | BASE
    jp = pool_chars(src, 'JP') | BASE
    kr = pool_chars(src, 'KR') | BASE
    # 终态欢迎语 + 品牌字
    cn |= set('欢迎来到自习世界TRG')
    jp |= set('、。「」・ー')
    print('字符数：CN %d / EN %d / JP %d / KR %d' % (len(cn), len(en), len(jp), len(kr)))

    jobs = []

    # ---- 中文衬线：Noto Serif SC 可变字体 → 5 档字重 ----
    vf_serif_cn = os.path.join(WIN_FONTS, 'NotoSerifSC-VF.ttf')
    for w in (300, 400, 500, 700, 900):
        inst = instantiate(vf_serif_cn, w, os.path.join(TMP, 'serif-cn-%d.ttf' % w))
        jobs.append((inst, cn | en, os.path.join(OUT, 'intro-serif-cn-%d.woff2' % w)))

    # ---- 中文黑体：阿里妈妈方圆体可变字体 → 3 档字重 ----
    vf_fang = os.path.join(USR_FONTS, 'AlimamaFangYuanTiVF-Thin-2.ttf')
    for w in (300, 500, 700):
        inst = instantiate(vf_fang, w, os.path.join(TMP, 'sans-cn-%d.ttf' % w))
        jobs.append((inst, cn | en, os.path.join(OUT, 'intro-sans-cn-%d.woff2' % w)))

    # ---- 日文 / 韩文：静态 OTF，直接子集 ----
    jobs.append((os.path.join(TMP, 'NotoSerifJP-Regular.otf'), jp | en,
                 os.path.join(OUT, 'intro-serif-jp-400.woff2')))
    jobs.append((os.path.join(TMP, 'NotoSerifJP-Bold.otf'), jp | en,
                 os.path.join(OUT, 'intro-serif-jp-700.woff2')))
    jobs.append((os.path.join(TMP, 'NotoSansJP-Regular.otf'), jp | en,
                 os.path.join(OUT, 'intro-sans-jp-400.woff2')))
    jobs.append((os.path.join(TMP, 'NotoSerifKR-Regular.otf'), kr | en,
                 os.path.join(OUT, 'intro-serif-kr-400.woff2')))
    jobs.append((os.path.join(TMP, 'NotoSansKR-Regular.otf'), kr | en,
                 os.path.join(OUT, 'intro-sans-kr-400.woff2')))

    total = 0.0
    for s, chars, dst in jobs:
        if not os.path.exists(s):
            raise SystemExit('缺源字体：' + s)
        subset(s, chars, dst)
        n = kb(dst)
        total += n
        print('  %-26s %6.1f KB' % (os.path.basename(dst), n))
    print('字形子集合计 %.1f KB' % total)

    # 授权文本：从字体 name 表抓版权行，附上 OFL 正文
    ofl = os.path.join(OUT, 'OFL-noto-cjk.txt')
    if not os.path.exists(ofl):
        from fontTools.ttLib import TTFont
        f = TTFont(vf_serif_cn, lazy=True)
        copy = f['name'].getDebugName(0) or 'Copyright 2014-2021 Adobe (http://www.adobe.com/)'
        with open(ofl, 'w', encoding='utf-8', newline='\n') as fh:
            fh.write(copy + '\n\nThis Font Software is licensed under the SIL Open Font License, '
                             'Version 1.1.\nhttps://scripts.sil.org/OFL\n')
        print('写入 ' + ofl)


if __name__ == '__main__':
    main()
