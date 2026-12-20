import * as THREE from "./vendor/three.module.min.js";
import { ANIMALS, buildAnimal } from "./animals.js";
import * as M from "./models.js";

const Sfx = window.Sfx;
const $ = (sel) => document.querySelector(sel);
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

const STORE = "kdrive-v1";
const DEFAULTS = { night: false, cam: "follow", sound: true, best: 0 };
const settings = (() => {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORE)) }; } catch { return { ...DEFAULTS }; }
})();
const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch {} };
Sfx.enabled = settings.sound;

// ---- Renderer, scene, lights ----
const canvas = $("#view");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 400);
const hemi = new THREE.HemisphereLight(0xffffff, 0x6a994e, 1.3);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(30, 60, 20);
scene.add(sun);
scene.fog = new THREE.Fog(0x9be7ff, 90, 200);
const headlight = new THREE.SpotLight(0xfff3c0, 0, 45, 0.55, 0.5, 1);
scene.add(headlight, headlight.target);

const sky = { day: new THREE.Color(0x9be7ff), night: new THREE.Color(0x14183d) };
const sunBall = new THREE.Mesh(M.sphere(5, 20), new THREE.MeshBasicMaterial({ color: 0xffe066, fog: false }));
sunBall.position.set(60, 70, -120);
scene.add(sunBall);
const stars = (() => {
  const pos = [];
  for (let i = 0; i < 400; i++) {
    const a = Math.random() * Math.PI * 2;
    const h = rand(0.15, 1);
    const r = 180;
    pos.push(Math.cos(a) * r * Math.sqrt(1 - h * h), h * r, Math.sin(a) * r * Math.sqrt(1 - h * h));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.2, fog: false }));
  scene.add(pts);
  return pts;
})();

const applyNight = () => {
  const n = settings.night;
  scene.background = n ? sky.night : sky.day;
  scene.fog.color.copy(scene.background);
  hemi.intensity = n ? 0.35 : 1.3;
  sun.intensity = n ? 0.15 : 1.6;
  sunBall.material.color.setHex(n ? 0xf1f1ff : 0xffe066);
  sunBall.scale.setScalar(n ? 0.6 : 1);
  stars.visible = n;
  headlight.intensity = n ? 80 : 0;
  M.setNight(n);
  $("#nightBtn").textContent = n ? "☀️" : "🌙";
};

// ---- Ground and road grid ----
const WORLD = 72;
const ground = new THREE.Mesh(new THREE.PlaneGeometry(WORLD * 2 + 10, WORLD * 2 + 10), M.mat(0x95d5b2));
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

const ROADS = [-40, 0, 40];
const ROAD_END = 66;
const roadMat = M.mat(0x495057);
const walkMat = M.mat(0xced4da);
const lineMat = M.mat(0xffffff);
for (const line of ROADS) {
  for (const axis of ["x", "z"]) {
    const len = ROAD_END * 2 + 6;
    const alongX = axis === "x";
    M.add(scene, M.box(alongX ? len : 6, 0.06, alongX ? 6 : len), roadMat, alongX ? 0 : line, 0.03, alongX ? line : 0);
    for (const s of [-1, 1]) {
      M.add(scene, M.box(alongX ? len : 1.4, 0.1, alongX ? 1.4 : len), walkMat,
        alongX ? 0 : line + s * 3.7, 0.05, alongX ? line + s * 3.7 : 0);
    }
    for (let u = -ROAD_END; u <= ROAD_END; u += 4) {
      if (ROADS.some((r) => Math.abs(u - r) < 5)) continue;
      M.add(scene, M.box(alongX ? 1.6 : 0.15, 0.07, alongX ? 0.15 : 1.6), lineMat, alongX ? u : line, 0.04, alongX ? line : u);
    }
  }
}
// Zebra crossings at every junction.
for (const x of ROADS) for (const z of ROADS) {
  for (const [ox, oz] of [[0, 4.8], [0, -4.8], [4.8, 0], [-4.8, 0]]) {
    for (let i = -2; i <= 2; i++) {
      M.add(scene, M.box(ox ? 1.2 : 0.6, 0.075, ox ? 0.6 : 1.2), lineMat, x + ox + (ox ? 0 : i * 1.1), 0.045, z + oz + (ox ? i * 1.1 : 0));
    }
  }
}
const onRoad = (x, z, pad = 3) => ROADS.some((r) => Math.abs(x - r) < pad || Math.abs(z - r) < pad) && Math.abs(x) < ROAD_END + 3 && Math.abs(z) < ROAD_END + 3;
const nearRoad = (x, z) => ROADS.some((r) => Math.abs(x - r) < 6.5 || Math.abs(z - r) < 6.5);

// Candy-striped wall around the edge of town.
for (const s of [-1, 1]) {
  for (const axis of ["x", "z"]) {
    for (let i = -WORLD; i < WORLD; i += 4) {
      const m = M.mat((i / 4) % 2 ? 0xffffff : 0xe63946);
      M.add(scene, M.box(axis === "x" ? 4 : 0.6, 1, axis === "x" ? 0.6 : 4), m, axis === "x" ? i + 2 : s * WORLD, 0.5, axis === "x" ? s * WORLD : i + 2);
    }
  }
}

// ---- Things: everything you can tap or bump ----
const things = [];
const solids = [];
const solid = (x, z, r, th = null) => { const s = { x, z, r, th }; solids.push(s); return s; };
const free = (x, z, r) => solids.every((o) => (o.x - x) ** 2 + (o.z - z) ** 2 > (o.r + r) ** 2);

const addThing = (obj, opts = {}) => {
  const th = { obj, radius: 0.7, bumpable: false, fly: null, dizzy: 0, cool: 0, ...opts };
  obj.userData.thing = th;
  obj.userData.baseScale = obj.scale.clone();
  scene.add(obj);
  things.push(th);
  return th;
};
const removeThing = (th) => {
  scene.remove(th.obj);
  const i = things.indexOf(th);
  if (i >= 0) things.splice(i, 1);
};

// ---- Little animation helpers ----
const tweens = [];
const tween = (dur, fn, done) => tweens.push({ t: 0, dur, fn, done });
const squash = (obj, amount = 0.35, dur = 0.5) => {
  const base = obj.userData.baseScale || obj.scale.clone();
  tween(dur, (k) => {
    const w = Math.sin(k * Math.PI * 3) * (1 - k) * amount;
    obj.scale.set(base.x * (1 + w * 0.6), base.y * (1 - w), base.z * (1 + w * 0.6));
  }, () => obj.scale.copy(base));
};
const jump = (obj, height = 1.2, dur = 0.55) => {
  if (obj.userData.jumping) return;
  obj.userData.jumping = true;
  const y0 = obj.position.y;
  tween(dur, (k) => { obj.position.y = y0 + Math.sin(k * Math.PI) * height; }, () => {
    obj.position.y = y0;
    obj.userData.jumping = false;
    squash(obj, 0.25, 0.3);
  });
};
const spin = (obj, turns = 1, dur = 0.7) => {
  const r0 = obj.rotation.y;
  tween(dur, (k) => { obj.rotation.y = r0 + (1 - (1 - k) ** 3) * turns * Math.PI * 2; });
};
const wobble = (obj, amount = 0.15, dur = 0.8) => {
  tween(dur, (k) => { obj.rotation.z = Math.sin(k * Math.PI * 8) * amount * (1 - k); }, () => { obj.rotation.z = 0; });
};
const eyesPop = (obj, dur = 0.8) => {
  const eyes = obj.userData.eyes || [];
  tween(dur, (k) => {
    const s = 1 + Math.sin(Math.min(1, k * 3) * Math.PI / 2) * 0.8 * (1 - k);
    eyes.forEach((e) => e.scale.setScalar(s));
  }, () => eyes.forEach((e) => e.scale.setScalar(1)));
};

// ---- Speech bubbles ----
const fx = $("#fx");
const bubbles = [];
const tmpV = new THREE.Vector3();
const say = (obj, text, { life = 1.6, height = 2.6, big = false } = {}) => {
  const el = document.createElement("div");
  el.className = big ? "bubble emoji" : "bubble";
  el.textContent = text;
  fx.appendChild(el);
  bubbles.push({ el, obj, height, life, age: 0 });
};
const updateBubbles = (dt) => {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  for (let i = bubbles.length - 1; i >= 0; i--) {
    const b = bubbles[i];
    b.age += dt;
    if (b.age > b.life) { b.el.remove(); bubbles.splice(i, 1); continue; }
    if (b.obj.isVector3) tmpV.copy(b.obj); else b.obj.getWorldPosition(tmpV);
    tmpV.y += b.height + b.age * 0.8;
    tmpV.project(camera);
    if (tmpV.z > 1) { b.el.style.display = "none"; continue; }
    b.el.style.display = "";
    const fade = Math.min(1, (b.life - b.age) * 3);
    const pop = Math.min(1, b.age * 6);
    b.el.style.opacity = fade;
    b.el.style.transform = `translate(${(tmpV.x * 0.5 + 0.5) * w}px, ${(-tmpV.y * 0.5 + 0.5) * h}px) translate(-50%, -100%) scale(${0.5 + pop * 0.5})`;
  }
};

// ---- Puffs: smoke, water, mud, bubbles, sparkles ----
const puffs = [];
const puffGeo = M.sphere(0.5, 10);
const puff = (pos, { color = 0xffffff, size = 1, vel = new THREE.Vector3(0, 2, 0), life = 1.6, grow = 1.5, gravity = 0 } = {}) => {
  let p = puffs.find((x) => !x.mesh.visible);
  if (!p) {
    if (puffs.length > 220) return;
    p = { mesh: new THREE.Mesh(puffGeo, new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false })) };
    scene.add(p.mesh);
    puffs.push(p);
  }
  Object.assign(p, { age: 0, life, size, grow, gravity, vel: vel.clone() });
  p.mesh.material.color.setHex(color);
  p.mesh.material.emissive.setHex(color === 0xff9f1c || color === 0xffd60a ? 0x884400 : 0);
  p.mesh.position.copy(pos);
  p.mesh.visible = true;
};
const updatePuffs = (dt) => {
  for (const p of puffs) {
    if (!p.mesh.visible) continue;
    p.age += dt;
    if (p.age > p.life) { p.mesh.visible = false; continue; }
    const k = p.age / p.life;
    p.vel.y -= p.gravity * dt;
    p.mesh.position.addScaledVector(p.vel, dt);
    if (p.gravity && p.mesh.position.y < 0.05) { p.mesh.position.y = 0.05; p.vel.set(0, 0, 0); }
    p.mesh.scale.setScalar(p.size * (1 + k * p.grow));
    p.mesh.material.opacity = 0.85 * (1 - k);
  }
};
const splash = (pos, n = 14, color = 0x48cae4) => {
  for (let i = 0; i < n; i++) {
    puff(pos, { color, size: 0.25, vel: new THREE.Vector3(rand(-2, 2), rand(4, 8), rand(-2, 2)), life: 1, grow: 0, gravity: 14 });
  }
};
const confetti = (pos, n = 18) => {
  for (let i = 0; i < n; i++) {
    puff(pos, { color: pick([0xff006e, 0xffbe0b, 0x3a86ff, 0x8338ec, 0x2dc653]), size: 0.18, vel: new THREE.Vector3(rand(-4, 4), rand(5, 9), rand(-4, 4)), life: 1.3, grow: 0, gravity: 12 });
  }
};

// ---- Flying (after the car bumps you) ----
let onLandHook = null;
const launch = (th, dir, power) => {
  if (th.fly) return;
  th.fly = {
    v: new THREE.Vector3(dir.x * power + rand(-2, 2), 6 + power * 0.4, dir.z * power + rand(-2, 2)),
    spin: new THREE.Vector3(rand(-8, 8), rand(-6, 6), rand(-8, 8)),
    yaw: th.obj.rotation.y
  };
  eyesPop(th.obj, 1.5);
};
const updateFly = (th, dt) => {
  const f = th.fly;
  const o = th.obj;
  f.v.y -= 20 * dt;
  o.position.addScaledVector(f.v, dt);
  o.rotation.x += f.spin.x * dt;
  o.rotation.z += f.spin.z * dt;
  f.yaw += f.spin.y * dt;
  o.rotation.y = f.yaw;
  if (Math.abs(o.position.x) > WORLD - 1) { o.position.x = Math.sign(o.position.x) * (WORLD - 1); f.v.x *= -0.5; }
  if (Math.abs(o.position.z) > WORLD - 1) { o.position.z = Math.sign(o.position.z) * (WORLD - 1); f.v.z *= -0.5; }
  if (o.position.y <= 0 && f.v.y < 0) {
    o.position.y = 0;
    if (f.v.y < -5) {
      f.v.y *= -0.35;
      f.v.x *= 0.5;
      f.v.z *= 0.5;
      f.spin.multiplyScalar(0.5);
      Sfx.play("bonk");
      puff(o.position, { color: 0xd4c5a9, size: 0.6, vel: new THREE.Vector3(0, 1, 0), life: 0.8 });
      return;
    }
    o.rotation.set(0, f.yaw, 0);
    th.fly = null;
    th.dizzy = 1.6;
    squash(o, 0.4, 0.6);
    if (inPond(o.position.x, o.position.z)) { Sfx.play("splash"); splash(o.position.clone().setY(0.3), 16); }
    if (onLandHook) onLandHook(th);
    if (th.onLand) th.onLand();
    else say(o, "💫", { big: true, height: 2 });
  }
};

// ---- The hero: a zippy red race car ----
const racer = M.buildRacer();
const ud = racer.userData;
const car = {
  x: 0, z: -12, y: 0, vy: 0, yaw: 0, v: 0, air: false, airT: 0, roll: 0, flip: false,
  boost: 0, turboCool: 0, shake: 0, surprise: 0, happy: 0, bumpCool: 0, wheelTurn: 0, puffT: 0,
  muddy: false, ground: 0, steer: 0, skidT: 0, wet: 0
};
const heroTh = addThing(racer, { kind: "hero" });
const MAX_SPEED = 16;
const TURBO_SPEED = 28;
const forward = () => new THREE.Vector3(Math.sin(car.yaw), 0, Math.cos(car.yaw));

const toot = () => {
  Sfx.play("tune");
  car.happy = 1.2;
  tween(0.8, (k) => { ud.brows.forEach((b) => { b.position.y = 1.62 + Math.sin(k * Math.PI) * 0.12; }); });
  say(racer, pick(["Beep beep!", "Coming through!", "Hello town!", "Vroom vroom!", "Make way!"]), { height: 2.8 });
  for (const th of things) {
    if ((th.kind === "animal" || th.kind === "person") && !th.fly && th.obj.position.distanceTo(racer.position) < 18) {
      setTimeout(() => { jump(th.obj, 0.8, 0.4); say(th.obj, th.kind === "person" ? pick(["❗", "Hi!", "👋", "Eek!"]) : "❗", { big: true, height: 1.8, life: 1 }); }, rand(50, 400));
    }
    if (th.kind === "car" && !th.fly && th.obj.position.distanceTo(racer.position) < 22) {
      setTimeout(() => { Sfx.play("honk"); jump(th.obj, 0.5, 0.3); say(th.obj, pick(["Beep!", "Honk honk!", "Hi red car!"]), { height: 2.4 }); }, rand(300, 800));
    }
  }
};
heroTh.react = () => {
  Sfx.play("vroom");
  eyesPop(racer);
  car.happy = 1.5;
  say(racer, pick(["Zoom zoom!", "I'm speedy!", "Let's race!", "Vroom!", "Wheee!", "Tickles!"]), { height: 2.8 });
};
const hop = () => {
  if (car.air) return;
  car.air = true;
  car.vy = 8;
  car.airT = 0;
  Sfx.play("boing");
  squash(ud.body, 0.3, 0.4);
};
const turbo = () => {
  if (car.turboCool > 0) { Sfx.play("nope"); return; }
  car.boost = 2;
  car.turboCool = 4;
  car.happy = 2;
  Sfx.play("vroom");
  Sfx.play("whoosh");
  say(racer, pick(["TURBO!", "Super speed!", "Hold on!", "🚀"]), { height: 2.8 });
};
const muddy = (on) => {
  car.muddy = on;
  ud.mud.forEach((m) => { m.visible = on && Math.random() < 0.85; });
};

// ---- Pond, mud, car wash, ramps, boost pads ----
const POND = { x: -22, z: 22, r: 7 };
const inPond = (x, z) => ((x - POND.x) / POND.r) ** 2 + ((z - POND.z) / (POND.r * 0.75)) ** 2 < 1;
const pond = M.add(scene, M.cyl(POND.r, POND.r, 0.08, 32), M.mat(0x48cae4), POND.x, 0.04, POND.z);
pond.scale.set(1, 1, 0.75);
addThing(pond, { react: () => { Sfx.play("splash"); splash(new THREE.Vector3(POND.x + rand(-3, 3), 0.3, POND.z + rand(-2, 2)), 20); } });
for (let i = 0; i < 4; i++) {
  M.add(scene, M.cyl(0.6, 0.6, 0.05, 12), M.mat(0x52b788), POND.x + rand(-4, 4), 0.1, POND.z + rand(-3, 3)).scale.z = 0.9;
}

const MUDS = [{ x: -30, z: 8 }, { x: 54, z: 54 }, { x: -8, z: -30 }];
for (const m of MUDS) {
  const g = M.buildMudPuddle();
  g.position.set(m.x, 0, m.z);
  addThing(g, { react: () => { Sfx.play("squelch"); splash(g.position.clone().setY(0.3), 12, 0x7f5539); say(g, "Splat!", { height: 1.4 }); } });
}
const inMud = (x, z) => MUDS.some((m) => ((x - m.x) / 3) ** 2 + ((z - m.z) / 2.1) ** 2 < 1);

const WASH = { x: -20, z: 40 };
const wash = M.buildCarWash();
wash.position.set(WASH.x, 0, WASH.z);
for (const s of [-1, 1]) solid(WASH.x, WASH.z + s * 4.9, 0.4);
let washSpin = 0;
addThing(wash, {
  react: () => { washSpin = 3; Sfx.play("splash"); splash(wash.position.clone().setY(4), 20, 0xffffff); say(wash, "🫧 Bubbles!", { height: 6 }); },
  update: (dt) => {
    washSpin = Math.max(0, washSpin - dt);
    wash.userData.brushes.forEach((b, i) => { b.rotation.y += dt * (1 + washSpin * 6) * (i ? 1 : -1); });
  }
});

const LOT = { x0: 6, x1: 34, z0: 6, z1: 34 };
M.add(scene, M.box(LOT.x1 - LOT.x0, 0.05, LOT.z1 - LOT.z0), M.mat(0x6c757d), (LOT.x0 + LOT.x1) / 2, 0.025, (LOT.z0 + LOT.z1) / 2);
for (let i = 0; i < 7; i++) M.add(scene, M.box(0.3, 0.06, 4), M.mat(0xffd166), LOT.x0 + 2 + i * 4, 0.04, LOT.z1 - 3);

const RAMPS = [
  { x: 14, z: 16, yaw: 0 },
  { x: 27, z: 24, yaw: Math.PI },
  { x: 54, z: -16, yaw: -Math.PI / 2 },
  { x: -56, z: -20, yaw: Math.PI / 2 },
  { x: -20, z: -62, yaw: Math.PI / 2 }
];
for (const r of RAMPS) {
  const g = M.buildRamp();
  g.position.set(r.x, 0, r.z);
  g.rotation.y = r.yaw;
  r.c = Math.cos(r.yaw);
  r.s = Math.sin(r.yaw);
  addThing(g, { react: () => { Sfx.play("boing"); squash(g, 0.15); say(g, pick(["Jump me!", "Wheee!", "Go go go!"]), { height: 2.5 }); } });
}
const rampLocal = (r, x, z) => {
  const dx = x - r.x;
  const dz = z - r.z;
  return { lx: dx * r.c - dz * r.s, lz: dx * r.s + dz * r.c };
};
const groundAt = (x, z) => {
  let h = 0;
  for (const r of RAMPS) {
    const { lx, lz } = rampLocal(r, x, z);
    if (Math.abs(lx) < 1.9 && lz > -2.5 && lz < 2.5) h = Math.max(h, ((lz + 2.5) / 5) * 1.6);
  }
  return h;
};

const PADS = [
  { x: 14, z: 9, yaw: 0 },
  { x: 0, z: -22, yaw: 0 },
  { x: -22, z: 0, yaw: Math.PI / 2 },
  { x: 61, z: -16, yaw: -Math.PI / 2 },
  { x: 22, z: -40, yaw: Math.PI / 2 }
];
for (const p of PADS) {
  const g = M.buildBoostPad();
  g.position.set(p.x, 0, p.z);
  g.rotation.y = p.yaw;
  p.c = Math.cos(p.yaw);
  p.s = Math.sin(p.yaw);
  p.obj = g;
  addThing(g, {
    react: () => { Sfx.play("zap"); say(g, "⚡", { big: true, height: 1.5 }); },
    update: (dt, t) => g.userData.chevrons.forEach((c, i) => { c.position.y = 0.1 + Math.max(0, Math.sin(t * 8 - i)) * 0.15; })
  });
}

// ---- Stars to collect ----
const starList = [];
let starCount = 0;
const updateStarHud = () => { $("#starCount").textContent = starCount; };
const roadSpot = () => {
  const line = pick(ROADS);
  const along = rand(-ROAD_END + 4, ROAD_END - 4);
  const lane = rand(-1.8, 1.8);
  return Math.random() < 0.5 ? [line + lane, along] : [along, line + lane];
};
const placeStar = (st) => {
  if (st.fixed) st.obj.position.copy(st.fixed);
  else {
    const [x, z] = Math.random() < 0.2 ? [rand(LOT.x0 + 2, LOT.x1 - 2), rand(LOT.z0 + 2, LOT.z1 - 2)] : roadSpot();
    st.obj.position.set(x, 1.3, z);
  }
  st.base = st.obj.position.y;
  st.obj.visible = true;
  st.taken = false;
};
const addStar = (fixed = null) => {
  const g = M.buildStar();
  const st = { obj: g, fixed, taken: false, base: 1.3, respawn: 0 };
  const th = addThing(g, {
    react: () => { Sfx.play("sparkle"); spin(g, 2, 0.8); say(g, "Drive into me!", { height: 1.4 }); },
    update: (dt, t) => {
      if (st.taken) {
        st.respawn -= dt;
        if (st.respawn <= 0) placeStar(st);
        return;
      }
      g.rotation.y += dt * 3;
      g.position.y = st.base + Math.sin(t * 3 + g.position.x) * 0.25;
    }
  });
  st.th = th;
  placeStar(st);
  starList.push(st);
};
for (let i = 0; i < 16; i++) addStar();
for (const r of RAMPS.slice(0, 3)) {
  const fwd = new THREE.Vector3(r.s, 0, r.c);
  addStar(new THREE.Vector3(r.x, 4.2, r.z).addScaledVector(fwd, 9));
}
const collectStar = (st) => {
  st.taken = true;
  st.respawn = 15;
  st.obj.visible = false;
  starCount++;
  updateStarHud();
  Sfx.play("coin");
  const pos = st.obj.position.clone();
  for (let i = 0; i < 8; i++) puff(pos, { color: 0xffd60a, size: 0.2, vel: new THREE.Vector3(rand(-3, 3), rand(2, 6), rand(-3, 3)), life: 0.7, grow: 0, gravity: 8 });
  const hud = $("#stars");
  hud.classList.remove("pop");
  void hud.offsetWidth;
  hud.classList.add("pop");
  if (starCount % 10 === 0) {
    Sfx.play("tada");
    confetti(racer.position.clone().setY(2), 40);
    say(racer, pick(["Super star!", "Wow, " + starCount + " stars!", "I'm a champion!"]), { height: 3 });
    car.happy = 3;
  }
  if (starCount > settings.best) { settings.best = starCount; persist(); }
};

// ---- Town buildings ----
const COLORS = [0xffadad, 0xffd6a5, 0xfdffb6, 0xcaffbf, 0x9bf6ff, 0xa0c4ff, 0xbdb2ff, 0xffc6ff];
const ROOFS = [0xc1121f, 0x6a4c93, 0x1982c4, 0x8ac926, 0x6c584c];
const houseSpots = [
  [12, -12, 0], [28, -12, 0], [12, -28, Math.PI], [28, -28, Math.PI],
  [-12, 52, Math.PI], [12, 52, Math.PI], [28, 52, Math.PI], [-55, 52, Math.PI], [-28, 52, Math.PI],
  [-28, -52, 0], [-14, -52, 0], [12, -52, 0], [-52, 6, Math.PI / 2], [-52, 28, Math.PI / 2],
  [52, 12, -Math.PI / 2], [52, 28, -Math.PI / 2], [-52, -32, Math.PI / 2]
];
houseSpots.forEach(([x, z, ry], i) => {
  const h = M.buildHouse(rand(5, 6.5), rand(4.5, 5.5), pick([3, 3.2, 5.2]), COLORS[i % COLORS.length], pick(ROOFS));
  h.position.set(x, 0, z);
  h.rotation.y = ry;
  let open = false;
  const th = addThing(h, {
    react: () => {
      open = !open;
      const door = h.userData.door;
      const from = door.rotation.y;
      const to = open ? -1.6 : 0;
      tween(0.4, (k) => { door.rotation.y = from + (to - from) * k; });
      Sfx.play(open ? "knock" : "creak");
      squash(h, 0.08, 0.6);
      if (open) {
        const doorPos = h.localToWorld(new THREE.Vector3(0, 0, 3.5));
        say(doorPos, pick(["Who's there?", "Hello!", "Come in!", "🍪 Cookie?", "Shhh, baby sleeping!", "🐱 Meow!"]), { height: 2.5, life: 2 });
      }
    },
    onHit: () => {
      squash(h, 0.12, 0.6);
      const doorPos = h.localToWorld(new THREE.Vector3(0, 0, 3.5));
      say(doorPos, pick(["Hey! My house!", "Who knocked?", "Careful!", "Not in the kitchen!"]), { height: 2.5 });
    }
  });
  th.kind = "house";
  solid(x, z, 3.2, th);
  if (Math.random() < 0.6) {
    const mb = M.buildMailbox();
    const local = new THREE.Vector3(3.4, 0, 3.6).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
    mb.position.set(x + local.x, 0, z + local.z);
    let up = false;
    const mth = addThing(mb, {
      kind: "toy", bumpable: true, radius: 0.4,
      react: () => {
        up = !up;
        mb.userData.flag.rotation.z = up ? -Math.PI / 2 : 0;
        Sfx.play("ding");
        jump(mb, 0.4, 0.3);
        say(mb, pick(["💌", "✉️", "📦", "💌 Love you!"]), { big: true, height: 1.8 });
      }
    });
    mth.home = mb.position.clone();
  }
});

// Park with a fountain.
const park = { x: -20, z: -20 };
const fountain = M.buildFountain();
fountain.position.set(park.x, 0, park.z);
let fountainBoost = 0;
const fth = addThing(fountain, {
  react: () => {
    fountainBoost = 2.5;
    Sfx.play("splash");
    splash(fountain.position.clone().setY(2.4), 24);
    say(fountain, pick(["Splish splash!", "💦", "Make a wish!"]), { height: 4 });
  },
  update: (dt, t) => {
    fountainBoost = Math.max(0, fountainBoost - dt);
    const drops = fountain.userData.drops;
    drops.forEach((d, i) => {
      const k = ((t * 0.9 + i / drops.length) % 1);
      const a = (i / drops.length) * Math.PI * 2;
      const r = k * (1.6 + fountainBoost * 0.3);
      d.position.set(Math.cos(a) * r, 2.2 + Math.sin(k * Math.PI) * (1.2 + fountainBoost * 1.5) - k * 1.4, Math.sin(a) * r);
    });
  }
});
fth.onHit = () => { fth.react(); car.wet = 2; };
solid(park.x, park.z, 2.5, fth);
for (const [dx, dz, ry] of [[-6, 0, Math.PI / 2], [6, 0, -Math.PI / 2], [0, 6, Math.PI]]) {
  const b = M.buildBench();
  b.position.set(park.x + dx, 0, park.z + dz);
  b.rotation.y = ry;
  const bth = addThing(b, { kind: "toy", bumpable: true, radius: 0.9, react: () => { Sfx.play("fart"); squash(b, 0.3); say(b, pick(["Pffft!", "Excuse me!", "Hee hee!"]), { height: 1.6 }); } });
  bth.home = b.position.clone();
  bth.sound = "fart";
}
for (let i = 0; i < 6; i++) {
  const f = M.buildFlowers();
  const a = (i / 6) * Math.PI * 2 + 0.3;
  f.position.set(park.x + Math.cos(a) * 9, 0, park.z + Math.sin(a) * 8);
  addThing(f, { react: () => { Sfx.play("sparkle"); squash(f, 0.5); say(f, pick(["🌸", "🌼", "🌷", "🐝 Bzzz!"]), { big: true, height: 1.2 }); } });
}

// Farm corner with a windmill.
const FIELD = { x0: 46, x1: 66, z0: -66, z1: -46 };
M.add(scene, M.box(FIELD.x1 - FIELD.x0, 0.04, FIELD.z1 - FIELD.z0), M.mat(0xb7e4c7), (FIELD.x0 + FIELD.x1) / 2, 0.02, (FIELD.z0 + FIELD.z1) / 2);
const windmill = M.buildWindmill();
windmill.position.set(62, 0, -62);
windmill.rotation.y = -0.8;
let windBoost = 0;
const wth = addThing(windmill, {
  react: () => { windBoost = 6; Sfx.play("whoosh"); say(windmill, "Whoooosh!", { height: 9 }); },
  update: (dt) => { windBoost = Math.max(0, windBoost - dt * 1.5); windmill.userData.blades.rotation.z += dt * (0.6 + windBoost * 2); }
});
wth.onHit = wth.react;
solid(62, -62, 2, wth);

// Street furniture: lamps and hydrants are solid, but they wobble.
for (const line of ROADS) {
  for (let u = -60; u <= 60; u += 15) {
    if (ROADS.some((r) => Math.abs(u - r) < 8)) continue;
    for (const [x, z] of [[line + 4.6, u], [u + 7, line - 4.6]]) {
      if (Math.abs(x) > ROAD_END || Math.abs(z) > ROAD_END) continue;
      if (!free(x, z, 1)) continue;
      const l = M.buildLamp();
      l.position.set(x, 0, z);
      const lth = addThing(l, { react: () => { Sfx.play("zap"); wobble(l, 0.2); say(l, "💡", { big: true, height: 4.4 }); } });
      lth.onHit = () => { Sfx.play("zap"); wobble(l, 0.35, 1.2); say(l, pick(["Bonk!", "💡", "Ouch!"]), { big: false, height: 4.4 }); };
      solid(x, z, 0.3, lth);
    }
  }
}
for (const [x, z] of [[4.6, -10], [-4.6, 12], [36, 4.6], [-35, -4.6], [44.6, -30], [-10, 44.6]]) {
  const hy = M.buildHydrant();
  hy.position.set(x, 0, z);
  const spray = () => {
    Sfx.play("splash");
    const top = hy.position.clone().setY(0.9);
    for (let i = 0; i < 26; i++) setTimeout(() => puff(top, { color: 0x48cae4, size: 0.22, vel: new THREE.Vector3(rand(-1.5, 1.5), rand(7, 11), rand(-1.5, 1.5)), life: 1.2, grow: 0, gravity: 14 }), i * 30);
    jump(hy, 0.3, 0.3);
    say(hy, "💦", { big: true, height: 2 });
  };
  const hth = addThing(hy, { react: spray });
  hth.onHit = () => { spray(); car.wet = 2; if (car.muddy) setTimeout(cleanCar, 600); };
  solid(x, z, 0.35, hth);
}

// ---- Trees ----
const placeTree = (x, z) => {
  const tr = M.buildTree();
  tr.position.set(x, 0, z);
  const s = rand(0.8, 1.3);
  tr.scale.setScalar(s);
  const shake = () => {
    Sfx.play("rustle");
    const top = tr.userData.top;
    tween(0.8, (k) => { top.rotation.z = Math.sin(k * Math.PI * 6) * 0.15 * (1 - k); }, () => { top.rotation.z = 0; });
    const apples = (tr.userData.apples || []).filter((a) => a.visible);
    if (apples.length) {
      const apple = pick(apples);
      apple.visible = false;
      const wp = apple.getWorldPosition(new THREE.Vector3());
      const drop = M.add(scene, M.sphere(0.13 * s, 8), M.mat(0xe63946), wp.x, wp.y, wp.z);
      let vy = 0;
      tween(1.2, () => {
        vy -= 0.02;
        drop.position.y = Math.max(0.13, drop.position.y + vy);
        if (drop.position.y <= 0.13 && vy < -0.05) { vy = -vy * 0.4; Sfx.play("pop"); }
      });
      setTimeout(() => { scene.remove(drop); apple.visible = true; }, 6000);
      say(tr, "🍎", { big: true, height: 3 * s });
    } else say(tr, pick(["🐦 Tweet!", "🍃", "🐿️"]), { big: true, height: 4 * s });
  };
  const th = addThing(tr, { react: shake, onHit: shake });
  solid(x, z, 0.5 * s, th);
};
const blocked = (x, z) => nearRoad(x, z)
  || (x > LOT.x0 - 2 && x < LOT.x1 + 2 && z > LOT.z0 - 2 && z < LOT.z1 + 2)
  || (x > FIELD.x0 - 2 && x < FIELD.x1 + 2 && z > FIELD.z0 - 2 && z < FIELD.z1 + 2)
  || inPond(x, z) || Math.hypot(x - POND.x, z - POND.z) < 9
  || inMud(x, z) || Math.hypot(x - park.x, z - park.z) < 10
  || RAMPS.some((r) => Math.hypot(x - r.x, z - r.z) < 14);
for (let tries = 0, n = 0; tries < 900 && n < 80; tries++) {
  const x = rand(-WORLD + 3, WORLD - 3);
  const z = rand(-WORLD + 3, WORLD - 3);
  if (blocked(x, z) || !free(x, z, 2.2)) continue;
  placeTree(x, z);
  n++;
}

// Clouds.
const clouds = [];
for (let i = 0; i < 7; i++) {
  const c = M.buildCloud();
  c.position.set(rand(-90, 90), rand(30, 45), rand(-90, 90));
  c.userData.speed = rand(0.8, 2);
  addThing(c, { react: () => { Sfx.play("boo"); squash(c, 0.3, 0.8); say(c, pick(["🌧️", "☁️ Fluffy!", "⛅", "🌈"]), { big: true, height: 4 }); } });
  clouds.push(c);
}

// ---- Road followers: people on pavements, cars in lanes ----
const yawFor = (axis, dir) => (axis === "z" ? (dir > 0 ? 0 : Math.PI) : dir > 0 ? Math.PI / 2 : -Math.PI / 2);
const snapToRoad = (th) => {
  const p = th.obj.position;
  const nx = ROADS.reduce((a, r) => (Math.abs(p.x - r) < Math.abs(p.x - a) ? r : a));
  const nz = ROADS.reduce((a, r) => (Math.abs(p.z - r) < Math.abs(p.z - a) ? r : a));
  if (Math.abs(p.x - nx) < Math.abs(p.z - nz)) { th.axis = "z"; th.line = nx; } else { th.axis = "x"; th.line = nz; }
  th.dir = pick([-1, 1]);
};
const laneOf = (th) => th.line + (th.kind === "car" ? (th.axis === "z" ? -1.5 : 1.5) * th.dir : th.side * 3.7);
const followRoad = (th, dt, speed) => {
  const o = th.obj;
  const along = th.axis;
  const cross = th.axis === "z" ? "x" : "z";
  const before = o.position[along];
  o.position[along] += th.dir * speed * dt;
  const after = o.position[along];
  const lane = laneOf(th);
  o.position[cross] += (lane - o.position[cross]) * Math.min(1, dt * 2);
  for (const r of ROADS) {
    if ((before - r) * (after - r) < 0 && Math.random() < 0.45) {
      const oldLine = th.line;
      th.axis = cross;
      th.line = r;
      th.dir = pick([-1, 1]);
      if (th.side) th.side = pick([-1, 1]);
      o.position[along] = r;
      o.position[cross] = oldLine;
      break;
    }
  }
  const nowAlong = o.position[th.axis];
  if (Math.abs(nowAlong) > ROAD_END - 2) {
    th.dir = -Math.sign(nowAlong);
    o.position[th.axis] = Math.sign(nowAlong) * (ROAD_END - 2);
    if (th.kind === "person") th.pause = rand(0.5, 2);
  }
  const yaw = yawFor(th.axis, th.dir);
  o.rotation.y += angDiff(yaw, o.rotation.y) * Math.min(1, dt * 8);
};
onLandHook = (th) => {
  if (th.kind === "car" || th.kind === "person") snapToRoad(th);
};

const walkerUpdate = (th) => (dt, t) => {
  const o = th.obj;
  const pud = o.userData;
  if (th.pause > 0) th.pause -= dt;
  th.dizzy = Math.max(0, th.dizzy - dt);
  th.cool = Math.max(0, th.cool - dt);
  const walking = !th.wave && th.dizzy <= 0 && th.pause <= 0;
  const runSpeed = th.scared > 0 ? th.speed * 2.8 : th.speed;
  th.scared = Math.max(0, (th.scared || 0) - dt);
  if (walking) followRoad(th, dt, runSpeed);
  else if (th.dizzy > 0) o.rotation.y += dt * 5;
  th.phase += dt * (walking ? runSpeed * 6 : 0);
  if (!walking) th.phase *= 0.9;
  pud.legs.forEach((l, i) => { l.rotation.x = Math.sin(th.phase + i * Math.PI) * 0.6; });
  pud.arms.forEach((a, i) => {
    a.rotation.x = Math.sin(th.phase + i * Math.PI + Math.PI) * 0.5;
    if (th.scared > 0) a.rotation.z = (i ? 1 : -1) * 2.8;
    else if (th.wave && i === 1) a.rotation.z = 2.6 + Math.sin(t * 14) * 0.4;
    else a.rotation.z = 0;
  });
  pud.body.position.y = walking ? Math.abs(Math.sin(th.phase)) * 0.06 : 0;
  if (th.wave) th.wave = Math.max(0, th.wave - dt);
  const d = o.position.distanceTo(racer.position);
  if (th.cool <= 0 && !th.fly && d < 9 && th.dizzy <= 0) {
    th.cool = 8;
    if (Math.abs(car.v) > 11) {
      th.scared = 2;
      th.dir = -th.dir;
      jump(o, 0.6, 0.35);
      say(o, pick(["Eeek!", "Run!", "Too fast!", "Slow down!", "😱"]), { height: 2.4 });
    } else if (Math.random() < 0.6) {
      th.wave = 1.6;
      say(o, pick(["Hi red car!", "Nice car!", "Vroom vroom!", "👋", "So shiny!"]), { height: 2.4 });
    }
  }
};
const personReact = (th) => () => {
  th.wave = 1.8;
  Sfx.play(pick(["hello", "giggle", "whistle"]));
  jump(th.obj, 0.8, 0.45);
  say(th.obj, pick(["Hello!", "Hi there!", "Nice day!", "I love cars!", "Tee hee!", "Boop!", "🎵 La la la"]), { height: 2.4 });
};
for (let i = 0; i < 22; i++) {
  const kid = i % 3 === 0;
  const p = M.buildPerson(kid);
  const th = addThing(p, { kind: "person", bumpable: true, radius: 0.5, side: pick([-1, 1]), speed: kid ? rand(1.6, 2.2) : rand(1, 1.6), phase: 0, pause: 0, wave: 0 });
  th.axis = pick(["x", "z"]);
  th.line = pick(ROADS);
  th.dir = pick([-1, 1]);
  const along = rand(-58, 58);
  p.position[th.axis] = along;
  p.position[th.axis === "z" ? "x" : "z"] = laneOf(th);
  th.update = walkerUpdate(th);
  th.react = personReact(th);
}

// ---- Animals ----
const ZONES = [
  { id: "dog", x: 10, z: -20, r: 5 },
  { id: "cat", x: -12, z: 30, r: 4 },
  { id: "pig", x: 50, z: 50, r: 7 },
  { id: "pig", x: 58, z: 58, r: 5 },
  { id: "bunny", x: -26, z: -28, r: 6 },
  { id: "bunny", x: -12, z: -12, r: 5 },
  { id: "chick", x: 56, z: -50, r: 5 },
  { id: "chick", x: 52, z: -58, r: 5 },
  { id: "duck", x: POND.x, z: POND.z, r: 4 },
  { id: "duck", x: POND.x + 1, z: POND.z - 1, r: 4 },
  { id: "frog", x: POND.x - 2, z: POND.z + 3, r: 3 },
  { id: "fox", x: -58, z: -58, r: 7 },
  { id: "hedgehog", x: 56, z: 30, r: 5 },
  { id: "bear", x: -58, z: 58, r: 7 },
  { id: "raccoon", x: 26, z: -56, r: 5 },
  { id: "dog", x: -28, z: 60, r: 6 }
];
const wander = (th, zone, speed, hopH) => (dt, t) => {
  const o = th.obj;
  th.dizzy = Math.max(0, th.dizzy - dt);
  if (th.dizzy > 0) { o.rotation.y += dt * 6; return; }
  if (th.pause > 0) { th.pause -= dt; o.position.y = 0; return; }
  if (!th.target) th.target = new THREE.Vector3(zone.x + rand(-zone.r, zone.r), 0, zone.z + rand(-zone.r, zone.r));
  const dx = th.target.x - o.position.x;
  const dz = th.target.z - o.position.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.3) { th.target = null; th.pause = rand(0.5, 3); return; }
  const step = Math.min(d, speed * dt);
  o.position.x += (dx / d) * step;
  o.position.z += (dz / d) * step;
  const yaw = Math.atan2(dx, dz);
  o.rotation.y += angDiff(yaw, o.rotation.y) * Math.min(1, dt * 6);
  o.position.y = hopH ? Math.abs(Math.sin(t * 9 + th.seed)) * hopH : 0;
  if (o.userData.tail) o.userData.tail.rotation.y = Math.sin(t * 12) * 0.5;
};
const animalReact = (th, a) => () => {
  Sfx.play(a.sound);
  if (Math.random() < 0.4) spin(th.obj, 1, 0.6); else jump(th.obj, 1.2, 0.5);
  eyesPop(th.obj);
  say(th.obj, pick(a.words), { height: 1.8 });
};
for (const z of ZONES) {
  const a = ANIMALS.find((x) => x.id === z.id);
  const o = buildAnimal(a, false);
  o.scale.setScalar(2.2);
  o.position.set(z.x + rand(-2, 2), 0, z.z + rand(-2, 2));
  const th = addThing(o, { kind: "animal", bumpable: true, radius: 0.6, sound: a.sound, pause: 0, seed: rand(0, 9) });
  const hopH = ["bunny", "frog", "chick"].includes(a.id) ? 0.35 : 0;
  th.update = wander(th, z, a.id === "bear" ? 1.2 : ["chick", "hedgehog", "duck"].includes(a.id) ? 1.2 : 2.2, hopH);
  th.react = animalReact(th, a);
}
for (let i = 0; i < 4; i++) {
  const cow = M.buildCow();
  const zone = { x: 54, z: -54, r: 6 };
  cow.position.set(zone.x + rand(-5, 5), 0, zone.z + rand(-5, 5));
  const th = addThing(cow, { kind: "animal", bumpable: true, radius: 1.1, sound: "moo", pause: rand(0, 4), seed: rand(0, 9) });
  const base = wander(th, zone, 0.8, 0);
  th.update = (dt, t) => {
    base(dt, t);
    cow.userData.head.rotation.x = th.pause > 0 ? 0.5 + Math.sin(t * 3) * 0.1 : 0;
    cow.userData.tail.rotation.z = Math.sin(t * 4 + th.seed) * 0.4;
  };
  th.react = () => {
    Sfx.play("moo");
    jump(cow, 1.5, 0.7);
    eyesPop(cow);
    say(cow, pick(["MOOO!", "Moo moo!", "🥛 Milk?", "Grass is yummy!"]), { height: 2.6 });
  };
}

// ---- Other cars ----
const CAR_COLORS = [0x3a86ff, 0xffbe0b, 0x2dc653, 0xff006e, 0x8338ec, 0x06d6a0, 0xfb5607, 0x8d99ae];
for (let i = 0; i < 8; i++) {
  const c = M.buildCar(CAR_COLORS[i]);
  const th = addThing(c, { kind: "car", bumpable: true, radius: 1.5, sound: "honk", v: 6, honkT: 0 });
  th.axis = i % 2 ? "x" : "z";
  th.line = ROADS[i % 3];
  th.dir = i % 4 < 2 ? 1 : -1;
  c.position[th.axis] = -55 + i * 14;
  c.position[th.axis === "z" ? "x" : "z"] = laneOf(th);
  th.react = () => {
    Sfx.play("honk");
    jump(c, 0.8, 0.4);
    eyesPop(c);
    say(c, pick(["Beep beep!", "Honk!", "Vroom!", "Toot toot!", "Race you!"]), { height: 2.4 });
  };
  th.onLand = () => { say(c, pick(["😵", "🤕", "💫"]), { big: true, height: 2.4 }); };
  th.update = (dt) => {
    th.honkT = Math.max(0, th.honkT - dt);
    th.dizzy = Math.max(0, th.dizzy - dt);
    if (th.dizzy > 0) { c.rotation.y += dt * 4; return; }
    const along = th.axis;
    const cross = along === "z" ? "x" : "z";
    const lane = laneOf(th);
    let target = 7;
    const ahead = (p) => (p[along] - c.position[along]) * th.dir;
    for (const other of things) {
      if (other === th || other.fly || !(other.bumpable || other.kind === "hero")) continue;
      const op = other.obj.position;
      const d = ahead(op);
      if (Math.abs(op[cross] - lane) < 1.7 && d > 0 && d < (other.kind === "car" ? 5.5 : 4.8)) {
        target = 0;
        if (other.kind !== "car" && th.honkT <= 0) {
          th.honkT = 4;
          Sfx.play("honk");
          say(c, other.kind === "hero" ? pick(["Beep! Hi red car!", "After you!", "Nice wheels!"]) : pick(["Beep!", "Excuse me!", "Honk honk!"]), { height: 2.4 });
        }
      }
    }
    th.v += Math.max(-12 * dt, Math.min(4 * dt, target - th.v));
    followRoad(th, dt, th.v);
    c.position.y = 0;
    c.rotation.x = 0;
    c.rotation.z = 0;
    c.userData.wheels.forEach((w) => { w.rotation.x += (th.v * dt) / 0.35; });
  };
}

// ---- Toys to knock over (they come back later) ----
const TOY_KINDS = Object.keys(M.OBSTACLES);
const toys = [];
const placeToy = (x, z, kind = pick(TOY_KINDS), dropped = false) => {
  const o = M.OBSTACLES[kind]();
  o.position.set(x, 0, z);
  o.rotation.y = rand(0, Math.PI * 2);
  const th = addThing(o, { kind: "toy", bumpable: true, radius: 0.7, home: dropped ? null : o.position.clone(), dropped });
  th.react = () => { Sfx.play("boing"); jump(o, 1.2, 0.5); };
  o.scale.setScalar(0.01);
  tween(0.4, (k) => o.scale.setScalar(Math.sin(k * Math.PI * 0.75) / Math.sin(Math.PI * 0.75)));
  toys.push(th);
  return th;
};
const toyLand = (th) => {
  if (th.kind !== "toy") return;
  const o = th.obj;
  th.bumpable = false;
  setTimeout(() => {
    tween(0.5, (k) => o.scale.setScalar(1 - k), () => {
      if (th.home) {
        o.position.copy(th.home);
        o.rotation.set(0, rand(0, 6), 0);
        tween(0.5, (k) => o.scale.copy(o.userData.baseScale).multiplyScalar(Math.max(0.01, k)), () => { th.bumpable = true; });
      } else {
        removeThing(th);
        const i = toys.indexOf(th);
        if (i >= 0) toys.splice(i, 1);
      }
    });
    Sfx.play("pop");
  }, th.home ? 6000 : 2500);
};
const baseLandHook = onLandHook;
onLandHook = (th) => { baseLandHook(th); toyLand(th); };
for (let i = 0; i < 6; i++) placeToy(LOT.x0 + 3 + i * 4.5, LOT.z0 + 3, "cone");
for (let i = 0; i < 5; i++) placeToy(LOT.x1 - 3, LOT.z0 + 8 + i * 4, pick(["crate", "blocks", "ball"]));
for (let i = 0; i < 8; i++) { const [x, z] = roadSpot(); placeToy(x, z, pick(["cone", "bin", "crate", "ball"])); }
for (let i = 0; i < 4; i++) placeToy(rand(FIELD.x0 + 3, FIELD.x1 - 6), rand(FIELD.z0 + 6, FIELD.z1 - 3), "hay");
placeToy(-40 - 3, -20, "snowman");
placeToy(30, 50, "pumpkin");

// ---- Driving ----
const input = { stickX: 0, stickY: 0, stick: false, keyGas: 0, keySteer: 0 };
const cleanCar = () => {
  if (!car.muddy) return;
  muddy(false);
  Sfx.play("sparkle");
  say(racer, pick(["Squeaky clean!", "So shiny!", "✨ Sparkle!"]), { height: 2.8 });
  car.happy = 2;
};
let washCool = 0;
const fwdTmp = new THREE.Vector3();

const bumpThing = (th, dir) => {
  const speed = Math.abs(car.v);
  launch(th, dir, speed * 0.9 + 3);
  car.shake = 0.4;
  car.surprise = 1;
  car.v *= 0.82;
  eyesPop(racer, 0.6);
  if (th.kind === "toy") {
    Sfx.play("crash");
    confetti(th.obj.position.clone().setY(1));
    if (Math.random() < 0.5) say(racer, pick(["Oops!", "Crash!", "Whoopsie!", "Strike!", "Bowling!"]), { height: 2.8 });
  } else {
    Sfx.play("boing");
    setTimeout(() => Sfx.play(th.sound || "wee"), 120);
    say(th.obj, pick(["Wheee!", "Woaaah!", "Boing!", "Not again!", "Yippee!", "To the moon!"]), { height: 2.2 });
    if (Math.random() < 0.6) say(racer, pick(["Sorry!", "Oopsie!", "Watch out!", "Beep beep!", "My bad!"]), { height: 2.8 });
  }
};

const hitSolid = (s, nx, nz) => {
  const speed = Math.abs(car.v);
  if (car.bumpCool <= 0 && speed > 2) {
    car.bumpCool = 0.6;
    Sfx.play(speed > 9 ? "crash" : "bonk");
    car.shake = Math.min(1, speed * 0.05);
    car.surprise = 1.2;
    eyesPop(racer);
    puff(new THREE.Vector3(car.x - nx * 1.5, 1, car.z - nz * 1.5), { color: 0xffffff, size: 0.6, vel: new THREE.Vector3(0, 1.5, 0), life: 0.7 });
    if (speed > 6) say(racer, pick(["Oof!", "Ouchie!", "Boing!", "Who put that there?", "💫"]), { height: 2.8 });
    if (s.th && s.th.onHit) s.th.onHit();
  }
  car.v *= -0.35;
};

const updateCar = (dt, t) => {
  let gas = input.keyGas;
  let steer = input.keySteer;
  if (input.stick && Math.hypot(input.stickX, input.stickY) > 0.15) {
    const mag = Math.min(1, Math.hypot(input.stickX, input.stickY));
    const camYaw = Math.atan2(camera.position.x - camTarget.x, camera.position.z - camTarget.z) + Math.PI;
    const want = camYaw - Math.atan2(input.stickX, input.stickY);
    const diff = angDiff(want, car.yaw);
    if (Math.abs(diff) > 2.4 && input.stickY < -0.5 && car.v < 6) {
      gas = -mag;
      steer = clamp(angDiff(want + Math.PI, car.yaw) * 2, -1, 1);
    } else {
      gas = mag;
      steer = clamp(-diff * 2, -1, 1);
    }
  }
  if (car.boost > 0) gas = 1;
  car.steer += (steer - car.steer) * Math.min(1, dt * 10);

  const max = car.boost > 0 ? TURBO_SPEED : MAX_SPEED;
  const wet = inPond(car.x, car.z) && !car.air;
  const top = wet ? max * 0.35 : max;
  if (!car.air) {
    if (gas > 0) car.v += (car.v < 0 ? 30 : car.boost > 0 ? 30 : 12) * gas * dt;
    else if (gas < 0) car.v += (car.v > 0 ? 30 : 10) * gas * dt;
    else car.v -= Math.sign(car.v) * Math.min(Math.abs(car.v), 8 * dt);
    if (car.v > top) car.v = Math.max(top, car.v - 20 * dt);
    car.v = Math.max(-8, car.v);
    const grip = clamp(Math.abs(car.v) / 4, 0, 1);
    car.yaw -= car.steer * 2.3 * grip * Math.sign(car.v) * dt * (car.boost > 0 ? 0.7 : 1);
  }
  car.boost = Math.max(0, car.boost - dt);
  car.turboCool = Math.max(0, car.turboCool - dt);
  car.bumpCool = Math.max(0, car.bumpCool - dt);
  car.shake = Math.max(0, car.shake - dt * 1.5);
  car.surprise = Math.max(0, car.surprise - dt);
  car.happy = Math.max(0, car.happy - dt);
  car.wet = Math.max(0, car.wet - dt);
  washCool = Math.max(0, washCool - dt);

  const fwd = forward();
  car.x += fwd.x * car.v * dt;
  car.z += fwd.z * car.v * dt;

  // Solid things: push out and bounce back.
  for (const s of solids) {
    const dx = car.x - s.x;
    const dz = car.z - s.z;
    const r = s.r + 1.2;
    const d2 = dx * dx + dz * dz;
    if (d2 < r * r && car.y < 3) {
      const d = Math.sqrt(d2) || 0.01;
      car.x = s.x + (dx / d) * r;
      car.z = s.z + (dz / d) * r;
      if ((fwd.x * dx + fwd.z * dz) * Math.sign(car.v) < 0) hitSolid(s, dx / d, dz / d);
    }
  }
  const lim = WORLD - 1.8;
  if (Math.abs(car.x) > lim || Math.abs(car.z) > lim) {
    car.x = clamp(car.x, -lim, lim);
    car.z = clamp(car.z, -lim, lim);
    if (car.bumpCool <= 0 && Math.abs(car.v) > 2) say(racer, pick(["The end of town!", "Boing!", "Turn around!"]), { height: 2.8 });
    hitSolid({}, 0, 0);
  }

  // Ramps and jumping.
  const prevGround = car.ground;
  car.ground = groundAt(car.x, car.z);
  if (!car.air && prevGround - car.ground > 0.3 && car.v > 3) {
    car.air = true;
    car.airT = 0;
    car.vy = Math.max(3, car.v * 0.45);
    car.flip = car.v > 14 && Math.random() < 0.7;
    car.roll = 0;
    Sfx.play("wee");
    say(racer, pick(["Wheeeee!", "I can fly!", "Yahooo!", "Up up up!"]), { height: 2.8 });
  }
  if (car.air) {
    car.airT += dt;
    car.vy -= 25 * dt;
    car.y += car.vy * dt;
    if (car.flip) car.roll = Math.min(Math.PI * 2, car.roll + dt * 7);
    if (car.y <= car.ground && car.vy < 0) {
      car.y = car.ground;
      car.air = false;
      car.roll = 0;
      car.flip = false;
      if (car.vy < -6) {
        Sfx.play("bonk");
        squash(ud.body, 0.35, 0.5);
        car.shake = 0.5;
        for (let i = 0; i < 6; i++) puff(new THREE.Vector3(car.x + rand(-1.5, 1.5), 0.3, car.z + rand(-1.5, 1.5)), { color: 0xd4c5a9, size: 0.6, vel: new THREE.Vector3(rand(-1, 1), 1, rand(-1, 1)), life: 0.8 });
      }
      if (car.airT > 0.9) {
        Sfx.play("tada");
        confetti(racer.position.clone().setY(2), 24);
        say(racer, pick(["Awesome!", "What a jump!", "Ta-daa!", "Perfect landing!"]), { height: 3 });
        car.happy = 2;
      }
      car.vy = 0;
    }
  } else car.y = car.ground;

  // Boost pads.
  for (const p of PADS) {
    const dx = car.x - p.x;
    const dz = car.z - p.z;
    const lx = dx * p.c - dz * p.s;
    const lz = dx * p.s + dz * p.c;
    if (Math.abs(lx) < 1.9 && Math.abs(lz) < 2.3 && !car.air && car.boost < 1.2) {
      car.boost = 1.6;
      car.happy = 1.6;
      Sfx.play("whoosh");
      Sfx.play("zap");
      if (Math.random() < 0.5) say(racer, pick(["Zoooom!", "Speed boost!", "⚡⚡⚡"]), { height: 2.8 });
    }
  }

  // Mud, water and the car wash.
  if (!car.air && inMud(car.x, car.z) && Math.abs(car.v) > 1) {
    if (!car.muddy) { Sfx.play("squelch"); say(racer, pick(["Yucky!", "Muddy!", "Squelch!", "Oh no, mud!"]), { height: 2.8 }); }
    muddy(true);
    if (Math.random() < 0.5) puff(new THREE.Vector3(car.x, 0.3, car.z).addScaledVector(fwd, -1.6), { color: 0x7f5539, size: 0.3, vel: new THREE.Vector3(rand(-2, 2), rand(3, 5), rand(-2, 2)), life: 0.8, grow: 0, gravity: 14 });
  }
  if (wet && Math.abs(car.v) > 1) {
    if (Math.random() < 0.4) puff(new THREE.Vector3(car.x, 0.3, car.z).addScaledVector(fwd, 1.5), { color: 0x48cae4, size: 0.25, vel: new THREE.Vector3(rand(-3, 3), rand(3, 6), rand(-3, 3)), life: 0.8, grow: 0, gravity: 14 });
    if (car.skidT <= 0) { car.skidT = 1.2; Sfx.play("splash"); if (Math.random() < 0.5) say(racer, pick(["Splish splash!", "I'm a boat!", "Glub glub!"]), { height: 2.8 }); }
    if (car.muddy && Math.random() < 0.01) cleanCar();
  }
  if (Math.abs(car.x - WASH.x) < 1.6 && Math.abs(car.z - WASH.z) < 4 && washCool <= 0) {
    washCool = 2;
    washSpin = 3;
    Sfx.play("splash");
    for (let i = 0; i < 20; i++) puff(new THREE.Vector3(car.x + rand(-1, 1), rand(1, 3), car.z + rand(-2, 2)), { color: 0xffffff, size: rand(0.2, 0.45), vel: new THREE.Vector3(rand(-1, 1), rand(0.5, 2), rand(-1, 1)), life: 1.8, grow: 0.5 });
    if (car.muddy) setTimeout(cleanCar, 400);
    else say(racer, pick(["Bubbles!", "Tickles!", "🫧🫧🫧"]), { height: 2.8 });
  }

  // Bump people, animals, cars and toys.
  if (Math.abs(car.v) > 2.5 && car.y < 2.2) {
    const dir = fwd.clone().multiplyScalar(Math.sign(car.v));
    const fx0 = car.x + dir.x * 1.4;
    const fz0 = car.z + dir.z * 1.4;
    for (const th of things) {
      if (!th.bumpable || th.fly) continue;
      const dx = th.obj.position.x - fx0;
      const dz = th.obj.position.z - fz0;
      if (dx * dx + dz * dz < (th.radius + 1.2) ** 2) bumpThing(th, dir);
    }
  }
  // Stars.
  for (const st of starList) {
    if (st.taken) continue;
    const p = st.obj.position;
    if ((p.x - car.x) ** 2 + (p.z - car.z) ** 2 < 4.5 && Math.abs(p.y - (car.y + 1)) < 2) collectStar(st);
  }

  // Skids and smoke.
  car.skidT = Math.max(0, car.skidT - dt);
  if (!car.air && Math.abs(car.steer) > 0.7 && Math.abs(car.v) > 10) {
    if (car.skidT <= 0) { car.skidT = 0.5; Sfx.play("skid"); }
    for (const s of [-1, 1]) {
      const back = new THREE.Vector3(car.x, 0.3, car.z).addScaledVector(fwd, -1.3);
      back.x += fwd.z * s * 0.95;
      back.z -= fwd.x * s * 0.95;
      if (Math.random() < 0.5) puff(back, { color: 0xdddddd, size: 0.35, vel: new THREE.Vector3(0, 0.6, 0), life: 0.9, grow: 2 });
    }
  }
  car.puffT -= dt;
  if (car.puffT <= 0) {
    car.puffT = car.boost > 0 ? 0.03 : 0.35;
    ud.exhaust.forEach((pipe) => {
      const p = pipe.getWorldPosition(new THREE.Vector3());
      if (car.boost > 0) puff(p, { color: pick([0xff9f1c, 0xffd60a, 0xe63946]), size: 0.35, vel: fwd.clone().multiplyScalar(-5).setY(0.5), life: 0.35, grow: 1 });
      else puff(p, { color: settings.night ? 0x777788 : 0xe9ecef, size: 0.15, vel: fwd.clone().multiplyScalar(-1).setY(0.8), life: 0.8, grow: 2 });
    });
  }
  if (car.wet > 0 && Math.random() < 0.3) puff(new THREE.Vector3(car.x + rand(-1, 1), 1.6, car.z + rand(-1, 1)), { color: 0x90e0ef, size: 0.12, vel: new THREE.Vector3(0, -1, 0), life: 0.5, grow: 0, gravity: 10 });

  placeCar(dt, t);
};

const placeCar = (dt, t) => {
  racer.position.set(car.x, car.y + 0.02, car.z);
  if (car.shake > 0) {
    racer.position.x += rand(-1, 1) * car.shake * 0.25;
    racer.position.z += rand(-1, 1) * car.shake * 0.25;
  }
  racer.rotation.y = car.yaw;
  let pitch = 0;
  if (!car.air && car.ground > 0.01) pitch = -0.31;
  else if (car.air) pitch = clamp(-car.vy * 0.04, -0.4, 0.4);
  ud.body.rotation.x += (pitch - ud.body.rotation.x) * Math.min(1, dt * 10);
  const lean = car.air ? 0 : car.steer * clamp(Math.abs(car.v) / MAX_SPEED, 0, 1) * 0.12;
  ud.body.rotation.z = car.flip ? car.roll : lean;
  ud.body.position.y = !car.air && Math.abs(car.v) < 0.5 ? Math.sin(t * 20) * 0.01 : 0;
  car.wheelTurn += (car.v * dt) / 0.46;
  ud.wheels.forEach((w) => { w.rotation.x = car.wheelTurn; });
  ud.steer.forEach((s) => { s.rotation.y = -car.steer * 0.45; });
  const surprised = car.surprise > 0;
  ud.smile.visible = !surprised;
  ud.oh.visible = surprised;
  ud.tongue.visible = !surprised && car.happy > 0;
  const look = clamp(-car.steer * 0.08, -0.08, 0.08);
  ud.pupils.forEach((p) => { p.position.x = look; });
  ud.spoiler.position.y = 1.42 + (car.boost > 0 ? Math.sin(t * 40) * 0.03 : 0);
  fwdTmp.set(Math.sin(car.yaw), 0, Math.cos(car.yaw));
  headlight.position.set(car.x, car.y + 1, car.z).addScaledVector(fwdTmp, 2.4);
  headlight.target.position.copy(headlight.position).addScaledVector(fwdTmp, 12).setY(0);
};

// ---- Camera ----
const cam = { yaw: 0, pitch: 0.38, dist: 13, townYaw: 0.6, townPitch: 0.9, townDist: 95, idle: 0, heading: 0 };
const camTarget = new THREE.Vector3();
const desired = new THREE.Vector3();
let camInit = true;
const updateCamera = (dt) => {
  cam.idle += dt;
  if (settings.cam === "town") {
    if (cam.idle > 4) cam.townYaw += dt * 0.05;
    camTarget.lerp(new THREE.Vector3(0, 0, 0), Math.min(1, dt * 2));
    desired.set(
      Math.sin(cam.townYaw) * Math.cos(cam.townPitch) * cam.townDist,
      Math.sin(cam.townPitch) * cam.townDist,
      Math.cos(cam.townYaw) * Math.cos(cam.townPitch) * cam.townDist
    );
  } else if (settings.cam === "top") {
    camTarget.lerp(new THREE.Vector3(car.x, 0, car.z), camInit ? 1 : Math.min(1, dt * 5));
    desired.set(car.x, 34, car.z + 14);
  } else {
    if (cam.idle > 2.5) cam.yaw *= 1 - Math.min(1, dt * 0.8);
    const want = car.yaw + Math.PI;
    cam.heading += angDiff(want, cam.heading) * (camInit ? 1 : Math.min(1, dt * 2.5));
    const heading = cam.heading + cam.yaw;
    const dist = cam.dist + (car.boost > 0 ? 3 : 0);
    camTarget.lerp(new THREE.Vector3(car.x, car.y + 1.5, car.z), camInit ? 1 : Math.min(1, dt * 6));
    desired.set(
      car.x + Math.sin(heading) * Math.cos(cam.pitch) * dist,
      Math.max(car.y * 0.6, 0) + Math.sin(cam.pitch) * dist + 1.5,
      car.z + Math.cos(heading) * Math.cos(cam.pitch) * dist
    );
  }
  if (settings.cam === "town") desired.add(camTarget);
  camera.position.lerp(desired, camInit ? 1 : Math.min(1, dt * 4));
  camInit = false;
  if (car.shake > 0 && settings.cam !== "town") camera.position.y += rand(-1, 1) * car.shake * 0.4;
  camera.lookAt(camTarget);
  const wantFov = (camera.aspect < 1 ? 70 : 55) + (car.boost > 0 && settings.cam === "follow" ? 12 : 0);
  if (Math.abs(camera.fov - wantFov) > 0.1) {
    camera.fov += (wantFov - camera.fov) * Math.min(1, dt * 4);
    camera.updateProjectionMatrix();
  }
};

// ---- Input: tap vs drag, pinch zoom ----
const pointers = new Map();
let downAt = null;
let pinchDist = 0;
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const findThing = (obj) => {
  while (obj) {
    if (obj.userData.thing) return obj.userData.thing;
    obj = obj.parent;
  }
  return null;
};
const tap = (x, y) => {
  Sfx.unlock();
  const rect = canvas.getBoundingClientRect();
  ndc.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(scene.children, true);
  for (const h of hits) {
    if (!h.object.visible || h.object === stars) continue;
    if (puffs.some((p) => p.mesh === h.object)) continue;
    const th = findThing(h.object);
    if (!th) {
      const { x: px, z: pz } = h.point;
      if (h.point.y > 0.2) continue;
      if (Math.abs(px) > WORLD - 2 || Math.abs(pz) > WORLD - 2) return;
      if (onRoad(px, pz, 4.4) || (px > LOT.x0 && px < LOT.x1 && pz > LOT.z0 && pz < LOT.z1)) {
        if (Math.hypot(px - car.x, pz - car.z) < 3) return;
        if (toys.filter((x) => x.dropped).length >= 10) {
          const old = toys.find((x) => x.dropped && !x.fly);
          if (old) { removeThing(old); toys.splice(toys.indexOf(old), 1); }
        }
        placeToy(px, pz, pick(TOY_KINDS), true);
        Sfx.play("pop");
        say(new THREE.Vector3(px, 0, pz), "✨", { big: true, height: 1.5, life: 1 });
      } else {
        const f = M.buildFlowers();
        f.position.set(px, 0, pz);
        f.scale.setScalar(0.01);
        scene.add(f);
        tween(0.4, (k) => f.scale.setScalar(k));
        Sfx.play("sparkle");
        setTimeout(() => tween(0.5, (k) => f.scale.setScalar(1 - k), () => scene.remove(f)), 8000);
      }
      return;
    }
    if (th.fly) return;
    if (th.react) th.react();
    else { Sfx.play("pop"); squash(th.obj); }
    return;
  }
};
canvas.addEventListener("pointerdown", (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) downAt = { x: e.clientX, y: e.clientY, moved: 0 };
  else downAt = null;
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
  }
});
canvas.addEventListener("pointermove", (e) => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  const dx = e.clientX - prev.x;
  const dy = e.clientY - prev.y;
  prev.x = e.clientX;
  prev.y = e.clientY;
  cam.idle = 0;
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinchDist) zoom(pinchDist / d);
    pinchDist = d;
    return;
  }
  if (downAt) downAt.moved += Math.abs(dx) + Math.abs(dy);
  if (downAt && downAt.moved < 8) return;
  if (settings.cam === "town") {
    cam.townYaw -= dx * 0.006;
    cam.townPitch = clamp(cam.townPitch + dy * 0.004, 0.2, 1.45);
  } else if (settings.cam === "follow") {
    cam.yaw -= dx * 0.008;
    cam.pitch = clamp(cam.pitch + dy * 0.005, 0.08, 1.4);
  }
});
const up = (e) => {
  if (downAt && downAt.moved < 8 && pointers.size === 1) tap(e.clientX, e.clientY);
  pointers.delete(e.pointerId);
  downAt = null;
  if (pointers.size < 2) pinchDist = 0;
};
canvas.addEventListener("pointerup", up);
canvas.addEventListener("pointercancel", (e) => { pointers.delete(e.pointerId); downAt = null; });
const zoom = (f) => {
  if (settings.cam === "town") cam.townDist = clamp(cam.townDist * f, 25, 150);
  else cam.dist = clamp(cam.dist * f, 6, 40);
};
canvas.addEventListener("wheel", (e) => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.1 : 0.9); cam.idle = 0; }, { passive: false });
canvas.addEventListener("contextmenu", (e) => e.preventDefault());

// ---- Joystick: push where you want to go ----
const pad = $("#stick");
const knob = $("#knob");
let stickId = null;
const moveStick = (e) => {
  const r = pad.getBoundingClientRect();
  const radius = r.width / 2;
  let dx = (e.clientX - (r.left + radius)) / radius;
  let dy = (e.clientY - (r.top + radius)) / radius;
  const m = Math.hypot(dx, dy);
  if (m > 1) { dx /= m; dy /= m; }
  input.stickX = dx;
  input.stickY = -dy;
  knob.style.transform = `translate(${dx * radius * 0.6}px, ${dy * radius * 0.6}px)`;
};
pad.addEventListener("pointerdown", (e) => {
  Sfx.unlock();
  stickId = e.pointerId;
  pad.setPointerCapture(e.pointerId);
  input.stick = true;
  pad.classList.add("active");
  moveStick(e);
});
pad.addEventListener("pointermove", (e) => { if (e.pointerId === stickId) moveStick(e); });
const releaseStick = (e) => {
  if (e.pointerId !== stickId) return;
  stickId = null;
  input.stick = false;
  input.stickX = input.stickY = 0;
  knob.style.transform = "";
  pad.classList.remove("active");
};
pad.addEventListener("pointerup", releaseStick);
pad.addEventListener("pointercancel", releaseStick);

// ---- Buttons ----
const press = (sel, fn) => $(sel).addEventListener("click", () => { Sfx.unlock(); fn(); });
press("#hornBtn", toot);
press("#hopBtn", hop);
press("#turboBtn", turbo);
const CAMS = ["follow", "top", "town"];
const CAM_ICONS = { follow: "🎥", top: "🚁", town: "🗺️" };
const syncCam = () => { $("#camBtn").textContent = CAM_ICONS[settings.cam] || "🎥"; camInit = true; };
if (!CAMS.includes(settings.cam)) settings.cam = "follow";
press("#camBtn", () => {
  settings.cam = CAMS[(CAMS.indexOf(settings.cam) + 1) % CAMS.length];
  persist();
  syncCam();
  Sfx.play("whoosh");
});
press("#nightBtn", () => { settings.night = !settings.night; persist(); applyNight(); Sfx.play(settings.night ? "hoot" : "cheep"); });
const syncSound = () => { $("#soundBtn").textContent = settings.sound ? "🔊" : "🔇"; };
$("#soundBtn").addEventListener("click", () => { settings.sound = !settings.sound; Sfx.enabled = settings.sound; persist(); syncSound(); Sfx.play("pop"); });
const keys = new Set();
const syncKeys = () => {
  input.keyGas = (keys.has("up") ? 1 : 0) - (keys.has("down") ? 1 : 0);
  input.keySteer = (keys.has("right") ? 1 : 0) - (keys.has("left") ? 1 : 0);
};
const KEYMAP = { ArrowUp: "up", w: "up", ArrowDown: "down", s: "down", ArrowLeft: "left", a: "left", ArrowRight: "right", d: "right" };
window.addEventListener("keydown", (e) => {
  Sfx.unlock();
  const k = KEYMAP[e.key];
  if (k) { e.preventDefault(); keys.add(k); syncKeys(); return; }
  if (e.repeat) return;
  if (e.key === " ") { e.preventDefault(); toot(); }
  else if (e.key === "j" || e.key === "Shift") hop();
  else if (e.key === "t" || e.key === "x") turbo();
  else if (e.key === "c") $("#camBtn").click();
  else if (e.key === "n") $("#nightBtn").click();
});
window.addEventListener("keyup", (e) => {
  const k = KEYMAP[e.key];
  if (k) { keys.delete(k); syncKeys(); }
});
window.addEventListener("blur", () => { keys.clear(); syncKeys(); });

let started = false;
const startOverlay = $("#start");
$("#bestNote").textContent = settings.best ? `Best: ⭐ ${settings.best}` : "";
press("#goBtn", () => {
  startOverlay.hidden = true;
  started = true;
  Sfx.play("vroom");
  setTimeout(toot, 500);
});

// ---- Fullscreen ----
const fsBtn = $("#fsBtn");
const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement;
fsBtn.hidden = !(document.fullscreenEnabled || document.webkitFullscreenEnabled);
fsBtn.onclick = () => {
  const root = document.documentElement;
  if (fsElement()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
  else {
    const r = (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
    if (r && r.catch) r.catch(() => {});
  }
};

// ---- Main loop ----
const resize = () => {
  document.documentElement.style.setProperty("--app-height", window.innerHeight + "px");
  const rect = canvas.getBoundingClientRect();
  renderer.setSize(rect.width, rect.height, false);
  camera.aspect = rect.width / Math.max(1, rect.height);
  camera.fov = camera.aspect < 1 ? 70 : 55;
  camera.updateProjectionMatrix();
};
window.addEventListener("resize", resize);

const turboBtn = $("#turboBtn");
const clock = new THREE.Clock();
let elapsed = 0;
const frame = () => {
  const dt = Math.min(0.05, clock.getDelta());
  elapsed += dt;
  updateCar(dt, elapsed);
  turboBtn.classList.toggle("cool", car.turboCool > 0);
  Sfx.engine(Math.abs(car.v), started && !document.hidden);
  for (const th of [...things]) {
    if (th.fly) updateFly(th, dt);
    else if (th.update) th.update(dt, elapsed);
  }
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i];
    tw.t += dt;
    const k = Math.min(1, tw.t / tw.dur);
    tw.fn(k);
    if (k >= 1) { tweens.splice(i, 1); if (tw.done) tw.done(); }
  }
  for (const c of clouds) {
    c.position.x += c.userData.speed * dt;
    if (c.position.x > 100) c.position.x = -100;
  }
  updatePuffs(dt);
  updateCamera(dt);
  updateBubbles(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
};

applyNight();
syncCam();
syncSound();
updateStarHud();
resize();
requestAnimationFrame(frame);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { clock.getDelta(); Sfx.engine(0, false); }
});

// ---- Service worker updates (same flow as the sibling apps) ----
if ("serviceWorker" in navigator) {
  const banner = $("#updateBanner");
  let waitingWorker = null;
  const showUpdate = (worker) => { waitingWorker = worker; banner.hidden = false; };
  const watch = (reg) => {
    if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg.waiting);
    reg.addEventListener("updatefound", () => {
      const worker = reg.installing;
      if (!worker) return;
      worker.addEventListener("statechange", () => {
        if (worker.state === "installed" && navigator.serviceWorker.controller) showUpdate(worker);
      });
    });
  };
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  });
  $("#updateBtn").onclick = () => { if (waitingWorker) waitingWorker.postMessage("skipWaiting"); else window.location.reload(); };
  $("#updateLater").onclick = () => { banner.hidden = true; };
  navigator.serviceWorker.register("sw.js").then((reg) => {
    watch(reg);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") reg.update().catch(() => {});
    });
  }).catch(() => {});
}
