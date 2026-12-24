// The 3D models of the bars and handles (OUR DESIGN, 2026-12-24). Runs in a headless browser, see scripts/render-bar-art.mjs.
// Every shape is built here from tubes and turned profiles: our own artwork, no photos, no downloaded models, no logos.
import * as THREE from 'three';

const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);

/* ---------- surfaces ---------- */
function knurlTexture(repeatU, repeatV) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64);
  g.strokeStyle = '#333'; g.lineWidth = 7;
  for (let i = -64; i <= 128; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.stroke(); g.beginPath(); g.moveTo(i, 64); g.lineTo(i + 64, 0); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeatU, repeatV); t.anisotropy = 8;
  return t;
}
const mat = (color, metalness, roughness, extra = {}) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
const chrome = mat(0xe6e8ec, 1, 0.2);
const steel = mat(0x9aa0a8, 1, 0.34);
const dark = mat(0x4a4d55, 1, 0.38);
const rubber = mat(0x26262a, 0.1, 0.55);
const vinyl = mat(0x2b2a2e, 0.15, 0.42);
const gold = mat(0xe0b25a, 1, 0.3);
const braid = mat(0x8a8b92, 0.25, 0.62);
const strap = mat(0x3b3940, 0.1, 0.7);

/* ---------- building blocks ---------- */
let root;
const add = (geometry, material) => { const m = new THREE.Mesh(geometry, material); root.add(m); return m; };
const UP = V(0, 1, 0);
const orient = (mesh, dir) => mesh.quaternion.setFromUnitVectors(UP, dir.clone().normalize());

/** A turned cylinder from a to b with rounded-off edges. */
function cyl(a, b, r, material = chrome, bevel = Math.min(0.045, r * 0.3)) {
  const h = a.distanceTo(b);
  const pts = [[0, 0], [r - bevel, 0], [r - bevel * 0.3, bevel * 0.3], [r, bevel], [r, h - bevel], [r - bevel * 0.3, h - bevel * 0.3], [r - bevel, h], [0, h]].map(([x, y]) => new THREE.Vector2(x, y));
  const m = add(new THREE.LatheGeometry(pts, 64), material);
  m.position.copy(a); orient(m, b.clone().sub(a));
  return m;
}
/** A bent rod through the points; `f` is how far before each corner the bend starts. */
function path(points, f = 0.25, closed = false) {
  const cp = new THREE.CurvePath();
  const n = points.length;
  const cut = (from, to) => from.clone().add(to.clone().sub(from).setLength(Math.min(f, from.distanceTo(to) * 0.48)));
  let cur = closed ? cut(points[0], points[1]) : points[0].clone();
  const corners = closed ? [...Array(n).keys()].map((i) => (i + 1) % n) : [...Array(Math.max(0, n - 2)).keys()].map((i) => i + 1);
  for (const i of corners) {
    const prev = points[(i - 1 + n) % n], here = points[i], next = points[(i + 1) % n];
    const a = cut(here, prev), b = cut(here, next);
    if (cur.distanceTo(a) > 1e-4) cp.add(new THREE.LineCurve3(cur, a));
    cp.add(new THREE.QuadraticBezierCurve3(a, here.clone(), b));
    cur = b;
  }
  if (!closed) cp.add(new THREE.LineCurve3(cur, points[n - 1].clone()));
  return cp;
}
function tube(curve, r, material = chrome, caps = true, seg = 480) {
  add(new THREE.TubeGeometry(curve, seg, r, 48, false), material);
  if (caps) for (const t of [0, 1]) { const s = add(new THREE.SphereGeometry(r, 32, 24), material); s.position.copy(curve.getPointAt(t)); }
}
const rod = (pts, r, material, f, caps) => tube(path(pts, f), r, material, caps);
function ring(pos, axis, R, r, material = chrome) {
  const m = add(new THREE.TorusGeometry(R, r, 24, 80), material);
  m.position.copy(pos); m.quaternion.setFromUnitVectors(V(0, 0, 1), axis.clone().normalize());
  return m;
}
/** Knurled (cross-hatched) part of a bar, between a and b. */
function knurl(a, b, r, base = 0x8d929a) {
  const len = a.distanceTo(b);
  const t = knurlTexture(Math.max(8, Math.round(r * 90)), Math.max(2, Math.round(len * 14)));
  cyl(a, b, r + 0.006, mat(base, 1, 0.46, { map: t, bumpMap: t, bumpScale: 2.2 }), 0.012);
}
/** A soft rubber handle with a ridged surface and two end rings. */
function grip(a, b, r) {
  const d = b.clone().sub(a).normalize();
  cyl(a, b, r, rubber, r * 0.25);
  const len = a.distanceTo(b), n = Math.max(3, Math.floor(len / 0.11));
  for (let i = 1; i < n; i++) ring(a.clone().addScaledVector(d, (len * i) / n), d, r, 0.012, vinyl);
  for (const p of [a, b]) cyl(p.clone().addScaledVector(d, -0.05), p.clone().addScaledVector(d, 0.05), r * 1.14, steel);
}
/** The loading end of a free bar: the collar, the sleeve and its end cap. `at` = where it starts, `dir` = outwards. */
function sleeve(at, dir, len = 1.35, r = 0.25) {
  const d = dir.clone().normalize();
  const p = (s) => at.clone().addScaledVector(d, s);
  cyl(p(-0.04), p(0.2), r * 1.6, dark, 0.06);
  cyl(p(0.2), p(0.27), r * 1.35, chrome);
  cyl(p(0.27), p(0.27 + len), r, chrome, 0.05);
  for (let i = 1; i <= 3; i++) ring(p(0.27 + (len * i) / 4.4), d, r, 0.011, dark);
  cyl(p(0.27 + len), p(0.36 + len), r * 0.86, dark, 0.03);
  cyl(p(0.36 + len), p(0.39 + len), r * 0.4, gold, 0.01);
}
/** The top of a cable attachment: the turning hub and the eye the cable clips to. `y` = where the bar is. */
function swivel(y, x = 0) {
  cyl(V(x, y - 0.02), V(x, y + 0.16), 0.17, dark);
  cyl(V(x, y + 0.16), V(x, y + 0.36), 0.12, chrome);
  cyl(V(x, y + 0.36), V(x, y + 0.43), 0.15, gold, 0.02);
  ring(V(x, y + 0.66), V(0, 0, 1), 0.2, 0.062, chrome);
}
/** A twisted rope along a curve: three strands. */
function rope(curve, r) {
  const n = 420, turns = curve.getLength() * 1.7;
  const fr = curve.computeFrenetFrames(n, false);
  for (let s = 0; s < 3; s++) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * turns * Math.PI * 2 + (s * Math.PI * 2) / 3;
      pts.push(curve.getPointAt(i / n).addScaledVector(fr.normals[i], Math.cos(a) * r * 0.5).addScaledVector(fr.binormals[i], Math.sin(a) * r * 0.5));
    }
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, r * 0.6, 20, false), braid);
  }
}
const mirror = (fn) => { fn(1); fn(-1); };

/* ---------- the 17 models ---------- */
const BAR = 0.15; // shaft radius
const MODELS = {
  'fw-olympic'() {
    cyl(V(-2.45, 0), V(2.45, 0), BAR);
    mirror((s) => { knurl(V(s * 0.85, 0), V(s * 1.95, 0), BAR); sleeve(V(s * 2.45, 0), V(s, 0)); });
    knurl(V(-0.3, 0), V(0.3, 0), BAR);
  },
  'fw-ez'() {
    const pts = [V(-2.3, 0), V(-1.55, 0), V(-1.05, -0.36), V(-0.5, 0.3), V(0, -0.02), V(0.5, 0.3), V(1.05, -0.36), V(1.55, 0), V(2.3, 0)];
    rod(pts, BAR, chrome, 0.2, false);
    mirror((s) => { knurl(V(s * 0.93, -0.215), V(s * 0.62, 0.156), BAR); sleeve(V(s * 2.3, 0), V(s, 0), 1.0); });
  },
  'fw-hex'() {
    const x = 1.75, m = 0.85, z = 1.2;
    tube(path([V(x, 0, 0), V(m, 0, z), V(-m, 0, z), V(-x, 0, 0), V(-m, 0, -z), V(m, 0, -z)], 0.28, true), 0.14, dark, false);
    mirror((s) => {
      sleeve(V(s * (x - 0.04), 0, 0), V(s, 0), 1.05);
      for (const e of [-1, 1]) cyl(V(s * 1.0, 0, e * 1.0), V(s * 1.0, 0.45, e * 0.78), 0.1, dark);
      rod([V(s * 1.0, 0.45, -0.82), V(s * 1.0, 0.45, 0.82)], 0.1, chrome);
      knurl(V(s * 1.0, 0.45, -0.5), V(s * 1.0, 0.45, 0.5), 0.11);
    });
  },
  'fw-swiss'() {
    tube(path([V(2.2, 0, 0.62), V(-2.2, 0, 0.62), V(-2.2, 0, -0.62), V(2.2, 0, -0.62)], 0.26, true), 0.13, dark, false);
    for (const x of [-1.45, -0.55, 0.55, 1.45]) {
      const k = x * 0.09;
      rod([V(x - k, 0, -0.62), V(x + k, 0, 0.62)], 0.095, chrome, 0.1, false);
      knurl(V(x - k * 0.55, 0, -0.34), V(x + k * 0.55, 0, 0.34), 0.1);
    }
    mirror((s) => sleeve(V(s * 2.2, 0, 0), V(s, 0), 1.1));
  },
  'fw-safety'() {
    rod([V(-2.55, -0.42), V(-1.55, -0.42), V(-0.95, 0), V(0.95, 0), V(1.55, -0.42), V(2.55, -0.42)], BAR, chrome, 0.28, false);
    tube(path([V(-0.86, 0.02), V(0.86, 0.02)]), 0.37, vinyl);
    for (const x of [-0.86, 0.86]) ring(V(x, 0.02), V(1, 0), 0.362, 0.016, gold);
    mirror((s) => {
      sleeve(V(s * 2.55, -0.42), V(s, 0), 1.05);
      rod([V(s * 0.52, 0, 0), V(s * 0.52, 0.05, 0.6), V(s * 0.52, -0.48, 1.18), V(s * 0.52, -0.78, 1.5)], 0.11, dark, 0.3, false);
      grip(V(s * 0.52, -0.6, 1.31), V(s * 0.52, -0.98, 1.72), 0.15);
    });
  },
  'fw-cambered'() {
    rod([V(-2.55, -1.0), V(-1.7, -1.0), V(-1.7, 0.2), V(1.7, 0.2), V(1.7, -1.0), V(2.55, -1.0)], BAR, chrome, 0.34, false);
    mirror((s) => { knurl(V(s * 0.5, 0.2), V(s * 1.25, 0.2), BAR); sleeve(V(s * 2.55, -1.0), V(s, 0), 1.05); });
  },
  'fw-duffalo'() {
    const pts = [];
    for (let i = -20; i <= 20; i++) { const x = (i / 20) * 2.5; pts.push(V(x, 0.82 * (0.5 + 0.5 * Math.cos((Math.PI * x) / 2.5)))); }
    const c = new THREE.CatmullRomCurve3(pts);
    tube(c, BAR, chrome, false);
    for (const [a, b] of [[0.14, 0.32], [0.68, 0.86]]) {
      const part = new THREE.CatmullRomCurve3([...Array(24)].map((_, i) => c.getPointAt(a + ((b - a) * i) / 23)));
      const t = knurlTexture(16, 14);
      tube(part, BAR + 0.008, mat(0x8d929a, 1, 0.46, { map: t, bumpMap: t, bumpScale: 2.2 }), false, 160);
    }
    mirror((s) => sleeve(V(s * 2.5, 0), V(s, 0), 1.1));
  },

  'cb-rope'() {
    swivel(0.55);
    cyl(V(0, 0.12), V(0, 0.6), 0.27, dark, 0.07);
    mirror((s) => {
      const c = new THREE.CatmullRomCurve3([V(s * 0.1, 0.25), V(s * 0.34, -0.2), V(s * 0.72, -0.85), V(s * 0.95, -1.6), V(s * 1.04, -2.05)]);
      rope(c, 0.19);
      const end = c.getPointAt(1), d = c.getTangentAt(1);
      const p = (k) => end.clone().addScaledVector(d, k);
      cyl(p(-0.08), p(0.14), 0.235, steel);
      cyl(p(0.14), p(0.5), 0.35, rubber, 0.16);
      ring(p(0.14), d, 0.225, 0.028, gold);
    });
  },
  'cb-straight'() {
    swivel(0.3);
    cyl(V(-1.6, 0), V(1.6, 0), BAR);
    cyl(V(-0.22, 0), V(0.22, 0), 0.24, dark);
    ring(V(0, 0), V(1, 0), 0.245, 0.016, gold);
    mirror((s) => { knurl(V(s * 0.42, 0), V(s * 1.38, 0), BAR); cyl(V(s * 1.55, 0), V(s * 1.72, 0), 0.23, dark); });
  },
  'cb-ez'() {
    swivel(0.42);
    rod([V(-1.75, 0), V(-1.25, -0.26), V(-0.62, 0.2), V(0, 0.2), V(0.62, 0.2), V(1.25, -0.26), V(1.75, 0)], BAR, chrome, 0.2, false);
    cyl(V(-0.22, 0.2), V(0.22, 0.2), 0.24, dark);
    ring(V(0, 0.2), V(1, 0), 0.245, 0.016, gold);
    mirror((s) => { knurl(V(s * 1.16, -0.194), V(s * 0.71, 0.134), BAR); cyl(V(s * 1.69, -0.03), V(s * 1.87, 0.063), 0.23, dark); });
  },
  'cb-v'() {
    swivel(0.62);
    mirror((s) => {
      rod([V(s * 0.04, 0.66), V(s * 1.05, -0.12), V(s * 1.0, -0.45), V(s * 0.45, -1.42), V(s * 0.04, -1.25)], 0.11, chrome, 0.2);
      grip(V(s * 0.95, -0.54), V(s * 0.52, -1.29), 0.19);
    });
    cyl(V(0, -1.32), V(0, -1.16), 0.17, dark);
  },
  'cb-vtri'() {
    swivel(0.45);
    rod([V(-1.62, -1.3), V(-1.42, -0.86), V(-0.34, 0.18), V(0.34, 0.18), V(1.42, -0.86), V(1.62, -1.3)], BAR, chrome, 0.26, false);
    cyl(V(-0.24, 0.2), V(0.24, 0.2), 0.23, dark);
    mirror((s) => { knurl(V(s * 0.62, -0.09), V(s * 1.25, -0.697), BAR); cyl(V(s * 1.59, -1.234), V(s * 1.66, -1.39), 0.22, dark); });
  },
  'cb-single'() {
    swivel(0.75);
    cyl(V(0, 0.48), V(0, 0.82), 0.22, dark);
    mirror((s) => rod([V(s * 0.1, 0.55), V(s * 1.05, -0.52), V(s * 1.05, -0.95), V(s * 0.82, -0.98)], 0.1, chrome, 0.24, false));
    grip(V(-0.82, -0.98), V(0.82, -0.98), 0.23);
  },
  'cb-wide'() {
    swivel(0.3);
    rod([V(-3.45, -0.85), V(-2.45, 0), V(2.45, 0), V(3.45, -0.85)], 0.14, chrome, 0.4, false);
    cyl(V(-0.24, 0), V(0.24, 0), 0.23, dark);
    ring(V(0, 0), V(1, 0), 0.235, 0.016, gold);
    mirror((s) => { grip(V(s * 2.78, -0.28), V(s * 3.36, -0.773), 0.18); knurl(V(s * 1.0, 0), V(s * 2.0, 0), 0.14); });
  },
  'cb-neutral'() {
    swivel(0.3);
    cyl(V(-2.45, 0), V(2.45, 0), 0.14);
    cyl(V(-0.24, 0), V(0.24, 0), 0.23, dark);
    ring(V(0, 0), V(1, 0), 0.235, 0.016, gold);
    mirror((s) => {
      rod([V(s * 1.55, 0, 0), V(s * 1.55, -0.12, 1.1), V(s * 2.42, -0.12, 1.1), V(s * 2.42, 0, 0)], 0.11, chrome, 0.16, false);
      grip(V(s * 1.55, -0.026, 0.24), V(s * 1.55, -0.1, 0.92), 0.17);
      grip(V(s * 2.42, -0.026, 0.24), V(s * 2.42, -0.1, 0.92), 0.17);
    });
  },
  'cb-multi'() {
    swivel(0.5);
    tube(path([V(1.55, 0.32), V(-1.55, 0.32), V(-1.55, -1.05), V(1.55, -1.05)], 0.4, true), 0.115, dark, false);
    mirror((s) => {
      rod([V(s * 0.52, 0.32), V(s * 0.52, -1.05)], 0.095, chrome, 0.1, false);
      grip(V(s * 0.52, -0.02), V(s * 0.52, -0.72), 0.16);
      grip(V(s * 1.55, -0.02), V(s * 1.55, -0.72), 0.18);
    });
  },
  'cb-ankle'() {
    const band = (r, h, t, material, start = 0, len = Math.PI * 2) => {
      const pts = [];
      const c = Math.min(t, h) * 0.45;
      for (const [x, y] of [[r, -h / 2 + c], [r + t * 0.25, -h / 2], [r + t * 0.75, -h / 2], [r + t, -h / 2 + c], [r + t, h / 2 - c], [r + t * 0.75, h / 2], [r + t * 0.25, h / 2], [r, h / 2 - c], [r, -h / 2 + c]]) pts.push(new THREE.Vector2(x, y));
      const m = add(new THREE.LatheGeometry(pts, 128, start, len), material);
      m.material = material; m.material.side = THREE.DoubleSide;
      return m;
    };
    band(1.05, 0.92, 0.2, vinyl);
    band(1.24, 0.4, 0.07, strap, -0.95, 1.9);              // the closing strap over the front
    for (const y of [-0.34, 0.34]) ring(V(0, y), V(0, 1), 1.255, 0.016, gold);
    for (const y of [-0.13, 0.13]) add(new THREE.TorusGeometry(1.315, 0.012, 8, 96, 1.8), gold).rotation.set(Math.PI / 2, 0, Math.PI / 2 - 0.9), root.children.at(-1).position.set(0, y, 0);
    // the D-ring the cable clips to: two short leather tabs, the D and a small link
    for (const x of [-0.34, 0.34]) cyl(V(x, -0.12, 1.3), V(x, -0.68, 1.38), 0.11, strap, 0.04);
    rod([V(-0.34, -0.66, 1.38), V(-0.42, -0.92, 1.4), V(-0.2, -1.14, 1.42), V(0.2, -1.14, 1.42), V(0.42, -0.92, 1.4), V(0.34, -0.66, 1.38)], 0.07, chrome, 0.2);
    cyl(V(-0.4, -0.68, 1.38), V(0.4, -0.68, 1.38), 0.07, chrome);
    ring(V(0, -1.33, 1.44), V(1, 0, 0.35), 0.21, 0.06, chrome);
  },
};

/* ---------- how each one is shown ---------- */
// elev = how far above we look, turn = how the bar is turned away, lean = the slope of its long axis in the picture (degrees)
const FREE_VIEW = { elev: 20, turn: -26, lean: 18 };
const CABLE_VIEW = { elev: 13, turn: -27, lean: 0 };
const VIEWS = {
  'fw-hex': { elev: 40, turn: -28, lean: 14 },
  'fw-swiss': { elev: 46, turn: -22, lean: 18 },
  'fw-safety': { elev: 30, turn: -34, lean: 16 },
  'fw-cambered': { elev: 18, turn: -30, lean: 13 },
  'fw-duffalo': { elev: 14, turn: -24, lean: 17 },
  'cb-neutral': { elev: 34, turn: -22, lean: 0 },
  'cb-wide': { elev: 14, turn: -20, lean: 3 },
  'cb-straight': { elev: 14, turn: -30, lean: 4 },
  'cb-ez': { elev: 14, turn: -26, lean: 4 },
  'cb-ankle': { elev: 27, turn: -24, lean: 0 },
};
export const IDS = Object.keys(MODELS);

/* ---------- studio ---------- */
function studio(renderer) {
  const s = new THREE.Scene();
  s.background = new THREE.Color(0x1d1a18);
  const panel = (color, strength, w, h, pos) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength), side: THREE.DoubleSide }));
    m.position.copy(pos); m.lookAt(0, 0, 0); s.add(m);
  };
  panel(0xffffff, 3.4, 14, 5, V(0, 9, 5));        // big soft box above
  panel(0xdfe8ff, 2.2, 2.5, 12, V(-10, 1, 3));    // cool strip on the left
  panel(0xffd08a, 2.6, 3, 12, V(10, 0, -2));      // warm strip on the right (the app's gold)
  panel(0xffffff, 1.0, 16, 2.2, V(0, -1.5, 10));  // low fill in front
  panel(0x8a7a6a, 0.7, 20, 20, V(0, -10, 0));     // floor bounce
  const pm = new THREE.PMREMGenerator(renderer);
  return pm.fromScene(s, 0.03).texture;
}

const W = 1440, H = 960;
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(W, H); renderer.setPixelRatio(1);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
document.body.appendChild(renderer.domElement);
const env = studio(renderer);

window.render = (id) => {
  const scene = new THREE.Scene();
  scene.environment = env;
  const key = new THREE.DirectionalLight(0xfff1dd, 1.5); key.position.set(-3, 6, 7); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffc877, 2.2); rim.position.set(5, 3, -6); scene.add(rim);
  root = new THREE.Group();
  MODELS[id]();
  const v = VIEWS[id] ?? (id.startsWith('cb-') ? CABLE_VIEW : FREE_VIEW);
  const rad = THREE.MathUtils.degToRad;
  root.rotation.y = rad(v.turn);
  const holder = new THREE.Group(); holder.add(root);
  const dir = V(0, Math.sin(rad(v.elev)), Math.cos(rad(v.elev)));
  // roll around the line of sight until the bar's long axis has the wanted slope on screen
  holder.quaternion.setFromAxisAngle(dir, rad(v.lean) - Math.atan2(Math.sin(rad(v.turn)) * Math.sin(rad(v.elev)), Math.cos(rad(v.turn))));
  scene.add(holder);
  scene.updateMatrixWorld(true);

  // fit: look from `elev` degrees above with a long lens, then move until the model fills the frame
  const box = new THREE.Box3().setFromObject(holder, true);
  const centre = box.getCenter(V(0, 0));
  const cam = new THREE.PerspectiveCamera(16, W / H, 0.1, 500);
  const points = [];
  holder.traverse((o) => {
    const p = o.geometry?.attributes.position;
    if (p) for (let i = 0; i < p.count; i += 3) points.push(V(0, 0).fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld));
  });
  let dist = 40; const aim = centre.clone();
  for (let pass = 0; pass < 6; pass++) {
    cam.position.copy(aim).addScaledVector(dir, dist); cam.lookAt(aim); cam.updateMatrixWorld(true);
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (const q of points) { const n = q.clone().project(cam); x0 = Math.min(x0, n.x); x1 = Math.max(x1, n.x); y0 = Math.min(y0, n.y); y1 = Math.max(y1, n.y); }
    const half = Math.tan(rad(cam.fov / 2)) * dist;
    const right = V(1, 0).applyQuaternion(cam.quaternion), up = V(0, 1).applyQuaternion(cam.quaternion);
    aim.addScaledVector(right, ((x0 + x1) / 2) * half * cam.aspect).addScaledVector(up, ((y0 + y1) / 2) * half);
    dist *= Math.max((x1 - x0) / 2, (y1 - y0) / 2) / 0.9;
  }
  renderer.render(scene, cam);
  return renderer.domElement.toDataURL('image/png');
};
window.IDS = IDS;
window.ready = true;
