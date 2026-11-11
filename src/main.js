import './style.css';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Cube, scramble, notation } from './cube.js';

gsap.registerPlugin(ScrollTrigger);

/* ---------- Scene ---------- */
const canvas = document.querySelector('#scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
camera.position.set(0, 0, 12);

const key = new THREE.DirectionalLight(0xffffff, 1.4);
key.position.set(4, 6, 8);
const rim = new THREE.DirectionalLight(0xff5a1f, 2.4);
rim.position.set(-6, -3, -5);
scene.add(key, rim);

// root: scroll position/scale · tilt: cursor tilt + drag orbit · cube.group: layers
const root = new THREE.Group();
const tilt = new THREE.Group();
const cube = new Cube();
scene.add(root);
root.add(tilt);
tilt.add(cube.group);

// Invisible sphere around the cube: dragging here spins the whole cube.
const halo = new THREE.Mesh(new THREE.SphereGeometry(2.6, 16, 12), new THREE.MeshBasicMaterial());
halo.visible = false;
root.add(halo);

const isNarrow = () => window.innerWidth < 820;
const finePointer = window.matchMedia('(pointer: fine)').matches;

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

/* ---------- HUD + auto-solve loop ---------- */
const hudStatus = document.querySelector('#hud-status');
const hudTime = document.querySelector('#hud-time');
const hudMoves = document.querySelector('#hud-moves');
const hud = document.querySelector('.hud');
const recent = [];

const auto = { phase: 'idle', lastUser: -1e9, nextAt: 1.6, solveStart: 0, solveCount: 0 };
const clock = new THREE.Clock();

function setStatus(text, phase) {
  hudStatus.textContent = text;
  hud.dataset.phase = phase;
}

cube.onMove = (m) => {
  recent.push(notation(m));
  if (recent.length > 9) recent.shift();
  hudMoves.textContent = recent.join(' ');
};

cube.onIdle = () => {
  const t = clock.getElapsedTime();
  if (auto.phase === 'solving') {
    auto.phase = 'idle';
    hudTime.textContent = (t - auto.solveStart).toFixed(2);
    setStatus(`Solved · ${auto.solveCount} moves`, 'solved');
    auto.nextAt = t + 2.8;
  } else if (auto.phase === 'scrambling') {
    auto.phase = 'idle';
    setStatus('Scrambled · inspecting', 'scrambled');
    auto.nextAt = t + 0.9;
  }
};

function autoTick(t) {
  if (auto.phase === 'solving') hudTime.textContent = (t - auto.solveStart).toFixed(2);
  if (cube.busy || t < auto.nextAt || t - auto.lastUser < 3.5) return;

  if (cube.history.length) {
    const moves = cube.solveMoves({ auto: true, duration: 0.17 });
    auto.phase = 'solving';
    auto.solveStart = t;
    auto.solveCount = moves.length;
    setStatus('Solving', 'solving');
    moves.forEach((m) => cube.enqueue(m));
  } else {
    auto.phase = 'scrambling';
    hudTime.textContent = '0.00';
    setStatus('Scrambling', 'scrambling');
    scramble(20, { auto: true, duration: 0.11, ease: 'power1.inOut' }).forEach((m) => cube.enqueue(m));
  }
}

function userMove(m) {
  auto.lastUser = clock.getElapsedTime();
  auto.phase = 'user';
  cube.clearQueue((q) => q.auto);
  setStatus('Your turn · auto-solve in 3s', 'user');
  cube.enqueue({ ...m, duration: 0.2 });
}

/* ---------- Pointer: hover tilt, click / drag to turn, drag around to spin ---------- */
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const pointer = { x: 0, y: 0 };
const user = { rx: 0, ry: 0, vx: 0, vy: 0 };
const q = new THREE.Quaternion();
const gq = new THREE.Quaternion();
let drag = null;

function pick(x, y) {
  ndc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hit = raycaster.intersectObjects(cube.stickers, false)[0];
  if (hit) return { type: 'sticker', hit };
  if (!isNarrow() && raycaster.intersectObject(halo, false).length) return { type: 'orbit' };
  return null;
}

function axisOf(v) {
  const a = [Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)];
  return a.indexOf(Math.max(...a));
}

// Outward normal of a sticker, in the cube's own coordinates, snapped to an axis.
function localNormal(sticker) {
  sticker.getWorldQuaternion(q);
  cube.group.getWorldQuaternion(gq).invert();
  const n = new THREE.Vector3(0, 0, 1).applyQuaternion(q).applyQuaternion(gq);
  const i = axisOf(n);
  return new THREE.Vector3().setComponent(i, Math.sign(n.getComponent(i)));
}

function toScreen(v) {
  const p = v.clone().project(camera);
  return new THREE.Vector2(((p.x + 1) / 2) * window.innerWidth, ((1 - p.y) / 2) * window.innerHeight);
}

function turnFromDrag(d, dx, dy) {
  const n = d.normal;
  const nAxis = axisOf(n);
  cube.group.getWorldQuaternion(gq);
  const dir2 = new THREE.Vector2(dx, dy).normalize();
  const p0 = toScreen(d.point);

  // Which in-face direction (on screen) best matches the drag?
  let best = null;
  for (let i = 0; i < 3; i++) {
    if (i === nAxis) continue;
    const tw = new THREE.Vector3().setComponent(i, 1).applyQuaternion(gq).multiplyScalar(0.6);
    const s = toScreen(d.point.clone().add(tw)).sub(p0).normalize();
    const dot = s.dot(dir2);
    if (!best || Math.abs(dot) > Math.abs(best.dot)) best = { i, dot };
  }

  // Rotating about (normal × drag) moves the grabbed sticker along the drag.
  const t = new THREE.Vector3().setComponent(best.i, Math.sign(best.dot));
  const a = new THREE.Vector3().crossVectors(n, t);
  const axis = axisOf(a);
  const local = cube.group.worldToLocal(d.point.clone());
  const layer = THREE.MathUtils.clamp(Math.round(local.getComponent(axis)), -1, 1);
  userMove({ axis, layer, dir: Math.sign(a.getComponent(axis)) });
}

function clickTurn(d) {
  // Click = turn the clicked face clockwise.
  const axis = axisOf(d.normal);
  const s = d.normal.getComponent(axis);
  userMove({ axis, layer: s, dir: -s });
}

const isUi = (el) => el.closest?.('a, button, input, label, nav');

window.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (isUi(e.target)) return;
  const p = pick(e.clientX, e.clientY);
  if (!p) return;
  e.preventDefault();
  drag = { ...p, x0: e.clientX, y0: e.clientY, lx: e.clientX, ly: e.clientY, done: false };
  if (p.type === 'sticker') {
    drag.normal = localNormal(p.hit.object);
    drag.point = p.hit.point.clone();
  }
  document.body.classList.add('is-grabbing');
});

window.addEventListener('pointermove', (e) => {
  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = (e.clientY / window.innerHeight) * 2 - 1;

  if (!drag) {
    if (finePointer && !isUi(e.target)) {
      const p = pick(e.clientX, e.clientY);
      document.body.dataset.cursor = p ? p.type : '';
    }
    return;
  }
  const dx = e.clientX - drag.x0;
  const dy = e.clientY - drag.y0;
  if (drag.type === 'orbit') {
    user.vy = (e.clientX - drag.lx) * 0.008;
    user.vx = (e.clientY - drag.ly) * 0.008;
    user.ry += user.vy;
    user.rx = THREE.MathUtils.clamp(user.rx + user.vx, -1.1, 1.1);
  } else if (!drag.done && Math.hypot(dx, dy) > 12) {
    turnFromDrag(drag, dx, dy);
    drag.done = true;
  }
  drag.lx = e.clientX;
  drag.ly = e.clientY;
});

function endDrag(e) {
  if (!drag) return;
  if (e.type === 'pointerup' && drag.type === 'sticker' && !drag.done) clickTurn(drag);
  drag = null;
  document.body.classList.remove('is-grabbing');
}
window.addEventListener('pointerup', endDrag);
window.addEventListener('pointercancel', endDrag);

// On touch, a finger on the cube turns it instead of scrolling the page.
window.addEventListener(
  'touchstart',
  (e) => {
    const t = e.touches[0];
    if (!isUi(e.target) && pick(t.clientX, t.clientY)) e.preventDefault();
  },
  { passive: false },
);

/* ---------- Scroll choreography (GSAP ScrollTrigger) ---------- */
// x / y are fractions of the half-viewport, so the layout holds at any screen size.
const place = { x: 0.48, y: 0, s: 1, spin: 0, roll: 0 };

gsap.utils.toArray('[data-cube]').forEach((section, i) => {
  if (i === 0) return; // hero sets the start position
  const [x, y, s] = section.dataset.cube.split(',').map(Number);
  gsap.to(place, {
    x, y, s,
    spin: i * Math.PI,
    roll: i % 2 ? 0.35 : -0.2,
    ease: 'none',
    immediateRender: false,
    scrollTrigger: { trigger: section, start: 'top bottom', end: 'top 25%', scrub: 1.2 },
  });
});

gsap.utils.toArray('.reveal').forEach((el) => {
  gsap.from(el, {
    y: 40, opacity: 0, duration: 0.9, ease: 'power3.out',
    scrollTrigger: { trigger: el, start: 'top 88%' },
  });
});

// Intro
const intro = { s: 0 };
gsap.to(intro, { s: 1, duration: 1.6, ease: 'elastic.out(1, 0.6)', delay: 0.2 });
gsap.from('.hero .stagger', { y: 30, opacity: 0, duration: 1, ease: 'power3.out', stagger: 0.09, delay: 0.15 });

/* ---------- Render loop ---------- */
const tiltNow = { x: 0, y: 0 };
const glow = new THREE.Vector3();
const docStyle = document.documentElement.style;

function frame() {
  const t = clock.getElapsedTime();
  autoTick(t);

  const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
  const halfW = halfH * camera.aspect;
  const narrow = isNarrow();

  // On phones the cube parks in the top half and stays smaller.
  const x = narrow ? place.x * 0.25 : place.x;
  const y = narrow ? 0.38 + place.y * 0.3 : place.y;
  const s = (narrow ? 0.62 : 1) * place.s * intro.s * Math.min(1, camera.aspect * 0.9 + 0.2);

  root.position.set(x * halfW, y * halfH + Math.sin(t * 1.1) * 0.12, 0);
  root.scale.setScalar(Math.max(s, 0.0001));

  if (finePointer) {
    tiltNow.x += (pointer.y * 0.25 - tiltNow.x) * 0.06;
    tiltNow.y += (pointer.x * 0.4 - tiltNow.y) * 0.06;
  }
  if (!drag) {
    user.ry += user.vy;
    user.vy *= 0.94;
    user.vx *= 0.9;
  }

  tilt.rotation.set(
    0.5 + tiltNow.x + user.rx + Math.sin(t * 0.7) * 0.05,
    -0.65 + tiltNow.y + user.ry + place.spin + t * 0.12,
    place.roll,
  );

  glow.setFromMatrixPosition(root.matrixWorld).project(camera);
  docStyle.setProperty('--gx', `${((glow.x + 1) / 2) * 100}%`);
  docStyle.setProperty('--gy', `${((1 - glow.y) / 2) * 100}%`);

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

document.querySelector('#year').textContent = new Date().getFullYear();
