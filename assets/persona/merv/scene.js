// Merv, the skills wizard, modelled in the same moulded-clay look as gary.png
// and sheila.png. render.mjs draws each pose here to a cutout; nothing in the
// app loads this file.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const clay = (color, extra = {}) => new THREE.MeshPhysicalMaterial({
  color, roughness: 0.46, clearcoat: 0.35, clearcoatRoughness: 0.42, ...extra,
});
const SKIN = clay('#5f9f24');
const SKIN_DARK = clay('#3f7418');
const BROW = clay('#dcdde3', { roughness: 0.7, clearcoat: 0.1 });
const BEARD = clay('#d3d5de', { roughness: 0.72, clearcoat: 0.08 });
const ROBE = clay('#5b3fae');
const GOLD = clay('#eda61d', { roughness: 0.3, metalness: 0.25 });
const IVORY = clay('#fff0cc', { roughness: 0.35 });
const WHITE = clay('#ffffff', { roughness: 0.2 });
const BLACK = clay('#15161a', { roughness: 0.15 });
const MOUTH = clay('#5b1f2b', { roughness: 0.6 });
const WOOD = clay('#7a4b2a', { roughness: 0.6 });

const POSES = {
  idle: { tilt: 0.05, turn: -0.12, brows: [0, 0], eyes: 'open', mouth: 'smile', wand: [1.16, -1.16, 0.75], wandTilt: -0.3, hat: 0.08 },
  casting: { tilt: -0.1, turn: 0.16, brows: [0.12, 0.12], eyes: 'wide', mouth: 'open', wand: [1.36, -0.12, 0.8], wandTilt: -0.62, hat: -0.12 },
  asking: { tilt: 0.17, turn: 0.1, brows: [0.16, -0.06], eyes: 'side', mouth: 'small', wand: [1.2, -1.22, 0.75], wandTilt: -0.42, hat: 0.1 },
  done: { tilt: -0.06, turn: -0.02, brows: [0.14, 0.14], eyes: 'closed', mouth: 'open', wand: [1.36, -0.2, 0.8], wandTilt: -0.34, hat: -0.05 },
};

const mesh = (geometry, material, place = {}) => {
  const m = new THREE.Mesh(geometry, material);
  if (place.at) m.position.set(...place.at);
  if (place.turn) m.rotation.set(...place.turn);
  if (place.scale) m.scale.set(...[].concat(place.scale).length === 3 ? place.scale : [place.scale, place.scale, place.scale]);
  m.castShadow = m.receiveShadow = true;
  return m;
};
const ball = (r, material, place) => mesh(new THREE.SphereGeometry(r, 64, 48), material, place);

// A tube that thins along its curve: tusks, ears, moustache, beard locks.
function horn(points, radii, material, flat = 1) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  const steps = 48, sides = 28;
  const frames = curve.computeFrenetFrames(steps);
  const positions = [], indices = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const at = t * (radii.length - 1), k = Math.min(Math.floor(at), radii.length - 2);
    const mix = at - k, ease = mix * mix * (3 - 2 * mix);
    const r = radii[k] + (radii[k + 1] - radii[k]) * ease;
    const p = curve.getPointAt(t);
    for (let j = 0; j < sides; j += 1) {
      const a = (j / sides) * Math.PI * 2;
      const v = p.clone()
        .addScaledVector(frames.normals[i], Math.cos(a) * r)
        .addScaledVector(frames.binormals[i], Math.sin(a) * r * flat);
      positions.push(v.x, v.y, v.z);
      if (i < steps) {
        const a0 = i * sides + j, b0 = i * sides + ((j + 1) % sides);
        indices.push(a0, b0, a0 + sides, b0, b0 + sides, a0 + sides);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  const group = new THREE.Group();
  group.add(mesh(g, material));
  group.add(ball(radii[0], material, { at: points[0] }), ball(radii.at(-1), material, { at: points.at(-1) }));
  return group;
}

function star(size, material) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 ? size * 0.48 : size, a = Math.PI / 2 + (i / 10) * Math.PI * 2;
    shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: size * 0.22, bevelEnabled: true, bevelSize: size * 0.14, bevelThickness: size * 0.14, bevelSegments: 8 });
  g.center();
  return mesh(g, material);
}

function head(pose) {
  const g = new THREE.Group();
  g.add(ball(1, SKIN, { scale: [1.0, 0.98, 0.92] }));
  g.add(ball(0.72, SKIN, { at: [0, -0.42, 0.1], scale: [1.08, 0.8, 0.98] }));
  for (const side of [-1, 1]) {
    // Ear, then its inner fold.
    g.add(horn([[side * 0.86, 0.02, -0.02], [side * 1.22, 0.16, -0.08], [side * 1.66, 0.46, -0.16]], [0.26, 0.22, 0.03], SKIN, 0.5));
    g.add(horn([[side * 0.98, 0.05, 0.12], [side * 1.24, 0.18, 0.05], [side * 1.48, 0.35, -0.03]], [0.12, 0.11, 0.02], SKIN_DARK, 0.4));
    // Cheek.
    g.add(ball(0.3, SKIN, { at: [side * 0.55, -0.24, 0.6], scale: [1, 0.85, 0.6] }));
    const eyeAt = [side * 0.37, 0.06, 0.83];
    if (pose.eyes === 'closed') {
      g.add(horn([[eyeAt[0] - 0.17, 0.0, 0.89], [eyeAt[0], 0.13, 0.95], [eyeAt[0] + 0.17, 0.0, 0.89]], [0.035, 0.045, 0.035], BLACK));
    } else {
      const r = pose.eyes === 'wide' ? 0.235 : 0.2;
      g.add(ball(r, WHITE, { at: eyeAt, scale: [1, 1.04, 0.6] }));
      const look = pose.eyes === 'side' ? 0.06 : 0;
      const p = pose.eyes === 'wide' ? 0.12 : 0.115;
      g.add(ball(p, BLACK, { at: [eyeAt[0] - side * 0.02 + look, eyeAt[1] + (pose.eyes === 'side' ? 0.05 : 0), eyeAt[2] + r * 0.5], scale: [1, 1, 0.5] }));
      g.add(ball(0.035, WHITE, { at: [eyeAt[0] - side * 0.02 + look + 0.045, eyeAt[1] + 0.05 + (pose.eyes === 'side' ? 0.05 : 0), eyeAt[2] + r * 0.5 + 0.05] }));
    }
    // Bushy white brow, higher when it is raised.
    const lift = pose.brows[side < 0 ? 0 : 1];
    g.add(horn([[side * 0.13, 0.31 + lift * 0.6, 0.94], [side * 0.4, 0.4 + lift, 0.92], [side * 0.72, 0.28 + lift, 0.72]], [0.075, 0.105, 0.03], BROW, 0.8));
    // Tusk, over the beard.
    g.add(horn([[side * 0.5, -0.56, 0.9], [side * 0.56, -0.38, 1.0], [side * 0.5, -0.15, 0.97]], [0.115, 0.1, 0.02], IVORY));
  }
  // Orc's own faceted nose.
  g.add(mesh(new THREE.ConeGeometry(0.2, 0.36, 4), SKIN_DARK, { at: [0, -0.16, 0.98], turn: [-0.24, Math.PI / 4, 0] }));

  // Moustache and beard.
  for (const side of [-1, 1]) {
    g.add(horn([[side * 0.03, -0.37, 1.02], [side * 0.3, -0.42, 1.02], [side * 0.6, -0.58, 0.86], [side * 0.82, -0.5, 0.66]], [0.1, 0.13, 0.09, 0.02], BEARD, 0.75));
  }
  const locks = [[-0.66, -0.5, 0.5, -0.5, -1.25, 0.62, 0.2], [0.66, -0.5, 0.5, 0.5, -1.25, 0.62, 0.2],
    [-0.42, -0.62, 0.66, -0.3, -1.58, 0.74, 0.24], [0.42, -0.62, 0.66, 0.3, -1.58, 0.74, 0.24], [0, -0.72, 0.72, 0, -1.86, 0.8, 0.29]];
  for (const [x, y, z, ex, ey, ez, r] of locks) {
    g.add(horn([[x, y, z], [(x + ex) / 2 * 1.08, (y + ey) / 2, Math.max(z, ez) + 0.16], [ex, ey, ez]], [r, r * 1.08, 0.03], BEARD, 0.85));
  }
  if (pose.mouth === 'open') {
    g.add(ball(0.2, MOUTH, { at: [0, -0.6, 0.97], scale: [1.15, 0.85, 0.4] }));
    g.add(ball(0.11, clay('#d8636f'), { at: [0, -0.68, 1.02], scale: [1.1, 0.5, 0.4] }));
  } else {
    const w = pose.mouth === 'small' ? 0.1 : 0.2, dip = pose.mouth === 'small' ? 0.01 : 0.07;
    g.add(horn([[-w, -0.56, 1.0], [0, -0.56 - dip, 1.06], [w, -0.56, 1.0]], [0.022, 0.032, 0.022], MOUTH));
  }

  const hat = new THREE.Group();
  hat.add(mesh(new THREE.TorusGeometry(1.0, 0.13, 32, 96), ROBE, { turn: [Math.PI / 2, 0, 0], scale: [1.24, 1.16, 0.8] }));
  hat.add(ball(1.12, ROBE, { scale: [1.1, 0.12, 1.02] }));
  hat.add(horn([[0, 0.02, 0], [0.02, 0.55, 0.0], [0.1, 1.08, -0.02], [0.4, 1.5, 0.02], [0.82, 1.52, 0.1]], [0.9, 0.7, 0.42, 0.24, 0.07], ROBE));
  hat.add(mesh(new THREE.TorusGeometry(0.84, 0.085, 24, 96), GOLD, { at: [0, 0.2, 0], turn: [Math.PI / 2, 0, 0], scale: [1, 1, 1.5] }));
  const badge = star(0.2, GOLD);
  badge.position.set(0.02, 0.62, 0.68);
  badge.rotation.x = -0.3;
  hat.add(badge);
  for (const [x, y, z, s] of [[-0.42, 0.5, 0.52, 0.09], [0.46, 0.76, 0.3, 0.08]]) {
    const small = star(s, GOLD);
    small.position.set(x, y, z);
    small.rotation.set(-0.25, x, 0.3);
    hat.add(small);
  }
  hat.position.set(0, 0.62, -0.06);
  hat.rotation.set(-0.14, 0, pose.hat * 0.5);
  g.add(hat);

  g.rotation.set(0.02, pose.turn, pose.tilt);
  return g;
}

function body(pose) {
  const g = new THREE.Group();
  const profile = [[0, -2.35], [1.16, -2.35], [1.22, -2.2], [1.08, -1.6], [0.8, -1.02], [0.5, -0.7], [0, -0.6]].map(([x, y]) => new THREE.Vector2(x, y));
  g.add(mesh(new THREE.LatheGeometry(new THREE.SplineCurve(profile).getPoints(60), 96), ROBE, { scale: [1, 1, 0.8] }));
  // Left sleeve rests at the side; the right one holds the wand.
  g.add(horn([[-0.62, -1.05, 0.1], [-1.0, -1.45, 0.3], [-0.98, -1.86, 0.55]], [0.26, 0.29, 0.31], ROBE));
  g.add(ball(0.2, SKIN, { at: [-0.95, -2.0, 0.66] }));
  const [x, y, z] = pose.wand;
  g.add(horn([[0.6, -1.05, 0.1], [(0.6 + x) / 2 + 0.22, (-1.05 + y) / 2 - 0.3, 0.45], [x - 0.02, y - 0.16, z - 0.06]], [0.26, 0.29, 0.3], ROBE));
  g.add(mesh(new THREE.TorusGeometry(0.27, 0.05, 16, 48), GOLD, { at: [x, y - 0.06, z], turn: [Math.PI / 2, 0, 0] }));
  g.add(ball(0.21, SKIN, { at: [x, y + 0.06, z + 0.03] }));

  const wand = new THREE.Group();
  wand.add(horn([[0, -0.2, 0], [0.02, 0.2, 0], [0, 0.86, 0]], [0.07, 0.06, 0.045], WOOD));
  const tip = star(0.26, GOLD);
  tip.position.y = 1.02;
  wand.add(tip);
  wand.position.set(x, y + 0.08, z + 0.16);
  wand.rotation.z = pose.wandTilt;
  g.add(wand);
  return g;
}

export function draw(name, size) {
  const pose = POSES[name];
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(size, size, false);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.38;
  const light = (color, power, at, shadow = false) => {
    const l = new THREE.DirectionalLight(color, power);
    l.position.set(...at);
    if (shadow) {
      l.castShadow = true;
      l.shadow.mapSize.set(2048, 2048);
      l.shadow.radius = 7;
      l.shadow.bias = -0.0006;
      l.shadow.normalBias = 0.03;
      Object.assign(l.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 });
    }
    scene.add(l);
  };
  light('#fff2dc', 2.5, [-3, 4.5, 5], true);
  light('#cfe0ff', 0.6, [4, 1.5, 3]);
  light('#ffd9f2', 1.2, [2, 3, -4]);

  const merv = new THREE.Group();
  merv.add(head(pose), body(pose));
  scene.add(merv);

  // The same camera for every pose, so he stays put when his face changes.
  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 50);
  camera.position.set(0.12, 0.1, 12);
  camera.lookAt(0.12, -0.08, 0);
  renderer.render(scene, camera);
  return renderer.domElement.toDataURL('image/png');
}
