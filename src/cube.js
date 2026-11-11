import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import gsap from 'gsap';

// A move turns one layer: axis 0/1/2 = x/y/z, layer -1/0/1, dir ±1 = rotation sign about +axis.
const FACE_COLORS = {
  px: 0xe8202e, // R  red
  nx: 0xff7a00, // L  orange
  py: 0xf6f3ec, // U  white
  ny: 0xffd200, // D  yellow
  pz: 0x00a655, // F  green
  nz: 0x1560e8, // B  blue
};

function roundedSquare(size, radius) {
  const h = size / 2;
  const s = new THREE.Shape();
  s.moveTo(-h + radius, -h);
  s.lineTo(h - radius, -h);
  s.quadraticCurveTo(h, -h, h, -h + radius);
  s.lineTo(h, h - radius);
  s.quadraticCurveTo(h, h, h - radius, h);
  s.lineTo(-h + radius, h);
  s.quadraticCurveTo(-h, h, -h, h - radius);
  s.lineTo(-h, -h + radius);
  s.quadraticCurveTo(-h, -h, -h + radius, -h);
  return new THREE.ShapeGeometry(s, 8);
}

const FACES = [
  { key: 'px', n: new THREE.Vector3(1, 0, 0) },
  { key: 'nx', n: new THREE.Vector3(-1, 0, 0) },
  { key: 'py', n: new THREE.Vector3(0, 1, 0) },
  { key: 'ny', n: new THREE.Vector3(0, -1, 0) },
  { key: 'pz', n: new THREE.Vector3(0, 0, 1) },
  { key: 'nz', n: new THREE.Vector3(0, 0, -1) },
];

const AXES = ['x', 'y', 'z'];
const Z = new THREE.Vector3(0, 0, 1);
const _m = new THREE.Matrix4();

export class Cube {
  constructor() {
    this.group = new THREE.Group();
    this.pivot = new THREE.Group();
    this.group.add(this.pivot);
    this.cubies = [];
    this.stickers = [];
    this.queue = [];
    this.history = [];
    this.animating = false;
    this.onMove = null;
    this.onIdle = null;

    const bodyGeo = new RoundedBoxGeometry(0.96, 0.96, 0.96, 4, 0.11);
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: 0x0d0d10, roughness: 0.45, metalness: 0.1, clearcoat: 0.4, clearcoatRoughness: 0.4,
    });
    const stickerGeo = roundedSquare(0.8, 0.13);
    const stickerMats = {};
    for (const [k, c] of Object.entries(FACE_COLORS)) {
      stickerMats[k] = new THREE.MeshPhysicalMaterial({
        color: c, roughness: 0.35, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.2, envMapIntensity: 0.55,
      });
    }

    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      if (!x && !y && !z) continue; // hidden core
      const cubie = new THREE.Group();
      cubie.position.set(x, y, z);
      cubie.add(new THREE.Mesh(bodyGeo, bodyMat));
      for (const f of FACES) {
        if (f.n.x * x + f.n.y * y + f.n.z * z !== 1) continue; // only outward faces
        const s = new THREE.Mesh(stickerGeo, stickerMats[f.key]);
        s.position.copy(f.n).multiplyScalar(0.483);
        s.quaternion.setFromUnitVectors(Z, f.n);
        cubie.add(s);
        this.stickers.push(s);
      }
      this.group.add(cubie);
      this.cubies.push(cubie);
    }
  }

  get busy() {
    return this.animating || this.queue.length > 0;
  }

  enqueue(move) {
    this.queue.push(move);
    this._next();
  }

  clearQueue(predicate) {
    this.queue = this.queue.filter((m) => !predicate(m));
  }

  _next() {
    if (this.animating) return;
    if (!this.queue.length) {
      this.onIdle?.();
      return;
    }
    const m = this.queue.shift();
    this.animating = true;
    const axis = AXES[m.axis];
    const layer = this.cubies.filter((c) => Math.round(c.position[axis]) === m.layer);

    this.pivot.rotation.set(0, 0, 0);
    this.pivot.updateMatrixWorld();
    layer.forEach((c) => this.pivot.attach(c));

    this.onMove?.(m);
    gsap.to(this.pivot.rotation, {
      [axis]: (m.dir * Math.PI) / 2,
      duration: m.duration ?? 0.22,
      ease: m.ease ?? 'power3.out',
      onComplete: () => {
        this.pivot.updateMatrixWorld();
        layer.forEach((c) => {
          this.group.attach(c);
          c.position.set(Math.round(c.position.x), Math.round(c.position.y), Math.round(c.position.z));
          // Snap orientation to an exact 90° grid so float error never builds up.
          _m.makeRotationFromQuaternion(c.quaternion);
          const e = _m.elements;
          for (let i = 0; i < 16; i++) e[i] = Math.round(e[i]);
          c.quaternion.setFromRotationMatrix(_m);
        });
        this._record(m);
        this.animating = false;
        this._next();
      },
    });
  }

  _record(m) {
    if (m.undo) {
      this.history.pop();
      return;
    }
    const last = this.history[this.history.length - 1];
    if (last && last.axis === m.axis && last.layer === m.layer && last.dir === -m.dir) {
      this.history.pop(); // move undoes the previous one
    } else {
      this.history.push({ axis: m.axis, layer: m.layer, dir: m.dir });
    }
  }

  solveMoves(extra = {}) {
    return this.history
      .slice()
      .reverse()
      .map((m) => ({ ...m, dir: -m.dir, undo: true, ...extra }));
  }
}

export function scramble(count, extra = {}) {
  const moves = [];
  let lastAxis = -1;
  for (let i = 0; i < count; i++) {
    let axis;
    do axis = Math.floor(Math.random() * 3);
    while (axis === lastAxis);
    lastAxis = axis;
    moves.push({
      axis,
      layer: Math.random() < 0.5 ? -1 : 1,
      dir: Math.random() < 0.5 ? -1 : 1,
      ...extra,
    });
  }
  return moves;
}

// Standard cube notation for a move (R, U', M …).
export function notation(m) {
  const names = [['L', 'M', 'R'], ['D', 'E', 'U'], ['B', 'S', 'F']];
  const clockwise = m.layer === 1 ? -1 : m.layer === -1 ? 1 : m.axis === 2 ? -1 : 1;
  return names[m.axis][m.layer + 1] + (m.dir === clockwise ? '' : "'");
}
