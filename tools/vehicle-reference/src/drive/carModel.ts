import * as THREE from "three";
import { FONT_DISPLAY, spaced, starPath } from "../game/textures";
import { CAR, type Vehicle } from "./vehicle";

/** Procedural UAZ-469-style off-roader. Origin = centre of mass, ground is at y = -CAR.comHeight. */

function canvasTex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, repeat?: [number, number]) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

export interface CarVisual {
  root: THREE.Group;
  /** apply the simulated state to the meshes */
  update(v: Vehicle, braking: boolean, dt: number): void;
  setCockpitView(inside: boolean): void;
  dispose(): void;
}

export function createCarModel(): CarVisual {
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(o: T) => {
    disposables.push(o);
    return o;
  };
  const root = new THREE.Group();
  const shell = new THREE.Group();
  shell.position.y = -CAR.comHeight;
  root.add(shell);

  const paintTex = track(
    canvasTex(64, 64, (ctx) => {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, 64, 64);
      for (let i = 0; i < 160; i++) {
        ctx.fillStyle = `rgba(${Math.random() > 0.5 ? "0,0,0" : "255,255,255"},${Math.random() * 0.06})`;
        ctx.fillRect(Math.random() * 64, Math.random() * 64, 2 + Math.random() * 8, 1 + Math.random() * 3);
      }
    }, [2, 2]),
  );
  const paint = track(new THREE.MeshStandardMaterial({ color: 0x55663a, roughness: 0.52, metalness: 0.32, map: paintTex }));
  const paintDark = track(new THREE.MeshStandardMaterial({ color: 0x3f4d2b, roughness: 0.6, metalness: 0.3 }));
  const steel = track(new THREE.MeshStandardMaterial({ color: 0x242826, roughness: 0.45, metalness: 0.85 }));
  const plastic = track(new THREE.MeshStandardMaterial({ color: 0x141616, roughness: 0.8, metalness: 0.1 }));
  const glass = track(
    new THREE.MeshStandardMaterial({ color: 0x0b1d1d, roughness: 0.06, metalness: 0.9, transparent: true, opacity: 0.5 }),
  );
  const interior = track(new THREE.MeshStandardMaterial({ color: 0x23251f, roughness: 0.95 }));
  const seatMat = track(new THREE.MeshStandardMaterial({ color: 0x3a3a30, roughness: 0.95 }));
  const lamp = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff0c0).multiplyScalar(1.6) }));
  const amber = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa020).multiplyScalar(1.2) }));
  const tailMat = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(0x7a0e0a) }));
  const chrome = track(new THREE.MeshStandardMaterial({ color: 0xbfc4c0, roughness: 0.25, metalness: 1 }));

  const add = (
    w: number,
    h: number,
    d: number,
    m: THREE.Material,
    x: number,
    y: number,
    z: number,
    parent: THREE.Object3D = shell,
    cast = true,
  ) => {
    const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), m);
    mesh.position.set(x, y, z);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // chassis + underbody
  add(1.5, 0.2, 3.7, steel, 0, 0.42, 0);
  add(1.2, 0.12, 0.5, steel, 0, 0.34, -1.19); // front diff
  add(1.2, 0.12, 0.5, steel, 0, 0.34, 1.19); // rear diff
  // lower body
  add(1.78, 0.66, 1.3, paint, 0, 0.88, -1.35); // engine bay
  add(1.7, 0.09, 1.2, paint, 0, 1.255, -1.38); // hood
  add(1.68, 0.05, 0.4, paintDark, 0, 1.3, -1.7); // hood front rise
  add(1.82, 0.66, 2.75, paint, 0, 0.88, 0.58); // cabin lower
  add(0.08, 0.16, 1.2, paintDark, -0.92, 1.0, -1.35); // fender flares
  add(0.08, 0.16, 1.2, paintDark, 0.92, 1.0, -1.35);
  add(0.08, 0.16, 1.2, paintDark, -0.93, 1.0, 1.19);
  add(0.08, 0.16, 1.2, paintDark, 0.93, 1.0, 1.19);
  // roof + pillars
  add(1.86, 0.08, 2.6, paint, 0, 1.99, 0.72);
  for (const sx of [-1, 1]) {
    const a = add(0.07, 0.86, 0.08, paintDark, sx * 0.88, 1.57, -0.46);
    a.rotation.x = -0.2;
    add(0.08, 0.78, 0.1, paintDark, sx * 0.9, 1.57, 0.62); // B
    add(0.08, 0.78, 0.14, paintDark, sx * 0.9, 1.57, 1.9); // C
    add(0.02, 0.5, 0.82, glass, sx * 0.9, 1.6, 0.1, shell, false);
    add(0.02, 0.5, 1.12, glass, sx * 0.9, 1.6, 1.26, shell, false);
  }
  const ws = add(1.66, 0.64, 0.025, glass, 0, 1.58, -0.46, shell, false);
  ws.rotation.x = -0.2;
  add(1.5, 0.5, 0.025, glass, 0, 1.6, 1.97, shell, false);

  // bumpers, grille, lights
  add(1.94, 0.17, 0.24, steel, 0, 0.5, -2.04);
  add(1.94, 0.17, 0.24, steel, 0, 0.5, 2.04);
  add(0.9, 0.34, 0.05, plastic, 0, 0.94, -2.0);
  for (let i = -3; i <= 3; i++) add(0.02, 0.3, 0.02, chrome, i * 0.12, 0.94, -2.03, shell, false);
  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(track(new THREE.CylinderGeometry(0.115, 0.115, 0.07, 20)), lamp);
    hl.rotation.x = Math.PI / 2;
    hl.position.set(sx * 0.66, 0.98, -2.0);
    shell.add(hl);
    const ring = new THREE.Mesh(track(new THREE.TorusGeometry(0.12, 0.014, 6, 20)), chrome);
    ring.position.set(sx * 0.66, 0.98, -2.03);
    shell.add(ring);
    add(0.14, 0.08, 0.04, amber, sx * 0.84, 0.82, -2.0, shell, false);
    add(0.12, 0.2, 0.05, tailMat, sx * 0.84, 0.95, 1.99, shell, false);
    // mirrors
    add(0.05, 0.05, 0.3, steel, sx * 1.0, 1.35, -0.38, shell, false);
    add(0.06, 0.22, 0.14, plastic, sx * 1.12, 1.4, -0.4, shell, false);
    // door handles
    add(0.03, 0.04, 0.16, chrome, sx * 0.915, 1.08, 0.45, shell, false);
    add(0.03, 0.04, 0.16, chrome, sx * 0.915, 1.08, 1.45, shell, false);
  }
  // brake light bar
  const tail = add(1.1, 0.06, 0.03, tailMat, 0, 1.1, 2.0, shell, false);
  void tail;
  const brakeMat = tailMat;

  // spare wheel on the tailgate
  const sp = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.38, 0.38, 0.2, 24)),
    track(new THREE.MeshStandardMaterial({ color: 0x141515, roughness: 0.95 })),
  );
  sp.rotation.x = Math.PI / 2;
  sp.position.set(0, 1.0, 2.15);
  sp.castShadow = true;
  shell.add(sp);
  const spHub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.2, 0.2, 0.22, 16)), steel);
  spHub.rotation.x = Math.PI / 2;
  spHub.position.set(0, 1.0, 2.15);
  shell.add(spHub);

  // roof rack with jerry cans
  for (const x of [-0.8, 0.8]) add(0.04, 0.04, 2.2, steel, x, 2.07, 0.72, shell, false);
  for (const z of [-0.2, 0.7, 1.6]) add(1.6, 0.04, 0.04, steel, 0, 2.07, z, shell, false);
  add(0.34, 0.46, 0.17, paintDark, -0.45, 2.3, 1.45);
  add(0.34, 0.46, 0.17, paintDark, -0.05, 2.3, 1.45);

  // stencils: star on the hood, name on the doors
  const starTex = track(
    canvasTex(256, 256, (ctx) => {
      ctx.clearRect(0, 0, 256, 256);
      starPath(ctx, 128, 130, 100, 40);
      ctx.fillStyle = "rgba(235,232,205,0.92)";
      ctx.fill();
      ctx.strokeStyle = "rgba(235,232,205,0.92)";
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(128, 130, 118, 0, Math.PI * 2);
      ctx.stroke();
    }),
  );
  const star = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.9, 0.9)),
    track(new THREE.MeshStandardMaterial({ map: starTex, transparent: true, roughness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })),
  );
  star.rotation.x = -Math.PI / 2;
  star.position.set(0, 1.305, -1.35);
  shell.add(star);
  const nameTex = track(
    canvasTex(512, 128, (ctx) => {
      ctx.clearRect(0, 0, 512, 128);
      ctx.fillStyle = "rgba(235,232,205,0.9)";
      ctx.font = `76px ${FONT_DISPLAY}`;
      ctx.textBaseline = "middle";
      spaced(ctx, "ЭКРОН", 256, 66, 10, "center");
    }),
  );
  for (const sx of [-1, 1]) {
    const nm = new THREE.Mesh(
      track(new THREE.PlaneGeometry(1.2, 0.3)),
      track(new THREE.MeshStandardMaterial({ map: nameTex, transparent: true, roughness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })),
    );
    nm.position.set(sx * 0.915, 0.85, 0.9);
    nm.rotation.y = sx * Math.PI / 2;
    shell.add(nm);
  }

  // interior
  add(1.6, 0.06, 2.6, interior, 0, 0.58, 0.7, shell, false);
  add(1.6, 0.2, 0.35, interior, 0, 1.2, -0.3, shell, false); // dashboard
  for (const x of [-0.4, 0.4]) {
    add(0.5, 0.14, 0.5, seatMat, x, 0.68, 0.35, shell, false);
    add(0.5, 0.6, 0.1, seatMat, x, 1.0, 0.62, shell, false);
  }
  add(1.5, 0.14, 0.5, seatMat, 0, 0.68, 1.4, shell, false);
  add(1.5, 0.55, 0.1, seatMat, 0, 0.98, 1.72, shell, false);
  // steering wheel (left-hand drive)
  const wheelRim = new THREE.Mesh(track(new THREE.TorusGeometry(0.19, 0.022, 8, 24)), plastic);
  wheelRim.position.set(-0.4, 1.17, -0.08);
  wheelRim.rotation.x = -1.0;
  shell.add(wheelRim);
  add(0.04, 0.04, 0.3, plastic, -0.4, 1.1, -0.2, shell, false).rotation.x = -0.5;

  /* wheels */
  const treadTex = track(
    canvasTex(
      128,
      64,
      (ctx) => {
        ctx.fillStyle = "#101111";
        ctx.fillRect(0, 0, 128, 64);
        ctx.fillStyle = "#1d1f1f";
        for (let i = 0; i < 16; i++) {
          ctx.beginPath();
          ctx.moveTo(i * 8, 0);
          ctx.lineTo(i * 8 + 5, 20);
          ctx.lineTo(i * 8, 32);
          ctx.lineTo(i * 8 + 5, 44);
          ctx.lineTo(i * 8, 64);
          ctx.lineTo(i * 8 + 4, 64);
          ctx.lineTo(i * 8 + 8, 44);
          ctx.lineTo(i * 8 + 3, 32);
          ctx.lineTo(i * 8 + 8, 20);
          ctx.lineTo(i * 8 + 4, 0);
          ctx.fill();
        }
      },
      [1, 1],
    ),
  );
  const tireMat = track(new THREE.MeshStandardMaterial({ map: treadTex, roughness: 0.95 }));
  const sideMat = track(new THREE.MeshStandardMaterial({ color: 0x111212, roughness: 0.9 }));
  const rimMat = track(new THREE.MeshStandardMaterial({ color: 0x8f9490, roughness: 0.4, metalness: 0.85 }));
  const tireGeo = track(new THREE.CylinderGeometry(CAR.radius, CAR.radius, 0.24, 28));
  const rimGeo = track(new THREE.CylinderGeometry(0.24, 0.24, 0.25, 20));
  const lugGeo = track(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 6));
  const wheels: { steer: THREE.Group; spin: THREE.Group }[] = [];
  for (let i = 0; i < 4; i++) {
    const steer = new THREE.Group();
    const spin = new THREE.Group();
    steer.add(spin);
    const tire = new THREE.Mesh(tireGeo, [tireMat, sideMat, sideMat]);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    spin.add(tire);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.rotation.z = Math.PI / 2;
    spin.add(rim);
    const outward = CAR.track / 2 > 0 ? (i % 2 === 0 ? -1 : 1) : 1;
    for (let k = 0; k < 6; k++) {
      const lug = new THREE.Mesh(lugGeo, steel);
      const a = (k / 6) * Math.PI * 2;
      lug.rotation.z = Math.PI / 2;
      lug.position.set(outward * 0.13, Math.cos(a) * 0.13, Math.sin(a) * 0.13);
      spin.add(lug);
    }
    const cap = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 12)), chrome);
    cap.rotation.z = Math.PI / 2;
    cap.position.x = outward * 0.135;
    spin.add(cap);
    root.add(steer);
    wheels.push({ steer, spin });
  }

  // brake discs/drums hint behind rims
  const interiorParts = [] as THREE.Object3D[];
  void interiorParts;

  return {
    root,
    update(v, braking) {
      root.position.set(v.p.x, v.p.y, v.p.z);
      root.quaternion.set(v.q.x, v.q.y, v.q.z, v.q.w);
      v.wheels.forEach((w, i) => {
        const g = wheels[i];
        g.steer.position.set(w.mount.x, w.mount.y - w.L, w.mount.z);
        g.steer.rotation.y = -w.steerAngle;
        g.spin.rotation.x = -w.spin;
      });
      brakeMat.color.setRGB(braking ? 1.6 : 0.48, braking ? 0.1 : 0.05, braking ? 0.06 : 0.04);
    },
    setCockpitView(inside) {
      glass.opacity = inside ? 0.18 : 0.5;
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
