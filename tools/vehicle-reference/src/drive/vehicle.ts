import { Q, V3, clamp, rotateAbout } from "./math3";
import type { Terrain } from "./terrainData";

/**
 * UAZ-469-like off-road vehicle.
 *
 *  • rigid body (quaternion, full inertia tensor, gyroscopic term)
 *  • 4 independent suspension legs: spring + asymmetric damper + bump stop + anti-roll bars
 *  • every wheel is a real circle rolled over the height field ("envelope"), so
 *    kerbs, stones and logs are climbed by the tyre edge – no teleport step-assist
 *  • tyre forces: saturating lateral curve + friction ellipse + stick regime
 *    (no ice-like sliding, no creeping on slopes)
 *  • Ackermann steering with speed-sensitive lock
 *  • engine torque curve, 4-speed automatic + reverse, 4x4 with load-proportional torque split
 *  • hull contact points (bumpers, underbody, sills, roof) solved with impulses
 */

export const G = 9.81;

export const CAR = {
  mass: 1500,
  wheelbase: 2.38,
  track: 1.44,
  radius: 0.4,
  tireHalfWidth: 0.1,
  comHeight: 0.78,
  // suspension (per wheel)
  Lmax: 0.4, // fully extended leg length
  travel: 0.3,
  mountY: -0.08,
  springK: 37000,
  bumpDamp: 3300,
  reboundDamp: 4600,
  bumpStopK: 260000,
  arbFront: 20000,
  arbRear: 12000,
  extendSpeed: 2.6,
  // tyres
  muX: 1.0,
  muY: 0.92,
  rollRes: 0.022,
  // engine
  idle: 850,
  redline: 5000,
  gears: [3.78, 2.6, 1.55, 1.0],
  reverse: 4.12,
  final: 4.625,
  efficiency: 0.88,
  steerMax: 0.58,
  inertia: new V3(2400, 2500, 800),
};

const Y = new V3(0, 1, 0);
const NZ = new V3(0, 0, -1);
const X = new V3(1, 0, 0);

const TORQUE: [number, number][] = [
  [0, 120],
  [800, 150],
  [1500, 200],
  [2500, 235],
  [3500, 225],
  [4300, 185],
  [4800, 110],
  [5100, 0],
];
function engineTorque(rpm: number) {
  if (rpm >= TORQUE[TORQUE.length - 1][0]) return 0;
  for (let i = 1; i < TORQUE.length; i++) {
    if (rpm <= TORQUE[i][0]) {
      const [r0, t0] = TORQUE[i - 1];
      const [r1, t1] = TORQUE[i];
      return t0 + ((t1 - t0) * (rpm - r0)) / (r1 - r0);
    }
  }
  return 0;
}

export interface VehicleInput {
  throttle: number; // -1 .. 1  (W / S)
  steer: number; // -1 .. 1  (+ = right)
  handbrake: boolean;
  boost: boolean;
}

export interface Wheel {
  mount: V3;
  front: boolean;
  side: number; // -1 left, +1 right
  L: number;
  comp: number;
  vcomp: number;
  grounded: boolean;
  hub: V3;
  contact: V3;
  normal: V3;
  load: number;
  steerAngle: number;
  spin: number;
  slip: number; // lateral slip speed (m/s)
  skid: number; // 0..1 how hard the tyre is working
  S: number;
  fx: number;
  fy: number;
  over: boolean;
}

interface Contact {
  r: V3;
  n: V3;
  d: number;
  jn: number;
  K: number;
  vn0: number;
}

const HULL: [number, number, number][] = [
  // underbody / axles / frame
  [0, -0.5, -1.19],
  [0, -0.5, 1.19],
  [0, -0.46, 0],
  [-0.55, -0.45, -1.5],
  [0.55, -0.45, -1.5],
  [-0.55, -0.45, 1.5],
  [0.55, -0.45, 1.5],
  [-0.55, -0.45, 0],
  [0.55, -0.45, 0],
  // bumpers
  [-0.85, -0.36, -2.0],
  [0.85, -0.36, -2.0],
  [0, -0.36, -2.03],
  [-0.85, -0.1, -2.0],
  [0.85, -0.1, -2.0],
  [-0.85, -0.36, 2.0],
  [0.85, -0.36, 2.0],
  [0, -0.36, 2.03],
  // sills
  [-0.92, -0.3, -0.8],
  [0.92, -0.3, -0.8],
  [-0.92, -0.3, 0.4],
  [0.92, -0.3, 0.4],
  [-0.92, -0.3, 1.4],
  [0.92, -0.3, 1.4],
  // body sides / hood / roof (for roll-overs and walls)
  [-0.9, 0.2, -1.9],
  [0.9, 0.2, -1.9],
  [-0.9, 0.5, -1.0],
  [0.9, 0.5, -1.0],
  [-0.9, 0.55, 1.0],
  [0.9, 0.55, 1.0],
  [-0.9, 0.5, 1.95],
  [0.9, 0.5, 1.95],
  [-0.85, 1.22, -0.25],
  [0.85, 1.22, -0.25],
  [-0.85, 1.22, 1.8],
  [0.85, 1.22, 1.8],
  [0, 1.24, 0.8],
];

export class Vehicle {
  p = new V3(0, 1.2, 0);
  q = new Q();
  v = new V3();
  w = new V3();
  wheels: Wheel[] = [];
  steer = 0;
  gear = 0;
  reverse = false;
  rpm = CAR.idle;
  shiftTimer = 0;
  throttleOut = 0;
  contactImpulse = 0; // for sound
  lastHullHit = 0;
  boostActive = false;
  parked = false;
  /** net tyre + gravity + drag force of the last step (N) */
  lastF = new V3();
  wheelF: V3[] = [new V3(), new V3(), new V3(), new V3()];
  hullHits: { p: V3; d: number; n: V3 }[] = [];

  constructor() {
    const hz = CAR.wheelbase / 2;
    const hx = CAR.track / 2;
    for (const [z, front] of [
      [-hz, true],
      [hz, false],
    ] as const) {
      for (const side of [-1, 1]) {
        this.wheels.push({
          mount: new V3(side * hx, CAR.mountY, z),
          front,
          side,
          L: CAR.Lmax - 0.1,
          comp: 0.1,
          vcomp: 0,
          grounded: false,
          hub: new V3(),
          contact: new V3(),
          normal: new V3(0, 1, 0),
          load: 0,
          steerAngle: 0,
          spin: 0,
          slip: 0,
          skid: 0,
          S: 0,
          fx: 0,
          fy: 0,
          over: false,
        });
      }
    }
  }

  reset(x: number, z: number, yaw: number, terrain: Terrain, speed = 0) {
    this.q = Q.fromYaw(yaw);
    const h = terrain.height(x, z);
    this.p = new V3(x, h + CAR.comHeight + 0.14, z);
    const fwd = this.q.rotate(NZ);
    this.v = fwd.mul(speed);
    this.w = new V3();
    this.steer = 0;
    this.gear = 0;
    this.reverse = false;
    this.rpm = CAR.idle;
    for (const wh of this.wheels) {
      wh.L = CAR.Lmax - 0.1;
      wh.vcomp = 0;
      wh.spin = 0;
    }
  }

  get forward() {
    return this.q.rotate(NZ);
  }
  get up() {
    return this.q.rotate(Y);
  }
  get right() {
    return this.q.rotate(X);
  }
  /** signed forward speed, m/s */
  get speed() {
    return this.v.dot(this.forward);
  }
  get flipped() {
    return this.up.y < 0.25;
  }
  /** body slip angle, rad (how sideways the car travels) */
  get slipAngle() {
    const vf = this.v.dot(this.forward);
    const vl = this.v.dot(this.right);
    return Math.atan2(vl, Math.max(Math.abs(vf), 0.5));
  }

  /** lowest hub height so a wheel circle of radius R clears the height field */
  private envelope(hub: V3, hdir: V3, terrain: Terrain) {
    const R = CAR.radius;
    const smax = R * 0.98;
    const hw = CAR.tireHalfWidth;
    const sx = -hdir.z;
    const sz = hdir.x;
    let best = -Infinity;
    let bestS = 0;
    const N = 14;
    for (let k = 0; k <= N; k++) {
      const s = -smax + (2 * smax * k) / N;
      const ch = Math.sqrt(R * R - s * s);
      const bx = hub.x + hdir.x * s;
      const bz = hub.z + hdir.z * s;
      for (let j = -1; j <= 1; j++) {
        const h = terrain.height(bx + sx * hw * j, bz + sz * hw * j) + ch;
        if (h > best) {
          best = h;
          bestS = s;
        }
      }
    }
    return { hy: best, s: bestS };
  }

  step(dt: number, input: VehicleInput, terrain: Terrain) {
    const m = CAR.mass;
    const q = this.q;
    const up = q.rotate(Y);
    const fwd = q.rotate(NZ);
    const vf = this.v.dot(fwd);
    const speed = Math.abs(vf);
    this.contactImpulse = 0;

    /* ---------------------------------------------------------- steering */
    const lock = CAR.steerMax / (1 + Math.pow(speed / 9, 1.6));
    const target = clamp(input.steer, -1, 1) * lock;
    const rate = Math.abs(target) > Math.abs(this.steer) ? 2.6 : 4.2;
    this.steer += clamp(target - this.steer, -rate * dt, rate * dt);
    const d = this.steer;
    let dl = d;
    let dr = d;
    if (Math.abs(d) > 1e-4) {
      const Rt = CAR.wheelbase / Math.tan(Math.abs(d));
      const inner = Math.atan(CAR.wheelbase / Math.max(0.1, Rt - CAR.track / 2));
      const outer = Math.atan(CAR.wheelbase / (Rt + CAR.track / 2));
      if (d > 0) {
        dr = inner;
        dl = outer;
      } else {
        dl = -inner;
        dr = -outer;
      }
    }

    /* ---------------------------------------------------------- pedals */
    let throttle = 0;
    let brake = 0;
    const tin = clamp(input.throttle, -1, 1);
    if (tin > 0.02) {
      if (vf < -1) brake = tin;
      else {
        throttle = tin;
        this.reverse = false;
      }
    } else if (tin < -0.02) {
      if (vf > 1) brake = -tin;
      else {
        throttle = -tin;
        this.reverse = true;
      }
    }
    this.boostActive = input.boost && throttle > 0.3;

    /* -------------------------------------- pass 1: suspension geometry */
    const flat = up.y > 0.35;
    const comps: number[] = [];
    for (let i = 0; i < 4; i++) {
      const wh = this.wheels[i];
      const mountW = this.p.add(q.rotate(wh.mount));
      wh.steerAngle = wh.front ? (wh.side < 0 ? dl : dr) : 0;
      const h3 = rotateAbout(fwd, up, -wh.steerAngle);
      const hdir = new V3(h3.x, 0, h3.z).norm();

      let L = wh.L;
      let grounded = false;
      let normal = new V3(0, 1, 0);
      let contactS = 0;
      let overtravel = 0;
      if (flat) {
        const Lext = Math.min(CAR.Lmax, wh.L + CAR.extendSpeed * dt);
        let hub0 = mountW.addScaled(up, -Lext);
        let e = this.envelope(hub0, hdir, terrain);
        let Lc = (mountW.y - e.hy) / up.y;
        let L1 = Math.min(Lc, Lext);
        if (L1 < Lext) {
          hub0 = mountW.addScaled(up, -L1);
          e = this.envelope(hub0, hdir, terrain);
          Lc = (mountW.y - e.hy) / up.y;
          L1 = Math.min(Lc, Lext);
        }
        grounded = Lc < Lext - 1e-5;
        const Lmin = CAR.Lmax - CAR.travel;
        overtravel = grounded ? Math.max(0, Lmin - Lc) : 0;
        L = Math.max(L1, Lmin);
        contactS = e.s;
        const R = CAR.radius;
        const ch = Math.sqrt(Math.max(0, R * R - contactS * contactS));
        normal = new V3((-contactS / R) * hdir.x, ch / R, (-contactS / R) * hdir.z).norm();
      } else {
        L = Math.min(CAR.Lmax, wh.L + CAR.extendSpeed * dt);
      }
      const raw = (wh.L - L) / dt;
      wh.vcomp = clamp(0.5 * wh.vcomp + 0.5 * raw, -3.5, 3.5);
      wh.L = L;
      wh.comp = CAR.Lmax - L;
      wh.grounded = grounded;
      wh.over = overtravel > 0;
      wh.hub = mountW.addScaled(up, -L);
      wh.normal = normal;
      const R = CAR.radius;
      wh.contact = wh.hub.addScaled(normal, -R);
      comps.push(wh.comp);

      let S = 0;
      if (grounded) {
        S = CAR.springK * wh.comp + (wh.vcomp > 0 ? CAR.bumpDamp : CAR.reboundDamp) * wh.vcomp;
        const stopStart = CAR.travel - 0.04;
        if (wh.comp > stopStart) S += CAR.bumpStopK * (wh.comp - stopStart);
        S += overtravel * 400000;
      }
      wh.S = S;
      void contactS;
    }
    // anti-roll bars
    for (const [a, b, k] of [
      [0, 1, CAR.arbFront],
      [2, 3, CAR.arbRear],
    ] as const) {
      const A = this.wheels[a];
      const B = this.wheels[b];
      if (A.grounded && B.grounded) {
        const dc = A.comp - B.comp;
        A.S += k * dc;
        B.S -= k * dc;
      }
    }

    /* ------------------------------------------ pass 2: tyre geometry */
    const info = this.wheels.map((wh) => {
      if (!wh.grounded) return null;
      const S = clamp(wh.S, 0, 1.9 * m * G);
      const nUp = Math.max(wh.normal.dot(up), 0.2);
      const N = Math.min(S / nUp, 2.6 * m * G);
      const h3 = rotateAbout(fwd, up, -wh.steerAngle);
      const f = h3.sub(wh.normal.mul(wh.normal.dot(h3))).norm();
      const s = f.cross(wh.normal).norm();
      const rHub = wh.hub.sub(this.p);
      const vc = this.v.add(this.w.cross(rHub));
      return { N, f, s, vl: vc.dot(f), vs: vc.dot(s), rHub };
    });

    let sumN = 0;
    let vlAvg = 0;
    let nG = 0;
    info.forEach((i) => {
      if (i) {
        sumN += i.N;
        vlAvg += i.vl;
        nG++;
      }
    });
    if (nG) vlAvg /= nG;

    /* -------------------------------------------------- drivetrain */
    const ratioBase = this.reverse ? CAR.reverse : CAR.gears[this.gear];
    let total = ratioBase * CAR.final;
    const wheelRpm = (Math.abs(vlAvg) / CAR.radius) * total * (60 / (2 * Math.PI));
    if (nG === 0) this.rpm += (CAR.idle + throttle * 2600 - this.rpm) * Math.min(1, dt * 4);
    else this.rpm += (Math.max(wheelRpm, CAR.idle + (throttle > 0 && wheelRpm < 1400 ? 700 : 0)) - this.rpm) * Math.min(1, dt * 14);
    this.shiftTimer = Math.max(0, this.shiftTimer - dt);
    if (!this.reverse && this.shiftTimer <= 0 && nG > 0) {
      if (wheelRpm > 3900 && this.gear < CAR.gears.length - 1 && throttle > 0.1) {
        this.gear++;
        this.shiftTimer = 0.28;
      } else if (wheelRpm < 1500 && this.gear > 0) {
        this.gear--;
        this.shiftTimer = 0.18;
      }
    }
    total = (this.reverse ? CAR.reverse : CAR.gears[this.gear]) * CAR.final;
    let engT = 0;
    if (throttle > 0) {
      engT = throttle * engineTorque(this.rpm) * (this.boostActive ? 1.5 : 1);
      if (this.shiftTimer > 0) engT *= 0.35;
    }
    let driveF = (engT * total * CAR.efficiency) / CAR.radius;
    if (this.reverse) driveF = -driveF;
    this.throttleOut = throttle;
    // engine braking when lifting off
    let engineBrakeF = 0;
    if (throttle === 0 && nG > 0) {
      const eb = 22 * clamp(this.rpm / 3000, 0.3, 1.2);
      engineBrakeF = (-Math.sign(vlAvg) * eb * total * CAR.efficiency * clamp(Math.abs(vlAvg) / 1.2, 0, 1)) / CAR.radius;
    }

    /* ------------------------------------------------ pass 3: forces */
    let F = new V3(0, -m * G, 0);
    let T = new V3();
    // aerodynamic drag
    F = F.addScaled(this.v, -0.98 * this.v.len());

    const mEff = m / 4;
    for (let i = 0; i < 4; i++) {
      const wh = this.wheels[i];
      const inf = info[i];
      if (!inf) {
        wh.skid = 0;
        wh.slip = 0;
        continue;
      }
      const { N, f, s, vl, vs, rHub } = inf;
      const rear = !wh.front;
      const hb = input.handbrake && rear;
      const share = sumN > 0 ? N / sumN : 0;
      // rubber bites into kerb / rock edges: more grip when the contact normal is tilted
      const bite = 1 + 1.1 * (1 - clamp(wh.normal.dot(up), 0, 1));
      const muXe = CAR.muX * bite;

      let muY = CAR.muY * bite;
      let Fx = (driveF + engineBrakeF) * share;
      // service brake: proportional to load = ABS-like balance
      if (brake > 0) {
        const bias = wh.front ? 1.15 : 0.85;
        const fb = brake * bias * 0.7 * CAR.muX * N;
        Fx += -Math.sign(vl) * Math.min(fb, (mEff * Math.abs(vl)) / dt);
      }
      if (hb) {
        Fx += -Math.sign(vl) * Math.min(0.95 * muXe * N, (mEff * Math.abs(vl)) / dt);
        muY *= 0.42;
      }
      // rolling resistance
      const rr = CAR.rollRes * N;
      Fx += -Math.sign(vl) * Math.min(rr * clamp(Math.abs(vl) / 0.3, 0, 1), (mEff * Math.abs(vl)) / dt);
      // static hold: no creeping on slopes
      if (Math.abs(throttle) < 0.02 && brake === 0 && Math.abs(vl) < 0.35) {
        Fx = -clamp(((mEff * vl) / dt) * 0.5, -muXe * N, muXe * N);
      }

      // lateral: saturating curve at speed, stiff "stick" at crawl
      const s0 = Math.max(0.6, 0.2 * Math.abs(vl));
      const x = vs / s0;
      const sat = Math.sin(1.35 * Math.atan(2.2 * Math.abs(x))) * Math.sign(x);
      const FyCurve = -muY * N * sat;
      const stick = clamp(1 - Math.abs(vl) / 1.5, 0, 1);
      const FyStick = -clamp(((mEff * vs) / dt) * 0.6, -0.95 * muY * N, 0.95 * muY * N);
      let Fy = FyCurve * (1 - stick) + FyStick * stick;

      // friction ellipse
      const fxMax = muXe * N;
      const fyMax = muY * N;
      const k = Math.hypot(Fx / Math.max(fxMax, 1), Fy / Math.max(fyMax, 1));
      if (k > 1) {
        Fx /= k;
        Fy /= k;
      }
      wh.fx = Fx;
      wh.fy = Fy;
      wh.skid = clamp(k, 0, 1.6) / 1.6;
      wh.slip = Math.abs(vs);

      const Fw = wh.normal.mul(N).addScaled(f, Fx).addScaled(s, Fy);
      this.wheelF[i] = Fw;
      F = F.add(Fw);
      T = T.add(rHub.cross(Fw));

      // visual wheel roll
      if (!hb) wh.spin += (vl / CAR.radius) * dt;
    }
    for (const wh of this.wheels) {
      if (!wh.grounded) {
        // free-spinning wheel in the air keeps the last speed with drag
        wh.spin += 0;
        wh.load = 0;
      }
    }
    info.forEach((inf, i) => {
      this.wheels[i].load = inf ? inf.N : 0;
    });

    this.lastF = F;
    /* ---------------------------------------------- integrate velocity */
    this.v = this.v.addScaled(F, dt / m);
    const wb = q.rotateInv(this.w);
    const I = CAR.inertia;
    const gyro = wb.cross(new V3(I.x * wb.x, I.y * wb.y, I.z * wb.z));
    const tb = q.rotateInv(T);
    const ab = new V3((tb.x - gyro.x) / I.x, (tb.y - gyro.y) / I.y, (tb.z - gyro.z) / I.z);
    this.w = this.w.add(q.rotate(ab).mul(dt));
    const damp = Math.exp(-0.06 * dt);
    this.w = this.w.mul(damp);

    // static friction: a stopped car with no input stays put (no creeping on slopes)
    const quiet = Math.abs(tin) < 0.02 && Math.abs(input.steer) < 0.05;
    this.parked = nG >= 3 && up.y > 0.8 && this.v.len() < 0.12 && this.w.len() < 0.08 && (quiet || input.handbrake);
    if (this.parked) {
      this.v = new V3();
      this.w = new V3();
    }

    /* ---------------------------------------------- hull contacts */
    this.solveHull(dt, terrain);

    // safety
    const sp = this.v.len();
    if (sp > 60) this.v = this.v.mul(60 / sp);
    const wl = this.w.len();
    if (wl > 12) this.w = this.w.mul(12 / wl);

    /* ------------------------------------------- integrate position */
    this.p = this.p.addScaled(this.v, dt);
    this.q.integrate(this.w, dt);
    if (!Number.isFinite(this.p.x + this.p.y + this.p.z)) this.reset(0, 8, 0, terrain);
  }

  private solveHull(dt: number, terrain: Terrain) {
    const q = this.q;
    const m = CAR.mass;
    const I = CAR.inertia;
    const contacts: Contact[] = [];
    this.hullHits = [];
    const pushPoint = (pw: V3) => {
      const h = terrain.height(pw.x, pw.z);
      const d = h - pw.y;
      if (d <= 0) return;
      const n = terrain.normal(pw.x, pw.z);
      const r = pw.sub(this.p);
      const rxn = r.cross(n);
      const qb = q.rotateInv(rxn);
      const K = 1 / m + qb.x * qb.x / I.x + qb.y * qb.y / I.y + qb.z * qb.z / I.z;
      const vp = this.v.add(this.w.cross(r));
      contacts.push({ r, n, d, jn: 0, K, vn0: vp.dot(n) });
      this.hullHits.push({ p: pw, d, n });
    };
    for (const [x, y, z] of HULL) pushPoint(this.p.add(q.rotate(new V3(x, y, z))));
    // wheel extremities (front / rear of the tyre at hub height, bottom point)
    const fwd = this.forward;
    const up = this.up;
    for (const wh of this.wheels) {
      pushPoint(wh.hub.addScaled(fwd, CAR.radius * 0.99));
      pushPoint(wh.hub.addScaled(fwd, -CAR.radius * 0.99));
      // the tyre bottom is already handled by the wheel envelope; only act on bump-stop overtravel
      if (wh.over) pushPoint(wh.hub.addScaled(up, -CAR.radius));
    }
    if (!contacts.length) return;
    let maxImpact = 0;
    for (let iter = 0; iter < 6; iter++) {
      for (const c of contacts) {
        const vp = this.v.add(this.w.cross(c.r));
        const vn = vp.dot(c.n);
        const bias = Math.min(2.5, (0.2 * Math.max(c.d - 0.004, 0)) / dt);
        const rest = c.vn0 < -1.2 ? -0.12 * c.vn0 : 0;
        const target = Math.max(bias, rest);
        let j = (target - vn) / c.K;
        const old = c.jn;
        c.jn = Math.max(0, old + j);
        j = c.jn - old;
        if (j !== 0) this.applyImpulse(c.r, c.n.mul(j));
        // friction
        const vp2 = this.v.add(this.w.cross(c.r));
        const vt = vp2.sub(c.n.mul(vp2.dot(c.n)));
        const vtl = vt.len();
        if (vtl > 1e-4 && c.jn > 0) {
          const jt = Math.min(vtl / c.K, 0.5 * c.jn);
          this.applyImpulse(c.r, vt.mul(-jt / vtl));
        }
      }
    }
    for (const c of contacts) maxImpact = Math.max(maxImpact, c.jn);
    this.contactImpulse = maxImpact;
  }

  private applyImpulse(r: V3, J: V3) {
    const m = CAR.mass;
    const I = CAR.inertia;
    this.v = this.v.addScaled(J, 1 / m);
    const tb = this.q.rotateInv(r.cross(J));
    this.w = this.w.add(this.q.rotate(new V3(tb.x / I.x, tb.y / I.y, tb.z / I.z)));
  }
}
