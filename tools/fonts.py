"""文に使っている字だけを抜き出して、書体を小さくする。

    pip install fonttools brotli
    python tools/fonts.py YujiSyuku-Regular.ttf ShipporiMinchoB1-Regular.ttf

もとの書体は https://github.com/google/fonts の ofl/yujisyuku と ofl/shipporiminchob1 にある。
文(index.html)や js を書きかえて字が増えたら、もう一度これを走らせる。
"""
import pathlib
import re
import sys

from fontTools import subset
from fontTools.ttLib.tables._g_l_y_f import Glyph, GlyphComponent

sys.stdout.reconfigure(encoding="utf-8")
root = pathlib.Path(__file__).resolve().parent.parent
if len(sys.argv) != 3:
    sys.exit(__doc__)

# 頁に出る字だけを数える。注釈の字は入れない
html = (root / "index.html").read_text(encoding="utf-8")
shown = re.sub(r"<script.*?</script>|<!--.*?-->", "", html[html.index("<body>"):], flags=re.S)
for f in (root / "js").glob("*.js"):
    if f.name != "stars.js":
        shown += re.sub(r"/\*.*?\*/|//[^\n]*", "", f.read_text(encoding="utf-8"), flags=re.S)
used = {c for c in shown if ord(c) > 0x7E}
latin = {chr(c) for c in range(0x20, 0x7F)} | set("¯’‘“”–—…·")
kana = {chr(c) for c in (*range(0x3041, 0x3097), *range(0x30A1, 0x30FB))} | set("、。「」・ー　")

# 岸に立つ文字は、名前に使う字だけでよい
figures = set("月白待宵十五夜六立居寝更廿三有明隠り日弓張二一四七八九〇ち")


def add_long_o(font):
    """Bashō や Kenkō の ō は、もとの書体にない。o と長音の線を重ねてつくる"""
    glyf, name = font["glyf"], "omacron"
    o, bar = glyf["o"], glyf["macron"]
    shift = {"o": (0, 0), "macron": (round((o.xMin + o.xMax - bar.xMin - bar.xMax) / 2), 600 - bar.yMin)}
    glyph = Glyph()
    glyph.numberOfContours = -1
    glyph.components = []
    for part, (x, y) in shift.items():
        c = GlyphComponent()
        c.glyphName, c.x, c.y, c.flags = part, x, y, 0x0002 | 0x0004
        glyph.components.append(c)
    font.setGlyphOrder(font.getGlyphOrder() + [name])
    glyf[name] = glyph
    glyph.recalcBounds(glyf)
    for table in ("hmtx", "vmtx"):
        if table in font:
            font[table][name] = font[table]["o"]
    for table in font["cmap"].tables:
        if table.isUnicode():
            table.cmap[ord("ō")] = name


for src, name, chars, features in [
    (sys.argv[1], "yuji-syuku", figures, ""),
    (sys.argv[2], "shippori-mincho", used | latin | kana, "vert,vrt2,kern,liga,ccmp,locl,mark,mkmk"),
]:
    out = root / "fonts" / f"{name}.woff2"
    options = subset.Options(flavor="woff2", layout_features=features.split(","),
                             name_IDs=[0, 1, 2, 3, 4, 5, 6, 13, 14], recalc_bounds=True)
    options.drop_tables += ["DSIG"]
    font = subset.load_font(src, options)
    work = subset.Subsetter(options)
    work.populate(text="".join(chars))
    work.subset(font)
    if "ō" in chars:
        add_long_o(font)
    font["maxp"].maxZones = max(1, font["maxp"].maxZones)       # 0 のままだと Firefox が警告を出す
    missing = "".join(sorted(c for c in chars if ord(c) not in font.getBestCmap()))
    subset.save_font(font, str(out), options)
    print(f"{out.name}: {len(chars)} 字, {out.stat().st_size / 1024:.0f} KB" + (f", 書体にない字 {missing}" if missing else ""))
