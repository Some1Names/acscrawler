import { useEffect, useRef } from 'react';
import { DeadlineDemon, GhostTeammate, SyntaxBug, Locker, DungeonMap, EnemyGroup, CoffeeMachine, type Enemy, type MapEntity } from '../logic.js';
import { SPRITES, type SpriteName } from './art';
import type { Game } from './game';
import { pixelSprite } from './pixel';

const images = Object.fromEntries(Object.entries(SPRITES).map(([k, s]) => [k, pixelSprite(s, 80)])) as Record<SpriteName, HTMLCanvasElement>;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

const enemySprite = (e: Enemy): SpriteName => e instanceof SyntaxBug ? 'bug' : e instanceof GhostTeammate ? 'ghost' : e instanceof DeadlineDemon ? 'clock' : 'exam';
const entitySprite = (e: MapEntity): SpriteName => e instanceof EnemyGroup ? enemySprite(e.enemies[0]) : e instanceof Locker ? 'locker' : e instanceof CoffeeMachine ? 'coffee' : 'stairs';

/* ---------- procedural 64×64 RGB textures ---------- */
const T = 64;
const noise = (x: number, y: number, s = 0) => { const n = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return n - Math.floor(n); };
type RGB = [number, number, number];
function texture(paint: (x: number, y: number) => RGB, grain = 0.06) {
  const t = new Float32Array(T * T * 3);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const c = paint(x, y), k = 1 + (noise(x, y) - 0.5) * grain + (noise(x >> 3, y >> 3, 3) - 0.5) * 0.05;
    for (let i = 0; i < 3; i++) t[(y * T + x) * 3 + i] = c[i] * k;
  }
  return t;
}
const PAPERS: [number, number, number, number, RGB][] = [[12, 12, 12, 9, [245, 240, 220]], [27, 11, 9, 12, [255, 214, 94]], [39, 13, 12, 8, [156, 205, 236]], [14, 24, 8, 7, [246, 160, 150]], [39, 23, 11, 8, [245, 240, 220]]];
/** Each floor has its own paint and its own wall feature. */
interface Theme { top: RGB; stripe: RGB; low: RGB; feature: 'lockers' | 'shelves' | 'menu' | 'racks' | 'clock' }
const THEMES: Theme[] = [
  { top: [222, 211, 184], stripe: [226, 122, 52], low: [70, 116, 110], feature: 'lockers' },
  { top: [204, 184, 152], stripe: [120, 74, 44], low: [96, 62, 46], feature: 'shelves' },
  { top: [236, 214, 160], stripe: [206, 62, 52], low: [214, 208, 190], feature: 'menu' },
  { top: [150, 168, 186], stripe: [64, 196, 190], low: [52, 66, 92], feature: 'racks' },
  { top: [188, 176, 178], stripe: [150, 40, 52], low: [84, 48, 62], feature: 'clock' },
];
function buildWalls(t: Theme) {
  const dark = t.low.map(v => v * 0.75) as RGB;
  const base = (x: number, y: number): RGB => y > 59 ? [52, 48, 48] : y > 58 ? [30, 28, 30] : y > 39 ? (x === 0 ? dark : t.low) : y > 36 ? t.stripe : t.top;
  const features: Record<Theme['feature'], (x: number, y: number) => RGB> = {
    lockers: (x, y) => {
      if (y < 10 || y > 59) return base(x, y);
      const u = x % 16, top = (y - 10) % 25;
      if (u === 0 || top === 0) return [24, 38, 58];
      if (u > 3 && u < 13 && top > 3 && top < 11 && top % 2) return [38, 62, 92];
      if (u > 11 && u < 14 && top > 13 && top < 18) return [225, 190, 90];
      return u === 1 ? [102, 144, 188] : [66, 104, 150];
    },
    shelves: (x, y) => {
      if (y < 6 || y > 59) return base(x, y);
      const row = (y - 6) % 14, shelf = Math.floor((y - 6) / 14);
      if (x < 2 || x > 61 || row > 11) return [84, 50, 30];
      const book = Math.floor((x - 2) / 4), tall = 2 + Math.floor(noise(book, shelf, 3) * 4);
      if (row < tall) return [38, 24, 18];
      if ((x - 2) % 4 === 3) return [30, 18, 14];
      const hue: RGB[] = [[176, 60, 52], [58, 104, 160], [74, 132, 84], [214, 168, 72], [124, 78, 150], [222, 212, 190]];
      return row === tall + 2 ? [240, 220, 160] : hue[Math.floor(noise(book, shelf, 8) * 6)];
    },
    menu: (x, y) => {
      if (x < 6 || x > 57 || y < 6 || y > 34) return base(x, y);
      if (x < 8 || x > 55 || y < 8 || y > 32) return [120, 74, 40];
      if (y > 10 && y < 14 && x > 18 && x < 46) return [255, 214, 94];
      if (y > 15 && (y - 16) % 4 < 2 && x > 11 && x < 13 + noise(y >> 2, 1) * 24) return [226, 232, 222];
      if (y > 15 && (y - 16) % 4 < 2 && x > 44 && x < 52) return [255, 150, 90];
      return [34, 52, 46];
    },
    racks: (x, y) => {
      if (x < 8 || x > 55 || y < 4 || y > 59) return base(x, y);
      if (x < 10 || x > 53) return [22, 26, 36];
      const row = (y - 4) % 8;
      if (row === 0) return [18, 20, 28];
      if (row === 3 && x > 12 && x < 30) return noise(x >> 1, y, 5) > 0.5 ? [90, 240, 170] : [30, 60, 60];
      if (row === 3 && x > 46 && x < 50) return noise(y, 2) > 0.6 ? [255, 120, 80] : [90, 200, 255];
      return row === 1 ? [84, 94, 116] : [52, 60, 80];
    },
    clock: (x, y) => {
      const r = Math.hypot(x - 32, y - 20);
      if (r > 13) return base(x, y);
      if (r > 11) return [40, 34, 38];
      if ((x === 32 && y > 11 && y <= 20) || (y === 20 && x >= 32 && x < 39)) return [30, 26, 30];
      return r > 9 && (x === 32 || y === 20) ? [40, 34, 38] : [244, 238, 222];
    },
  };
  return {
    plain: texture(base),
    feature: texture(features[t.feature]),
    board: texture((x, y) => {
      if (x < 7 || x > 56 || y < 7 || y > 34) return base(x, y);
      if (x < 9 || x > 54 || y < 9 || y > 32) return [118, 76, 42];
      for (const [px, py, w, h, c] of PAPERS) if (x >= px && x < px + w && y >= py && y < py + h) return y === py && x === px + (w >> 1) ? [210, 50, 40] : (y - py) % 2 && x > px && x < px + w - 2 && y > py + 1 ? [c[0] * 0.75, c[1] * 0.75, c[2] * 0.75] : c;
      return [176, 128, 78];
    }),
    window: texture((x, y) => {
      if (x < 10 || x > 53 || y < 8 || y > 35) return base(x, y);
      if (x < 12 || x > 51 || y < 10 || y > 33 || (x > 30 && x < 33) || y === 22) return [190, 186, 176];
      const roof = 26 - Math.floor(noise(x >> 3, 2) * 9);
      if (y > roof) return noise(x >> 1, y >> 1, 9) > 0.72 ? [240, 198, 96] : [18, 24, 44];
      return noise(x, y, 7) > 0.975 ? [230, 235, 255] : [30 + y, 42 + y, 84 + y];
    }, 0),
  };
}
const wallCache = new Map<number, ReturnType<typeof buildWalls>>();
const wallsFor = (floor: number) => {
  const i = (floor - 1) % THEMES.length;
  if (!wallCache.has(i)) wallCache.set(i, buildWalls(THEMES[i]));
  return wallCache.get(i)!;
};
const FLOOR = texture((x, y) => { const e = x % 32 === 0 || y % 32 === 0, d = (x < 32) === (y < 32); return e ? [78, 78, 78] : noise(x, y, 4) > 0.93 ? [104, 112, 112] : d ? [178, 176, 164] : [150, 158, 152]; });
const CEIL = texture((x, y) => x % 32 === 0 || y % 32 === 0 ? [96, 98, 96] : noise(x, y, 6) > 0.95 ? [128, 130, 126] : [160, 162, 156]);

/** Enemy anchor as a fraction of the view width; the HTML name plates use the same value. */
export const enemyX = (i: number, n: number) => 0.5 + (i - (n - 1) / 2) * 0.34;

export default function Dungeon({ game }: { game: Game }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!, g = cv.getContext('2d')!;
    const buf = document.createElement('canvas'), bg = buf.getContext('2d')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let W = 0, H = 0, bw = 0, bh = 0, img!: ImageData, px!: Uint32Array, depth!: Float32Array, raf = 0, last = 0, epoch = -1, combatT = 0;
    let cx = 1.5, cy = 1.5, ca = 0;
    const resize = () => {
      const r = cv.parentElement!.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const dot = Math.max(2, Math.round(Math.min(r.height / 200, r.width / 170))); // one game pixel, in CSS pixels
      W = bw = cv.width = buf.width = Math.ceil(r.width / dot); H = bh = cv.height = buf.height = (Math.ceil(r.height / dot) + 1) & ~1;
      cv.style.width = W * dot + 'px'; cv.style.height = H * dot + 'px';
      img = bg.createImageData(bw, bh); px = new Uint32Array(img.data.buffer); depth = new Float32Array(bw);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(cv.parentElement!);
    resize();

    function rgb(t: Float32Array, i: number, l: number) { // fluorescent light fading into blue night
      const r = Math.min(250, t[i] * l + 5), gr = Math.min(250, t[i + 1] * l * 0.99 + 7), b = Math.min(250, t[i + 2] * l * 0.97 + 13);
      return (255 << 24) | (b << 16) | (gr << 8) | r;
    }

    function world(now: number) {
      const map = game.run.map, WALLS = wallsFor(game.run.floor), flick = still ? 1 : 1 + Math.sin(now / 900) * 0.015 - (now % 7300 < 70 || (now % 7300 > 130 && now % 7300 < 180) ? 0.12 : 0);
      const dim = 1 - combatT * 0.25;
      const dx = Math.cos(ca), dy = Math.sin(ca), plane = Math.min(1, bw / (2 * bh)), vs = (bw / 2) / plane; // vs: wall height in px at distance 1
      const ox = cx - dx * 0.36, oy = cy - dy * 0.36, lx = -dy * plane, ly = dx * plane, mid = bh / 2;
      const lv = Math.min(255, Math.round(250 * flick * (1 - combatT * 0.35))), lampColor = (255 << 24) | (Math.round(lv * 0.92) << 16) | (lv << 8) | lv;
      // floor and ceiling
      for (let y = 0; y < mid; y++) {
        const dist = (vs * 0.5) / (y + 0.5);
        const light = Math.min(1, 1.5 / (0.75 + dist * dist * 0.2)) * flick * dim;
        let wx = ox + dist * (dx - lx) + 0.003, wy = oy + dist * (dy - ly) + 0.003;
        const sx = (2 * dist * lx) / bw, sy = (2 * dist * ly) / bw, a = (mid + y) * bw, c = (mid - 1 - y) * bw;
        for (let x = 0; x < bw; x++) {
          const fx = Math.floor(wx), fy = Math.floor(wy), u = wx - fx, v = wy - fy, i = (((v * T) | 0) * T + ((u * T) | 0)) * 3;
          const lamp = (fx + fy) % 2 === 0; // a ceiling light on every other tile, and its pool on the floor
          const pool = lamp ? 1.12 - ((u - 0.5) * (u - 0.5) + (v - 0.5) * (v - 0.5)) * 0.5 : 0.9;
          px[a + x] = rgb(FLOOR, i, light * 0.78 * pool);
          px[c + x] = lamp && u > 0.3 && u < 0.7 && v > 0.14 && v < 0.86
            ? (u < 0.33 || u > 0.67 || v < 0.17 || v > 0.83 ? 0xff6a6c6a : lampColor)
            : rgb(CEIL, i, light * 0.62 * pool);
          wx += sx; wy += sy;
        }
      }
      // walls (DDA ray casting)
      for (let x = 0; x < bw; x++) {
        const cam = (2 * x) / bw - 1, rx = dx + lx * cam, ry = dy + ly * cam;
        let mx = Math.floor(ox), my = Math.floor(oy), side = 0;
        const ddx = Math.abs(1 / (rx || 1e-9)), ddy = Math.abs(1 / (ry || 1e-9)), stx = rx < 0 ? -1 : 1, sty = ry < 0 ? -1 : 1;
        let sdx = (rx < 0 ? ox - mx : mx + 1 - ox) * ddx, sdy = (ry < 0 ? oy - my : my + 1 - oy) * ddy;
        for (let i = 0; i < 32; i++) {
          if (sdx < sdy) { sdx += ddx; mx += stx; side = 0; } else { sdy += ddy; my += sty; side = 1; }
          if (map.isWall(mx, my)) break;
        }
        const dist = Math.max(0.05, side ? sdy - ddy : sdx - ddx);
        depth[x] = dist;
        let u = side ? ox + dist * rx : oy + dist * ry; u -= Math.floor(u);
        const h = vs / dist, y0 = mid - h / 2, from = Math.max(0, Math.ceil(y0)), to = Math.min(bh, Math.ceil(y0 + h));
        const pickN = noise(mx, my, side + 5);
        const tex = pickN > 0.82 ? WALLS.window : pickN > 0.62 ? WALLS.board : pickN > 0.4 ? WALLS.feature : WALLS.plain;
        const light = Math.min(1, 1.5 / (0.75 + dist * dist * 0.2)) * flick * dim * (side ? 0.8 : 0.95);
        const tx = (u * T) | 0;
        for (let y = from; y < to; y++) {
          const v = (y - y0) / h, i = (((v * T) & 63) * T + tx) * 3;
          px[y * bw + x] = rgb(tex, i, light * (1.05 - v * 0.3));
        }
      }
      for (let y = 0, i = 0; y < bh; y++) for (let x = 0; x < bw; x++, i++) { // ordered dither to a small palette
        const p = px[i], t = BAYER[(y & 3) * 4 + (x & 3)] * 1.25;
        const r = (((p & 255) + t) / 20) | 0, gr = ((((p >> 8) & 255) + t) / 20) | 0, b = ((((p >> 16) & 255) + t) / 20) | 0;
        px[i] = (255 << 24) | (Math.min(255, b * 20) << 16) | (Math.min(255, gr * 20) << 8) | Math.min(255, r * 20);
      }
      bg.putImageData(img, 0, 0);
      g.imageSmoothingEnabled = false;
      g.drawImage(buf, 0, 0, W, H);

      // sprites standing in the corridor, clipped per column by wall depth
      const list: { x: number; y: number; s: SpriteName }[] = [];
      for (const [k, e] of map.entities) {
        const [x, y] = k.split(',').map(Number);
        if (combatT > 0 && e instanceof EnemyGroup && x === game.run.x && y === game.run.y) continue;
        list.push({ x: x + 0.5, y: y + 0.5, s: entitySprite(e) });
      }
      const ex = map.exit;
      if (!map.entityAt(ex.x, ex.y)) list.push({ x: ex.x + 0.5, y: ex.y + 0.5, s: 'stairs' });
      const seen = list.map(o => {
        const rx = o.x - ox, ry = o.y - oy;
        return { ...o, d: rx * dx + ry * dy, side: (-rx * dy + ry * dx) / plane };
      }).filter(o => o.d > (combatT > 0.5 ? 2 : 0.65)).sort((a, b) => b.d - a.d);
      for (const o of seen) {
        const unit = (vs / o.d) * (H / bh), tall = o.s === 'exam' || o.s === 'stairs' ? 0.86 : o.s === 'locker' || o.s === 'coffee' ? 0.74 : 0.62, size = unit * tall;
        const sx = (W / 2) * (1 + o.side / o.d) - size / 2, hover = o.s === 'bug' ? unit * (0.17 + (still ? 0 : Math.sin(now / 260) * 0.02)) : 0;
        const sy = H / 2 + unit / 2 - size * 0.98 - hover, im = images[o.s];
        const l = Math.min(1, 1.5 / (0.6 + o.d * o.d * 0.3)) * dim;
        if (!im.dataset.ready || l < 0.06) continue;
        g.globalAlpha = Math.min(1, l * 1.6);
        g.filter = `brightness(${(0.3 + l * 0.8).toFixed(2)})`;
        const step = Math.max(1, Math.ceil(W / bw));
        for (let x = Math.max(0, Math.floor(sx)); x < Math.min(W, sx + size);) {
          let e = x;
          while (e < Math.min(W, sx + size) && depth[Math.min(bw - 1, Math.floor((e / W) * bw))] > o.d) e += step;
          if (e > x) {
            g.save(); g.beginPath(); g.rect(x, 0, e - x, H); g.clip(); g.drawImage(im, sx, sy, size, size); g.restore();
            x = e;
          } else x += step;
        }
        g.filter = 'none'; g.globalAlpha = 1;
      }
    }

    function fighters(now: number) {
      const c = game.run.combat;
      if (!c || combatT <= 0.01) return;
      const n = c.enemies.length;
      c.enemies.forEach((e, i) => {
        const im = images[enemySprite(e)];
        if (!im.dataset.ready) return;
        const boss = im === images.exam, base = Math.min(H * (boss ? 0.62 : 0.58), W * (n > 1 ? 0.33 : 0.6));
        const hit = now - (game.hits.get(e) ?? -1e9), died = game.deaths.get(e), act = game.acting === e;
        const k = died === undefined ? 0 : Math.min(1, (now - died) / 750);
        if (k >= 1) return;
        const ease = 1 - Math.pow(1 - combatT, 3), bob = still ? 0 : Math.sin(now / 420 + i * 2) * base * 0.018;
        const size = base * (0.75 + ease * 0.25) * (act ? 1.13 : 1) * (game.selected === e ? 1.03 : 1);
        const x = W * enemyX(i, n) + (hit < 240 && !still ? Math.sin(hit / 18) * 4 * (1 - hit / 240) : 0), foot = H * 0.8 + (act ? H * 0.04 : 0);
        g.save();
        g.globalAlpha = ease * (1 - k);
        g.fillStyle = 'rgba(0,0,0,.55)';
        g.beginPath(); g.ellipse(x, foot, size * 0.4, size * 0.07, 0, 0, 7); g.fill();
        if (game.selected === e && n > 1 && !k) { g.strokeStyle = '#ffd75e'; g.lineWidth = 1.5; g.beginPath(); g.ellipse(x, foot, size * 0.44, size * 0.085, 0, 0, 7); g.stroke(); }
        if (hit < 110) g.filter = 'brightness(2.6) saturate(.4)'; else if (k) g.filter = `brightness(${1 - k * 0.7}) sepia(${k})`;
        const lift = im === images.bug ? size * 0.14 : 0;
        g.drawImage(im, Math.round(x - size / 2), Math.round(foot - size * 0.97 - lift + bob + k * size * 0.22), Math.round(size), Math.round(size * (1 - k * 0.22)));
        g.restore();
        if (k && !still) { // torn paper
          g.fillStyle = '#fff6dc';
          for (let p = 0; p < 18; p++) {
            g.globalAlpha = 1 - k;
            const a = noise(p, 1) * 6.28, r = size * (0.1 + noise(p, 2) * 0.5) * k;
            const s = 1 + Math.round(noise(p, 3) * 2);
            g.fillRect(Math.round(x + Math.cos(a) * r), Math.round(foot - size * 0.45 + Math.sin(a) * r - k * size * 0.3), s, s);
          }
          g.globalAlpha = 1;
        }
      });
    }

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (now - last < 24 || !W) return;
      const dt = Math.min(80, now - last); last = now;
      const r = game.run, [fx, fy] = DungeonMap.DIRS[r.dir], ta = Math.atan2(fy, fx);
      const k = epoch !== game.epoch || still ? 1 : 1 - Math.exp(-dt / 75);
      epoch = game.epoch;
      cx += (r.x + 0.5 - cx) * k; cy += (r.y + 0.5 - cy) * k;
      let da = (ta - ca) % (Math.PI * 2);
      if (da > Math.PI) da -= Math.PI * 2; if (da < -Math.PI) da += Math.PI * 2;
      ca += da * k;
      const want = game.mode === 'combat' && game.run.combat ? 1 : 0;
      combatT = still ? want : want ? Math.min(1, combatT + dt / 380) : Math.max(0, combatT - dt / 260);
      world(now);
      fighters(now);
      const v = g.createRadialGradient(W / 2, H * 0.48, H * 0.25, W / 2, H * 0.5, Math.hypot(W, H) * 0.56);
      v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(3,9,14,.74)');
      g.fillStyle = v; g.fillRect(0, 0, W, H);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [game]);
  return <canvas ref={ref} className="view" aria-label="มุมมองในอาคารเรียน" role="img" />;
}

export function Minimap({ game, version }: { game: Game; version: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!, g = cv.getContext('2d')!, m = game.run.map, s = 6;
    cv.width = m.w * s; cv.height = m.h * s;
    g.clearRect(0, 0, cv.width, cv.height);
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (!m.isWall(x, y) && m.seen.has(m.key(x, y))) {
      g.fillStyle = '#5f8a80'; g.fillRect(x * s, y * s, s - 1, s - 1);
    }
    const mark = (x: number, y: number, c: string, shape: 'dot' | 'sq' | 'tri') => {
      const X = (x + 0.5) * s, Y = (y + 0.5) * s, r = s * 0.34;
      g.fillStyle = c; g.beginPath();
      if (shape === 'dot') g.arc(X, Y, r, 0, 7); else if (shape === 'sq') g.rect(X - r, Y - r, r * 2, r * 2); else { g.moveTo(X - r, Y - r); g.lineTo(X + r, Y - r); g.lineTo(X, Y + r); }
      g.fill();
    };
    for (const [k, e] of m.entities) if (m.seen.has(k)) {
      const [x, y] = k.split(',').map(Number);
      if (e instanceof EnemyGroup) mark(x, y, '#ff6a4d', 'dot'); else mark(x, y, e instanceof Locker ? '#ffd75e' : '#5cc8c0', 'sq');
    }
    if (m.seen.has(m.key(m.exit.x, m.exit.y)) && !m.entityAt(m.exit.x, m.exit.y)) mark(m.exit.x, m.exit.y, '#efe2c4', 'tri');
    g.save(); g.translate((game.run.x + 0.5) * s, (game.run.y + 0.5) * s); g.rotate((game.run.dir * Math.PI) / 2);
    g.fillStyle = '#fff6dc'; g.strokeStyle = '#0c1f1b'; g.lineWidth = 0.01;
    g.beginPath(); g.moveTo(0, -s * 0.46); g.lineTo(s * 0.38, s * 0.4); g.lineTo(0, s * 0.2); g.lineTo(-s * 0.38, s * 0.4); g.closePath(); g.fill(); g.stroke(); g.restore();
  }, [game, version]);
  return <canvas ref={ref} width={66} height={66} className="minimap" role="img" aria-label="แผนที่: แดงคือศัตรู ทองคือล็อกเกอร์ ฟ้าคือตู้กาแฟ ขาวคือบันได" />;
}
