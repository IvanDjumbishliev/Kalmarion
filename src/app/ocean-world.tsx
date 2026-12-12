'use client';

import { memo, useEffect, useRef } from 'react';
import { depthAt, metres, milestones, oceanZone, type Descent } from '../lib/depth';

const pixel = 3;
const travel = .54;
const worldScale = travel / pixel;

type Color = [number, number, number];
type Shelf = [depth: number, left: number, right: number];

const water: [number, Color][] = [
  [-260, [40, 112, 106]], [0, [23, 71, 76]], [200, [14, 53, 65]],
  [1000, [11, 33, 54]], [2500, [16, 29, 52]], [4000, [22, 23, 45]],
  [6000, [37, 22, 45]], [7000, [25, 16, 32]],
];

// The shelves are keyed to the same depth coordinates as the discoveries.
const shelves: Shelf[] = [
  [-1700, .13, .17], [-250, .13, .09], [-120, .25, .055], [-40, .16, .075],
  [90, .095, .11], [210, .055, .23], [330, .11, .26], [480, .16, .12],
  [620, .19, .035], [900, .075, .05], [1180, .1, .055], [1520, .17, .11],
  [1850, .07, .19], [2090, .13, .2], [2460, .045, .115], [2780, .055, .1],
  [3180, .12, .035], [3440, .29, .06], [3770, .18, .085], [4000, .11, .155],
  [4380, .055, .205], [4670, .08, .11], [5050, .11, .055], [5440, .16, .07],
  [5760, .105, .225], [6170, .19, .175], [6520, .24, .12], [6850, .16, .24],
  [7160, .3, .19], [7600, .36, .29], [9000, .36, .29],
];

function waterAt(depth: number): Color {
  const high = water.findIndex(([limit]) => depth < limit);
  if (high < 0) return water[water.length - 1][1];
  if (high === 0) return water[0][1];
  const [shallow, a] = water[high - 1];
  const [deep, b] = water[high];
  const t = (depth - shallow) / (deep - shallow);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function noise(n: number) {
  const v = Math.sin(n * 127.1 + 17.12) * 43758.5453;
  return v - Math.floor(v);
}

const herring = ['.o.....', 'o..ooo.', '.oooooo', 'o..ooo.', '.o.....'];
const jelly = [
  '.....oooo.....', '...o*****oo...', '..o********o..', '.o**********o.',
  '.oooooooooooo.', '...o.o..o.o...', '...o..o.o.o...', '....o.o..o....',
  '....o..o.o....', '.....o...o....', '......o.......',
];
const squid = [
  '........ooo..........', '......ooooooo........', '....ooooooooooo......',
  '...oooooooooooooo....', '..ooooooo**ooooooo...', '....ooooooooooooo....',
  '......ooo.ooo.ooo....', '.......oo..oo..oo....', '........oo..oo..oo...',
  '.........oo..ooo.oo..', '...........o....o..o.',
];
const snailfish = [
  '.......oooo..........', '.....ooooooooo.......', '....o**ooooooooo.....',
  '...oooooooooooooo.ooo', '....oooooooooooooooo.', '......oooooooooo..ooo',
  '........ooooo........', '.........oo..........',
];

function sprite(ctx: CanvasRenderingContext2D, shape: string[], x: number, y: number, scale: number, base: string, light = base) {
  shape.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) if (row[rx] !== '.') {
      ctx.fillStyle = row[rx] === '*' ? light : base;
      ctx.fillRect(Math.floor(x + rx * scale), Math.floor(y + ry * scale), scale, scale);
    }
  });
}

function shelfEdge(depth: number, side: 0 | 1, distant: boolean) {
  const z = depth + (distant ? 92 - side * 199 : 0);
  const high = shelves.findIndex(([limit]) => z < limit);
  if (high <= 0) return shelves[high === 0 ? 0 : shelves.length - 1][side + 1];
  const [from, ...top] = shelves[high - 1];
  const [to, ...bottom] = shelves[high];
  const t = (z - from) / (to - from);
  const strata = Math.floor(z / (depth > 4000 ? 54 : 31));
  const fracture = noise(strata + 122 * side) * .022 + noise(Math.floor(strata / 3) + side) * .034;
  return top[side] + (bottom[side] - top[side]) * t + fracture + (distant ? .065 : 0);
}

function strata(ctx: CanvasRenderingContext2D, width: number, height: number, camera: number, distant: boolean) {
  const step = distant ? 4 : 3;
  const start = Math.floor(camera / step) * step;
  for (let worldY = start; worldY < camera + height; worldY += step) {
    const y = Math.floor(worldY - camera);
    const depth = worldY / worldScale;
    const deep = depth >= 4000;
    for (const side of [0, 1] as const) {
      const size = Math.floor(width * shelfEdge(depth, side, distant));
      const x = side === 0 ? 0 : width - size;
      const lip = side === 0 ? size : x;
      ctx.fillStyle = distant ? (deep ? '#2b2640' : '#1a4550') : (deep ? '#101019' : '#071e29');
      ctx.fillRect(x, y, size, step);
      const vein = Math.floor(worldY / (deep ? 12 : 10)) + side * 411;
      if (noise(vein) < .64) continue;
      const facet = Math.max(2, Math.floor(size * (.08 + noise(vein + 3) * .36)));
      ctx.fillStyle = distant ? (deep ? '#44344b' : '#265962') : (deep ? '#322433' : '#164053');
      ctx.fillRect(side === 0 ? lip - facet : lip, y, facet, step);
      if (noise(vein + 60) > .72) {
        const seam = Math.floor(size * noise(vein + 20) * .55);
        ctx.fillStyle = deep ? '#6d4a54' : '#357467';
        ctx.fillRect(side === 0 ? lip - seam - 2 : lip + seam, y, 2, 1);
      }
    }
  }
}

function kelp(ctx: CanvasRenderingContext2D, x: number, y: number, length: number, seed: number, time: number) {
  for (let dy = 0; dy < length; dy += 2) {
    const bend = Math.floor(Math.sin(dy / 15 + seed + time * .0014) * dy * .14);
    ctx.fillStyle = '#0c4851';
    ctx.fillRect(x + bend, y - dy, 2, 2);
    if (dy % 8 === 4) {
      const leaf = 4 + Math.floor(noise(seed + dy) * 7);
      const left = dy % 16 === 4;
      ctx.fillStyle = dy % 16 === 4 ? '#277267' : '#1b5b59';
      for (let offset = 0; offset < leaf; offset += 2) {
        ctx.fillRect(x + bend + (left ? -offset : offset), y - dy - Math.floor(offset / 2), 3, 2);
      }
    }
  }
}

function polyps(ctx: CanvasRenderingContext2D, x: number, y: number, seed: number, deep: boolean) {
  for (let branch = -2; branch <= 2; branch++) {
    const size = 5 + Math.floor(noise(seed + branch) * 12);
    const end = x + branch * 3;
    ctx.fillStyle = deep ? '#6d4b68' : '#786d59';
    ctx.fillRect(x - 2, y - 4, 5, 3);
    ctx.fillRect(end, y - size, 1, size - 2);
    ctx.fillStyle = deep ? '#ad7094' : '#ce9e71';
    ctx.fillRect(end - 1, y - size, 3, 2);
    if (size > 11) ctx.fillRect(end + 1, y - size + 4, 2, 1);
  }
}

function ecology(ctx: CanvasRenderingContext2D, width: number, height: number, camera: number, time: number) {
  const spacing = 42;
  const start = Math.floor((camera - 40) / spacing);
  const end = Math.ceil((camera + height + 40) / spacing);
  for (let cell = start; cell < end; cell++) {
    const worldY = cell * spacing + noise(cell + 17) * 13;
    const depth = worldY / worldScale;
    const y = Math.floor(worldY - camera);
    const side = (cell % 2 + 2) % 2 as 0 | 1;
    const edge = Math.floor(width * shelfEdge(depth, side, false));
    const shore = side === 0 ? edge + 4 : width - edge - 5;
    if (depth < 650) {
      for (let stem = 0; stem < 3; stem++) {
        const x = shore + (side === 0 ? stem * 5 : -stem * 5);
        kelp(ctx, x, y, Math.round(14 + noise(cell + stem) * 31), cell + stem, time);
      }
    } else if (noise(cell + 480) > .32) {
      polyps(ctx, shore, y, cell, depth >= 3200);
    }

    const drift = noise(cell) * (width + 58) + time * (.0025 + noise(cell + 69) * .006);
    const x = drift % (width + 58) - 25;
    const sway = Math.sin(time / 970 + cell) * 3;
    if (depth < 200) {
      ctx.globalAlpha = .68;
      const count = noise(cell + 31) > .6 ? 6 : 3;
      for (let fish = 0; fish < count; fish++) {
        sprite(ctx, herring, x + fish * 7, y + sway + noise(cell + fish + 1) * 15, 1, '#163b45');
      }
    } else if (depth < 1750 && cell % 2 === 0) {
      ctx.globalAlpha = .56;
      sprite(ctx, jelly, x, y + sway, 1, '#3a7d95', '#83b9bc');
    } else if (depth >= 1750 && depth < 5500 && cell % 3 === 0) {
      ctx.globalAlpha = .6;
      sprite(ctx, squid, x, y + sway, width > 200 ? 2 : 1, '#383654', '#8a769b');
    } else if (depth >= 5500 && cell % 2 === 0) {
      ctx.globalAlpha = .67;
      sprite(ctx, snailfish, x, y + sway, 1, '#5d3c59', '#aa6d87');
    }
    ctx.globalAlpha = 1;
  }
}

function entrance(ctx: CanvasRenderingContext2D, width: number, height: number, camera: number, time: number) {
  // The lens of refracted light sits above the sunlit shelf and moves out of view on descent.
  for (let y = 0; y < height; y += 3) {
    const z = camera + y;
    const light = Math.max(0, 1 - (z + 38) / 113);
    if (light === 0) break;
    const bend = z * .49;
    const center = width * .4 + bend;
    const spread = width * .24 + Math.max(0, z) * .42;
    ctx.fillStyle = `rgba(147,223,174,${Math.min(.18, light * .18)})`;
    ctx.fillRect(Math.floor(center - spread), y, Math.ceil(spread * 2), 3);
    ctx.fillStyle = `rgba(188,233,188,${Math.min(.21, light * .18)})`;
    ctx.fillRect(Math.floor(center - spread * .62), y, Math.ceil(spread * 1.16), 3);
    for (let ray = 0; ray < 4; ray++) {
      const shimmer = Math.sin(time / 1300 + ray + z / 45) * 3;
      const x = center + spread * (-.55 + ray * .32) + shimmer;
      ctx.fillRect(Math.floor(x), y, 2 + ray, 3);
    }
  }
}

function depthAtmosphere(ctx: CanvasRenderingContext2D, width: number, height: number, camera: number, time: number) {
  const depth = Math.max(0, (camera + height * .5) / worldScale);
  if (depth < 1_250) {
    const fade = depth < 200 ? .105 : .065 * Math.max(0, 1 - (depth - 200) / 1_050);
    for (let ray = 0; ray < 4; ray++) {
      const drift = ((time * (.003 + ray * .0007) + ray * width * .31) % (width * 1.45)) - width * .22;
      for (let y = 0; y < height; y += 15) {
        const x = drift + y * (.13 + ray * .035);
        ctx.fillStyle = `rgba(${ray % 2 ? '133,217,180' : '155,224,200'},${fade * (1 - y / (height * 1.8))})`;
        ctx.fillRect(Math.floor(x), y, Math.max(2, Math.floor(width * (.018 + ray * .006))), 3);
      }
    }
  } else {
    const deep = depth >= 4_000;
    const hadal = depth >= 6_000;
    const color = hadal ? '207,133,173' : deep ? '143,112,197' : '62,137,168';
    const alpha = hadal ? .075 : deep ? .055 : .035;
    for (let i = 0; i < (hadal ? 18 : 12); i++) {
      const x = Math.floor(noise(i + 921) * width);
      const drift = (time * (.001 + noise(i + 812) * .002)) % height;
      const y = Math.floor((noise(i + 117) * height + drift) % height);
      ctx.fillStyle = `rgba(${color},${alpha * (.45 + noise(i + 26) * .55)})`;
      ctx.fillRect(x, y, i % 5 === 0 ? 2 : 1, i % 4 === 0 ? 2 : 1);
    }
  }
  if (depth > 1_500) {
    const tint = depth >= 6_000 ? '22,10,28' : depth >= 4_000 ? '13,12,29' : '5,19,31';
    const amount = Math.min(.13, .025 + (depth - 1_500) / 90_000);
    for (let y = Math.floor(height * .62); y < height; y += 6) {
      ctx.fillStyle = `rgba(${tint},${amount * (y / height)})`;
      ctx.fillRect(0, y, width, 3);
    }
  }
}

function drawScenery(ctx: CanvasRenderingContext2D, width: number, height: number, camera: number) {
  for (let y = 0; y < height; y += 3) {
    const [red, green, blue] = waterAt((camera + y) / worldScale);
    ctx.fillStyle = `rgb(${Math.round(red)},${Math.round(green)},${Math.round(blue)})`;
    ctx.fillRect(0, y, width, 3);
  }
  strata(ctx, width, height, camera * .82, true);
}

function drawShelf(ctx: CanvasRenderingContext2D, width: number, height: number, camera: number) {
  strata(ctx, width, height, camera, false);
}

type SceneryCache = {
  canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D;
  shelf: HTMLCanvasElement; shelfCtx: CanvasRenderingContext2D; camera: number;
};
const sceneryStep = 12;
const sceneryPadding = sceneryStep;

function drawWorld(ctx: CanvasRenderingContext2D, width: number, height: number, depth: number, time: number, anchor: number, scenery: SceneryCache) {
  const camera = depth * worldScale - anchor;
  const sceneryCamera = Math.floor(camera / sceneryStep) * sceneryStep;
  if (scenery.camera !== sceneryCamera || scenery.canvas.width !== width || scenery.canvas.height !== height + sceneryPadding * 2) {
    scenery.camera = sceneryCamera;
    scenery.canvas.width = width;
    scenery.canvas.height = height + sceneryPadding * 2;
    scenery.ctx.imageSmoothingEnabled = false;
    drawScenery(scenery.ctx, width, scenery.canvas.height, sceneryCamera - sceneryPadding);
    scenery.shelf.width = width;
    scenery.shelf.height = height + sceneryPadding * 2;
    scenery.shelfCtx.imageSmoothingEnabled = false;
    drawShelf(scenery.shelfCtx, width, scenery.shelf.height, sceneryCamera - sceneryPadding);
  }
  ctx.drawImage(scenery.canvas, 0, camera - sceneryCamera + sceneryPadding, width, height, 0, 0, width, height);
  entrance(ctx, width, height, camera, time);
  depthAtmosphere(ctx, width, height, camera, time);
  ecology(ctx, width, height, camera, time);
  ctx.drawImage(scenery.shelf, 0, camera - sceneryCamera + sceneryPadding, width, height, 0, 0, width, height);
  for (let i = 0; i < Math.min(115, 24 + width / 4); i++) {
    const x = (noise(i * 3) * width + Math.sin(time / 1550 + i) * 5 + width) % width;
    const cycle = noise(i + 600) * height - camera * (1 + noise(i + 60) * .3) - time * (.003 + noise(i) * .013);
    const y = (cycle % height + height) % height;
    ctx.fillStyle = i % 9 === 0 ? '#c8fed969' : '#9fded233';
    ctx.fillRect(Math.floor(x), Math.floor(y), i % 14 === 0 ? 2 : 1, 1);
  }
}

export const OceanWorld = memo(function OceanWorld({ depth, descent, reduced, instruments }: {
  depth: number; descent: Descent | null; reduced: boolean; instruments: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const reading = useRef<HTMLSpanElement>(null);
  const zone = useRef<HTMLSpanElement>(null);
  const state = useRef({ depth, descent, reduced });
  const wakeRenderer = useRef<() => void>(() => undefined);
  useEffect(() => { state.current = { depth, descent, reduced }; wakeRenderer.current(); }, [depth, descent, reduced]);

  useEffect(() => {
    const element = canvas.current;
    const world = root.current;
    const ctx = element?.getContext('2d', { alpha: false });
    if (!element || !ctx || !world) return;
    let frame = 0;
    let last = -Infinity;
    let drawn = -1;
    let ratio = .49;
    let disposed = false;
    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    const sceneryCanvas = document.createElement('canvas');
    const sceneryContext = sceneryCanvas.getContext('2d', { alpha: false });
    const shelfCanvas = document.createElement('canvas');
    const shelfContext = shelfCanvas.getContext('2d');
    if (!sceneryContext || !shelfContext) return;
    const scenery: SceneryCache = { canvas: sceneryCanvas, ctx: sceneryContext, shelf: shelfCanvas, shelfCtx: shelfContext, camera: Number.NaN };
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const resize = () => {
      ratio = Number.parseFloat(getComputedStyle(world).getPropertyValue('--world-anchor')) / 100 || .49;
      element.width = Math.ceil(world.clientWidth / pixel);
      element.height = Math.ceil(world.clientHeight / pixel);
      drawn = -1;
      scenery.camera = Number.NaN;
      schedule();
    };
    const observer = new ResizeObserver(resize);
    const schedule = () => {
      if (disposed || document.hidden) return;
      const { descent, reduced } = state.current;
      const quiet = reduced || media.matches;
      if (quiet || descent) {
        if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
        if (!frame) frame = requestAnimationFrame(render);
      } else if (!frame && !idleTimer) {
        idleTimer = setTimeout(() => { idleTimer = null; render(performance.now()); }, 33);
      }
    };
    const render = (now: number) => {
      frame = 0;
      if (document.hidden || disposed) return;
      const { depth: target, descent: active, reduced: local } = state.current;
      const quiet = local || media.matches;
      const frameInterval = active && !quiet ? 1000 / 60 : quiet ? 0 : 30;
      if (now - last >= frameInterval) {
        const current = quiet || !active ? target : depthAt(active, now);
        const integer = Math.round(current);
        if (!quiet || integer !== drawn || (reading.current && reading.current.textContent !== metres.format(integer) + ' m')) {
          world.style.setProperty('--camera-travel', `${current * travel}px`);
          drawWorld(ctx, element.width, element.height, current, quiet ? 0 : now, element.height * ratio, scenery);
          if (reading.current) reading.current.textContent = metres.format(integer) + ' m';
          if (zone.current) zone.current.textContent = oceanZone(integer);
          drawn = integer;
        }
        last = now;
      }
      if (!quiet) schedule();
    };
    const visibility = () => {
      if (document.hidden) {
        if (frame) cancelAnimationFrame(frame);
        if (idleTimer) clearTimeout(idleTimer);
        frame = 0; idleTimer = null;
      }
      else { last = -Infinity; schedule(); }
    };
    media.addEventListener('change', visibility);
    document.addEventListener('visibilitychange', visibility);
    wakeRenderer.current = schedule;
    observer.observe(world);
    resize();
    schedule();
    return () => {
      disposed = true;
      wakeRenderer.current = () => undefined;
      observer.disconnect();
      media.removeEventListener('change', visibility);
      document.removeEventListener('visibilitychange', visibility);
      if (frame) cancelAnimationFrame(frame);
      if (idleTimer) clearTimeout(idleTimer);
    };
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
});
