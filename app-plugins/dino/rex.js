// Local +Z points out of the muzzle. All the poses use the same skull,
// jaw hinge, shoulder and foot pivots, including the hatchling in the egg.
import {
  Bone, BufferGeometry, CatmullRomCurve3, Color, DataTexture, Float32BufferAttribute,
  Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial, RepeatWrapping, Skeleton,
  SkinnedMesh, SphereGeometry, TorusGeometry, TubeGeometry, Uint16BufferAttribute, Vector3,
} from 'three';
import { clamp, mix, wobble } from '../../ui/yeet/stage.js';

const TAU = 2 * Math.PI;
export const FOOT_X = .62;
export const BASE = {
  x: 0, y: 0, z: 0, ry: 0, rx: 0, rz: 0, s: 0, w: 0,
  nod: 0, turn: 0, tilt: 0, jaw: 0,
  arm: .15, wave: 0, flail: 0, ll: 0, rl: 0, stomp: 0,
  tail: .4, swish: .3,
  open: 1, happy: 0, bliss: 0, wag: 0, pupil: 0, lx: 0, ly: 0, brow: 0, blush: .3,
};

function group(parent, x = 0, y = 0, z = 0) {
  const node = new Group();
  node.position.set(x, y, z);
  parent.add(node);
  return node;
}

function add(parent, geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

// Each section describes the centre, width and depth at one station along
// the profile. Interpolate the two contours independently so the snout can
// flatten along the tooth line while the bridge dips below the brows.
function sculpt(sections, { alongZ = false, sides = 24, power = 1, height, tint } = {}) {
  const contour = edge => new CatmullRomCurve3(sections.map(([at, low, high, width]) =>
    new Vector3(at, edge ? high : low, width)), false, 'catmullrom', .38);
  const lower = contour(false), upper = contour(true);
  const points = [], uvs = [], triangles = [], colours = [];
  const rows = (sections.length - 1) * 3;
  const round = x => Math.sign(x) * Math.pow(Math.abs(x), power);
  const colour = new Color();
  for (let row = 0; row <= rows; row++) {
    const v = row / rows;
    const lo = lower.getPoint(v), hi = upper.getPoint(v);
    for (let j = 0; j <= sides; j++) {
      const u = j / sides, a = u * TAU;
      const x = lo.z * round(Math.sin(a));
      const arc = round(Math.cos(a)) * (alongZ ? -1 : 1);
      const h = mix(lo.y, hi.y, height ? height(arc, lo.x) : (1 + arc) / 2);
      if (alongZ) points.push(x, h, lo.x);
      else points.push(x, lo.x, h);
      uvs.push(u, v);
      if (tint) {
        tint(colour, v, a);
        colours.push(colour.r, colour.g, colour.b);
      }
      if (row && j) {
        const i = row * (sides + 1) + j, prev = i - sides - 1;
        triangles.push(prev - 1, prev, i, prev - 1, i, i - 1);
      }
    }
  }
  const skin = new BufferGeometry();
  skin.setAttribute('position', new Float32BufferAttribute(points, 3));
  skin.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  if (tint) skin.setAttribute('color', new Float32BufferAttribute(colours, 3));
  skin.setIndex(triangles);
  skin.computeVertexNormals();
  // Join the normals across the UV seam.
  const normal = skin.attributes.normal;
  const n = new Vector3(), end = new Vector3();
  for (let i = 0; i < normal.count; i += sides + 1) {
    n.fromBufferAttribute(normal, i).add(end.fromBufferAttribute(normal, i + sides)).normalize();
    for (const j of [i, i + sides]) normal.setXYZ(j, n.x, n.y, n.z);
  }
  return skin;
}

// A tile of irregular scale crowns. The distance between the closest two
// seeds bevels the edges of each scale and leaves a dark groove between them.
const TILE = 256;
function scaleTile() {
  const size = TILE, cells = 20;
  const data = new Uint8Array(size * size * 4);
  const noise = i => (Math.sin(i * 37.91 + 5) * 1123.8 % 1) * .362;
  const seeds = Array.from({ length: cells * cells }, (_, i) => [noise(i), noise(i + 37)]);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x * cells / size, v = y * cells / size;
    let first = 10, next = 10, tone;
    for (let j = Math.floor(v) - 1; j <= Math.floor(v) + 1; j++) {
      for (let i = Math.floor(u) - 1; i <= Math.floor(u) + 1; i++) {
        const seed = seeds[((j + cells) % cells) * cells + (i + cells) % cells];
        const d = (u - i - .5 - seed[0]) ** 2 + (v - j - .5 - seed[1]) ** 2;
        if (d < first) {
          next = first;
          first = d;
          tone = seed[0];
        } else next = Math.min(next, d);
      }
    }
    const level = 76 + (127 + tone * 122) * Math.min(1, Math.sqrt(next - first) * 1.87) - first * 26;
    const k = (y * size + x) * 4;
    data[k] = data[k + 1] = data[k + 2] = level;
    data[k + 3] = 255;
  }
  return data;
}

// Use the grooves of the same tile for the lava between scales. In both
// the torso and the tail the dorsal plates sit halfway around the UV ring.
function lavaTile({ data, width, height }) {
  const embers = new Uint8Array(data.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const scale = data[4 * (y * width + (x * 2) % width)];
    const band = clamp(1 - Math.abs(x / width - .5) * 5.2);
    const glow = band * Math.sin(Math.PI * y / height);
    const crack = clamp((168 - scale) / 76);
    const i = (y * width + x) * 4;
    embers[i] = embers[i + 1] = embers[i + 2] = 255 * glow * crack;
    embers[i + 3] = 255;
  }
  return embers;
}

function tile(data, repeat) {
  const map = new DataTexture(data, TILE, TILE);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.repeat.set(repeat, 1);
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

// Cache the pixels, but keep each stage's disposable GPU resources local.
let scales, embers;
function skinMaterials() {
  const map = tile(scales ||= scaleTile(), 2);
  const hide = new MeshStandardMaterial({ color: 0x46424d, roughness: .545, map, bumpMap: map, bumpScale: .042 });
  const mantle = hide.clone();
  mantle.emissiveMap = tile(embers ||= lavaTile(map.image), 1);
  mantle.emissive.set(0xff5017);
  mantle.emissiveIntensity = 2.95;
  return { hide, mantle };
}

// One uninterrupted skin follows the chain, with a plate rooted on each
// vertebra. The bend travels out from the hip to the tip.
function tail(parent, hide, plate) {
  const profile = [
    [-3.28, .246, .246, 0], [-3.063, .28, .43, .059], [-2.838, .227, .515, .139],
    [-2.54, -.004, .427, .195], [-2.1, -.18, .4, .278], [-1.59, -.32, .44, .38],
    [-1.08, -.38, .61, .53], [-.56, -.34, .94, .67], [0, .32, .32, 0],
  ];
  const geo = sculpt(profile, { alongZ: true, sides: 20 });
  const joints = profile.slice(1).map(() => new Bone());
  const indices = [], weights = [];
  for (let i = 0; i < geo.attributes.position.count; i++) {
    const joint = clamp(1 - geo.attributes.uv.getY(i)) * (profile.length - 1) - 1;
    const a = Math.max(0, Math.floor(joint)), b = Math.min(joints.length - 1, a + 1);
    const fraction = Math.max(0, joint - a);
    indices.push(a, b, 0, 0);
    weights.push(1 - fraction, fraction, 0, 0);
  }
  geo.setAttribute('skinIndex', new Uint16BufferAttribute(indices, 4));
  geo.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
  const mesh = new SkinnedMesh(geo, hide);
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  joints.forEach((bone, i) => {
    const [z, , top] = profile.at(-2 - i);
    bone.position.z = z - profile.at(-1 - i)[0];
    (joints[i - 1] || mesh).add(bone);
    if (i < 6) plate(bone, top - .038, 0, .84 - i * .115, -.25);
  });
  mesh.bind(new Skeleton(joints));
  parent.add(mesh);
  function sway(p, t, impact) {
    joints.forEach((bone, i) => {
      bone.rotation.y = Math.sin((t + p.wag) * 2.15 - i * .54) * p.swish * .32;
      // A jolt reaches the tip after the body has already settled.
      const flick = wobble(t, impact + i * .069, 10, 3.8);
      bone.rotation.x = (.065 + .024 * i) * (p.tail - .4) + .023 * Math.cos(t * 2 - i * .6) + .13 * flick;
    });
  }
  return { mesh, sway };
}

function stone(color, roughness = .68) {
  return new MeshStandardMaterial({ color, roughness });
}

function buildFace(head, { hide, dark, oval, plate }) {
  const amber = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const horn = stone(0xd4b895);
  const black = stone(0x100c15, .32);
  const fleck = stone(0xcd7745);
  fleck.emissive.set(0x762500);
  const gleam = new MeshBasicMaterial({ color: 0xfff9df, toneMapped: false });

  // Depth, chin, smile line, bridge and half-width. Both halves use the
  // same stations, even as the smile turns up into the cheek.
  const profile = [
    [-.734, .605, .605, .605, 0], [-.61, .165, .41, 1.042, .45],
    [-.334, -.042, .365, 1.35, .753], [.022, -.113, .39, 1.48, .858],
    [.261, -.146, .46, 1.474, .89], [.398, -.142, .476, 1.441, .875],
    [.571, -.122, .389, 1.336, .822], [.738, -.12, .365, 1.191, .754],
    [.965, -.146, .213, 1.02, .659], [1.23, -.148, .146, .922, .604],
    [1.429, -.091, .194, .791, .494], [1.561, .002, .225, .642, .355],
    [1.625, .122, .229, .473, .182], [1.653, .201, .226, .226, 0],
  ];
  // Flatten the inside of each jaw but round the outer edge of the lip.
  // The upper half blends into a full oval behind the hinge.
  const muzzle = (rows, height) => sculpt(rows, { alongZ: true, power: .94, sides: 48, height });
  const upperLip = (arc, z) => mix((1 + arc) / 2, Math.max(arc, arc * .036), clamp((z + .065) / .45));
  const lowerLip = arc => 1 + Math.min(arc, arc * .036);
  const snout = profile.map(([z, bottom, smile, top, width]) =>
    [z, mix(bottom, smile, clamp((z - .075) / .325)), top, width]);
  add(head, muzzle(snout, upperLip), hide);
  const jaw = group(head, 0, .436, .255);
  const seam = profile.slice(2);
  const chin = seam.map(([z, bottom, smile, , width]) =>
    [z, bottom, smile - Math.min(.048, width * .19), width * .99 * clamp((z + .334) / .605)]);
  add(jaw, muzzle(chin, lowerLip).translate(0, -jaw.position.y, -jaw.position.z), hide);
  const lips = seam.map(([z, , smile, , width]) =>
    [z, smile - .068, smile + .016, width * clamp(z / .393)]);
  add(head, muzzle(lips), new MeshBasicMaterial({ color: 0x21121c }));
  const mouth = group(head, 0, .165, 1.58);
  oval(jaw, stone(0x742a31), 0, -.235, .753, .492, .062, .57);
  oval(jaw, stone(0xd96855), 0, -.192, .825, .32, .052, .395);
  const tooth = sculpt([
    [0, 0, 0, 0], [.037, -.042, .042, .034], [.107, -.059, .059, .06], [.163, 0, 0, 0],
  ], { sides: 12 });
  for (const side of [-1, 1]) {
    for (const [x, y, z, length] of [[.177, .082, 1.442, .98], [.534, .055, 1.304, 1.01],
      [.632, .112, .975, .97], [.534, .204, .812, .98]]) {
      add(head, tooth, horn, x * side, y, z).scale.setScalar(length);
    }
  }

  for (const [y, z, scale, tilt] of [[1.361, .456, .635, 0], [1.427, .065, .904, -.14],
    [1.28, -.289, .922, -.46], [.982, -.544, .862, -.88], [.662, -.624, .69, -1.14],
    [.327, -.585, .54, -1.45]]) plate(head, y, z, scale, tilt);

  const eyes = [], nostrils = [];
  const socketRim = new TorusGeometry(.237, .038, 10, 36);
  const eyeRadius = .244;
  const eye = new SphereGeometry(eyeRadius, 36, 24);
  const irisColours = [];
  const honey = new Color(0xffc062);
  const irisTint = new Color();
  for (let i = 0; i < eye.attributes.position.count; i++) {
    const h = .5 - eye.attributes.position.getY(i) / (2 * eyeRadius);
    irisTint.set(0x592604).lerp(honey, h ** 1.25);
    irisColours.push(irisTint.r, irisTint.g, irisTint.b);
  }
  eye.setAttribute('color', new Float32BufferAttribute(irisColours, 3));
  const lidShape = new SphereGeometry(.298, 32, 12, 0, TAU, 0, Math.PI / 2);
  // A shut, smiling eye: one arched line laid along the lids.
  const squint = new TubeGeometry(new CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => {
    const u = i / 6 - 1, x = .215 * u, y = .075 - .15 * u * u;
    return new Vector3(x, y, Math.sqrt(.3 ** 2 - x * x - y * y));
  })), 32, .02, 8);
  const ink = new MeshBasicMaterial({ color: 0x0c060b });
  for (const side of [-1, 1]) {
    const nose = group(head, side * .407, .646, 1.407);
    nose.rotation.set(-.53, side * .89, side * .864);
    oval(nose, hide, 0, 0, -.045, .12, .087, .055);
    oval(nose, black, 0, .006, -.016, .083, .039, .039);
    nostrils.push(nose);

    const socket = group(head, side * .645, .882, .635);
    socket.rotation.y = side * .837;
    socket.rotation.x = -.07;
    oval(socket, hide, 0, .046, -.071, .37, .383, .182);
    add(socket, socketRim, dark, 0, 0, .112);
    const globe = group(socket);
    add(globe, eye, amber);
    const iris = group(globe, 0, .013, .17);
    oval(iris, black, 0, 0, 0, .181, .19, .108);
    oval(iris, gleam, -.067, .09, .09, .046, .046, .023);
    oval(iris, gleam, .082, -.082, .092, .019, .019, .01);
    const upper = add(socket, lidShape, hide);
    const lower = add(socket, lidShape, hide);
    const crease = add(socket, squint, ink);
    eyes.push({ side, upper, lower, globe, crease });

    // A raised ridge follows the orbit down to the bridge of the nose.
    for (const [x, y, z, radius, angle] of [
      [.633, 1.152, .109, .119, .42], [.62, 1.233, .316, .136, .09],
      [.582, 1.239, .533, .151, -.233], [.51, 1.16, .74, .133, -.54],
      [.431, 1.035, .91, .104, -.64], [.369, .929, 1.048, .077, -.58],
    ]) {
      const scute = oval(head, hide, side * x, y, z, radius, radius * .69, radius * 1.21);
      scute.rotation.set(-angle, -side * .27, 0);
    }
    for (const [x, y, z, r] of [[.86, .701, .353, .044], [.816, .612, .519, .033], [.859, .599, .392, .022]]) {
      oval(head, fleck, x * side, y, z, r * .88, r * .86, r * .88);
    }
  }

  function expression(p) {
    const open = clamp(p.open - p.happy * .88) * (1 - p.bliss);
    const squinting = p.bliss > .5 && open < .1;
    for (const { side, upper, lower, globe, crease } of eyes) {
      // The gleam stands proud of a shut lid, so the globe goes with it.
      crease.visible = squinting;
      globe.visible = !squinting;
      upper.rotation.x = -open * (1.65 - p.brow * .45);
      lower.rotation.x = Math.PI + open * 1.6;
      globe.rotation.set(-p.ly * .24, p.lx * .245 - side * .162, 0);
      globe.scale.setScalar(.965 + p.pupil * .045);
    }
    jaw.rotation.x = clamp(p.jaw) * .72;
  }
  return { mouth, nostrils, expression };
}

export function createRex(size = 1) {
  const root = new Group();
  root.scale.setScalar(size);
  const lift = group(root);
  const hips = group(lift, 0, 1);
  const neck = group(hips, 0, 1.46, .83);
  const head = group(neck);
  const { hide, mantle } = skinMaterials();
  const dark = stone(0x342e39);
  const belly = new MeshStandardMaterial({ color: 0x544856, map: hide.map, roughness: .74 });
  const talon = stone(0x69524c, .4);
  const fire = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const round = new SphereGeometry(1, 20, 14);
  function oval(parent, material, x, y, z, w, h, depth) {
    const node = add(parent, round, material, x, y, z);
    node.scale.set(w, h, depth);
    return node;
  }

  const core = new Color(0xffca67);
  const shard = sculpt([
    [0, -.15, .15, .055], [.09, -.25, .21, .124], [.23, -.26, .1, .104],
    [.36, -.28, -.07, .055], [.425, -.24, -.24, 0],
  ], {
    sides: 8,
    tint: (c, v, a) => c.set(0xa4200b).lerp(core, v ** 1.45).multiplyScalar(1 + .58 * Math.cos(a * 3)),
  });
  function plate(parent, y, z, scale, tilt = 0) {
    const spine = add(parent, shard, fire, 0, y, z);
    spine.scale.setScalar(scale);
    spine.rotation.x = tilt;
  }
  add(hips, sculpt([
    [-.46, -.12, -.12, 0], [-.33, -.63, .49, .45], [.02, -.96, .84, .74],
    [.45, -1.02, 1.04, .81], [.86, -.76, 1.14, .73], [1.17, -.32, 1.21, .61],
    [1.46, .06, 1.35, .56], [1.75, .26, 1.46, .58], [2.12, .89, .89, 0],
  ]), mantle);
  add(hips, sculpt([
    [-.38, .21, .21, 0], [-.08, .38, .78, .4], [.4, .64, 1.041, .46],
    [.84, .7, 1.162, .415], [1.21, .85, 1.25, .32], [1.54, .97, 1.411, .35],
    [1.81, 1.29, 1.29, 0],
  ]), belly);
  for (const [y, z, scale] of [[1.46, .14, .69], [1.25, -.13, .84], [1, -.46, 1.08], [.7, -.82, .89]]) {
    plate(hips, y, z, scale, -.54);
  }
  const spine = tail(hips, mantle, plate);
  const claw = sculpt([
    [-.04, -.07, .07, 0], [.05, -.11, .12, .09], [.17, -.08, .08, .065], [.28, -.095, -.095, 0],
  ], { alongZ: true, sides: 12 });
  const legs = [], arms = [];
  for (const side of [-1, 1]) {
    const leg = group(lift, side * FOOT_X, 0, -side * .355);
    leg.rotation.y = side * .455;
    legs.push(leg);
    add(leg, sculpt([
      [.075, -.31, .26, .2], [.25, -.34, .18, .22], [.52, -.42, .13, .25],
      [.84, -.24, .55, .36], [1.21, -.433, .59, .442], [1.46, -.434, .465, .383],
      [1.63, -.31, .33, .258], [1.699, -.145, .155, .13], [1.726, -.01, -.01, 0],
    ]), hide);
    oval(leg, dark, 0, .17, .085, .32, .17, .43);
    for (const toe of [-1, 0, 1]) {
      const pad = group(leg, toe * .17, .125, .29 - Math.abs(toe) * .055);
      pad.rotation.y = toe * .32;
      oval(pad, hide, 0, 0, .045, .13, .125, .26);
      add(pad, claw, talon, 0, 0, .225).scale.setScalar(.9);
    }
    const arm = group(hips, side * .475, 1.017, .967);
    arms.push(arm);
    add(arm, sculpt([
      [-.735, .305, .305, 0], [-.627, .18, .427, .122], [-.486, .025, .33, .128],
      [-.39, -.161, .164, .138], [-.27, -.166, .13, .121], [-.067, -.2, .199, .19],
      [.066, -.18, .176, .158], [.13, -.111, .106, .1], [.164, 0, 0, 0],
    ], { sides: 16 }), hide);
    for (const digit of [-1, 1]) {
      const finger = add(arm, claw, talon, digit * .072, -.662, .323);
      finger.scale.setScalar(.57);
      finger.rotation.y = digit * .31;
      finger.rotation.x = 1.45;
    }
  }

  const { mouth, nostrils, expression } = buildFace(head, { hide, dark, oval, plate });

  return {
    root, size, head, mouth, nostrils,
    crown: group(head, 0, 1.58, .08),
    forehead: group(head, 0, 1.01, 1.14),
    // Where a hand can land: ovals over the head, body and tail, in rig units.
    touch: [
      { node: group(head, 0, .72, .35), w: 1.08, h: .95 },
      { node: group(lift, 0, 1.2, .1), w: 1.05, h: 1.35 },
      { node: group(hips, 0, .15, -2.1), w: 1, h: .5 },
    ],
    dispose() { spine.mesh.skeleton.dispose(); },
    hatchling() {
      spine.mesh.visible = false;
      for (const leg of legs) leg.visible = false;
    },
    pose(p, t, impact = Infinity) {
      root.position.set(p.x, p.y, p.z);
      root.rotation.y = p.ry;
      const xz = (1 - p.s * .5) * (1 + p.w);
      lift.scale.set(xz, 1 + p.s, xz);
      const step = Math.sin(t * 15);
      hips.position.y = 1 + Math.sin(t * 2.6) * .028;
      hips.rotation.set(p.rx, 0, p.rz + step * p.stomp * .1);
      legs.forEach((leg, i) => {
        const up = (i ? p.rl : p.ll) + Math.max(0, i ? -step : step) * p.stomp;
        leg.position.y = up * .46;
        leg.rotation.x = -up * .3;
      });
      neck.rotation.set(0, p.turn * .35, -p.rz * .5);
      head.rotation.set(p.nod, p.turn * .65, p.tilt);
      arms.forEach((arm, i) => {
        // Raise one paw out beside the cheek. The other stays close for
        // balance. A running arm swings opposite its stepping foot.
        const side = i ? 1 : -1;
        const wave = i ? p.wave : 0;
        const swing = side * Math.sin(t * 15 - .36) * p.flail;
        arm.rotation.set(-p.arm * 1.28 + swing * .48 - wave * .32, wave * .36,
          side * (.08 + Math.abs(swing) * .29 + wave * 2.24));
      });
      spine.sway(p, t, impact);
      expression(p);
      fire.color.setScalar(.94 + .06 * Math.sin(t * 3.4) + .24 * p.blush);
    },
  };
}

// Cool skylight picks out the scales. Amber rim light separates the back
// and the tail from the rock, even when the sky behind them is black.
export function volcanoStage({ scene, key, glow }) {
  scene.traverse(light => {
    if (light.isHemisphereLight) {
      light.color.set(0xffefec);
      light.groundColor.set(0xbf724a);
      light.intensity = 1.12;
    } else if (light.isAmbientLight) light.color.set(0xffe9dc);
    else if (light.isDirectionalLight && light !== key) {
      const rim = light.position.z < 0;
      light.color.set(rim ? 0xff6926 : 0xbccfee);
      light.intensity = rim ? 9 : .99;
    }
  });
  key.color.set(0xf4f4ff);
  key.position.set(-4, 6, 3);
  glow.color.set(0xff6b25);
  glow.position.set(-1.4, 1, -1.5);
}
