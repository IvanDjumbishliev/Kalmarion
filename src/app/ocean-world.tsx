'use client';

import { useEffect, useRef } from 'react';
import { depthAt, metres, milestones, oceanZone, type Descent } from '../lib/depth';

const pixel = 3;
const travel = .54;
const palette: [number, number, number, number][] = [
  [0, 9, 62, 67], [200, 8, 49, 56], [1000, 8, 32, 46], [2500, 12, 24, 45],
  [4000, 16, 20, 38], [6000, 24, 17, 34], [7000, 28, 17, 29],
];

function waterAt(depth: number) {
  const high = palette.findIndex(([limit]) => depth < limit);
  if (high < 1) return palette.at(-1)!.slice(1);
  const a = palette[high - 1];
  const b = palette[high];
  const blend = Math.max(0, (depth - a[0]) / (b[0] - a[0]));
  return a.slice(1).map((value, i) => value + (b[i + 1] - value) * blend);
}

function noise(n: number) {
  const v = Math.sin(n * 127.1 + 17.12) * 43758.5453;
  return v - Math.floor(v);
}

const creatures = [
  ['.....###..', '...######.', '##########', '.#..####..', '.....#....'],
  ['......#......', '....#####....', '.###########.', '#######.#####', '...########..', '.....###.....', '......#......'],
  ['...#####...', '..#######..', '.#########.', '###.#.#.###', '..#.#.#.#..', '..#...#.#..', '..#...#....'],
  ['.......##.....', '.......#......', '...#..#####...', '.#######..###.', '##############', '..#########...', '.....##.......'],
  ['..#...#..', '.###.###.', '..#####..', '.#######.', '#########', '..#.#.#..', '.#..#..#.'],
];

function creature(ctx: CanvasRenderingContext2D, shape: string[], x: number, y: number, scale: number) {
  shape.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) if (row[rx] === '#') {
      ctx.fillRect(Math.floor(x + rx * scale), Math.floor(y + ry * scale), scale, scale);
    }
  });
}

function wall(ctx: CanvasRenderingContext2D, width: number, height: number, camera: number, layer: number, depth: number) {
  const step = layer === 1 ? 3 : 6;
  const base = width * (layer === 1 ? .16 : .10);
  const offset = camera * (layer === 1 ? .6 : 1);
  for (let y = -step; y < height; y += step) {
    const grain = Math.floor((y + offset) / step);
    for (let edge = 0; edge < 2; edge++) {
      const phase = grain + edge * 230 + layer * 45;
      const ridge = Math.sin(phase * .123) * base * .52 + Math.sin(phase * .039) * base * .34;
      const count = Math.max(1, Math.floor(base + ridge + noise(phase) * step));
      const x = edge ? width - count : 0;
      const tint = Math.min(18, Math.floor(depth / 350));
      ctx.fillStyle = layer === 1 ? `rgba(${2 + tint},25,31,.49)` : 'rgba(2,12,20,.91)';
      ctx.fillRect(x, y, count, step + 1);
      const lip = edge ? x : count - step;
      ctx.fillStyle = layer === 1 ? 'rgba(80,177,150,.13)' : 'rgba(111,199,172,.17)';
      ctx.fillRect(lip, y, step, Math.max(1, step - 1));
      if (noise(phase + 2.4) > .84) {
        ctx.fillStyle = depth > 3900 ? '#ba6b7c' : '#479786';
        ctx.globalAlpha = .45;
        ctx.fillRect(Math.round(edge ? x + count * .24 : count * .72), y + 1, step, 1);
        ctx.globalAlpha = 1;
      }
    }
  }
}

function terrain(ctx: CanvasRenderingContext2D, width: number, height: number, camera: number, time: number, anchor: number, depth: number) {
  for (let index = Math.floor((camera - anchor) / 37) - 1; index < Math.ceil((camera + height - anchor) / 37) + 1; index++) {
    const location = index * 37 + anchor - camera;
    if (depth < 850) {
      for (let edge = 0; edge < 2; edge++) {
        const seed = index * 7 + edge * 331;
        const x = edge ? width - (8 + noise(seed) * width * .16) : 8 + noise(seed) * width * .16;
        const length = 11 + noise(seed + 12) * 22;
        for (let segment = 0; segment < length; segment += 3) {
          const sway = Math.sin(segment * .24 + time * .002 + index) * segment * .20;
          const y = Math.floor(location - segment);
          const center = Math.floor(x + sway);
          ctx.fillStyle = segment % 6 === 0 ? '#387d6c' : '#265d59';
          ctx.globalAlpha = .71;
          ctx.fillRect(center - 1, y, 3, 4);
          if (segment % 6 === 0) ctx.fillRect(center - (index % 2 ? 5 : 1), y, 7, 2);
          ctx.globalAlpha = 1;
        }
      }
    }
    const species = depth < 200 ? index % 4 === 0 ? 1 : 0 : depth < 1000 ? 2 : depth < 4000 ? 3 : 4;
    const shape = creatures[species];
    const x = ((noise(index + 300) * width + time * (.003 + noise(index) * .007)) % (width + 54)) - 25;
    ctx.fillStyle = ['#9fd8b6', '#53b5ac', '#8ddcd8', '#877dde', '#cb8492'][species];
    ctx.globalAlpha = .2 + noise(index) * .25;
    creature(ctx, shape, x, location + Math.sin(time / 650 + index) * 3, 1 + Number(index % 5 === 0));
    if (species === 0) {
      creature(ctx, shape, x - 14, location + 5, 1);
      creature(ctx, shape, x - 24, location - 2, 1);
    }
    ctx.globalAlpha = 1;
  }
}

function drawWorld(ctx: CanvasRenderingContext2D, width: number, height: number, depth: number, time: number, anchor: number) {
  const camera = depth * travel / pixel;
  for (let y = 0; y < height; y += 3) {
    const water = waterAt(Math.max(0, depth + (y - anchor) * pixel / travel));
    const exposure = Math.max(0, 1 - y / height) * Math.max(0, 1 - depth / 1250);
    ctx.fillStyle = `rgb(${Math.round(water[0] + exposure * 6)},${Math.round(water[1] + exposure * 26)},${Math.round(water[2] + exposure * 23)})`;
    ctx.fillRect(0, y, width, 3);
  }
  if (depth < 1400) {
    ctx.fillStyle = `rgba(156,218,153,${.11 * (1 - depth / 1400)})`;
    for (let beam = 0; beam < 5; beam++) {
      const top = width * (.12 + beam * .17) + Math.sin(time / 1700 + beam) * 7;
      for (let y = 0; y < height * .8; y += 5) ctx.fillRect(Math.floor(top + y * .21), y, 2 + Math.floor(y * .08), 5);
    }
  }
  wall(ctx, width, height, camera, 1, depth);
  terrain(ctx, width, height, camera, time, anchor, depth);
  wall(ctx, width, height, camera, 2, depth);
  for (let i = 0; i < 145; i++) {
    const x = (noise(i * 3) * width + Math.sin(time / 1550 + i) * 5 + width) % width;
    const cycle = noise(i + 600) * height - camera * (1 + noise(i + 60) * .3) - time * (.003 + noise(i) * .013);
    const y = (cycle % height + height) % height;
    ctx.fillStyle = i % 9 === 0 ? 'rgba(200,254,217,.49)' : 'rgba(159,222,210,.23)';
    ctx.fillRect(Math.floor(x), Math.floor(y), i % 14 === 0 ? 2 : 1, i % 9 === 0 ? 2 : 1);
  }
}

export function OceanWorld({ depth, descent, reduced, instruments }: {
  depth: number; descent: Descent | null; reduced: boolean; instruments: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const reading = useRef<HTMLSpanElement>(null);
  const zone = useRef<HTMLSpanElement>(null);
  const state = useRef({ depth, descent, reduced });
  useEffect(() => { state.current = { depth, descent, reduced }; }, [depth, descent, reduced]);

  useEffect(() => {
    const element = canvas.current;
    const world = root.current;
    const ctx = element?.getContext('2d', { alpha: false });
    if (!element || !ctx || !world) return;
    let frame = 0;
    let last = -Infinity;
    let drawn = -1;
    let ratio = .49;
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const resize = () => {
      ratio = Number.parseFloat(getComputedStyle(world).getPropertyValue('--world-anchor')) / 100 || .49;
      element.width = Math.ceil(world.clientWidth / pixel);
      element.height = Math.ceil(world.clientHeight / pixel);
      drawn = -1;
    };
    const observer = new ResizeObserver(resize);
    observer.observe(world);
    resize();
    const render = (now: number) => {
      if (now - last >= 30) {
        const { depth: target, descent: active, reduced: local } = state.current;
        const quiet = local || media.matches;
        const current = quiet || !active ? target : depthAt(active, now);
        const integer = Math.round(current);
        if (!quiet || integer !== drawn || (reading.current && reading.current.textContent !== metres.format(integer) + ' m')) {
          world.style.setProperty('--camera-travel', `${current * travel}px`);
          drawWorld(ctx, element.width, element.height, current, quiet ? 0 : now, element.height * ratio);
          if (reading.current) reading.current.textContent = metres.format(integer) + ' m';
          if (zone.current) zone.current.textContent = oceanZone(integer);
          drawn = integer;
        }
        last = now;
      }
      frame = requestAnimationFrame(render);
    };
    frame = requestAnimationFrame(render);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, []);

  return <div ref={root} className="ocean-world">
    <canvas ref={canvas} aria-hidden="true" />
    {instruments && <>
      <div className="depth-markers" aria-hidden="true">
        {Array.from({ length: 28 }, (_, i) => (i + 1) * 250).map((value) =>
          <span key={value} className="depth-tick" style={{ '--tick': `${value * travel}px` } as React.CSSProperties}>{metres.format(value)} m</span>)}
        {milestones.map(({ depth: value, label }) => <span className="depth-discovery" key={value}
          style={{ '--tick': `${value * travel}px` } as React.CSSProperties}>{metres.format(value)} m <span>{label}</span></span>)}
      </div>
      <div className="depth-instrument"><span ref={zone}>{oceanZone(depth)}</span><strong><span ref={reading}>{metres.format(depth)} m</span></strong></div>
    </>}
  </div>;
}
