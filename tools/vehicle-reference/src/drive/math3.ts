/** Tiny dependency-free 3D math so the vehicle simulation can run (and be tested) without a browser. */

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class V3 {
  constructor(
    public x = 0,
    public y = 0,
    public z = 0,
  ) {}
  clone() {
    return new V3(this.x, this.y, this.z);
  }
  set(x: number, y: number, z: number) {
    this.x = x;
    this.y = y;
    this.z = z;
    return this;
  }
  add(b: V3) {
    return new V3(this.x + b.x, this.y + b.y, this.z + b.z);
  }
  sub(b: V3) {
    return new V3(this.x - b.x, this.y - b.y, this.z - b.z);
  }
  mul(s: number) {
    return new V3(this.x * s, this.y * s, this.z * s);
  }
  dot(b: V3) {
    return this.x * b.x + this.y * b.y + this.z * b.z;
  }
  cross(b: V3) {
    return new V3(this.y * b.z - this.z * b.y, this.z * b.x - this.x * b.z, this.x * b.y - this.y * b.x);
  }
  len() {
    return Math.hypot(this.x, this.y, this.z);
  }
  norm() {
    const l = this.len() || 1;
    return new V3(this.x / l, this.y / l, this.z / l);
  }
  /** this + b * s */
  addScaled(b: V3, s: number) {
    return new V3(this.x + b.x * s, this.y + b.y * s, this.z + b.z * s);
  }
}

export class Q {
  constructor(
    public x = 0,
    public y = 0,
    public z = 0,
    public w = 1,
  ) {}
  clone() {
    return new Q(this.x, this.y, this.z, this.w);
  }
  static fromYaw(yaw: number) {
    return new Q(0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2));
  }
  normalize() {
    const l = Math.hypot(this.x, this.y, this.z, this.w) || 1;
    this.x /= l;
    this.y /= l;
    this.z /= l;
    this.w /= l;
    return this;
  }
  rotate(v: V3) {
    const tx = 2 * (this.y * v.z - this.z * v.y);
    const ty = 2 * (this.z * v.x - this.x * v.z);
    const tz = 2 * (this.x * v.y - this.y * v.x);
    return new V3(
      v.x + this.w * tx + (this.y * tz - this.z * ty),
      v.y + this.w * ty + (this.z * tx - this.x * tz),
      v.z + this.w * tz + (this.x * ty - this.y * tx),
    );
  }
  rotateInv(v: V3) {
    const tx = 2 * (-this.y * v.z + this.z * v.y);
    const ty = 2 * (-this.z * v.x + this.x * v.z);
    const tz = 2 * (-this.x * v.y + this.y * v.x);
    return new V3(
      v.x + this.w * tx + (-this.y * tz + this.z * ty),
      v.y + this.w * ty + (-this.z * tx + this.x * tz),
      v.z + this.w * tz + (-this.x * ty + this.y * tx),
    );
  }
  /** integrate a world-space angular velocity */
  integrate(w: V3, dt: number) {
    const h = 0.5 * dt;
    const nx = this.x + h * (w.x * this.w + w.y * this.z - w.z * this.y);
    const ny = this.y + h * (w.y * this.w + w.z * this.x - w.x * this.z);
    const nz = this.z + h * (w.z * this.w + w.x * this.y - w.y * this.x);
    const nw = this.w - h * (w.x * this.x + w.y * this.y + w.z * this.z);
    this.x = nx;
    this.y = ny;
    this.z = nz;
    this.w = nw;
    return this.normalize();
  }
}

/** rotate vector v about unit axis by angle a (right-hand rule) */
export function rotateAbout(v: V3, axis: V3, a: number) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const k = axis.dot(v) * (1 - c);
  const cr = axis.cross(v);
  return new V3(v.x * c + cr.x * s + axis.x * k, v.y * c + cr.y * s + axis.y * k, v.z * c + cr.z * s + axis.z * k);
}
