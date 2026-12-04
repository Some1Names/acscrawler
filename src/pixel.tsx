import { useEffect, useRef } from 'react';
import type { Card } from '../logic.js';
import { ICONS, PORTRAITS } from './art';

const load = (svg: string) => new Promise<HTMLImageElement>((ok, bad) => {
  const i = new Image();
  i.onload = () => ok(i); i.onerror = bad;
  i.src = 'data:image/svg+xml,' + encodeURIComponent(svg);
});

/** Hard alpha edges and a small palette: turns an anti-aliased drawing into pixel art. */
function harden(g: CanvasRenderingContext2D, w: number, h: number, step = 28) {
  const d = g.getImageData(0, 0, w, h), p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    if (p[i + 3] < 110) { p[i + 3] = 0; continue; }
    p[i + 3] = 255;
    for (let c = 0; c < 3; c++) p[i + c] = Math.min(255, Math.round(p[i + c] / step) * step);
  }
  g.putImageData(d, 0, 0);
}

export function pixelSprite(svg: string, size: number) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  load(svg).then(im => {
    const g = c.getContext('2d')!;
    g.drawImage(im, 0, 0, size, size);
    harden(g, size, size);
    c.dataset.ready = '1';
  });
  return c;
}

const SKY: Record<Card['type'], [string, string, string, string]> = { // dark to light, then the icon fill
  attack: ['#4a1626', '#8c2531', '#d4502f', '#ffb04a'],
  block: ['#14224a', '#22458a', '#3f86c9', '#a5dcff'],
  heal: ['#0f3b34', '#1c6b4a', '#49a85a', '#c6f08a'],
  utility: ['#2c1650', '#57309a', '#9658d6', '#ffd75e'],
  wild: ['#3a3a52', '#73739a', '#c8c8e6', '#ffffff'],
  friend: ['#0c3a44', '#157a80', '#2fc0b0', '#ffe08a'],
};
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const ART_W = 60, ART_H = 40;
const cache = new Map<string, Promise<HTMLCanvasElement>>();

function cardArt(name: string, type: Card['type']) {
  if (!cache.has(name)) cache.set(name, (async () => {
    const c = document.createElement('canvas'), g = c.getContext('2d')!, [a, b, l, fill] = SKY[type], S = 36;
    c.width = ART_W; c.height = ART_H;
    for (let y = 0; y < ART_H; y++) for (let x = 0; x < ART_W; x++) { // dithered spotlight behind the icon
      const r = Math.hypot((x - ART_W / 2) / 32, (y - ART_H / 2) / 24), v = (1.15 - r) * 2 + (BAYER[(y & 3) * 4 + (x & 3)] / 16 - 0.5);
      g.fillStyle = v > 1.35 ? l : v > 0.55 ? b : a;
      g.fillRect(x, y, 1, 1);
    }
    const svg = (stroke: string, f: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="-5 -5 74 74" color="${f}" fill="none" stroke="${stroke}" stroke-width="4.2" stroke-linejoin="round" stroke-linecap="round">${ICONS[name] ?? ''}</svg>`;
    const layer = async (stroke: string, f: string) => {
      const t = document.createElement('canvas'); t.width = t.height = S;
      const tg = t.getContext('2d')!;
      tg.drawImage(await load(svg(stroke, f)), 0, 0); harden(tg, S, S, 1);
      return t;
    };
    const shade = await layer('#120c1f', '#120c1f'), icon = await layer('#fff8e0', fill);
    const x = (ART_W - S) / 2, y = (ART_H - S) / 2;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1], [0, 2], [1, 2]]) g.drawImage(shade, x + dx, y + dy);
    g.drawImage(icon, x, y);
    return c;
  })());
  return cache.get(name)!;
}

export function CardArt({ card }: { card: Card }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let live = true;
    cardArt(card.name, card.type).then(c => { if (live && ref.current) ref.current.getContext('2d')!.drawImage(c, 0, 0); });
    return () => { live = false; };
  }, [card]);
  return <canvas ref={ref} width={ART_W} height={ART_H} className="art" aria-hidden="true" />;
}

/* ---- tiny bitmap icons ---- */
const BITS: Record<string, string[]> = {
  heart: ['.##.##.', '#######', '#######', '#######', '.#####.', '..###..', '...#...'],
  shield: ['#######', '#######', '#######', '#######', '.#####.', '..###..', '...#...'],
  sword: ['......##', '.....###', '....###.', '#..###..', '.####...', '..##....', '.#.##...', '#...#...'],
  drop: ['...#...', '..###..', '..###..', '.#####.', '#######', '#######', '.#####.'],
  bolt: ['...###', '..###.', '.###..', '######', '..###.', '.###..', '###...'],
  disk: ['########.', '#.####.##', '#.####.##', '#......##', '#########', '##.....##', '##.###.##', '##.....##', '#########'],
  info: ['...##...', '...##...', '........', '..###...', '...##...', '...##...', '...##...', '..####..'],
  coin: ['..###..', '.#####.', '##.#.##', '##.#.##', '##.#.##', '.#####.', '..###..'],
  up: ['...##...', '..####..', '.######.', '########', '...##...', '...##...', '...##...', '...##...'],
  down: ['...##...', '...##...', '...##...', '...##...', '########', '.######.', '..####..', '...##...'],
  left: ['..#.....', '.##.....', '#######.', '.##...##', '..#....#', '.......#', '.......#', '.....##.'],
  right: ['.....#..', '.....##.', '.#######', '##...##.', '#....#..', '#.......', '#.......', '.##.....'],
};
export function Px({ name, className = '' }: { name: keyof typeof BITS & string; className?: string }) {
  const rows = BITS[name], w = rows[0].length, h = rows.length;
  return (
    <svg className={`px ${className}`} viewBox={`0 0 ${w} ${h}`} shapeRendering="crispEdges" aria-hidden="true">
      {rows.flatMap((r, y) => [...r].map((c, x) => c === '#' && <rect key={x + y * w} x={x} y={y} width="1" height="1" />))}
    </svg>
  );
}

const faces = new Map<string, HTMLCanvasElement>();
export function PixelSprite({ name, size = 48 }: { name: string; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!faces.has(name)) faces.set(name, pixelSprite(PORTRAITS[name] ?? PORTRAITS.dev, size));
    const src = faces.get(name)!; let raf = 0;
    const paint = () => {
      if (!src.dataset.ready) { raf = requestAnimationFrame(paint); return; }
      const g = ref.current?.getContext('2d'); g?.clearRect(0, 0, size, size); g?.drawImage(src, 0, 0);
    };
    paint();
    return () => cancelAnimationFrame(raf);
  }, [name, size]);
  return <canvas ref={ref} width={size} height={size} className="sprite" aria-hidden="true" />;
}
