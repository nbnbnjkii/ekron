import { V3, clamp, mulberry32, smoothstep } from "./math3";

/**
 * Proving-ground height field: smooth analytic ground + discrete obstacles
 * (kerbs, stairs, boulders, logs, ramps, containers). Everything is expressed
 * as a height function so the vehicle can roll its wheels over real edges.
 */

export type Obstacle =
  | { kind: "box"; cx: number; cz: number; w: number; d: number; rot: number; y0: number; h: number; tag?: string }
  | { kind: "rock"; cx: number; cz: number; a: number; b: number; c: number; rot: number; cy: number; seed: number }
  | { kind: "log"; cx: number; cz: number; len: number; r: number; rot: number; cy: number }
  | { kind: "ramp"; cx: number; cz: number; w: number; len: number; rot: number; y0: number; rise: number }
  | { kind: "container"; cx: number; cz: number; w: number; d: number; rot: number; y0: number; h: number; tint: number };

interface Placed {
  o: Obstacle;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  c: number;
  s: number;
}

export const TERRAIN_HALF = 75;

export class Terrain {
  obstacles: Obstacle[] = [];
  private placed: Placed[] = [];

  /** smooth ground without obstacles */
  base(x: number, z: number): number {
    const d = Math.hypot(x, z);
    // flat pad around the start and a flat test lane for kerbs
    const lane =
      smoothstep(-9, -3, x) * (1 - smoothstep(3, 9, x)) * smoothstep(-64, -56, z) * (1 - smoothstep(14, 22, z));
    const padMask = smoothstep(12, 34, d) * (1 - lane);
    let h =
      padMask *
      (1.1 * Math.sin(x * 0.045 + 1.3) * Math.cos(z * 0.05) +
        0.6 * Math.sin(x * 0.11 + z * 0.09 + 2) +
        0.28 * Math.sin(z * 0.21 - x * 0.17));
    // big climbing hill + steep cone
    h += 6.5 * Math.exp(-((x - 12) * (x - 12) + (z - 44) * (z - 44)) / (2 * 12 * 12));
    h += 6.0 * Math.exp(-((x + 48) * (x + 48) + (z - 40) * (z - 40)) / (2 * 9 * 9));
    // ditch crossing along x at z = 28
    const ditchZ = Math.abs(z - 28);
    const ditchX = 1 - smoothstep(22, 27, Math.abs(x));
    h -= 0.55 * (1 - smoothstep(1.0, 3.6, ditchZ)) * ditchX;
    // washboard
    const wb =
      smoothstep(-40, -37, x) * (1 - smoothstep(-19, -16, x)) * smoothstep(-36, -33, z) * (1 - smoothstep(-8, -5, z));
    h += wb * 0.07 * Math.sin((z * Math.PI * 2) / 1.3);
    // mountains that close the arena
    const edge = Math.max(Math.abs(x), Math.abs(z));
    if (edge > 62) h += (edge - 62) * (edge - 62) * 0.28;
    return h;
  }

  height(x: number, z: number): number {
    let h = this.base(x, z);
    for (let i = 0; i < this.placed.length; i++) {
      const p = this.placed[i];
      if (x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1) continue;
      const t = this.obstacleHeight(p, x, z);
      if (t > h) h = t;
    }
    return h;
  }

  normal(x: number, z: number): V3 {
    const e = 0.07;
    const dx = this.height(x + e, z) - this.height(x - e, z);
    const dz = this.height(x, z + e) - this.height(x, z - e);
    return new V3(-dx, 2 * e, -dz).norm();
  }

  private obstacleHeight(p: Placed, x: number, z: number): number {
    const dx = x - p.o.cx;
    const dz = z - p.o.cz;
    const u = p.c * dx - p.s * dz;
    const v = p.s * dx + p.c * dz;
    const o = p.o;
    switch (o.kind) {
      case "box":
      case "container":
        return Math.abs(u) <= o.w / 2 && Math.abs(v) <= o.d / 2 ? o.y0 + o.h : -Infinity;
      case "rock": {
        const q = (u / o.a) * (u / o.a) + (v / o.b) * (v / o.b);
        return q < 1 ? o.cy + o.c * Math.sqrt(1 - q) : -Infinity;
      }
      case "log":
        return Math.abs(u) <= o.len / 2 && Math.abs(v) < o.r ? o.cy + Math.sqrt(o.r * o.r - v * v) : -Infinity;
      case "ramp":
        return Math.abs(v) <= o.w / 2 && Math.abs(u) <= o.len / 2 ? o.y0 + (o.rise * (u + o.len / 2)) / o.len : -Infinity;
    }
  }

  add(o: Obstacle) {
    this.obstacles.push(o);
    const rot = o.rot ?? 0;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    let hx = 0;
    let hz = 0;
    if (o.kind === "box" || o.kind === "container") {
      hx = o.w / 2;
      hz = o.d / 2;
    } else if (o.kind === "rock") {
      hx = o.a;
      hz = o.b;
    } else if (o.kind === "log") {
      hx = o.len / 2;
      hz = o.r;
    } else {
      hx = o.len / 2;
      hz = o.w / 2;
    }
    const ex = Math.abs(c) * hx + Math.abs(s) * hz;
    const ez = Math.abs(s) * hx + Math.abs(c) * hz;
    this.placed.push({ o, x0: o.cx - ex, x1: o.cx + ex, z0: o.cz - ez, z1: o.cz + ez, c, s });
  }
}

export const SPAWN = { x: 0, z: 8, yaw: 0 };
export const KERBS = [0.12, 0.2, 0.3, 0.4];

export function createProvingGround(): Terrain {
  const t = new Terrain();
  const rnd = mulberry32(2024);

  // kerb lane: platforms the car climbs onto and drives off again
  KERBS.forEach((h, i) => {
    t.add({ kind: "box", cx: 0, cz: -22 - i * 9, w: 14, d: 3, rot: 0, y0: 0, h, tag: `${Math.round(h * 100)}` });
  });

  // stairs
  [0.15, 0.3, 0.45, 0.6].forEach((h, i) => {
    t.add({ kind: "box", cx: 14, cz: 30 - i * 2, w: 5, d: 2, rot: 0, y0: 0, h });
  });

  // ramp
  t.add({ kind: "ramp", cx: 31, cz: 16, w: 4.5, len: 8, rot: 0, y0: 0, rise: 1.5 });
  // second ramp: jump to test suspension travel
  t.add({ kind: "ramp", cx: -24, cz: -48, w: 4.5, len: 7, rot: Math.PI, y0: 0, rise: 1.1 });

  // logs across the track
  [
    [4, 0.18],
    [10, 0.26],
    [16, 0.34],
  ].forEach(([z, r]) => {
    t.add({ kind: "log", cx: -27, cz: z, len: 7, r, rot: 0, cy: t.base(-27, z) + r * 0.2 });
  });

  // boulder field
  const pts: [number, number][] = [];
  let guard = 0;
  while (pts.length < 52 && guard++ < 4000) {
    const x = 14 + rnd() * 34;
    const z = -54 + rnd() * 48;
    if (pts.some(([px, pz]) => Math.hypot(px - x, pz - z) < 3.3)) continue;
    pts.push([x, z]);
  }
  pts.forEach(([x, z], i) => {
    const big = i < 3;
    const a = big ? 1.1 + rnd() * 0.35 : 0.35 + rnd() * 0.6;
    const b = a * (0.75 + rnd() * 0.45);
    const c = big ? 1.1 + rnd() * 0.3 : 0.16 + rnd() * 0.3;
    t.add({ kind: "rock", cx: x, cz: z, a, b, c, rot: rnd() * Math.PI, cy: t.base(x, z) - c * 0.15, seed: i + 1 });
  });

  // containers around the pad
  [
    [-14, 20, 0.3],
    [18, 6, -0.25],
    [-20, -14, 1.3],
    [42, -4, 0.9],
  ].forEach(([x, z, r], i) => {
    t.add({ kind: "container", cx: x, cz: z, w: 6, d: 2.4, rot: r, y0: t.base(x, z) - 0.3, h: 2.9, tint: i });
  });

  return t;
}

export { clamp };
