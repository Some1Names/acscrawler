"""Builds src/fonts/acs-pixel-*.woff2: Kanit (SIL OFL) redrawn on a pixel grid, keeping Thai mark positioning.
Usage: python tools/pixelfont.py   (needs fonttools, brotli, pillow and `npm i -D @fontsource/kanit`)"""
import os
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.basePen import BasePen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from PIL import Image, ImageDraw

GRID, SS, THRESH = 16, 12, 0.46
ROOT = os.path.join(os.path.dirname(__file__), '..')


class Flat(BasePen):
    def __init__(self, gs):
        super().__init__(gs)
        self.contours, self.cur = [], []
    def _moveTo(self, p): self.cur = [p]
    def _lineTo(self, p): self.cur.append(p)
    def _curveToOne(self, a, b, c):
        p = self.cur[-1]
        for i in range(1, 9):
            t = i / 8; u = 1 - t
            self.cur.append(tuple(u**3*p[k] + 3*u*u*t*a[k] + 3*u*t*t*b[k] + t**3*c[k] for k in (0, 1)))
    def _qCurveToOne(self, a, b):
        p = self.cur[-1]
        for i in range(1, 9):
            t = i / 8; u = 1 - t
            self.cur.append(tuple(u*u*p[k] + 2*u*t*a[k] + t*t*b[k] for k in (0, 1)))
    def _closePath(self):
        if len(self.cur) > 2: self.contours.append(self.cur)
        self.cur = []
    _endPath = _closePath


def area(c): return sum(a[0]*b[1] - b[0]*a[1] for a, b in zip(c, c[1:] + c[:1])) / 2


def snap_gpos(font, cell):
    if 'GPOS' not in font: return
    r = lambda v: int(round(v / cell) * cell)
    def walk(o, seen):
        if id(o) in seen or not hasattr(o, '__dict__'): return
        seen.add(id(o))
        for k, v in list(o.__dict__.items()):
            if k in ('XCoordinate', 'YCoordinate', 'XPlacement', 'YPlacement', 'XAdvance', 'YAdvance') and isinstance(v, int): setattr(o, k, r(v))
            elif isinstance(v, list): [walk(i, seen) for i in v]
            elif isinstance(v, dict): [walk(i, seen) for i in v.values()]
            else: walk(v, seen)
    font['GPOS'].ensureDecompiled(recurse=True)
    walk(font['GPOS'].table, set())


def build(subset, weight):
    font = TTFont(os.path.join(ROOT, f'node_modules/@fontsource/kanit/files/kanit-{subset}-{weight}-normal.woff2'))
    upem = font['head'].unitsPerEm; cell = upem / GRID
    gs, glyf, out = font.getGlyphSet(), font['glyf'], {}
    for name in font.getGlyphOrder():
        pen = Flat(gs); gs[name].draw(pen)
        tt = TTGlyphPen(None)
        if pen.contours:
            xs = [p[0] for c in pen.contours for p in c]; ys = [p[1] for c in pen.contours for p in c]
            x0, x1 = int(min(xs)//cell) - 1, int(max(xs)//cell) + 2
            y0, y1 = int(min(ys)//cell) - 1, int(max(ys)//cell) + 2
            im = Image.new('L', ((x1-x0)*SS, (y1-y0)*SS)); d = ImageDraw.Draw(im)
            for c in sorted(pen.contours, key=lambda c: -abs(area(c))):  # outers first; TrueType outers run clockwise
                d.polygon([((p[0]/cell - x0)*SS, (y1 - p[1]/cell)*SS) for p in c], fill=255 if area(c) < 0 else 0)
            small = im.resize((x1-x0, y1-y0), Image.BOX); px = small.load()
            for row in range(small.height):
                col = 0
                while col < small.width:
                    if px[col, row] < THRESH*255: col += 1; continue
                    end = col
                    while end < small.width and px[end, row] >= THRESH*255: end += 1
                    X0, X1 = round((x0+col)*cell), round((x0+end)*cell); Y1, Y0 = round((y1-row)*cell), round((y1-row-1)*cell)
                    tt.moveTo((X0, Y0)); tt.lineTo((X0, Y1)); tt.lineTo((X1, Y1)); tt.lineTo((X1, Y0)); tt.closePath()
                    col = end
        out[name] = tt.glyph()
    for name, g in out.items():
        glyf[name] = g
        adv, _ = font['hmtx'][name]
        g.recalcBounds(glyf)
        font['hmtx'][name] = (int(round(adv/cell)*cell), getattr(g, 'xMin', 0) or 0)
    snap_gpos(font, cell)
    for t in ('fpgm', 'prep', 'cvt ', 'gasp', 'hdmx', 'VDMX', 'LTSH', 'DSIG'):
        if t in font: del font[t]
    for rec in font['name'].names:
        if rec.nameID in (1, 3, 4, 6, 16): rec.string = 'ACSPixel'
    font.flavor = 'woff2'
    dest = os.path.join(ROOT, 'src/fonts'); os.makedirs(dest, exist_ok=True)
    p = os.path.join(dest, f'acs-pixel-{subset}-{weight}.woff2'); font.save(p); print(p, os.path.getsize(p))


for s in ('thai', 'latin'):
    for w in ((500,) if s == 'thai' else (500, 700)): build(s, w)  # bold Thai vowels merge at this size
