// In the woods the kid hurls the page back through the gate. At the relay
// station the kid calls until the lights answer. Both scenes follow the
// page and caption beats in ui/js/scene-poses.js.
import {
  AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, CapsuleGeometry, CatmullRomCurve3, CircleGeometry,
  Color, ConeGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, IcosahedronGeometry,
  InstancedMesh, LatheGeometry, Line, LineBasicMaterial, Matrix4, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, OctahedronGeometry, PlaneGeometry, PointLight, Points, PointsMaterial, Quaternion,
  RepeatWrapping, SphereGeometry, SpotLight, Sprite, SpriteMaterial, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three';
import { back, clamp, createStage, fall, keys, mix, out, pulse, range, smooth, whip, wobble } from '../../ui/yeet/stage.js';
import { bendLimb, createFlecks, fling, keysV, paint, sample, wrap } from '../../ui/yeet/cast.js';
import { createPageMask, screenPoint } from '../../ui/yeet/tear.js';
import { SCENES } from '../../ui/js/scene-poses.js';
import { createFactory } from '../../ui/yeet/factory.js';
import factorySkin from './factory.js';

const NEON = 0xff2d3f;
const BULBS = [0xff3b4a, 0xffc857, 0x4fd08a, 0x5aa9ff];
const HAT = 0xd9482c;
const MUSTARD = 0xf2b53a;
const PAPER = '#f3e8c9';
const PEN = '#27305e';
const RED_PEN = '#c8102e';
const fract = x => x - Math.floor(x);
// The gate's tree: an old trunk, broad enough to hold it, close enough to
// read and well clear of the kid and the word.
const HOST = { x: -3.85, z: -4.8, height: 10 };
const girthAt = y => .94 - .062 * y;
// The gate sits on the face of that trunk.
const GATE = new Vector3(HOST.x, 2, HOST.z + girthAt(2));

const FACE = { smile: .4, jaw: 0, brow: 0, lookX: 0, lookY: 0, wide: 0, worry: 0 };
const mood = values => ({ ...FACE, ...values });

// The lids snap shut faster than they open.
const blinkAt = (t, at) => smooth(range(t, at - .055, at)) * (1 - smooth(range(t, at + .008, at + .11)));

const cachedCanvases = new Map();
function cachedTexture(key, width, height, draw, srgb = true) {
  let canvas = cachedCanvases.get(key);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    draw(canvas.getContext('2d'), width, height);
    cachedCanvases.set(key, canvas);
  }
  const texture = new CanvasTexture(canvas);
  if (srgb) texture.colorSpace = SRGBColorSpace;
  return texture;
}

// A weight on a spring chasing `signal(time)`: where it is at `t`, having
// set off at rest a moment earlier. It gives the same answer for the same
// `t`, so a scene can still be drawn at any time, in any order.
function chase(signal, t, stiffness = 240, damping = 8, lead = .6) {
  let at = t - lead, x = signal(at), v = 0;
  while (at < t - 1e-6) {
    const h = Math.min(1 / 45, t - at);
    at += h;
    v += ((signal(at) - x) * stiffness - v * damping) * h;
    x += v * h;
  }
  return x;
}
const bound = (x, most) => Math.max(-most, Math.min(most, x));

// Cool light through the trees or the window. Leave room for the torch
// and the red gate to register even on stages without environment lighting.
function dress({ scene, key, glow }, indoors) {
  scene.environmentIntensity = .12;
  scene.traverse(light => {
    if (light.isHemisphereLight) {
      light.color.set(0x879ed7);
      light.groundColor.set(indoors ? 0x6b3825 : 0x261626);
    } else if (light.isDirectionalLight && light !== key) {
      const rim = light.position.z < 0;
      light.position.set(5, rim ? 3 : 1, rim ? -6 : 5);
      light.color.set(rim ? 0x80d6ff : 0xa3c2ed);
      light.intensity = rim ? 4.2 : .38;
    } else if (light.isAmbientLight) light.intensity = .08;
  });
  key.position.set(-6, 4, 4);
  key.color.set(indoors ? 0xffbe83 : 0xadcfff);
  key.intensity = indoors ? 1.85 : 1.1;
  glow.color.set(NEON);
}

// Dust in the beam, ash in the clearing. Place each mote from time rather
// than integrating its velocity, so a scrubbed frame matches a live one.
function spores(scene, map, indoors) {
  const count = indoors ? 85 : 260;
  const positions = new Float32BufferAttribute(new Float32Array(count * 3), 3);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', positions);
  const motes = new Points(geometry, new PointsMaterial({
    color: indoors ? 0xffddac : 0xdaedff, map, size: indoors ? .085 : .14,
    transparent: true, depthWrite: false, toneMapped: false, blending: AdditiveBlending,
  }));
  motes.frustumCulled = false;
  scene.add(motes);
  return (t, light) => {
    const wind = indoors ? t * .25 : t + 1.4 * smooth(range(t, HIT, SHUT + .65));
    for (let i = 0; i < count; i++) {
      const drift = wind * (.23 + fract(i * .394) * .35);
      positions.setXYZ(i, (fract(i * .618034) - .5) * 21 + .42 * Math.sin(i + drift * 2) - drift,
        fract(i * .754877) * 11 - drift * .8 + .23 * Math.sin(i * 7 + wind), 6 - fract(i * .56984) * 15);
    }
    positions.needsUpdate = true;
    motes.material.opacity = (indoors ? .38 : .65) * light;
  };
}

// A soft round falloff, for the gate's glow and the bulbs' halos: a plane
// with a hard edge reads as a box.
function falloff() {
  return cachedTexture('falloff', 128, 128, ctx => {
    const fade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    fade.addColorStop(0, 'rgba(255,255,255,1)');
    fade.addColorStop(0.35, 'rgba(255,255,255,.45)');
    fade.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 128, 128);
  }, false);
}

// Mist lying low between the trunks, so the trees stand in something and the
// clearing has depth. Each bank drifts a little on its own; the one at the
// gate takes its red.
const MIST = [[-5.5, -5.5, 9, .1], [4.5, -6, 10, .09], [HOST.x, -7.4, 6, .16, NEON], [6.5, -9.5, 11, .12], [-1, -11.5, 13, .14], [0, -15, 22, .16], [-9, -12, 9, .12]];
function mist(map) {
  const banks = MIST.map(([x, z, width, opacity, color = 0x8ea0d6], i) => {
    const bank = new Sprite(new SpriteMaterial({ map, color, transparent: true, opacity, depthWrite: false, toneMapped: false }));
    bank.position.set(x, 0.45 + fract(i * 0.618) * 0.3, z);
    bank.scale.set(width, 1.5 + fract(i * 0.377) * 0.8, 1);
    return { bank, x, opacity, red: color === NEON };
  });
  return {
    banks: banks.map(({ bank }) => bank),
    drift(t, heat) {
      banks.forEach(({ bank, x, opacity, red }, i) => {
        bank.position.x = x + Math.sin(t * 0.17 + i * 1.9) * 0.7;
        bank.material.opacity = opacity * (0.85 + 0.15 * Math.sin(t * 0.4 + i)) * (red ? heat : 1);
      });
    },
  };
}

// Tinted glass stays on the wire even when the filament dies. The light
// that spills onto the floor follows the same pulse as the bulb above it.
function lights(scene, glowMap) {
  const string = new Group();
  const wire = [];
  const bulbs = [];
  const z = -1.6, count = 19;
  const socket = new MeshStandardMaterial({ color: 0x1c2420, roughness: 0.6 });
  const glass = new SphereGeometry(.067, 16, 12);
  const cap = new CylinderGeometry(.04, .048, .11, 8);
  for (let i = 0; i < count; i++) {
    const along = i / (count - 1);
    const x = -6.8 + along * 13.6;
    const y = 4.6 - Math.sin(along * Math.PI) * 1.43 + .08 * Math.sin(along * 16);
    wire.push(x, y, z);
    if (i === 0 || i === count - 1) continue;
    const colour = BULBS[i % BULBS.length];
    const material = new MeshStandardMaterial({ color: 0x161316, emissive: colour, roughness: .2 });
    const bulb = new Mesh(glass, material);
    bulb.scale.y = 1.85;
    bulb.position.y = -.16;
    const holder = new Mesh(cap, socket);
    holder.position.set(x, y - .04, z);
    holder.rotation.z = .45 * Math.sin(i * 2.65);
    const halo = new Sprite(new SpriteMaterial({ map: glowMap, color: colour, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false }));
    halo.position.set(0, -.16, .12);
    holder.add(bulb, halo);
    const spill = new Mesh(new PlaneGeometry(.9, 4.5), new MeshBasicMaterial({ map: glowMap, color: colour, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false }));
    spill.rotation.x = -Math.PI / 2;
    spill.position.set(x, .01, 1.45);
    string.add(holder, spill);
    bulbs.push({ material, halo, spill, phase: i * 1.91 });
  }
  const line = new BufferGeometry();
  line.setAttribute('position', new Float32BufferAttribute(wire, 3));
  string.add(new Line(line, new LineBasicMaterial({ color: 0x090c0b })));
  scene.add(string);
  return (t, power) => {
    bulbs.forEach(({ material, halo, spill, phase }, i) => {
      const start = COPY + i * SWEEP;
      const falter = Math.sin(t * 6.3 + phase) * Math.sin(t * 13.7 + phase * 2.3);
      const lit = t < COPY ? power * (.65 - .56 * smooth(range(falter, .42, .85)))
        : smooth(range(t, start, start + .065)) * (.92 + .8 * pulse(t, start, start + .26));
      material.emissiveIntensity = lit * 2.6;
      halo.material.opacity = .6 * lit;
      halo.scale.setScalar(.52 + lit * .48);
      spill.material.opacity = .14 * lit;
    });
  };
}

// The gate's lips, raw while it burns and scabbed over once it has cooled.
const RAW = 0x4a1118;
const SCAB = 0x1d0b0f;
// How tall the gate is, half its width as it stands, and how many times that
// the beast can force it.
const TALL = 2.65;
const WIDE = .29;
const GAPE = 1.6;
// The way the gate faces, out of the trunk.
const FACING = new Vector3(0, 0, 1);
// The host trunk's thickness `y` above the middle of the gate, and how far its
// bark stands out there, `x` across from the middle.
const hostGirth = y => girthAt(GATE.y + y);
const barkAt = (x, y) => Math.sqrt(Math.max(0, hostGirth(y) ** 2 - x * x)) - hostGirth(0);
// The most its roots spread the trunk there, as a share of its thickness.
const footSpread = y => .26 * (1 - (GATE.y + y) / HOST.height) ** 16;
// Half the gate's width `along` its height on `side` (-1 left, 1 right): a
// lens whose edge wanders, differently down each side, and pinches in above
// the middle.
const edgeAt = (side, along) => WIDE * Math.sin(clamp(along) * Math.PI) ** .7
  * (1 + .22 * Math.sin(along * 9 + side * 1.3) + .1 * Math.sin(along * 23 + side * 4))
  * (1 - .4 * Math.exp(-(((along - .62 - side * .02) / .07) ** 2)));
// How thick the lip is there, and how far from the edge its middle lies, in
// thicknesses: shut, the two lips overlap and leave a crease between them.
const LIP_APART = .75;
const lipAt = (side, along) => .028 + .07 * Math.sin(clamp(along) * Math.PI) ** .6 * (1 + .25 * Math.sin(along * 14 + side * 2));

// Ropes as one shape, `sides` round each: a rope runs through `points`, is
// `radius(i)` thick at each, and `lift(i)` is the way up off what it lies on.
function ropeGeometry(ropes, sides) {
  const corners = [], index = [];
  const tangent = new Vector3(), up = new Vector3(), across = new Vector3();
  for (const { points, radius, lift } of ropes) {
    const first = corners.length / 3;
    points.forEach((point, i) => {
      tangent.subVectors(points[Math.min(i + 1, points.length - 1)], points[Math.max(i - 1, 0)]).normalize();
      up.copy(lift(i));
      up.addScaledVector(tangent, -tangent.dot(up)).normalize();
      across.crossVectors(tangent, up);
      const r = radius(i);
      for (let k = 0; k < sides; k++) {
        const turn = k / sides * Math.PI * 2, c = Math.cos(turn) * r, s = Math.sin(turn) * r;
        corners.push(point.x + up.x * c + across.x * s, point.y + up.y * c + across.y * s, point.z + up.z * c + across.z * s);
        if (i === points.length - 1) continue;
        const a = first + i * sides + k, b = first + i * sides + (k + 1) % sides;
        index.push(a, b, a + sides, b, b + sides, a + sides);
      }
    });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(corners, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

// A shape that can be posed anywhere from shut to forced wide: `make(gape)`
// builds it at one width, and the mesh blends from its resting shape towards
// the shut one or the widest. Each of the three hugs the round of the trunk.
function gaping(make) {
  const shape = make(1);
  shape.morphAttributes.position = [make(0), make(GAPE)].map(posed => posed.getAttribute('position'));
  return shape;
}
const gapeTo = (mesh, gape) => {
  mesh.morphTargetInfluences[0] = Math.max(0, 1 - gape);
  mesh.morphTargetInfluences[1] = Math.max(0, (gape - 1) / (GAPE - 1));
};

// The gate's two lips at `gape` of its resting width: a thick rope of flesh
// down each side, the two meeting in a point past each end.
function lips(gape) {
  const count = 26;
  const along = i => mix(-.05, 1.05, i / (count - 1));
  return [-1, 1].map(side => ({
    points: Array.from({ length: count }, (_, i) => {
      const at = along(i), thick = lipAt(side, at);
      const x = side * (edgeAt(side, at) * gape + thick * LIP_APART), y = (at - .5) * TALL;
      return new Vector3(x, y, barkAt(x, y) + thick * .35);
    }),
    radius: i => (i === 0 || i === count - 1 ? .004 : lipAt(side, along(i))),
    lift: () => FACING,
  }));
}

// What has crept out of the gate: vines round the trunk from its lips, and
// roots down the trunk and out over the ground.
function growth() {
  const ropes = [];
  const outward = new Vector3();
  // A spot `off` the bark, `turn` round the trunk from the gate and `y` from
  // its middle.
  const onBark = (turn, y, off) => {
    const reach = hostGirth(y) * (1 + footSpread(y)) + off;
    return new Vector3(Math.sin(turn) * reach, y, Math.cos(turn) * reach - hostGirth(0));
  };
  const fromTrunk = point => outward.set(point.x, 0, point.z + hostGirth(0)).normalize();
  for (let i = 0; i < 12; i++) {
    const side = i % 2 ? 1 : -1, at = .1 + fract(i * .618 + .3) * .8, count = 14;
    const y = (at - .5) * TALL, start = side * Math.asin(clamp((edgeAt(side, at) + lipAt(side, at)) / hostGirth(y)));
    const sweep = side * (.7 + fract(i * .377) * 1.6), climb = (fract(i * .829) - .6) * 1.6, thick = .016 + fract(i * .27) * .02;
    const points = Array.from({ length: count }, (_, k) => {
      const s = k / (count - 1);
      return onBark(start + sweep * s + Math.sin(s * 7 + i) * .1 * s, y + climb * s * s + Math.sin(s * 5 + i * 2) * .06 * s, thick * (1 - s) * .4);
    });
    ropes.push({ points, radius: k => thick * (1 - k / (count - 1)) + .003, lift: k => fromTrunk(points[k]) });
  }
  // Roots leave the lower lips, spread as they run down the trunk and reach
  // out over the ground the way they were heading.
  for (let i = 0; i < 6; i++) {
    const side = i % 2 ? 1 : -1, at = .06 + fract(i * .618 + .1) * .3, down = 10, along = 10;
    const y = (at - .5) * TALL, start = side * Math.asin(clamp(edgeAt(side, at) / hostGirth(y)));
    const spread = side * (.25 + fract(i * .377 + .5) * 1.1), length = .5 + fract(i * .829) * 1.3, thick = .028 + fract(i * .27) * .026;
    const points = Array.from({ length: down }, (_, k) => {
      const s = k / (down - 1);
      return onBark(start + spread * s ** 1.5 + Math.sin(s * 6 + i) * .05, mix(y, -GATE.y + thick * .5, s), thick * .3);
    });
    const foot = points[down - 1];
    for (let k = 1; k <= along; k++) {
      const s = k / along, heading = start + spread + Math.sin(s * 4 + i * 1.7) * .4;
      points.push(new Vector3(foot.x + Math.sin(heading) * s * length, -GATE.y + thick * (1 - s) * .5 + .01, foot.z + Math.cos(heading) * s * length));
    }
    ropes.push({
      points,
      radius: k => thick * Math.min(1, .3 + k * .35) * (1 - .85 * (k / (points.length - 1)) ** 1.5),
      lift: k => (k < down ? fromTrunk(points[k]) : UP),
    });
  }
  return ropes;
}

// The gate: a wound in the trunk held open by two lips of wet flesh, the
// other side burning through a skin strung with sinew between them, vines
// creeping out of it over the bark and the ground, and the light it throws.
// Shut, the lips press into a scar that glows down its seam until it cools;
// the vines stay.
function gate(glowMap) {
  const crack = new Group();
  const fleshMap = paint(96, 384, (ctx, w, h) => {
    // White-hot down a wandering middle, red towards the lips and dark under them.
    const across = ctx.createLinearGradient(0, 0, w, 0);
    [[0, '#1c0308'], [.12, '#7a0c1e'], [.3, '#e8261f'], [.43, '#ff6a2c'], [.5, '#ffd9a0'], [.57, '#ff6a2c'], [.7, '#e8261f'], [.88, '#7a0c1e'], [1, '#1c0308']]
      .forEach(([at, colour]) => across.addColorStop(at, colour));
    ctx.fillStyle = across;
    for (let y = 0; y < h; y += 2) {
      ctx.setTransform(1, 0, 0, 1, (Math.sin(y * .045) * .07 + Math.sin(y * .13 + 1) * .03) * w, 0);
      ctx.fillRect(-w, y, w * 3, 2);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let i = 0; i < 26; i++) {
      const x = fract(i * .618) * w, y = fract(i * .377) * h, r = 5 + fract(i * .829) * 12;
      const clot = ctx.createRadialGradient(x, y, 0, x, y, r);
      clot.addColorStop(0, 'rgba(110,8,26,.5)');
      clot.addColorStop(1, 'rgba(110,8,26,0)');
      ctx.fillStyle = clot;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // Sinew strung from lip to lip at every slant, and finer threads webbed
    // between the strands.
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(34,3,10,.85)';
    const strand = (x0, y0, x1, y1, bow, width) => {
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + bow, x1, y1);
      ctx.stroke();
    };
    for (let i = 0; i < 8; i++) {
      const from = h * (.04 + fract(i * .618 + .2) * .92), to = from + (fract(i * .377) - .5) * h * .34;
      strand(0, from, w, to, (fract(i * .829) - .5) * h * .1, 2 + fract(i * .27) * 3);
    }
    for (let i = 0; i < 12; i++) {
      const x = w * (.15 + fract(i * .377 + .4) * .7), y = h * fract(i * .618 + .7);
      strand(x, y, x + (fract(i * .829) - .5) * w * .9, y + (fract(i * .27) - .5) * h * .16, 0, 1.2);
    }
  });
  // Brighter patches that rise through the skin, so it is never still.
  const plasmaMap = paint(64, 128, (ctx, w, h) => {
    for (let i = 0; i < 14; i++) {
      const x = fract(i * .618) * w, y = fract(i * .377) * h, r = 8 + fract(i * .829) * 14;
      // Drawn again past each edge, so the patches wrap.
      for (const [dx, dy] of [[0, 0], [0, -h], [0, h], [-w, 0], [w, 0]]) {
        const patch = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        patch.addColorStop(0, 'rgba(255,214,160,.55)');
        patch.addColorStop(1, 'rgba(255,214,160,0)');
        ctx.fillStyle = patch;
        ctx.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
    }
  });
  plasmaMap.wrapS = plasmaMap.wrapT = RepeatWrapping;
  // The seam's glow: brightest in the middle and broken along its length.
  const cinderMap = paint(4, 128, (ctx, w, h) => {
    for (let y = 0; y < h; y += 3) {
      ctx.fillStyle = 'rgba(255,255,255,' + Math.sin(y / h * Math.PI) ** 1.5 * (.25 + .75 * fract(Math.sin(y * 12.9898) * 43758.5453) ** 2) + ')';
      ctx.fillRect(0, y, w, 3);
    }
  });

  // A strip up the bark and round it, `tall` high and `across` faces wide:
  // `half(side, along, y)` is half its width, `off(along, y)` how far it
  // stands off the trunk, and `span` how much of its map's width it shows.
  const strip = (tall, across, half, off, span = 1) => {
    const rows = 24, spots = [], uvs = [], index = [];
    for (let i = 0; i <= rows; i++) {
      const along = i / rows, y = (along - .5) * tall;
      for (let k = 0; k <= across; k++) {
        const u = k / across * 2 - 1, x = u * half(Math.sign(u), along, y);
        spots.push(x, y, barkAt(x, y) + off(along, y));
        uvs.push(.5 + (k / across - .5) * span, along);
        if (i === rows || k === across) continue;
        const a = i * (across + 1) + k, above = a + across + 1;
        index.push(a, a + 1, above, a + 1, above + 1, above);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(spots, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    geometry.setIndex(index);
    return geometry;
  };
  const lit = (map, color) => new MeshBasicMaterial({ map, color, transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
  const skin = gaping(gape => strip(TALL, 4, (side, along) => edgeAt(side, along) * gape + .02, () => .012));
  const inside = new Mesh(skin, new MeshBasicMaterial({ map: fleshMap, toneMapped: false }));
  const plasma = new Mesh(skin, lit(plasmaMap, 0xffffff));
  plasma.position.z = .004;
  // Where the two lips cross once shut, out from the bark.
  const crease = (.35 + Math.sqrt(1 - LIP_APART ** 2)) * 1.02;
  const thinner = along => Math.min(lipAt(-1, along), lipAt(1, along));
  const cinder = new Mesh(strip(TALL, 2, (side, along) => thinner(along) * .3, along => thinner(along) * crease), lit(cinderMap, 0xffa868));
  // Its light on the bark round it, which the lips and vines stand dark
  // against, and pooled on the ground at the foot of the tree. The light on
  // the bark stands clear of the roots the trunk spreads into.
  const shine = new Mesh(strip(TALL * 1.6, 12, (side, along, y) => hostGirth(y) * .98, (along, y) => .004 + hostGirth(y) * footSpread(y), .7), lit(glowMap, NEON));
  const pool = new Mesh(new PlaneGeometry(3.6, 2.6), lit(glowMap, NEON));
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0, .02 - GATE.y, .7);

  const flesh = new MeshStandardMaterial({ color: RAW, roughness: .35, envMapIntensity: .5, emissive: 0xff2030, emissiveIntensity: 0 });
  const raw = new Color(RAW);
  const mouth = new Mesh(gaping(gape => ropeGeometry(lips(gape), 8)), flesh);
  const sinew = new MeshStandardMaterial({ color: 0x2a0a10, roughness: .7, envMapIntensity: .4, emissive: 0xff2030, emissiveIntensity: 0 });
  const vines = new Mesh(ropeGeometry(growth(), 5), sinew);

  // Its glow in the air round the tree, from behind the trunk.
  const halo = new Mesh(new PlaneGeometry(2.9, 5.4), lit(glowMap, NEON));
  halo.position.z = -hostGirth(0);
  // The light from inside it: on the flanks of its lips, the vines and
  // whatever goes through.
  const lamp = new PointLight(0xff4030, 0, 6, 2);
  lamp.position.z = .05;
  crack.add(halo, shine, pool, vines, inside, plasma, mouth, cinder, lamp);
  crack.position.copy(GATE);
  return {
    crack,
    // `open` is how wide it stands, `surge` how hard it strains, `heat` how
    // hot it still burns and `jolt` the shudder that runs through its lips.
    pose(t, open, surge, heat, jolt) {
      const throb = .6 + Math.sin(t * 2.1) * .14 + Math.sin(t * 13) * .05;
      const gape = Math.min(GAPE, open * (1 + Math.sin(t * 2.1) * .07 + surge * .3));
      for (const part of [mouth, inside, plasma]) gapeTo(part, gape);
      // Pressed together, the lips can only bulge.
      mouth.scale.set(1 - Math.abs(jolt) * .12, 1 + jolt * .03, 1 + jolt * .8);
      flesh.color.setHex(SCAB).lerp(raw, heat);
      flesh.roughness = mix(.65, .35, heat);
      flesh.emissiveIntensity = heat * (.05 + throb * .1 + surge * .25);
      sinew.emissiveIntensity = heat * (.03 + throb * .05 + surge * .12);
      shine.material.opacity = heat * (.5 + throb * .5 + surge * .4);
      pool.material.opacity = heat * (.16 + throb * .14 + surge * .2);
      inside.visible = plasma.visible = gape > .01;
      inside.material.color.setScalar(.75 + throb * .4 + surge * .3);
      plasma.material.opacity = .35 + .1 * Math.sin(t * 13) + surge * .3;
      plasmaMap.offset.set(Math.sin(t * .9) * .08, -t * .45);
      cinder.visible = gape < .25 && heat > .01;
      cinder.material.opacity = heat * (1 - gape * 4) * (.7 + .3 * Math.sin(t * 31));
      // White-hot and wide as the lips meet, then a thread that dies from its ends.
      cinder.scale.set(.5 + 1.2 * heat ** 4, .35 + .65 * heat, 1);
      halo.material.opacity = throb * clamp(open) + surge * .5;
      lamp.intensity = heat * (.5 + throb * .6 + surge * 1.2);
    },
  };
}

// Letter the host's actual status, including queued merges. Draw once at
// large size, then let the camera move past it on the landing beat.
function titleCard(word, portrait) {
  const text = word.toUpperCase();
  const split = portrait && text.length > 14 ? text.lastIndexOf(' ', Math.ceil(text.length / 2)) : -1;
  const lines = split > 0 ? [text.slice(0, split), text.slice(split + 1)] : [text];
  return paint(1792, lines.length === 1 ? 416 : 660, (ctx, w, h) => {
    const family = getComputedStyle(document.documentElement).getPropertyValue('--upside-down-serif') || 'Georgia, serif';
    ctx.font = `bold 260px ${family}`;
    const widest = Math.max(...lines.map(line => ctx.measureText(line).width));
    const size = Math.min(260, 260 * (w - 220) / widest);
    ctx.font = `bold ${size}px ${family}`;
    const width = widest * size / 260;
    const { actualBoundingBoxAscent, actualBoundingBoxDescent } = ctx.measureText(text);
    const leading = (lines.length - 1) * size;
    const y = (h + actualBoundingBoxAscent - actualBoundingBoxDescent - leading) / 2;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.shadowColor = '#ff1324';
    ctx.fillStyle = '#210309';
    for (const [blur, line, color] of [[48, 14, '#970512'], [14, 9, '#ff2132'], [4, 4, '#ff9581']]) {
      ctx.shadowBlur = blur;
      ctx.lineWidth = line;
      ctx.strokeStyle = color;
      lines.forEach((label, i) => ctx.strokeText(label, w / 2, y + i * size));
    }
    ctx.shadowBlur = 0;
    lines.forEach((label, i) => ctx.fillText(label, w / 2, y + i * size));
    ctx.fillStyle = '#ff554b';
    ctx.shadowBlur = 12;
    for (const side of [-1, 1]) ctx.fillRect((w - width) / 2, h / 2 + side * (leading / 2 + size * .39 + 20), width, 4);
  });
}

// Keep the backdrop behind the retreating page mask. Its horizon stays
// above the actors' feet, even in the taller framing of a narrow window.
function createSet(stage, spec, word = spec.title) {
  const { scene, camera, canvas, warm, dispose } = stage;
  const indoors = spec === SCENES.pr;
  dress(stage, indoors);
  scene.add(camera);
  const images = [];
  const artwork = file => {
    const image = new Image();
    image.src = new URL(file, import.meta.url).href;
    images.push(image.decode());
    return image;
  };
  const load = file => {
    const map = new CanvasTexture(artwork(file));
    map.colorSpace = SRGBColorSpace;
    return map;
  };
  const plane = new PlaneGeometry(1, 1);
  const map = load(indoors ? 'relay.webp' : 'woods.webp');
  const backdrop = new Mesh(plane, new MeshBasicMaterial({ map, toneMapped: false }));
  if (!indoors) {
    // The roots occupy the gate's depth, so they move against the distant
    // trees as the camera closes on the throw. Keep the top out of shot.
    const trunk = new Mesh(plane, new MeshBasicMaterial({ map: load('roots.webp'), transparent: true, toneMapped: false, depthWrite: false }));
    const height = Math.max(HOST.height, 3.8 + (camera.position.z - HOST.z) * .33);
    trunk.scale.set(5.9, height, 1);
    trunk.position.set(HOST.x - .17, height / 2 - 1.05, HOST.z);
    scene.add(trunk);
  }
  const depth = 56, span = 2 * Math.tan(camera.fov * Math.PI / 360);
  const width = Math.max(camera.aspect, indoors ? 1.43 : 1.65);
  const lift = .1 * (1 - range(camera.aspect, .35, .8));
  const glowMap = falloff();
  const air = spores(scene, glowMap, indoors);
  // A light attached to the distant mast or the storm cloud, so even a
  // tight crop and a moving camera keep its glow on the source.
  const beacon = new Mesh(plane, new MeshBasicMaterial({ map: glowMap, color: NEON, transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false }));
  beacon.position.set(indoors ? .064 : -.13, indoors ? .323 : .29, .05);
  beacon.scale.set(indoors ? .065 : .56, indoors ? .095 : .63, 1);
  backdrop.add(beacon);
  const lettering = titleCard(word, camera.aspect < 1);
  const card = new Mesh(plane, new MeshBasicMaterial({ map: lettering, transparent: true, depthWrite: false, depthTest: false, toneMapped: false }));
  card.renderOrder = 10;
  card.position.set(0, span * .33, -1);
  camera.add(backdrop, card);
  let disposed = false;
  return {
    glowMap, portrait: artwork('portrait.webp'),
    update(t, push, power, flash) {
      const size = span * depth * (1.035 + push * .045);
      backdrop.scale.set(width * size, (1 + 2 * lift) * size, 1);
      backdrop.position.set((.25 - camera.position.x) * 1.7, lift * size + (2.7 - camera.position.y) * 1.5, -depth);
      backdrop.material.color.setRGB(power + flash * .5, power, .19 + .81 * power);
      beacon.material.opacity = flash;
      air(t, power + .4 * flash);
      const { word, reveal } = spec.pose(t);
      // The PR doors clip the whole canvas, so fade the lettering before
      // they close across it.
      const opacity = word.opacity * (reveal ? 1 - smooth(range(reveal[1], 0, 12)) : 1);
      const scale = span * Math.min(camera.aspect * .87, 1.08) * (.94 + .06 * out(range(t, spec.lands, spec.lands + 1.25)));
      card.visible = opacity > 0;
      card.material.opacity = opacity;
      card.scale.set(scale, scale * lettering.image.height / lettering.image.width, 1);
    },
    play(render, textures) {
      const ready = Promise.all(images).then(() => {
        if (!disposed) return warm(() => render(0));
      });
      return { ready, canvas, render, masksPage: !indoors, dispose() { disposed = true; dispose(textures); } };
    },
  };
}

// Soften and spread the shadow as a foot leaves the ground. Unlike a
// shadow map, this contact cue also survives software rendering.
function ground(scene, map, root, width, feet = []) {
  const shadow = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map, color: 0x02020a, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);
  const contacts = feet.map(() => {
    const patch = new Mesh(shadow.geometry, shadow.material.clone());
    scene.add(patch);
    return patch;
  });
  return () => {
    const { x, y, z } = root.position;
    shadow.position.set(x, .02, z + .05);
    shadow.visible = root.visible;
    shadow.scale.set(width + y, width * .7 + y, 1);
    shadow.material.opacity = .96 * (1 - clamp(y * 1.7));
    contacts.forEach((patch, i) => {
      const foot = feet[i];
      foot.localToWorld(patch.position.set(0, 0, .062));
      const lift = patch.position.y;
      patch.position.y = .008;
      patch.rotation.set(-Math.PI / 2, root.rotation.y + foot.rotation.y, 0, 'YXZ');
      patch.scale.set(.48 + lift, .82 + lift, 1);
      patch.material.opacity = .95 * (1 - clamp(lift * 6));
    });
  };
}

// Walkie-talkie static and hot fragments of the gate.
function burstParts() {
  const white = new MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const cyan = new MeshBasicMaterial({ color: 0x9fe8ff, toneMapped: false });
  const red = new MeshBasicMaterial({ color: 0xff4a5a, toneMapped: false });
  const ember = new MeshBasicMaterial({ color: 0xffb0a0, toneMapped: false });
  const gold = new MeshBasicMaterial({ color: 0xffd36a, toneMapped: false });
  return {
    static: { geometry: new BoxGeometry(1, .18, .18), materials: [white, cyan, white], size: .026 },
    ember: { geometry: new OctahedronGeometry(1, 0), materials: [red, ember, red], size: .034 },
    spark: { geometry: new OctahedronGeometry(1, 0), materials: [gold, white, ember], size: .022 },
    cinder: { geometry: new OctahedronGeometry(1, 0), materials: [white, ember, white], size: .018 },
  };
}

// A skin over a grid of points: `point(u, v, out)` is the spot `u` of the way
// along and `v` of the way round (or across, for an open sheet).
function gridSkin(rows, cols, point, { closed = true, flip = false } = {}) {
  const spots = [], uvs = [], index = [];
  const at = new Vector3();
  for (let i = 0; i <= rows; i++) {
    for (let k = 0; k <= cols; k++) {
      point(i / rows, k / cols, at);
      spots.push(at.x, at.y, at.z);
      uvs.push(k / cols, i / rows);
      if (i === rows || k === cols) continue;
      const a = i * (cols + 1) + k, b = a + cols + 1;
      if (flip) index.push(a, b, a + 1, a + 1, b, b + 1);
      else index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(spots, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  if (closed) {
    // The first and last columns are the same spots: share their normals, so
    // the seam does not show.
    const normal = geometry.getAttribute('normal');
    for (let i = 0; i <= rows; i++) {
      const a = i * (cols + 1), b = a + cols;
      const x = normal.getX(a) + normal.getX(b), y = normal.getY(a) + normal.getY(b), z = normal.getZ(a) + normal.getZ(b);
      const length = Math.hypot(x, y, z) || 1;
      normal.setXYZ(a, x / length, y / length, z / length);
      normal.setXYZ(b, x / length, y / length, z / length);
    }
  }
  return geometry;
}

// A value along [0, 1] through `stops` of [at, value], easing between them.
const easeThrough = stops => u => {
  let i = 1;
  while (i < stops.length - 1 && u > stops[i][0]) i += 1;
  const [a, from] = stops[i - 1], [b, to] = stops[i];
  return mix(from, to, smooth(clamp((u - a) / (b - a))));
};

// A bone of a limb along +x from its joint: `radius(u, a)` is how thick it is
// `u` of the way along, at `a` round it from +y, the inside of the bend.
function boneSkin(length, radius, rows = 14, sides = 12) {
  return gridSkin(rows, sides, (u, v, out) => {
    const a = v * Math.PI * 2, r = radius(u, a);
    out.set(u * length, Math.cos(a) * r, Math.sin(a) * r);
  });
}

// A part of the trunk lofted up its own y from `from` to `to`: `half(u)` and
// `deep(u)` are half its width and depth, `nudge(u)` how far forward its middle
// sits, and `swell(u, a)` scales the skin at `a` round from the front. The
// seam runs down the back.
function trunkSkin(from, to, half, deep, nudge, swell, rows = 26, sides = 32) {
  return gridSkin(rows, sides, (u, v, out) => {
    const a = (v - .5) * Math.PI * 2, s = swell ? swell(u, a) : 1;
    out.set(Math.sin(a) * half(u) * s, mix(from, to, u), Math.cos(a) * deep(u) * s + (nudge ? nudge(u) : 0));
  });
}

const UPPER_ARM = .32;
const FORE_ARM = .3;
const THIGH = .38;
const SHIN = .38;
const HIP = .9;
// From the floor to where the shin enters the trainer's collar.
const ANKLE = .17;
// Distance from the wrist to the middle of the walkie-talkie.
const RADIO_GRIP = .058;

// One limb of two bones for bendLimb, each lying along +x from its joint and
// tapering from `r0` at the mount through `r1` at the joint to `r2`. `shaft`
// and `joint` can shape the bones and the ball between them in its place.
const limbTube = (length, from, to) => new CylinderGeometry(to, from, length, 12).rotateZ(-Math.PI / 2).translate(length / 2, 0, 0);
const limbBall = r => new SphereGeometry(r, 12, 8);
function jointedLimb(parent, upper, fore, side, [r0, r1, r2], material, { shaft = limbTube, joint = limbBall } = {}) {
  const bone = (length, from, to) => {
    const piece = new Mesh(shaft(length, from, to), material);
    piece.castShadow = true;
    return piece;
  };
  const mount = new Group(), shoulder = new Group(), elbow = new Group(), grip = new Object3D();
  elbow.position.x = upper;
  grip.position.x = fore;
  elbow.add(bone(fore, r1, r2), new Mesh(joint(r1), material), grip);
  shoulder.add(bone(upper, r0, r1), elbow);
  mount.add(shoulder);
  parent.add(mount);
  return { side, mount, shoulder, elbow, grip, upper, fore };
}

// The search party's radio operator. The hands and feet lead each pose,
// with the curls, cap and canvas pack following a beat behind.
const kidChance = n => fract(Math.sin(n * 127.1 + 311.7) * 43758.5453);

// The top square of the atlas is skin. The strip underneath holds the lips,
// iris and lids. Bend the two halves of a feature round the same opening so
// the lashes meet in a blink and the corners of the mouth never come apart.
function kidPortrait(atlas) {
  const map = paint(512, 512, () => {});
  const ctx = map.image.getContext('2d');
  ctx.translate(256, 0);
  const eye = ctx.createRadialGradient(95, 200, 3, 95, 200, 46);
  eye.addColorStop(0, '#f4e0ce');
  eye.addColorStop(.65, '#d9c4b3');
  eye.addColorStop(1, '#a26852');
  const teeth = ctx.createLinearGradient(-62, 0, 62, 0);
  teeth.addColorStop(0, '#7f4b43');
  teeth.addColorStop(.4, '#f0dfc8');
  teeth.addColorStop(.6, '#f0dfc8');
  teeth.addColorStop(1, '#7f4b43');
  function contour(source, start, width, edge) {
    ctx.beginPath();
    for (const side of [-1, 1]) {
      const row = side < 0 ? 512 : 560;
      for (let i = 0; i < width; i += 4) {
        const dx = side < 0 ? i : width - i - 4;
        const x = start + dx, y = edge(x + 2, side);
        ctx.drawImage(atlas, source + dx, row, 4, 48, x, side < 0 ? y - 48 : y, 4, 48);
        ctx.lineTo(x + 2, y);
      }
    }
    ctx.clip();
  }
  function draw({ blink, smile, jaw, brow, lookX, lookY, wide, worry }) {
    // The throw is posed once, before decoding, to find the release point.
    if (!atlas.naturalWidth) return;
    ctx.drawImage(atlas, 0, 0, 512, 512, -256, 0, 512, 512);
    const grin = Math.max(0, smile);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side, 1);
      const shut = clamp(blink * (1.06 + .12 * grin));
      const top = -17 - 6 * wide - 5 * lookY - 4 * Math.min(0, brow) + 2 * side * worry;
      const bottom = 11 - grin * 5 - 3 * lookY;
      contour(256, 22, 160, (x, lid) => {
        const u = (x - 96) / 45;
        const arch = Math.max(0, 1 - u * u);
        return 203 - 4 * u + arch * mix(lid < 0 ? top * (1 - .18 * u) : bottom, 7 - 5 * grin, shut);
      });
      ctx.fillStyle = eye;
      ctx.fillRect(40, 155, 114, 70);
      const x = 93 + side * lookX * 11, y = 200 - lookY * 7 - 2 * grin;
      ctx.drawImage(atlas, 192, 512, 64, 64, x - 26, y - 23, 52, 46);
      const shadow = ctx.createLinearGradient(0, 203 + top, 0, 199);
      shadow.addColorStop(0, '#351610ad');
      shadow.addColorStop(1, '#35161000');
      ctx.fillStyle = shadow;
      ctx.fillRect(40, 155, 114, 70);
      ctx.fillStyle = '#fff9e9';
      ctx.beginPath();
      ctx.arc(x - side * 7, y - 5, 3.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.save();
    ctx.scale(.97 + .12 * grin - .24 * jaw * (1 - grin), 1);
    const gap = 1 + 26 * jaw + 8 * grin ** 2;
    contour(0, -96, 192, (x, lip) => {
      const u = bound(x / 72, 1), arch = 1 - u * u;
      return 347 - 12 * smile * u * u + 3 * u * grin - 4 * grin
        + (lip < 0 ? -.27 : .73) * gap * arch;
    });
    ctx.fillStyle = '#381520';
    ctx.fillRect(-80, 304, 160, 92);
    ctx.fillStyle = '#9b4543';
    ctx.beginPath();
    ctx.ellipse(0, 354 + gap * .69, 42, 14, 0, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = teeth;
    for (let i = -4; i < 4; i++) {
      const x = (i + .5) * 15;
      ctx.beginPath();
      ctx.roundRect(x - 7.5, 322 - .0025 * x * x, 15, 23 + 2 * grin, 3);
      ctx.fill();
    }
    ctx.restore();
    map.needsUpdate = true;
  }
  return { map, draw };
}

// Corduroy: wide wales down the leg with a dark groove between them.
function paintCord() {
  const map = paint(64, 16, (ctx, w, h) => {
    ctx.fillStyle = '#74563e';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) {
      const x = i * w / 4, shade = ctx.createLinearGradient(x, 0, x + w / 4, 0);
      shade.addColorStop(0, 'rgba(36,18,6,.2)');
      shade.addColorStop(.3, 'rgba(255,220,170,.08)');
      shade.addColorStop(.7, 'rgba(0,0,0,0)');
      shade.addColorStop(1, 'rgba(36,18,6,.2)');
      ctx.fillStyle = shade;
      ctx.fillRect(x, 0, w / 4, h);
    }
  });
  map.wrapS = map.wrapT = RepeatWrapping;
  map.repeat.set(10, 1);
  return map;
}

// The mesh at the back of the cap: blue net with the dark showing through.
function paintCapMesh() {
  const map = paint(32, 32, (ctx, w, h) => {
    ctx.fillStyle = '#315583';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(8,14,56,.55)';
    for (const [x, y] of [[8, 8], [24, 24]]) {
      ctx.beginPath();
      ctx.arc(x, y, 5.2, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  map.wrapS = map.wrapT = RepeatWrapping;
  map.repeat.set(24, 6);
  return map;
}

// A tapered lock, bending away from the head and turning back at the tip.
function curlShape() {
  return gridSkin(19, 7, (u, v, out) => {
    const turn = u * Math.PI * 2.66, round = v * Math.PI * 2 + u * 1.8;
    const thick = .46 * Math.sin(Math.PI * u) ** .55 * (1 - .48 * u);
    out.set(.4 * Math.sin(turn) + Math.cos(round) * thick,
      1 - 2.16 * u - .19 * Math.sin(turn), .27 * Math.sin(u * Math.PI) - .24 * Math.cos(turn) + Math.sin(round) * thick * .63);
  });
}

// Keep the six face UVs for the radio grille, but let the rim light roll
// around the edges of the casing and the stuffed pockets of the rucksack.
function softBox(w, h, d, r) {
  const shape = new BoxGeometry(w, h, d, 10, 12, 8);
  const pos = shape.getAttribute('position'), normals = shape.getAttribute('normal');
  const at = new Vector3(), inside = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    at.fromBufferAttribute(pos, i);
    inside.set(bound(at.x, w / 2 - r), bound(at.y, h / 2 - r), bound(at.z, d / 2 - r));
    at.sub(inside).normalize();
    normals.setXYZ(i, at.x, at.y, at.z);
    inside.addScaledVector(at, r);
    pos.setXYZ(i, inside.x, inside.y, inside.z);
  }
  return shape;
}

function createKid(scene, camera, atlas) {
  const lambert = (color, extra = {}) => new MeshStandardMaterial({ color, roughness: .82, emissive: color, emissiveIntensity: .045, ...extra });
  const denim = cachedTexture('denim', 256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#bbbfc7';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 3800; i++) {
      ctx.fillStyle = i % 2 ? '#ffffff36' : '#0e1e3550';
      ctx.fillRect(kidChance(i) * w, kidChance(i + .3) * h, 1, 2);
    }
  });
  const cordMap = paintCord(), meshMap = paintCapMesh();
  const seatMap = cordMap.clone();
  seatMap.repeat.set(19, 1);
  seatMap.needsUpdate = true;
  const skin = lambert(0xd99b79, { roughness: .74, emissiveIntensity: .075 });
  const jersey = cachedTexture('jersey', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#53736b';
    ctx.fillRect(0, 0, w, h);
    for (const [y, height, color] of [[63, 4, '#d2c9a4'], [71, 13, '#bd5433'], [84, 9, '#dc9638'], [93, 8, '#edd69e'], [106, 4, '#213d4b'], [245, 3, '#344a44']]) {
      ctx.fillStyle = color;
      ctx.fillRect(0, y, w, height);
    }
    ctx.globalAlpha = .27;
    ctx.drawImage(denim.image, 0, 0, w, h);
    const shade = ctx.createRadialGradient(128, 110, 5, 128, 110, 54);
    shade.addColorStop(0, '#1d182900');
    shade.addColorStop(1, '#1d1829');
    ctx.globalAlpha = .48;
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
  });
  const tee = lambert(0xffffff, { map: jersey, emissiveMap: jersey });
  const teeDark = lambert(0x37483a);
  const coat = lambert(0x688dab, { map: denim, side: DoubleSide });
  const coatDark = lambert(0x243c56, { side: DoubleSide });
  const coatLight = lambert(0x7395af, { map: denim, side: DoubleSide });
  const cord = lambert(0xb58d60, { map: denim, side: DoubleSide });
  const cords = new MeshStandardMaterial({ map: cordMap, roughness: .9, emissive: 0xffffff, emissiveMap: cordMap, emissiveIntensity: .1 });
  const seatCords = new MeshStandardMaterial({ map: seatMap, roughness: .9, emissive: 0xffffff, emissiveMap: seatMap, emissiveIntensity: .1 });
  const cordsDark = lambert(0x50341a, { emissiveIntensity: .1 });
  const white = lambert(0xcfc6ac, { map: denim });
  const rubber = lambert(0x887763);
  const navy = lambert(0x253e62);
  const red = lambert(0xa81c1c, { emissiveIntensity: .1 });
  const brass = lambert(0xd0a44a);
  const strands = cachedTexture('strands', 128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#afa09a';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 130; i++) {
      ctx.strokeStyle = i % 3 ? '#fbe1b463' : '#2c1615bb';
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.bezierCurveTo(i - 5, 45, i + 5, 90, i + 2, h);
      ctx.stroke();
    }
  });
  const hairDark = lambert(0xffffff, { map: strands, roughness: .97, emissive: 0x301912 });
  const hairLight = lambert(0xffffff, { map: strands, roughness: .95, emissive: 0x6c361f, emissiveIntensity: .09 });
  // Sun-faded camp patch on the foam front, stitched round the edge.
  const patch = cachedTexture('camp', 384, 256, (ctx, w, h) => {
    ctx.drawImage(denim.image, 0, 0, w, h);
    ctx.translate(w / 2, 171);
    ctx.beginPath();
    ctx.ellipse(0, 0, 89, 56, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#233751';
    ctx.lineWidth = 16;
    ctx.stroke();
    ctx.strokeStyle = '#d7c39a';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.clip();
    ['#c2472e', '#e06f39', '#ffb94e', '#f6d884'].forEach((ink, i) => {
      ctx.fillStyle = ink;
      ctx.fillRect(-90, -58 + 19 * i, 180, 19);
    });
    ctx.fillStyle = '#263650';
    ctx.beginPath();
    ctx.moveTo(-90, 0);
    for (const [x, y] of [[-63, -12], [-39, 6], [-7, -29], [31, 10], [52, -9], [90, 7], [90, 60], [-90, 60]]) ctx.lineTo(x, y);
    ctx.fill();
    ctx.fillStyle = '#d7c39a';
    ctx.fillRect(-52, 25, 104, 5);
  });
  const capWhite = lambert(0xffefd6, { map: patch, side: DoubleSide });
  const capBlue = new MeshStandardMaterial({ map: meshMap, roughness: .8, side: DoubleSide, emissive: 0xffffff, emissiveMap: meshMap, emissiveIntensity: .12 });
  const capBand = lambert(0x213755);
  const capRed = lambert(0xbd3528, { map: denim, emissiveIntensity: .06, vertexColors: true, side: DoubleSide });
  const pack = lambert(0x878c5d, { map: denim });
  const packDark = lambert(0x465039, { map: denim });
  const strapDark = lambert(0x76412b, { roughness: .56 });
  const shadowy = mesh => { mesh.castShadow = mesh.receiveShadow = true; return mesh; };
  const at = new Vector3();

  const root = new Group();
  const hips = new Group();
  hips.position.y = HIP;
  root.add(hips);
  // The seat of the trousers, closed underneath.
  hips.add(shadowy(new Mesh(trunkSkin(-.071, .1,
    easeThrough([[0, 0], [.16, .154], [.4, .218], [.6, .22], [1, .19]]),
    easeThrough([[0, 0], [.16, .098], [.4, .139], [.6, .149], [1, .132]]), null, null, 18, 28), seatCords)));
  const spine = new Group();
  spine.position.y = .04;
  hips.add(spine);
  const chest = new Group();
  chest.position.y = .1;
  spine.add(chest);

  // The shirt bunches just above the waistband.
  chest.add(shadowy(new Mesh(trunkSkin(-.149, .535,
    easeThrough([[0, .232], [.16, .235], [.3, .203], [.6, .211], [.86, .2], [1, .1]]),
    easeThrough([[0, .188], [.18, .194], [.28, .168], [.6, .175], [.86, .14], [1, .09]]), null,
    (u, a) => 1 + .028 * Math.sin(13 * a + u * 6) + .05 * (1 - u) ** 2 * Math.cos(45 * u + 3 * a), 40, 48), tee)));
  const neckline = new Mesh(new TorusGeometry(.094, .02, 8, 20), teeDark);
  neckline.rotation.x = Math.PI / 2;
  neckline.position.y = .535;
  neckline.scale.set(1.06, .94, 1);
  chest.add(neckline);

  // The jacket over it: open down the front and wider open at the hem, with
  // a dark band down each front edge and round the hem, a patch pocket low on
  // each side with a snap on its flap, and a pointed cord collar.
  const COAT_FROM = -.045, COAT_TO = .53;
  const coatHalf = easeThrough([[0, .251], [.13, .269], [.38, .239], [.69, .258], [.86, .268], [1, .15]]);
  const coatDeep = easeThrough([[0, .211], [.12, .233], [.35, .195], [.62, .214], [.86, .19], [1, .125]]);
  const gape = u => .39 + .2 * (1 - u) + .055 * Math.cos(7 * u);
  // A spot on the jacket `a` round from the front at height `y`, `lift` off it.
  const onCoat = (a, y, lift, out) => {
    const u = clamp((y - COAT_FROM) / (COAT_TO - COAT_FROM));
    // Folds run into the open hem and bunch under the straps. The pocket
    // flaps and stitching use the same surface as the fabric.
    lift += .011 * Math.sin(13 * a + 4 * u) + .009 * Math.sin(5 * a + 22 * u);
    lift += .006 * Math.cos(28 * a - 7 * u) * (1 - u);
    return out.set(Math.sin(a) * (coatHalf(u) + lift), y, Math.cos(a) * (coatDeep(u) + lift));
  };
  chest.add(shadowy(new Mesh(gridSkin(32, 68, (u, v, out) => {
    const open = gape(u);
    onCoat(mix(open, Math.PI * 2 - open, v), mix(COAT_FROM, COAT_TO, u), 0, out);
  }, { closed: false }), coat)));
  [-1, 1].forEach(side => {
    chest.add(new Mesh(gridSkin(26, 6, (u, v, out) => {
      const a = side * (gape(u) + .03), round = v * Math.PI * 2;
      onCoat(a, mix(COAT_FROM - .02, COAT_TO - .05, u), .004 + Math.cos(round) * .011, out);
      out.x += Math.cos(a) * Math.sin(round) * .024;
      out.z -= Math.sin(a) * Math.sin(round) * .024;
    }), coatDark));
    chest.add(new Mesh(gridSkin(9, 8, (u, v, out) => onCoat(side * mix(.74, 1.29, v), mix(.004, .146, u), .007, out), { closed: false }), coatLight));
    chest.add(new Mesh(gridSkin(4, 8, (u, v, out) => onCoat(side * mix(.72, 1.3, v), mix(.092 + .042 * Math.abs(v - .5), .159, u), .016, out), { closed: false }), coatDark));
    const snap = new Mesh(new SphereGeometry(.012, 8, 6), brass);
    onCoat(side * 1.01, .115, .022, snap.position);
    chest.add(snap);
    for (let i = 0; i < 5; i++) {
      const stud = new Mesh(snap.geometry, brass);
      const u = .1 + i * .18;
      onCoat(side * (gape(u) + .03), mix(COAT_FROM - .02, COAT_TO - .05, u), .016, stud.position);
      stud.scale.setScalar(.74);
      chest.add(stud);
    }
  });
  chest.add(new Mesh(gridSkin(40, 6, (u, v, out) => {
    const open = gape(0) - .03, round = v * Math.PI * 2;
    onCoat(mix(open, Math.PI * 2 - open, u), COAT_FROM - .012, .003 + Math.cos(round) * .014, out);
    out.y -= Math.sin(round) * .03;
  }), coatDark));
  chest.add(shadowy(new Mesh(gridSkin(44, 8, (u, v, out) => {
    const a = mix(.46, Math.PI * 2 - .46, u), far = Math.min(a, Math.PI * 2 - a);
    // Slim round the back, a long point at each end in front.
    const drop = .015 + .117 * smooth(clamp((1.15 - far) / .69));
    onCoat(a, COAT_TO - drop, .016, at);
    const roll = Math.sin(Math.PI * v) * .044;
    out.set(mix(Math.sin(a) * .112, at.x, v) + Math.sin(a) * roll * .6, mix(.578, at.y, v) + roll, mix(Math.cos(a) * .1 - .006, at.z, v) + Math.cos(a) * roll * .6);
  }, { closed: false }), cord)));

  const rucksack = new Group();
  rucksack.position.set(0, .27, -.296);
  const bag = shadowy(new Mesh(softBox(.401, .454, .223, .097), pack));
  const flap = shadowy(new Mesh(softBox(.416, .178, .253, .066), packDark));
  flap.position.y = .152;
  const pocket = new Mesh(softBox(.282, .157, .09, .041), packDark);
  pocket.position.set(0, -.086, -.116);
  const welt = new Mesh(softBox(.365, .076, .208, .035), strapDark);
  welt.position.y = -.183;
  rucksack.add(bag, flap, pocket, welt);
  chest.add(rucksack);
  [-1, 1].forEach(side => {
    const tab = new Mesh(softBox(.036, .23, .02, .009), strapDark);
    tab.position.set(side * .097, .08, -.133);
    const buckle = new Mesh(new BoxGeometry(.052, .028, .024), brass);
    buckle.position.set(side * .097, .036, -.143);
    rucksack.add(tab, buckle);
    const path = new CatmullRomCurve3([[.15, .44, -.24], [.178, .51, -.13], [.184, .541, 0], [.181, .455, .161], [.183, .33, .18], [.202, .22, .147], [.25, .157, .05], [.245, .15, -.1], [.15, .12, -.239]]
      .map(([x, y, z]) => new Vector3(side * x, y, z)));
    const along = new Vector3(), away = new Vector3(), wide = new Vector3();
    chest.add(shadowy(new Mesh(gridSkin(48, 6, (u, v, out) => {
      path.getPoint(u, out);
      path.getTangent(u, along);
      away.set(out.x, out.y - .3, out.z + .02).normalize();
      wide.crossVectors(along, away).normalize();
      away.crossVectors(wide, along).normalize();
      const round = v * Math.PI * 2;
      out.addScaledVector(wide, Math.cos(round) * .036).addScaledVector(away, -Math.sin(round) * .012);
    }), strapDark)));
  });

  const neck = new Group();
  neck.position.y = .52;
  chest.add(neck);
  neck.add(shadowy(new Mesh(new CylinderGeometry(.076, .091, .19, 18).translate(0, .07, 0), lambert(0xab6a51))));
  const head = new Group();
  head.position.set(0, .107, .025);
  head.scale.set(.729, .715, .73);
  neck.add(head);
  // Shape the cheeks, eye sockets, bridge and chin in one continuous skin
  // so the light travels over the planes of the face when he turns.
  const CROWN = .223, HEAD_Y = .302;
  const headRing = y => Math.sqrt(Math.max(0, 1 - ((y - CROWN) / HEAD_Y) ** 2));
  const headHalf = y => .238 * headRing(y) * (.98 + .02 * smooth(range(y, .02, .17)));
  const headDeep = y => .253 * headRing(y);
  const portrait = kidPortrait(atlas);
  const jaw = [], cheeks = [], brows = [], furrow = [];
  const skull = gridSkin(76, 108, (u, v, out) => {
    const y = CROWN + Math.sin((u - .5) * Math.PI) * HEAD_Y, a = (v - .5) * Math.PI * 2;
    const x = Math.sin(a) * headHalf(y), front = Math.max(0, Math.cos(a));
    const swell = (cx, cy, rx, ry) => Math.exp(-(((Math.abs(x) - cx) / rx) ** 2 + ((y - cy) / ry) ** 2));
    const cheek = swell(.142, .136, .09, .088), brow = swell(.101, .298, .092, .038);
    const eye = .017 * swell(.102, .23, .053, .032) - .026 * swell(.098, .231, .079, .05);
    const nose = .023 * swell(0, .197, .034, .083) + .035 * swell(0, .146, .038, .029) + .018 * swell(.039, .128, .023, .021);
    const lips = .016 * swell(0, .064, .068, .018) + .012 * swell(0, .034, .059, .014);
    const chin = .107 * (1 - smooth(range(y, -.08, .144))) + .017 * swell(0, -.017, .083, .031);
    out.set(x, y, chin + Math.cos(a) * headDeep(y) + (.041 * cheek + .016 * brow + eye + nose + lips) * front);
    const drop = (1 - smooth(range(y, -.03, .09))) * smooth(range(out.z, -.06, .16));
    jaw.push(0, -.025 * drop, -.009 * drop);
    const lift = front * (cheek + .5 * swell(.092, .06, .042, .045));
    cheeks.push(.067 * x * lift, .014 * lift, .012 * lift);
    brows.push(0, .022 * brow * front, 0);
    furrow.push(0, .023 * front * swell(.052, .288, .056, .035), 0);
  });
  const surface = skull.getAttribute('position'), uv = skull.getAttribute('uv');
  for (let i = 0; i < surface.count; i++) {
    // Project from the front, with the eyes centred at y=.23 on the sculpt.
    const front = Math.abs(uv.getX(i) - .5) <= .25;
    uv.setXY(i, .5 + surface.getX(i) / .56, front ? 1 - (.48 - surface.getY(i)) / .64 : 0);
  }
  skull.morphTargetsRelative = true;
  skull.morphAttributes.position = [jaw, cheeks, brows, furrow].map(data => new Float32BufferAttribute(data, 3));
  const face = shadowy(new Mesh(skull, lambert(0xffffff, { map: portrait.map, emissiveMap: portrait.map, emissiveIntensity: .105, roughness: .74 })));
  head.add(face);
  [-1, 1].forEach(side => {
    const ear = new Mesh(new SphereGeometry(.055, 10, 8), skin);
    ear.position.set(side * headHalf(.185), .185, .032);
    ear.scale.set(.5, 1, .8);
    head.add(ear);
  });

  // The curls fall down from under the cap. Vary their lengths and sweep
  // around a darker underlayer, keeping the roots tucked into the head.
  const lumpShape = new SphereGeometry(1, 12, 9), coilShape = curlShape();
  const DARKS = [0x48291d, 0x573528, 0x4a2a1d], LIGHTS = [0x714634, 0x925838, 0x623e2e, 0x9d694a];
  const place = new Object3D(), tone = new Color();
  // `spots` are [x, y, z, size]; curls face away from `heart`.
  const mopOf = (spots, heart, seed) => {
    const mass = new InstancedMesh(lumpShape, hairDark, spots.length);
    const locks = [];
    spots.forEach(([x, y, z, r], i) => {
      place.position.set(x, y, z);
      place.rotation.set(0, 0, 0);
      place.scale.set(r, r * 1.23, r);
      place.updateMatrix();
      mass.setMatrixAt(i, place.matrix);
      mass.setColorAt(i, tone.set(DARKS[i % DARKS.length]));
      for (let k = 0; k < (r > .06 ? 4 : 3); k++) locks.push([x, y, z, r, seed + i * 7 + k * 13]);
    });
    const coils = new InstancedMesh(coilShape, hairLight, locks.length);
    locks.forEach(([x, y, z, r, n], i) => {
      const turn = Math.atan2(x - heart.x, z - heart.z) + (kidChance(n) - .5) * 1.6;
      place.position.set(x + Math.sin(turn) * r * .75, y, z + Math.cos(turn) * r * .75);
      place.rotation.set(kidChance(n + 1) * .5 - .4, turn, (kidChance(n + 2) - .5) * 1.9, 'YXZ');
      const size = r * (.41 + kidChance(n + 4) * .77);
      place.scale.set(size, r * (.7 + kidChance(n + 3) * .77), size);
      place.updateMatrix();
      coils.setMatrixAt(i, place.matrix);
      coils.setColorAt(i, tone.set(LIGHTS[Math.floor(kidChance(n + 5) * LIGHTS.length)]));
    });
    [mass, coils].forEach(part => { part.castShadow = true; part.frustumCulled = false; });
    return [mass, coils];
  };
  const spots = [];
  const ring = (y, from, to, count, size, out) => {
    for (let k = 0; k < count; k++) {
      const turn = mix(from, to, k / (count - 1));
      for (const side of [-1, 1]) {
        // One lump, not two, where the rows meet at the back.
        if (side > 0 && turn > 3.02) continue;
        const n = spots.length;
        const a = side * turn + (kidChance(n) - .5) * .12, high = y + (kidChance(n + .3) - .5) * .034, r = size * (.82 + kidChance(n + .6) * .4);
        const reach = out + r * .15 + (kidChance(n + .8) - .5) * .034;
        spots.push([Math.sin(a) * (headHalf(high) + reach), high, Math.cos(a) * (headDeep(high) + reach), r]);
      }
    }
  };
  ring(.369, .07, .87, 6, .038, -.027);
  ring(.344, .08, .75, 5, .032, -.009);
  ring(.335, .95, Math.PI, 9, .045, .005);
  ring(.29, .98, Math.PI, 10, .055, .018);
  ring(.225, 1.23, Math.PI, 9, .061, .012);
  ring(.155, 1.44, Math.PI, 8, .064, .016);
  ring(.095, 1.62, Math.PI, 7, .062, .032);
  ring(.044, 1.82, Math.PI, 6, .058, .056);
  const mop = new Group();
  mop.add(...mopOf(spots, new Vector3(0, CROWN, 0), 0));
  head.add(mop);

  // All five panels meet at the top button. Pinch the fabric at the seams.
  const CAP_RX = .259, CAP_RZ = .265, PANEL = .86;
  const crown = (u, a, out) => {
    const front = smooth(clamp((Math.cos(a) + .15) / .85)), turn = u * Math.PI / 2;
    const seam = Math.max(0, Math.cos(4 * (a - PANEL) / (Math.PI - PANEL) * Math.PI)) ** 6;
    const inward = Math.cos(turn) ** mix(.79, .5, front) * (1 - .018 * seam * (1 - front));
    out.set(Math.sin(a) * CAP_RX * inward, .19 * Math.sin(turn), Math.cos(a) * CAP_RZ * inward + front * .017 * Math.sin(u * Math.PI));
  };
  const beanie = new Group();
  beanie.position.set(0, .385, 0);
  beanie.rotation.x = -.06;
  const panel = shadowy(new Mesh(gridSkin(12, 16, (u, v, out) => crown(u, mix(-PANEL, PANEL, v), out), { closed: false }), capWhite));
  const net = shadowy(new Mesh(gridSkin(12, 64, (u, v, out) => crown(u, mix(PANEL, Math.PI * 2 - PANEL, v), out), { closed: false }), capBlue));
  const band = new Mesh(gridSkin(30, 6, (u, v, out) => {
    const a = mix(PANEL, Math.PI * 2 - PANEL, u), round = v * Math.PI * 2, reach = .004 + Math.cos(round) * .009;
    out.set(Math.sin(a) * (CAP_RX + reach), .014 - Math.sin(round) * .018, Math.cos(a) * (CAP_RZ + reach));
  }), capBand);
  const BILL = 1.1, REACH = .204;
  const billShape = gridSkin(20, 12, (u, v, out) => {
    // Round the edge: over the top from the cap to the tip, then back under.
    const a = mix(-BILL, BILL, u), across = Math.cos(a / BILL * Math.PI / 2);
    const s = v <= .5 ? v * 2 : 2 - v * 2;
    const reach = s * REACH * across ** .55;
    let y = -reach * .22 - (Math.sin(a) / Math.sin(BILL)) ** 2 * .066 * smooth(clamp(reach / .08));
    if (v > .5) y -= .015 * Math.sqrt(1 - s ** 6);
    out.set(Math.sin(a) * (CAP_RX + .006 + s * .014 * across), y + .004, Math.cos(a) * (CAP_RZ + .004) + reach);
  }, { closed: false });
  const shades = [];
  for (let i = 0; i <= 20; i++) for (let k = 0; k <= 12; k++) shades.push(...(k <= 6 ? [1, 1, 1] : [.76, .76, .76]));
  billShape.setAttribute('color', new Float32BufferAttribute(shades, 3));
  const bill = shadowy(new Mesh(billShape, capRed));
  const button = new Mesh(new SphereGeometry(.024, 10, 6), capBand);
  button.position.set(0, .19, .004);
  button.scale.y = .55;
  beanie.add(panel, net, band, bill, button);
  head.add(beanie);
  // The scenes still shake `bobble`: a tuft of curls that sticks out under
  // the back of the cap and bounces when his head snaps round.
  const bobble = new Group();
  bobble.position.set(0, .224, -.278);
  bobble.add(...mopOf([[-.05, 0, -.03, .055], [.055, .01, -.02, .052], [0, -.05, -.04, .058], [0, .02, -.062, .046]], new Vector3(0, 0, .25), 900));
  head.add(bobble);

  // Spiral the folds into the inside of the elbow and knee. Leave the
  // outside smoother, where the cloth pulls taut over the joint.
  const cloth = (length, from, to) => boneSkin(length === FORE_ARM ? length - .05 : length, (u, a) => {
    const fullness = Math.sin(Math.PI * u);
    const creases = Math.sin(32 * u + 2 * Math.sin(a)) + .66 * Math.cos(18 * u - 3 * a);
    const bunch = smooth(range(u, .3, .85)) * (.7 + .3 * Math.cos(a));
    return mix(from, to, smooth(u)) + fullness * (.012 + .004 * Math.cos(5 * a + 3 * u))
      + .01 * creases * bunch * (1 - smooth(range(u, .87, 1)));
  }, 26, 20);
  const knee = r => new SphereGeometry(r, 16, 10).rotateZ(-Math.PI / 2);
  const arms = [-1, 1].map(side => {
    const arm = jointedLimb(chest, UPPER_ARM, FORE_ARM, side, [.1, .079, .063], coat, { shaft: cloth });
    arm.mount.position.set(side * .247, .43, 0);
    arm.mount.add(shadowy(new Mesh(new SphereGeometry(.101, 16, 12), coat)));
    const cuff = new Mesh(new CylinderGeometry(.061, .073, .068, 16).rotateZ(-Math.PI / 2), coatDark);
    cuff.position.x = FORE_ARM - .04;
    arm.elbow.add(cuff);
    const wrist = new Mesh(new CapsuleGeometry(.044, .039, 3, 10).rotateZ(Math.PI / 2), skin);
    wrist.position.x = -.015;
    arm.grip.add(wrist);
    return arm;
  });

  // The wrist follows the arm solver. The fingers turn with the object
  // itself so they don't slide through the radio as he brings it to his lips.
  const { torch, shine, textures: torchTextures } = createTorch(scene, camera);
  const radio = createWalkie();
  root.add(torch, radio.walkie);
  const radioHand = new Group();
  radio.walkie.add(radioHand);
  const palm = new SphereGeometry(1, 12, 8);
  const finger = (parent, radius, points) => {
    const path = new CatmullRomCurve3(points.map(p => new Vector3(...p)));
    const shape = new TubeGeometry(path, 12, radius, 7);
    const positions = shape.getAttribute('position');
    // Round knuckles, slimmer tips. Keep the underside on the prop.
    const centre = new Vector3();
    for (let row = 0; row <= 12; row++) {
      const u = row / 12;
      path.getPointAt(u, centre);
      const taper = .23 * u - .09 * Math.sin(2 * Math.PI * u) ** 6;
      for (let i = row * 8; i < (row + 1) * 8; i++) {
        at.fromBufferAttribute(positions, i).lerp(centre, taper);
        positions.setXYZ(i, at.x, at.y, at.z);
      }
    }
    const tip = new Mesh(palm, skin);
    tip.scale.setScalar(radius * .8);
    tip.position.copy(path.points.at(-1));
    parent.add(shadowy(new Mesh(shape, skin)), tip);
  };
  const left = new Mesh(palm, skin);
  left.scale.set(.037, .061, .071);
  left.position.set(-.055, -.01, -.006);
  torch.add(left);
  finger(torch, .022, [[-.065, .005, -.032], [-.057, .045, -.024], [-.03, .065, .02], [-.01, .074, .04]]);
  const right = new Mesh(palm, skin);
  right.scale.set(.08, .073, .037);
  right.position.set(.014, -.009, -.065);
  radioHand.add(right);
  finger(radioHand, .023, [[-.02, -.03, -.075], [-.074, .01, -.057], [-.097, .04, -.03], [-.11, .073, .003]]);
  for (let i = 0; i < 4; i++) {
    const z = .046 - i * .031, y = .048 - i * .031;
    const reach = (i - 1) ** 2 * .006;
    finger(torch, .017 - i * .0009, [[-.055, -.01, z], [-.041, -.055, z], [.012, -.067, z], [.061, -.024, z], [.059, .029 - reach, z - .006]]);
    finger(radioHand, .018 - .001 * i, [[.048, y, -.067], [.091, y, -.04], [.099, y + .006 - i * .004, .022], [.076, y + .013 - i * .006, .054], [.025 + reach, y + .018 - i * .007, .055]]);
  }

  // The right hand is free until he draws the radio in the clearing.
  const reach = new Group();
  reach.visible = false;
  arms[1].grip.add(reach);
  const pad = new Mesh(palm, skin);
  pad.scale.set(.064, .033, .064);
  pad.position.x = .023;
  reach.add(pad);
  finger(reach, .021, [[0, 0, .021], [.022, .023, .068], [.044, .053, .094], [.06, .082, .103]]);
  const fingers = Array.from({ length: 4 }, (_, i) => {
    const knuckle = new Group();
    knuckle.position.set(.052, 0, .041 - i * .027);
    const length = [.073, .082, .076, .058][i];
    finger(knuckle, .015, [[0, 0, 0], [length * .55, .005, 0], [length, .033, 0]]);
    reach.add(knuckle);
    return knuckle;
  });
  const legs = [-1, 1].map(side => {
    const leg = jointedLimb(root, THIGH, SHIN, side, [.116, .095, .083], cords, { shaft: cloth, joint: knee });
    leg.shoulder.add(new Mesh(knee(.116), cords));
    const hem = new Mesh(new CylinderGeometry(.091, .094, .035, 18).rotateZ(-Math.PI / 2), cordsDark);
    hem.position.x = SHIN - .01;
    leg.elbow.add(hem);
    return leg;
  });
  // High tops: a flat sole that plants on the floor and a continuous
  // upper from the wide toe box to the ankle, with laces over the instep.
  const outline = (u, a) => 1 - .077 * Math.cos(4 * a);
  const tread = trunkSkin(0, 0, u => .078 * u, u => .157 * u, () => .062, outline, 1, 28);
  const soles = trunkSkin(0, .046,
    easeThrough([[0, .078], [.25, .094], [.84, .095], [1, .089]]),
    easeThrough([[0, .157], [.25, .181], [.84, .181], [1, .17]]), () => .062, outline, 8, 28);
  const trainers = trunkSkin(.037, .205,
    easeThrough([[0, .09], [.25, .089], [.63, .076], [1, .079]]),
    easeThrough([[0, .17], [.27, .158], [.67, .102], [1, .084]]),
    easeThrough([[0, .062], [.27, .056], [.67, .009], [1, -.006]]),
    (u, a) => 1 - .088 * Math.cos(4 * a) * (1 - u), 20, 28);
  const feet = legs.map(() => {
    const foot = new Group();
    foot.add(new Mesh(tread, rubber), shadowy(new Mesh(soles, rubber)), shadowy(new Mesh(trainers, white)));
    [-1, 1].forEach(edge => {
      const stripe = new Mesh(new BoxGeometry(.013, .025, .138), navy);
      stripe.position.set(edge * .078, .09, .046);
      stripe.rotation.x = .35;
      foot.add(stripe);
    });
    for (let i = 0; i < 3; i++) {
      const lace = new Mesh(new CapsuleGeometry(.007, .088, 3, 8).rotateZ(Math.PI / 2), navy);
      lace.position.set(0, .104 + i * .019, .174 - i * .031);
      foot.add(lace);
    }
    const trim = new Mesh(new TorusGeometry(.08, .009, 6, 20).rotateX(Math.PI / 2), red);
    trim.position.set(0, .152, .002);
    trim.scale.z = 1.2;
    foot.add(trim);
    foot.scale.setScalar(1.085);
    root.add(foot);
    return foot;
  });

  const toEnd = new Vector3();
  const pole = new Vector3();
  const point = new Vector3();
  return {
    root, hips, spine, chest, neck, head, beanie, bobble, arms, legs, feet, torch, shine, radio,
    textures: [cordMap, seatMap, meshMap, ...torchTextures, ...radio.textures],
    catchPage(drawn, curl) {
      radioHand.visible = drawn;
      reach.visible = !drawn;
      fingers.forEach((knuckle, i) => { knuckle.rotation.z = curl * (1 + i * .09); });
    },
    // Rest the paper on the palm, rather than burying the wrist in it.
    inPalm(target) {
      return reach.localToWorld(target.set(.047, .148, 0));
    },
    // What hangs off him, a beat behind his moves: `bounce` is how far it has
    // been thrown up (down when negative), `swing` and `side` how far it
    // trails his nod and his turn.
    loose({ bounce = 0, swing = 0, side = 0 }) {
      const up = bound(bounce, 1.4), tall = 1 + up * .09;
      mop.scale.set(1 - up * .035, tall, 1 - up * .035);
      mop.position.y = CROWN * (1 - tall) + up * .022;
      mop.rotation.set(bound(swing, 1) * .14, bound(side, 1) * .12, 0);
      // The cap fits his head, so it stays seated: it only rocks a little.
      beanie.rotation.set(-.06 + bound(swing, 1) * .035, 0, bound(side, 1) * .015);
      rucksack.position.y = .27 + up * .035;
      rucksack.rotation.x = bound(swing, 1) * .2;
    },
    left: arms[0], right: arms[1],
    // Call once the hips, spine and chest are set: hands are solved in the
    // chest's space, from targets given in the kid's own.
    settle() {
      legs.forEach(leg => leg.mount.position.set(hips.position.x + leg.side * .12, hips.position.y - .018, hips.position.z));
      root.updateMatrixWorld(true);
    },
    // As the walkie comes up, aim the grille at the moving mouth and
    // let the elbow tuck under the wrist instead of sticking out sideways.
    hand(arm, target, toMouth) {
      toEnd.copy(target);
      if (toMouth) {
        root.worldToLocal(head.localToWorld(point.set(0, .05, .26)));
        point.x += .221;
        point.y -= .122;
        point.z += .112;
        toEnd.lerp(point, toMouth);
      }
      chest.worldToLocal(root.localToWorld(toEnd)).sub(arm.mount.position);
      pole.set(arm.side * (.8 - .5 * toMouth), -1, -.35);
      bendLimb(arm, toEnd, pole);
    },
    // Footprints stay on the floor as the hips turn above them. Turn the
    // knee partway with the shoe and point the toe down in the air.
    step(leg, target, toe) {
      const foot = feet[legs.indexOf(leg)];
      foot.position.copy(target).applyAxisAngle(pole.set(0, 1, 0), -root.rotation.y);
      const pitch = Math.min(.68, target.y * 2.3 + root.position.y * .9);
      foot.rotation.set(pitch, toe - root.rotation.y, 0, 'YXZ');
      toEnd.set(0, ANKLE, 0).applyEuler(foot.rotation).add(foot.position).sub(leg.mount.position);
      pole.set(Math.sin(foot.rotation.y * .6) + leg.side * .07, 0, Math.cos(foot.rotation.y * .6));
      bendLimb(leg, toEnd, pole);
    },
    // Where a hand is, in the kid's space.
    grip(arm, target = point) {
      return root.worldToLocal(arm.grip.getWorldPosition(target));
    },
    face(expression) {
      face.morphTargetInfluences[0] = expression.jaw;
      face.morphTargetInfluences[1] = Math.max(0, expression.smile);
      face.morphTargetInfluences[2] = expression.brow;
      face.morphTargetInfluences[3] = expression.worry;
      portrait.draw(expression);
    },
  };
}

// The torch: a chunky yellow body, a black rubber head and a lens that glows,
// with a soft cone of light ahead of it. It points along its own +z from the
// grip, and a spot light goes where it points.
function createTorch(scene, camera) {
  const body = new MeshStandardMaterial({ color: MUSTARD, roughness: .45, emissive: MUSTARD, emissiveIntensity: .15 });
  const rubber = new MeshStandardMaterial({ color: 0x24242a, roughness: .7, emissive: 0x24242a, emissiveIntensity: .2 });
  const torch = new Group();
  torch.rotation.order = 'YXZ';
  const handle = new Mesh(new CylinderGeometry(.052, .052, .26, 14).rotateX(Math.PI / 2), body);
  handle.position.z = .02;
  handle.castShadow = true;
  const head = new Mesh(new CylinderGeometry(.09, .06, .11, 16).rotateX(Math.PI / 2), rubber);
  head.position.z = .2;
  const lensMaterial = new MeshBasicMaterial({ color: 0xfff4c8, toneMapped: false });
  const lens = new Mesh(new CylinderGeometry(.075, .075, .01, 16).rotateX(Math.PI / 2), lensMaterial);
  lens.position.z = .258;
  const button = new Mesh(new BoxGeometry(.03, .02, .05), rubber);
  button.position.set(0, .055, .02);
  torch.add(handle, head, lens, button);
  // The beam in the air: brightest down its middle and at the lens, fading
  // out to nothing at its sides and its far end. The canvas's top is the far end.
  const beamMap = paint(128, 256, (ctx, w, h) => {
    for (let y = 0; y < h; y++) {
      const along = 1 - y / h;
      const half = w * (.04 + .46 * along);
      const strength = (1 - along) ** 1.6 * .9 + .04 * (1 - along);
      const across = ctx.createLinearGradient(w / 2 - half, 0, w / 2 + half, 0);
      across.addColorStop(0, 'rgba(255,236,180,0)');
      across.addColorStop(.3, 'rgba(255,238,188,' + strength * .5 + ')');
      across.addColorStop(.5, 'rgba(255,246,214,' + strength + ')');
      across.addColorStop(.7, 'rgba(255,238,188,' + strength * .5 + ')');
      across.addColorStop(1, 'rgba(255,236,180,0)');
      ctx.fillStyle = across;
      ctx.fillRect(0, y, w, 1);
    }
  });
  const beamMaterial = new MeshBasicMaterial({ map: beamMap, transparent: true, opacity: .8, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false });
  // A flat sheet from the lens along +z, turned about the beam each frame to
  // face the camera, so its edges are the texture's soft ones.
  const beam = new Mesh(new PlaneGeometry(1.9, 3.8).translate(0, 1.9, 0).rotateX(Math.PI / 2), beamMaterial);
  beam.position.z = .26;
  const glareMap = paint(64, 64, (ctx, w) => {
    const fade = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    fade.addColorStop(0, 'rgba(255,250,230,1)');
    fade.addColorStop(.25, 'rgba(255,240,200,.4)');
    fade.addColorStop(1, 'rgba(255,236,180,0)');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, w, w);
  });
  const glareMaterial = new SpriteMaterial({ map: glareMap, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false });
  const glare = new Sprite(glareMaterial);
  glare.position.z = .28;
  glare.scale.setScalar(.55);
  torch.add(beam, glare);
  const spot = new SpotLight(0xffe8b8, 0, 9, .42, .55, 1.2);
  const aim = new Object3D();
  scene.add(spot, aim);
  spot.target = aim;
  const at = new Vector3();
  return {
    torch, textures: [beamMap, glareMap],
    // How bright it shines, 0 to 1, once the torch is posed for the frame.
    shine(power) {
      beamMaterial.opacity = .8 * power;
      glareMaterial.opacity = .9 * power;
      lensMaterial.color.setHex(0xfff4c8).multiplyScalar(.35 + .65 * power);
      torch.updateMatrixWorld(true);
      torch.worldToLocal(at.copy(camera.position));
      beam.rotation.z = Math.atan2(-at.x, at.y);
      spot.position.copy(lens.getWorldPosition(at));
      aim.position.copy(torch.localToWorld(at.set(0, 0, 4)));
      spot.intensity = 15 * power;
    },
  };
}

// The walkie-talkie: a yellow box with a speaker grille, a lamp that shows
// when it is talking or hearing, and a long aerial in segments that whip about.
// Its grip is the middle of its lower half; the aerial rises from the top.
function createWalkie() {
  const face = paint(128, 256, (ctx, w, h) => {
    ctx.fillStyle = '#f0b429';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#26262c';
    ctx.beginPath();
    ctx.roundRect(14, 22, w - 28, 132, 14);
    ctx.fill();
    ctx.fillStyle = '#4b4b55';
    for (let i = 0; i < 9; i++) ctx.fillRect(26, 34 + i * 13, w - 52, 6);
    ctx.fillStyle = '#26262c';
    ctx.fillRect(20, 176, 40, 28);
    ctx.fillRect(72, 176, 36, 28);
    ctx.fillStyle = '#c8352b';
    ctx.fillRect(14, 222, w - 28, 14);
  });
  const shell = new MeshStandardMaterial({ color: 0xf0b429, roughness: .5, emissive: 0xf0b429, emissiveIntensity: .14 });
  const front = new MeshStandardMaterial({ map: face, roughness: .5, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: .12 });
  const black = new MeshStandardMaterial({ color: 0x1e1e24, roughness: .6, emissive: 0x1e1e24, emissiveIntensity: .25 });
  const walkie = new Group();
  walkie.rotation.order = 'YXZ';
  const box = new Mesh(softBox(.17, .32, .085, .019), [shell, shell, shell, shell, front, shell]);
  walkie.scale.setScalar(.9);
  box.position.y = .07;
  box.castShadow = true;
  const knob = new Mesh(new CylinderGeometry(.025, .025, .04, 10), black);
  knob.position.set(.045, .25, 0);
  const talk = new Mesh(new BoxGeometry(.02, .09, .04), black);
  talk.position.set(-.093, .1, 0);
  const lampMaterial = new MeshBasicMaterial({ color: 0x401010, toneMapped: false });
  const lamp = new Mesh(new SphereGeometry(.018, 8, 6), lampMaterial);
  lamp.position.set(-.05, .24, .045);
  walkie.add(box, knob, talk, lamp);
  const rod = new MeshStandardMaterial({ color: 0xd8d8de, roughness: .35, emissive: 0x808088, emissiveIntensity: .3 });
  const segments = [];
  let parent = new Group();
  parent.position.set(-.05, .23, 0);
  walkie.add(parent);
  const base = new Mesh(new CylinderGeometry(.022, .026, .05, 8).translate(0, .025, 0), black);
  parent.add(base);
  const SEGMENT = .15;
  for (let i = 0; i < 5; i++) {
    const joint = new Group();
    joint.position.y = i ? SEGMENT : .04;
    const bar = new Mesh(new CylinderGeometry(.009 - i * .0012, .011 - i * .0012, SEGMENT, 6).translate(0, SEGMENT / 2, 0), rod);
    joint.add(bar);
    parent.add(joint);
    segments.push(joint);
    parent = joint;
  }
  const tip = new Mesh(new SphereGeometry(.02, 8, 6), black);
  tip.position.y = SEGMENT;
  parent.add(tip);
  const talking = new Color(0xff3030), hearing = new Color(0x40ff80);
  return {
    walkie, textures: [face],
    // `reach` telescopes the aerial (0 down, 1 up); `sway` and `nod` bend it
    // sideways and fore-and-aft, more towards the tip.
    aerial(reach, sway, nod) {
      segments.forEach((joint, i) => {
        joint.scale.y = i ? Math.max(.02, reach) : 1;
        joint.rotation.set(nod * (.1 + i * .08), 0, sway * (.1 + i * .08));
      });
      tip.scale.y = 1 / Math.max(.02, reach);
    },
    // 0 dark, 1 red for talking; `heard` blends it to green.
    lamp(on, heard = 0) {
      lampMaterial.color.copy(talking).lerp(hearing, heard).multiplyScalar(.15 + .85 * on);
    },
  };
}

// A paper ball crumpled from the page, with the run's title on it.
function paperBall(title) {
  const texture = paint(256, 256, ctx => {
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = PEN;
    ctx.font = 'bold 26px system-ui';
    ctx.fillText('SHIPPED', 20, 40);
    ctx.font = 'bold 16px system-ui';
    wrap(title.trim() || 'This run', 220, 2, ctx.font).forEach((line, i) => ctx.fillText(line, 20, 70 + i * 20));
    // Heavy scribbles and a red stamp, so the ball still reads as a page
    // against the light scheme's pale dusk.
    ctx.strokeStyle = PEN;
    ctx.lineWidth = 7;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(20, 120 + i * 22);
      ctx.lineTo(200 + Math.sin(i * 3) * 30, 120 + i * 22);
      ctx.stroke();
    }
    ctx.fillStyle = RED_PEN;
    ctx.fillRect(150, 196, 86, 44);
  });
  // Pinch the sheet into uneven folds. Vertices shared by adjacent facets
  // must get the same displacement, including at the texture seam.
  const crumple = new IcosahedronGeometry(.14, 2);
  const points = crumple.getAttribute('position');
  const vertex = new Vector3();
  for (let i = 0; i < points.count; i++) {
    vertex.fromBufferAttribute(points, i);
    const fold = Math.sin(vertex.x * 61 + vertex.z * 33) * Math.cos(vertex.y * 88 - vertex.z * 42);
    vertex.multiplyScalar(.865 + fold * .122);
    points.setXYZ(i, vertex.x, vertex.y, vertex.z);
  }
  const ball = new Mesh(crumple, new MeshStandardMaterial({ map: texture, roughness: .95, flatShading: true, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: .1 }));
  ball.castShadow = true;
  return { ball, texture };
}

// Hands turn with the body. Foot targets are offsets along the stage axes.
const STANCE = { x: 0, y: 0, z: 0, yaw: 0, size: 1.12, crouch: 0, sway: 0, lean: 0, twist: 0, tilt: 0, nod: 0, turn: 0, cock: 0, toMouth: 0 };
function poseKid(kid, p, hands, feet, toes = [-.15, .15]) {
  const { root, hips, spine, chest, neck, head } = kid;
  root.position.set(p.x, p.y, p.z);
  root.rotation.set(0, p.yaw, 0);
  root.scale.setScalar(p.size);
  hips.position.set(p.sway, HIP - p.crouch, 0);
  hips.rotation.set(p.crouch * .25, p.twist * .3, p.tilt * .4);
  spine.rotation.set(p.lean, p.twist * .4, p.tilt * .4);
  chest.rotation.set(p.lean * .4, p.twist * .3, p.tilt * .2);
  neck.rotation.set(p.nod * .3 - p.lean * .5, p.turn * .4, p.cock * .3);
  head.rotation.set(p.nod * .7, p.turn * .6, p.cock * .7);
  kid.settle();
  kid.legs.forEach((leg, i) => kid.step(leg, feet[i], toes[i]));
  kid.hand(kid.left, hands[0], 0);
  kid.hand(kid.right, hands[1], p.toMouth);
  root.updateMatrixWorld(true);
}

// Sets a held prop at a hand, turned by `turn` ([x, y, z] in the kid's space).
function carry(kid, prop, arm, turn) {
  kid.grip(arm, prop.position);
  prop.rotation.set(turn[0], turn[1], turn[2]);
  if (arm === kid.right) prop.translateZ(RADIO_GRIP);
  else prop.translateX(.045);
}

// The monster from the other side, after the show's creature: lanky and
// sinewy under a pale wet hide, hunched, with an oversized head of five thick
// petals that close to a snout and open on a round maw ringed with rows of
// teeth, long bony hands with hooked claws, and raised heels. Every track
// poses it through the same skeleton and interface: the claws land on the torn
// page and the ball goes down its throat.
const BEAST_ARM = [.88, .92];
const BEAST_LEG = [.64, .68];
const BEAST_HIP = 1.26;
const BEAST = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, size: 1, crouch: 0, lean: 0, nod: 0, turn: 0, bloom: 0, flutter: 0 };
const UP = new Vector3(0, 1, 0);

// The hide: pale and blotched, bruised here and there, veined, with sinew
// running along every limb under it.
function paintHide() {
  const wrapped = (w, draw) => { for (const dx of [0, -w, w]) draw(dx); };
  const map = cachedTexture('beast-hide-map', 256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#7b6d70';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 120; i++) {
      const x = fract(i * .618034) * w, y = fract(i * .377) * h, rx = 9 + fract(i * .29) * 30, ry = 12 + fract(i * .713) * 46;
      ctx.fillStyle = ['rgba(184,168,162,.16)', 'rgba(124,44,58,.17)', 'rgba(40,30,38,.2)', 'rgba(62,48,56,.17)'][i % 4];
      wrapped(w, dx => {
        ctx.beginPath();
        ctx.ellipse(x + dx, y, rx, ry, fract(i * .11) * .8 - .4, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    ctx.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      // A vein wanders along the limb and forks once.
      ctx.strokeStyle = i % 3 ? 'rgba(30,12,24,.5)' : 'rgba(110,22,38,.42)';
      ctx.lineWidth = .8 + fract(i * .29) * 1.6;
      const x = fract(i * .618034) * w, y = fract(i * .377) * h, run = (.12 + fract(i * .713) * .3) * h;
      wrapped(w, dx => {
        ctx.beginPath();
        ctx.moveTo(x + dx, y);
        ctx.bezierCurveTo(x + dx + 14, y + run * .3, x + dx - 16, y + run * .6, x + dx + 6, y + run);
        ctx.moveTo(x + dx - 2, y + run * .5);
        ctx.quadraticCurveTo(x + dx - 20, y + run * .6, x + dx - 26, y + run * .85);
        ctx.stroke();
      });
    }
    for (let i = 0; i < 500; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(20,14,20,.24)' : 'rgba(190,172,168,.14)';
      ctx.fillRect(fract(i * .618034) * w, fract(i * .754877) * h, 1.5, 1.5);
    }
  });
  const bump = cachedTexture('beast-hide-bump', 256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      // A strand of sinew: a long ridge or furrow that fades at its ends.
      const x = fract(i * .618034) * w, wide = 2 + fract(i * .377) * 8, from = fract(i * .29) * h, length = (.3 + fract(i * .713) * .7) * h;
      const tone = i % 2 ? '255,255,255' : '0,0,0', strength = .16 + fract(i * .531) * .3;
      for (const top of [from, from - h]) {
        const strand = ctx.createLinearGradient(0, top, 0, top + length);
        strand.addColorStop(0, 'rgba(' + tone + ',0)');
        strand.addColorStop(.5, 'rgba(' + tone + ',' + strength + ')');
        strand.addColorStop(1, 'rgba(' + tone + ',0)');
        ctx.fillStyle = strand;
        wrapped(w, dx => ctx.fillRect(x + dx, top, wide, length));
      }
    }
    for (let i = 0; i < 700; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(0,0,0,.2)' : 'rgba(255,255,255,.16)';
      ctx.fillRect(fract(i * .618034) * w, fract(i * .754877) * h, 2, 2);
    }
  });
  for (const texture of [map, bump]) texture.wrapS = texture.wrapT = RepeatWrapping;
  return { map, bump };
}

// The inside of a petal, from its root (the foot of the canvas) to its tip:
// near black in the throat, raw red along it and paler at the tip, in wet
// folds that run its length.
function paintFlesh() {
  return cachedTexture('beast-flesh', 128, 256, (ctx, w, h) => {
    const along = ctx.createLinearGradient(0, h, 0, 0);
    [[0, '#2a040c'], [.16, '#6e0a1a'], [.4, '#b3182c'], [.72, '#cf3346'], [1, '#e2707a']].forEach(([at, colour]) => along.addColorStop(at, colour));
    ctx.fillStyle = along;
    ctx.fillRect(0, 0, w, h);
    const across = ctx.createLinearGradient(0, 0, w, 0);
    [[0, 'rgba(70,4,16,.75)'], [.2, 'rgba(70,4,16,0)'], [.8, 'rgba(70,4,16,0)'], [1, 'rgba(70,4,16,.75)']].forEach(([at, colour]) => across.addColorStop(at, colour));
    ctx.fillStyle = across;
    ctx.fillRect(0, 0, w, h);
    ctx.lineCap = 'round';
    for (let i = 0; i < 16; i++) {
      const x = (i + .5) / 16 * w + (fract(i * .618034) - .5) * 5;
      ctx.strokeStyle = i % 2 ? 'rgba(52,2,12,.4)' : 'rgba(255,170,170,.26)';
      ctx.lineWidth = 1 + fract(i * .377) * 2.2;
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.bezierCurveTo(x + 5, h * .66, x - 5, h * .33, mix(x, w / 2, .5), 0);
      ctx.stroke();
    }
    for (let i = 0; i < 60; i++) {
      const x = fract(i * .618034) * w, y = fract(i * .377) * h, r = 2 + fract(i * .829) * 5;
      const glint = ctx.createRadialGradient(x, y, 0, x, y, r);
      glint.addColorStop(0, 'rgba(255,210,210,.3)');
      glint.addColorStop(1, 'rgba(255,210,210,0)');
      ctx.fillStyle = glint;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  });
}

// One petal of the head in its hinge's space: its root at the hinge, its
// length along +z, its skin to +y and the mouth's side to -y. Cupped across
// and bowed along, so five of them shut into a bud that tapers to a snout.
const PETAL = { length: .66, wide: .185, cup: .075, bow: .13 };
const petalWidth = s => (s < .3 ? mix(.62, 1, smooth(s / .3)) : Math.cos((s - .3) / .7 * Math.PI / 2) ** .72);
function petalPoint(s, w, face, out) {
  const profile = petalWidth(s);
  const thick = (.06 * (1 - s) ** .7 + .022) * Math.sqrt(Math.max(0, 1 - w * w));
  return out.set(w * PETAL.wide * profile, PETAL.bow * Math.sin(Math.PI * s ** .85) - PETAL.cup * w * w * profile + face * thick * .5, s * PETAL.length);
}

function createBeast() {
  const { map: hideMap, bump: hideBump } = paintHide();
  const fleshMap = paintFlesh();
  const hide = new MeshStandardMaterial({
    map: hideMap, bumpMap: hideBump, bumpScale: 2.6, roughness: .42, metalness: .08, envMapIntensity: .85,
    emissive: 0xffffff, emissiveMap: hideMap, emissiveIntensity: .055,
  });
  const horn = new MeshStandardMaterial({ color: 0x191314, roughness: .18, metalness: .15, emissive: 0x191314, emissiveIntensity: .12 });
  const ivory = new MeshStandardMaterial({ color: 0xe9dcc0, roughness: .3, emissive: 0xe9dcc0, emissiveIntensity: .16 });
  const flesh = new MeshStandardMaterial({
    map: fleshMap, roughness: .16, metalness: .06, emissive: 0xffffff, emissiveMap: fleshMap, emissiveIntensity: .42, side: DoubleSide,
  });
  const gum = new MeshStandardMaterial({ color: 0x4a0812, roughness: .32, metalness: .05, envMapIntensity: .4, emissive: 0x7a0c1a, emissiveIntensity: .3, side: DoubleSide });
  const throat = new MeshBasicMaterial({ color: 0x100206, side: DoubleSide });
  const solid = mesh => { mesh.castShadow = true; return mesh; };
  const ball = new SphereGeometry(1, 18, 14);
  const blob = (material, [sx, sy, sz], [x, y, z], castShadow = false) => {
    const part = new Mesh(ball, material);
    part.castShadow = castShadow;
    part.scale.set(sx, sy, sz);
    part.position.set(x, y, z);
    return part;
  };
  const fang = new ConeGeometry(1, 1, 6).translate(0, .5, 0);
  const place = new Object3D();
  // Teeth as one mesh: each of `list` is [spot, way it points, length].
  const teeth = list => {
    const set = new InstancedMesh(fang, ivory, list.length);
    list.forEach(([spot, way, length], i) => {
      place.position.copy(spot);
      place.quaternion.setFromUnitVectors(UP, way);
      place.scale.set(length * .27, length, length * .27);
      place.updateMatrix();
      set.setMatrixAt(i, place.matrix);
    });
    set.frustumCulled = false;
    return set;
  };

  const root = new Group();
  root.rotation.order = 'YXZ';
  const hips = new Group();
  root.add(hips);
  // The pelvis: narrow, with the hip bones standing out under the hide.
  hips.add(solid(new Mesh(trunkSkin(-.2, .13,
    easeThrough([[0, .06], [.3, .185], [.6, .17], [1, .13]]), easeThrough([[0, .06], [.4, .125], [1, .1]]), null,
    (u, a) => 1 + .1 * Math.abs(Math.sin(a)) ** 3 * Math.sin(clamp((u - .45) / .5) * Math.PI), 12, 20), hide)));

  const spine = new Group();
  spine.position.y = .04;
  hips.add(spine);
  // The belly: drawn in under the ribs, so the waist is the thinnest of it.
  const waistDeep = easeThrough([[0, .13], [.16, .112], [.45, .096], [1, .12]]);
  spine.add(solid(new Mesh(trunkSkin(-.1, .54,
    easeThrough([[0, .186], [.16, .158], [.45, .136], [1, .172]]), waistDeep, null,
    (u, a) => 1 - .26 * Math.max(0, Math.cos(a)) ** 2 * Math.sin(u * Math.PI) + .05 * Math.max(0, Math.cos(a * 2 + Math.PI)) ** 4, 14, 24), hide)));

  const chest = new Group();
  chest.position.y = .46;
  spine.add(chest);
  const ribHalf = easeThrough([[0, .14], [.2, .24], [.42, .31], [.62, .335], [.8, .3], [.92, .2], [1, .11]]);
  const ribDeep = easeThrough([[0, .1], [.2, .165], [.42, .215], [.62, .22], [.8, .185], [.92, .135], [1, .095]]);
  const ribNudge = easeThrough([[0, 0], [.42, .035], [.75, .02], [1, .03]]);
  const ribcage = (u, a) => {
    // Six ribs stand out round the sides and slope down to the front, the
    // breastbone is a keel between them, and under the arch of the lowest the
    // belly falls away.
    const side = Math.abs(Math.sin(a)) ** .55, front = Math.max(0, Math.cos(a));
    const zone = smooth(clamp((u - .08) / .1)) * (1 - smooth(clamp((u - .62) / .12)));
    const ridge = (.5 + .5 * Math.sin((u + .06 * Math.cos(a)) / .092 * Math.PI * 2)) ** 3;
    const keel = Math.exp(-((a / .16) ** 2)) * .05 * smooth(clamp((u - .3) / .1)) * (1 - smooth(clamp((u - .78) / .1)));
    const arch = front ** 3 * .2 * (1 - smooth(clamp(u / .3)));
    const furrow = Math.exp(-(((Math.abs(a) - Math.PI) / .2) ** 2)) * .05;
    return 1 + zone * side * (.07 * ridge - .02) * (.7 + .3 * Math.sin(u * 23)) + keel - arch - furrow;
  };
  chest.add(solid(new Mesh(trunkSkin(-.14, .6, ribHalf, ribDeep, ribNudge, ribcage, 44, 40), hide)));
  // Shoulder blades, collarbones and the knobs of the spine.
  for (const side of [-1, 1]) {
    const blade = blob(hide, [.105, .15, .035], [side * .15, .32, -.165]);
    blade.rotation.set(.12, side * .35, side * -.2);
    const collar = new Mesh(new CylinderGeometry(.017, .02, .27, 7).rotateZ(Math.PI / 2), hide);
    collar.position.set(side * .165, .475, .11);
    collar.rotation.set(0, side * .42, side * -.12);
    chest.add(blade, collar);
  }
  for (let i = 0; i < 7; i++) {
    const u = .1 + i * .12;
    chest.add(blob(hide, [.02, .03, .022], [0, mix(-.14, .6, u), ribNudge(u) - ribDeep(u) * .95]));
  }
  for (let i = 0; i < 4; i++) {
    const u = .12 + i * .2;
    spine.add(blob(hide, [.019, .03, .02], [0, mix(-.1, .54, u), -waistDeep(u) * .93]));
  }

  // The neck juts forward from between the shoulders and carries the head
  // ahead of the chest.
  const JUT = .32;
  const neck = new Group();
  neck.position.set(0, .5, .03);
  chest.add(neck);
  neck.add(solid(new Mesh(trunkSkin(-.12, .27,
    easeThrough([[0, .14], [.5, .105], [1, .13]]), easeThrough([[0, .125], [.5, .1], [1, .14]]), null,
    (u, a) => 1 + .07 * (.5 + .5 * Math.cos(a * 4)) ** 2 * Math.sin(u * Math.PI), 10, 20), hide)));
  const head = new Group();
  head.position.y = .26;
  neck.add(head);
  // The back of the head: a bulb the petals root in. The mouth is the head's
  // origin and opens to +z.
  const ROOT = .165;
  head.add(solid(new Mesh(new LatheGeometry([[.001, -.27], [.08, -.255], [.15, -.2], [.2, -.11], [.222, -.01], [.225, .05], [.205, .09]].map(([x, y]) => new Vector2(x, y)), 28).rotateX(Math.PI / 2), hide)));
  const funnel = new LatheGeometry([[.2, .07], [.165, .084], [.13, .062], [.1, .016], [.075, -.05], [.058, -.14]].map(([x, y]) => new Vector2(x, y)), 24).rotateX(Math.PI / 2);
  const hole = new Mesh(new CircleGeometry(.064, 16), throat);
  hole.position.z = -.135;
  head.add(new Mesh(funnel, gum), hole);
  const ringTeeth = [];
  [[.118, .05, 16, .062], [.092, .006, 13, .054], [.07, -.05, 10, .046], [.056, -.105, 8, .036]].forEach(([radius, z, count, length], ring) => {
    for (let i = 0; i < count; i++) {
      const a = (i + ring * .5) / count * Math.PI * 2;
      ringTeeth.push([new Vector3(Math.cos(a) * radius, Math.sin(a) * radius, z), new Vector3(-Math.cos(a) * .8, -Math.sin(a) * .8, .6).normalize(), length]);
    }
  });
  head.add(teeth(ringTeeth));

  // Five petals hinged round the mouth. Their skin is one sheet and their
  // inside another, meeting in an edge the fangs stand along.
  const petalSkin = gridSkin(18, 10, (u, v, out) => petalPoint(u, v * 2 - 1, 1, out), { closed: false, flip: true });
  const petalInside = gridSkin(18, 10, (u, v, out) => petalPoint(u, v * 2 - 1, -1, out), { closed: false });
  const petalTeeth = (() => {
    const list = [], a = new Vector3(), b = new Vector3(), c = new Vector3();
    const add = (s, w, length) => {
      // Out of the flesh along its normal, raked back towards the throat.
      petalPoint(s, w, -1, a);
      petalPoint(s + .01, w, -1, b).sub(a);
      petalPoint(s, w + .01, -1, c).sub(a);
      const way = new Vector3().crossVectors(c, b).normalize();
      way.x -= w * .35;
      way.z -= .3;
      list.push([a.clone().addScaledVector(way.normalize(), -.006), way, length]);
    };
    // Fangs along both edges, and rows of smaller teeth over the flesh
    // between them, thinning out towards the tip.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 15; i++) add(.05 + i * .062, side * .88, .07 * (1 - i * .035));
      for (let i = 0; i < 11; i++) add(.04 + i * .07, side * .6, .05 * (1 - i * .04));
      for (let i = 0; i < 8; i++) add(.07 + i * .075, side * .3, .042 * (1 - i * .05));
    }
    for (let i = 0; i < 7; i++) add(.03 + i * .08, 0, .04 * (1 - i * .05));
    return list;
  })();
  const petals = Array.from({ length: 5 }, (_, i) => {
    const a = Math.PI / 2 + i * Math.PI * 2 / 5;
    const hinge = new Group();
    hinge.position.set(Math.cos(a) * ROOT, Math.sin(a) * ROOT, .06);
    hinge.rotation.z = a - Math.PI / 2;
    const flap = new Group();
    flap.add(solid(new Mesh(petalSkin, hide)), new Mesh(petalInside, flesh), teeth(petalTeeth));
    hinge.add(flap);
    head.add(hinge);
    return flap;
  });

  const spit = new MeshBasicMaterial({ color: 0xffd9d2, transparent: true, opacity: .5, depthWrite: false });
  const string = new CylinderGeometry(1, 1, 1, 5).translate(0, .5, 0);
  const drool = Array.from({ length: 15 }, (_, n) => {
    const strand = new Mesh(string, spit);
    head.add(strand);
    const i = n % 5, s = .2 + fract(n * .618034) * .5;
    return { strand, from: petalPoint(s, .86, -1, new Vector3()), to: petalPoint(s + (fract(n * .377) - .5) * .12, -.86, -1, new Vector3()), i, snaps: .45 + fract(n * .29) * .75, thick: .003 + fract(n * .713) * .004 };
  });
  const ends = [new Vector3(), new Vector3()];

  // Arms: a lean shoulder and a long upper arm, a knob of an elbow, and a
  // forearm that thins to cords at the wrist.
  const upperArm = easeThrough([[0, .104], [.22, .118], [.6, .086], [.88, .066], [1, .07]]);
  const foreArm = easeThrough([[0, .07], [.16, .09], [.5, .066], [.85, .044], [1, .046]]);
  const upperArmSkin = boneSkin(BEAST_ARM[0], (u, a) => upperArm(u) * (1 + .2 * Math.sin(clamp(u / .6) * Math.PI) * Math.max(0, Math.cos(a)) + .06 * Math.cos(a * 3) * u), 18, 14);
  const foreArmSkin = boneSkin(BEAST_ARM[1], (u, a) => foreArm(u) * (1 + .1 * Math.cos(a * 2) * u + .09 * Math.cos(a * 5) * smooth(clamp((u - .45) / .4))), 18, 14);
  const claw = (length, thick) => gridSkin(7, 7, (u, v, out) => {
    const a = v * Math.PI * 2, r = thick * (1 - u) ** .85;
    out.set(u * length, -length * .32 * u * u + Math.cos(a) * r, Math.sin(a) * r);
  });
  const talon = claw(.23, .023);
  const bones = [[.17, .14, .11], [.1, .08, .06]].map(lengths => lengths.map((length, k) => boneSkin(length,
    (u, a) => mix(.025 - k * .004, .02 - k * .004, u) * (1 + .3 * (1 - Math.sin(u * Math.PI)) ** 2) * (1 - .15 * Math.cos(a)), 6, 8)));
  const arms = [-1, 1].map(side => {
    const mount = new Group(), shoulder = new Group(), elbow = new Group(), grip = new Object3D();
    elbow.position.x = BEAST_ARM[0];
    grip.position.x = BEAST_ARM[1];
    shoulder.add(solid(new Mesh(upperArmSkin, hide)), blob(hide, [.135, .1, .105], [.05, 0, 0]), elbow);
    elbow.add(solid(new Mesh(foreArmSkin, hide)), blob(hide, [.068, .075, .062], [0, -.012, 0]), blob(hide, [.04, .036, .045], [BEAST_ARM[1], 0, 0]), grip);
    mount.add(shoulder, blob(hide, [.105, .1, .1], [0, 0, 0]), blob(hide, [.05, .03, .06], [0, .09, 0]));
    mount.position.set(side * .33, .38, 0);
    chest.add(mount);
    // Fingers lie along +x from the wrist with their backs to +y, and curl
    // towards the palm. The last of them is the thumb.
    const hand = new Group();
    hand.scale.setScalar(1.5);
    hand.add(blob(hide, [.086, .028, .072], [.066, 0, 0]));
    const fingers = [-1.5, -.5, .5, 1.5, 0].map((row, n) => {
      const thumb = n === 4;
      const base = new Group();
      base.position.set(thumb ? .03 : .13, 0, thumb ? -side * .07 : row * .042);
      const joints = [];
      let parent = base;
      (thumb ? [.1, .08, .06] : [.17, .14, .11]).forEach((length, k, lengths) => {
        const joint = new Group();
        if (k) joint.position.x = lengths[k - 1];
        joint.add(new Mesh(bones[thumb ? 1 : 0][k], hide), blob(hide, [.027 - k * .004, .026 - k * .004, .027 - k * .004], [0, 0, 0]));
        parent.add(joint);
        joints.push(joint);
        parent = joint;
      });
      const nail = new Mesh(talon, horn);
      nail.position.x = thumb ? .05 : .1;
      nail.rotation.z = -.18;
      if (thumb) nail.scale.setScalar(.8);
      parent.add(nail);
      hand.add(base);
      return { base, joints, row, thumb };
    });
    grip.add(hand);
    return { side, mount, shoulder, elbow, grip, upper: BEAST_ARM[0], fore: BEAST_ARM[1], hand, fingers };
  });

  // Legs: the thigh and shin fold like a dog's hind leg over a long foot that
  // stands on its toes, heel in the air.
  const HEEL = new Vector3(0, .3, -.15);
  const thigh = easeThrough([[0, .114], [.25, .14], [.7, .09], [1, .074]]);
  const shin = easeThrough([[0, .072], [.2, .094], [.6, .056], [1, .044]]);
  const thighSkin = boneSkin(BEAST_LEG[0], (u, a) => thigh(u) * (1 + .16 * Math.sin(clamp(u / .7) * Math.PI) * Math.max(0, -Math.cos(a)) + .05 * Math.cos(a * 3) * u), 16, 14);
  const shinSkin = boneSkin(BEAST_LEG[1], (u, a) => shin(u) * (1 + .22 * Math.sin(clamp(u / .5) * Math.PI) * Math.max(0, Math.cos(a)) + .08 * Math.cos(a * 4) * u), 16, 14);
  const legs = [-1, 1].map(side => {
    const mount = new Group(), shoulder = new Group(), elbow = new Group(), grip = new Object3D();
    elbow.position.x = BEAST_LEG[0];
    grip.position.x = BEAST_LEG[1];
    shoulder.add(solid(new Mesh(thighSkin, hide)), blob(hide, [.1, .092, .092], [.03, 0, 0]), elbow);
    elbow.add(solid(new Mesh(shinSkin, hide)), blob(hide, [.07, .078, .066], [0, -.02, 0]), blob(hide, [.046, .05, .044], [BEAST_LEG[1], 0, 0]), grip);
    mount.add(shoulder);
    root.add(mount);
    return { side, mount, shoulder, elbow, grip, upper: BEAST_LEG[0], fore: BEAST_LEG[1] };
  });
  const sole = gridSkin(8, 10, (u, v, out) => {
    // From the heel down and forward to the ball of the foot.
    const a = v * Math.PI * 2, r = mix(.04, .052, u) * (1 + .25 * Math.sin(u * Math.PI));
    out.set(Math.cos(a) * r * 1.15, mix(HEEL.y, .045, u) + Math.sin(a) * r * .6, mix(HEEL.z, .07, u) + Math.sin(a) * r * .5);
  });
  const toeBone = boneSkin(.2, (u, a) => mix(.034, .022, u) * (1 + .25 * (1 - Math.sin(u * Math.PI)) ** 2), 6, 8);
  const toeNail = claw(.17, .024);
  const feet = legs.map(() => {
    const foot = new Group();
    foot.add(solid(new Mesh(sole, hide)), blob(hide, [.06, .04, .06], [0, .045, .08]));
    for (const splay of [-.5, 0, .5]) {
      const toe = new Group();
      toe.position.set(Math.sin(splay) * .03, .035, .09);
      toe.rotation.y = -Math.PI / 2 + splay;
      const nail = new Mesh(toeNail, horn);
      nail.position.x = .18;
      nail.rotation.z = -.25;
      toe.add(new Mesh(toeBone, hide), nail);
      foot.add(toe);
    }
    // A spur behind the heel.
    const spur = new Mesh(toeNail, horn);
    spur.scale.setScalar(.6);
    spur.position.copy(HEEL);
    spur.rotation.set(0, Math.PI / 2, -.5);
    foot.add(spur);
    root.add(foot);
    return foot;
  });

  const toEnd = new Vector3();
  const pole = new Vector3();
  const across = new Vector3();
  const basis = new Matrix4();
  const held = new Quaternion();
  const wanted = new Quaternion();
  return {
    root, head, arms, legs, textures: [hideMap, hideBump, fleshMap],
    // The body for a frame, from a pose like BEAST; set the limbs after it.
    // `bloom` opens the petals and `flutter` is the phase they shake at.
    settle(p) {
      root.position.set(p.x, p.y, p.z);
      root.rotation.set(p.pitch, p.yaw, p.roll);
      root.scale.setScalar(p.size);
      hips.position.y = BEAST_HIP - p.crouch;
      hips.rotation.x = p.crouch * .3;
      spine.rotation.x = p.lean * .5;
      chest.rotation.x = p.lean * .5;
      neck.rotation.set(p.nod * .4 + JUT, p.turn * .4, 0);
      head.rotation.set(p.nod * .6 - JUT, p.turn * .6, 0);
      petals.forEach((flap, i) => { flap.rotation.x = mix(.25, -1.22, p.bloom) + Math.sin(p.flutter + i * 2.4) * .06 * p.bloom; });
      // A string runs from one petal's edge to the next one's, thins as they
      // part and is gone once the mouth is wider than it can stretch.
      petals.forEach(flap => {
        flap.updateMatrix();
        flap.parent.updateMatrix();
      });
      drool.forEach(({ strand, from, to, i, snaps, thick }) => {
        strand.visible = p.bloom > .14 && p.bloom < snaps;
        if (!strand.visible) return;
        const next = petals[(i + 1) % 5];
        ends[0].copy(from).applyMatrix4(petals[i].matrix).applyMatrix4(petals[i].parent.matrix);
        ends[1].copy(to).applyMatrix4(next.matrix).applyMatrix4(next.parent.matrix);
        const length = ends[1].sub(ends[0]).length();
        strand.position.copy(ends[0]);
        strand.quaternion.setFromUnitVectors(UP, ends[1].divideScalar(length));
        const width = thick * (1 - .6 * clamp(p.bloom / snaps));
        strand.scale.set(width, length, width);
      });
      legs.forEach(leg => leg.mount.position.set(leg.side * .13, hips.position.y - .04, 0));
      root.updateMatrixWorld(true);
    },
    // A wrist to a point in the world, elbow out and down.
    reach(arm, target) {
      chest.worldToLocal(toEnd.copy(target)).sub(arm.mount.position);
      bendLimb(arm, toEnd, pole.set(arm.side * .7, -1, -.3));
    },
    // Lays a hand's fingers along `fingers` with their backs to `back`, both
    // in the world, by `weight`: at 0 the hand follows its forearm.
    aim(arm, fingers, back, weight) {
      arm.hand.quaternion.identity();
      if (weight <= 0) return;
      across.crossVectors(fingers, back).normalize();
      basis.makeBasis(fingers, pole.crossVectors(across, fingers), across);
      arm.grip.getWorldQuaternion(held).invert();
      arm.hand.quaternion.slerp(held.multiply(wanted.setFromRotationMatrix(basis)), weight);
    },
    // 0 holds the fingers out straight, 1 hooks them; `spread` fans them.
    flex(arm, curl, spread) {
      arm.fingers.forEach(({ base, joints, row, thumb }) => {
        base.rotation.y = thumb ? arm.side * .7 : -row * .2 * spread;
        joints.forEach((joint, k) => { joint.rotation.z = -curl * [.5, .75, .65][k] * (thumb ? .7 : 1); });
      });
    },
    // The toes of a foot to a point in the beast's own space, knee forward,
    // toes hanging once it is off the ground. The leg ends at the heel.
    step(leg, target) {
      const foot = feet[legs.indexOf(leg)];
      foot.position.copy(target);
      foot.rotation.x = Math.min(.9, target.y * 1.5);
      toEnd.copy(HEEL).applyEuler(foot.rotation).add(target).sub(leg.mount.position);
      bendLimb(leg, toEnd, pole.set(leg.side * .2, 0, 1));
    },
  };
}

// Strands of the page's skin across the tear, each anchored to the same point
// of both papers, so it stretches as they part, snaps at its own length and
// shrinks back to its edge.
function createStrands(scene, count) {
  const sinew = new MeshBasicMaterial({ color: 0x9e1b2e, toneMapped: false });
  const strand = new CylinderGeometry(1, 1, 1, 5).translate(0, .5, 0);
  const halves = Array.from({ length: count * 2 }, () => {
    const half = new Mesh(strand, sinew);
    scene.add(half);
    return half;
  });
  const span = new Vector3();
  return {
    // Strand `i` between `from` and `to` in the world, `age` after it snapped
    // (negative while it holds) and `strain` of the way to snapping.
    draw(i, from, to, age, strain) {
      const length = span.subVectors(to, from).length();
      const kept = age < 0 ? .5 : .5 * (1 - out(clamp(age / .16)));
      const width = (.006 + fract(i * .37) * .01) * (1 - .55 * clamp(strain));
      halves.slice(i * 2, i * 2 + 2).forEach((half, end) => {
        half.visible = kept > .01;
        half.position.copy(end ? to : from);
        half.quaternion.setFromUnitVectors(UP, span.subVectors(end ? from : to, end ? to : from).normalize());
        half.scale.set(width, length * kept, width);
      });
    },
  };
}

// Yeet. The gate snaps shut exactly when the send-offs plugin plays the voice.
const SHUT = 3.32;
const RELEASE = 2.93;
// The beast is through the page at LUNGE, and the page hits it at HIT.
const LUNGE = .92;
const HIT = 3.04;
// Where the host's crumpled page is (67% across, 45% down) at the kid's depth.
const SWOOP = new Vector3(1.95, 2.55, .9);
// Where the beast squares up to the kid.
const DEN = new Vector3(-1.9, 0, .6);
const STRANDS = 16;

// Beats: claws punch through the seam of the page (0.04-0.18) and haul its
// halves apart (0.15-0.9), the beast lunges through the tear (0.92) and roars
// at the room (1.0-1.5), and the kid jumps out of its skin (0.95-1.15), shakes
// (1.15-1.55) and steels itself (1.55-1.85) while the beast lopes off round
// it (1.6-2.3). The kid holds a hand out for the page (1.85-2.4), catches the
// ball (2.48), draws it back and plants the front foot (2.88) as the
// beast rears over it (2.6), hurls it (2.93) down the beast's throat (3.04),
// which throws the beast back through the gate, unclips the walkie-talkie
// (3.05-3.15), turns back and reports in as the gate snaps shut (3.32), then
// punches the air (4.2-4.5).
const Y = {
  // Well off to one side while the beast is at the page, then two steps in
  // to where the page comes down.
  x: [[0, 2.3], [1.44, 2.3], [2.03, 1.05], [2.48, 1.05], [2.72, 1.14], [3.02, .83], [3.46, 1]],
  yaw: [[0, -.3], [.4, -.6], [.85, -.48], [1.13, -.2], [1.5, -.28], [1.72, -.42], [2.07, .09], [2.38, .12], [2.55, -.1], [2.81, -1.24], [3.015, -1.81], [3.43, -.29], [3.92, -.24], [4.35, -.08]],
  y: [[.965, 0], [1.055, .066, out], [1.145, 0, fall], [4.16, 0], [4.325, .17, out], [4.49, 0, fall]],
  crouch: [[0, .04], [.94, .066], [1.02, .004], [1.14, .03], [1.22, .156, out], [1.52, .11], [1.63, .093], [1.745, .176], [1.96, .024], [2.22, .044], [2.43, .025], [2.55, .109], [2.73, .043], [2.83, .084], [RELEASE, .066], [3.055, .151], [3.33, .027], [3.46, .092], [3.75, .035], [3.96, .046], [4.065, .162], [4.17, 0], [4.47, .009], [4.586, .18, out], [4.81, .03], [5, .048]],
  lean: [[0, .1], [.83, .15], [1.056, -.12], [1.26, .067], [1.61, .1], [1.86, .026], [2.48, .065], [2.795, -.126], [3.008, .301], [3.31, .015], [3.5, .084], [3.8, .025], [4.086, .142], [4.264, -.126], [4.435, -.054], [4.61, .125], [4.85, .02]],
  twist: [[1.43, 0], [1.7, .17], [1.99, -.14], [2.29, 0], [2.57, .1], [2.795, .48], [2.982, -.62], [3.31, .045], [3.78, -.1], [4.11, .08], [4.47, 0]],
  tilt: [[1.11, 0], [1.32, .045], [1.52, -.05], [1.76, .074], [2.04, 0], [2.51, -.062], [2.79, -.126], [2.987, .133], [3.26, 0], [4.07, 0], [4.32, -.086], [4.55, .04], [4.83, 0]],
  nod: [[0, .05], [1.085, -.2], [1.38, -.08], [1.61, .084], [1.96, -.05], [2.28, .014], [2.54, .262], [2.76, -.05], [3.03, -.28], [3.28, .067], [3.44, .165], [3.65, -.05], [3.96, .027], [4.1, .133], [4.32, -.19], [4.49, -.1], [4.63, .116], [4.85, -.02]],
  // The head follows the beast: round to the tear, then after it as it goes by.
  turn: [[0, -.4], [.4, -.7], [.85, -.3], [1.15, 0], [1.46, -.09], [1.69, -.49], [1.98, .1], [2.46, .29], [2.56, .22], [2.755, -.74], [2.94, .083], [3.1, .52], [3.33, .17], [3.45, .08], [3.69, -.398], [3.95, .19], [4.19, .12], [4.5, 0]],
  // Torch hand: low and ahead, flung up at the scare, pointed at the beast
  // through the wind-up, punched high at the end.
  left: [[0, -.3, 1.12, .34], [.95, -.3, 1.12, .34], [1.05, -.4, 1.42, .3, out], [1.5, -.36, 1.22, .36], [1.85, -.3, 1.0, .25], [2.45, -.32, 1.0, .2], [2.72, -.4, 1.25, .45], [RELEASE, -.4, 1.1, .3], [3.2, -.36, 1.02, .22], [3.36, -.44, 1.2, .3, out], [3.5, -.38, .98, .24], [3.68, -.46, 1.16, .2], [3.86, -.36, 1.0, .26], [4.0, -.36, 1.04, .24], [4.12, -.4, .84, .06], [4.23, -.22, 2.14, .14, out], [4.36, -.28, 2.02, .2], [4.48, -.34, 1.76, .28, out], [4.64, -.28, 2.0, .22], [4.8, -.3, 1.94, .24]],
  // Throwing hand: offered out for the page, cocked back high, whipped
  // through and down, to the clip on the jacket, then up beside the mouth.
  right: [[0, .34, .92, .08], [.95, .34, .92, .08], [1.05, .45, 1.45, .25, out], [1.5, .36, 1.05, .22], [1.85, .36, .95, .1], [2.1, .48, 1.3, .5], [2.42, .5, 1.36, .5], [2.5, .46, 1.24, .46, out], [2.62, .42, 1.32, .44],
    [2.708, .53, 1.48, -.09], [2.79, .55, 1.77, -.34], [2.857, .654, 1.85, .162, fall], [RELEASE, .1, 1.59, .81, u => u],
    [2.982, -.096, 1.253, .76, u => u], [3.049, -.14, .99, .489, out], [3.13, .14, 1.02, .3], [3.33, .37, 1.37, .42], [4, .35, 1.4, .37], [4.101, .38, 1.18, .3], [4.347, .53, 1.72, .26], [4.58, .41, 1.23, .31], [4.8, .39, 1.37, .3]],
  toMouth: [[3.21, 0], [3.47, 1], [3.96, 1], [4.147, 0]],
  speech: [[3.47, 0], [3.56, .48], [3.64, .05], [3.75, .75], [3.86, .16], [3.92, .36], [4.03, 0]],
  curl: [[0, .56], [1.82, .46], [2.27, -.16], [2.46, -.12], [2.56, .235], [2.898, .235], [RELEASE, -.17], [3.05, -.06], [3.13, .51]],
  // The x keys are footprints in the clearing. Push off the back shoe,
  // plant the other before the arm comes through, then step back around.
  footL: [[0, 2.09, 0, -.045], [1.48, 2.09, 0, -.045], [1.64, 1.45, .137, .093], [1.8, .865, 0, .09], [2.66, .865, 0, .09], [2.773, .831, .102, -.06], [2.88, .615, 0, -.17], [3.243, .615, 0, -.17], [3.352, .72, .078, -.02], [3.46, .812, 0, .078], [4.17, .812, 0, .078], [4.34, .81, .096, -.055], [4.49, .79, 0, .064]],
  footR: [[0, 2.47, 0, .069], [.968, 2.47, 0, .069], [1.06, 2.5, .073, .015], [1.145, 2.48, 0, .012], [1.668, 2.48, 0, .012], [1.816, 1.78, .153, -.153], [2.014, 1.257, 0, -.045], [2.48, 1.257, 0, -.045], [2.57, 1.313, .046, .049], [2.664, 1.27, 0, .158], [3.012, 1.27, 0, .158], [3.146, 1.168, .116, .067], [3.27, 1.202, 0, -.056], [4.16, 1.202, 0, -.056], [4.312, 1.23, .145, -.15], [4.49, 1.216, 0, -.036]],
  toeL: [[1.48, -.46], [1.8, -.21], [2.66, -.21], [2.88, -1.61], [3.243, -1.61], [3.46, -.38], [4.17, -.38], [4.49, -.17]],
  toeR: [[1.668, -.075], [2.014, .17], [2.48, .17], [2.664, -.65], [3.012, -.65], [3.27, .09]],
  face: [
    [0, mood({ smile: -.1, worry: 0.6, lookX: -.6 })],
    [.4, mood({ smile: -.2, worry: 0.8, lookX: -1 })],
    [.85, mood({ smile: -.2, worry: 0.6, lookX: -.3 })],
    [.95, mood({ jaw: .9, smile: -.3, brow: 1, wide: 1, lookX: -.2, lookY: .5 }), whip],
    [1.2, mood({ jaw: .55, smile: -.4, brow: .9, wide: .8, lookX: -.2, lookY: .5 })],
    [1.5, mood({ jaw: .15, smile: -.5, brow: -.8, wide: .3, lookX: -.5 })],
    [1.75, mood({ smile: -.15, brow: -.6, lookX: .3 })],
    [1.95, mood({ smile: 0, brow: .16, jaw: .13, lookX: .56, lookY: .5 })],
    [2.35, mood({ smile: .07, brow: .36, jaw: .22, lookX: .67, lookY: .55 })],
    [2.49, mood({ smile: 0, brow: -.3, lookX: .48, lookY: -.81 })],
    [2.608, mood({ smile: -.1, brow: -.51, lookX: -.91, lookY: .21 })],
    [2.79, mood({ smile: -.23, brow: -.74, jaw: .12, lookX: -.43, lookY: .21 })],
    [RELEASE, mood({ jaw: .7, smile: 0, brow: -.57, lookX: -.24 }), whip],
    [3.15, mood({ jaw: .25, smile: 0, brow: .18, wide: .35, lookX: -.58, lookY: .23 })],
    [3.28, mood({ smile: .17, brow: .35, lookX: -.6 })],
    // The slam makes him start and flinch; then he tells it, with a look
    // back at the gate that his eyes begin.
    [SHUT, mood({ smile: .2, brow: .9, wide: 1, lookX: -.8 }), whip],
    [3.406, mood({ smile: -.12, brow: -.24 })],
    [3.52, mood({ smile: .28, brow: .4, wide: .2, lookX: .2 })],
    [3.616, mood({ smile: .36, brow: .5, lookX: -.81 })],
    [3.738, mood({ smile: .56, brow: .62, lookX: -.49 })],
    [3.86, mood({ smile: .68, brow: .41, lookX: .33 })],
    [4.048, mood({ smile: .89, brow: .22, lookY: -.1 })],
    [4.298, mood({ jaw: .91, smile: 1, brow: .72, lookY: .48 })],
    [4.51, mood({ jaw: .65, smile: .94, brow: .52 })],
    [4.75, mood({ jaw: .21, smile: .83, brow: .39 })],
  ],
};

// The beast: pressed up behind the page, through it and rocked back to roar,
// off round the kid, reared up over the kid, and bowled over by the page.
const B = {
  // How far in front of the camera it stands, in the stage's `near`s.
  depth: [[0, 1.5], [.8, 1.16], [LUNGE, 1.02, fall], [1.05, .8, out], [1.5, .86]],
  // The head finds the thrower first; the shoulders follow as it backs off.
  yaw: [[1.37, 0], [1.64, .46], [1.98, .82], [2.35, 1.34], [2.65, 1.17], [HIT, 1.26]],
  crouch: [[0, .12], [.8, .12], [LUNGE, .34], [1.05, 0, out], [1.5, .06], [1.66, .3], [2.3, .26], [2.5, .2], [2.64, -.04, out], [2.95, 0]],
  lean: [[0, .32], [.8, .38], [LUNGE, .7], [1.06, -.16, out], [1.5, -.08], [1.68, .7], [2.25, .7], [2.45, .3], [2.64, -.2, out], [2.95, -.12], [HIT + .06, -.9, out]],
  // Which way the bud points, whatever the back is doing: up is negative.
  face: [[0, .1], [.8, 0], [1.05, -.12, out], [1.5, -.05], [1.7, .1], [2.3, 0], [2.64, -.1], [2.95, -.05]],
  turn: [[1.32, 0], [1.58, .83, out], [1.98, .38], [2.4, -.08], [2.92, .08]],
  bloom: [[.96, 0], [1.02, .2], [1.1, 1.12, out], [1.2, 1], [1.5, .96], [1.68, .12], [2.5, .1], [2.6, 1.1, out], [2.72, 1], [HIT, .9], [HIT + .08, .35], [3.3, .2]],
  // A wrist in the beast's own space, mirrored for the other arm: out wide
  // for the roar, low on the run, up over the kid, flung out by the hit.
  hand: [[0, 1.05, 2.1, .7], [LUNGE, 1.05, 2.1, .7], [1.07, 1.25, 2.45, .35, out], [1.5, 1.2, 2.3, .3], [1.7, .4, 1.15, .6], [2.3, .42, 1.2, .55], [2.5, .5, 1.5, .5], [2.64, .85, 2.75, .45, out], [2.95, .9, 2.65, .5], [HIT + .07, .45, 2.0, 1.25, out], [3.3, .5, 2.2, 1.3]],
  curl: [[.8, .45], [1.05, .3, out], [1.5, .35], [1.7, .7], [2.5, .7], [2.64, .25, out], [2.95, .3], [HIT + .07, .6]],
};

// How far the kid's curls, cap and rucksack lag behind him at `t` on a
// send-off's tracks: each chases his height, his tip forward and his turn.
function trailing(tracks, t) {
  const height = time => keys(time, tracks.y) - keys(time, tracks.crouch);
  const tip = time => keys(time, tracks.lean) + keys(time, tracks.nod) * .6;
  const spin = time => keys(time, tracks.yaw) + keys(time, tracks.turn) * .6;
  return { bounce: (chase(height, t) - height(t)) * 9, swing: (chase(tip, t) - tip(t)) * 2.4, side: (chase(spin, t, 150, 8) - spin(t)) * .8 };
}

function createGateScene(container, title, word) {
  const stage = createStage(container);
  const { scene, camera, glow, renderer } = stage;
  // In portrait, leave room for the tree and follow the creature towards it
  // only once the kid has stepped in from the opposite edge.
  const pan = 1 - smooth(range(camera.aspect, .74, 1.12));
  camera.position.z = Math.max(camera.position.z, 10.8 / camera.aspect);
  camera.lookAt(0, 2.05, 0);
  // The invisible shadow catcher crosses the paper in a tall window. It
  // mustn't cut off the smouldering edge where it meets the ground.
  stage.floor.material.depthWrite = false;
  const tear = SCENES.yeet;
  const set = createSet(stage, tear, word);
  const mask = createPageMask(camera, tear);
  // A smouldering edge on each half. These ribbons ride the masks in
  // paper coordinates, so the claws pass in front of them as they pull.
  const char = paint(128, 512, (ctx, w, h) => {
    const edge = ctx.createLinearGradient(0, 0, w, 0);
    edge.addColorStop(0, '#ffe0af');
    edge.addColorStop(.045, '#ff5026');
    edge.addColorStop(.14, '#c20b18cb');
    edge.addColorStop(.42, '#5c030678');
    edge.addColorStop(1, '#37020600');
    ctx.fillStyle = edge;
    for (let y = 0; y < h; y++) {
      ctx.globalAlpha = .65 + .21 * Math.sin(y * .23) + kidChance(y) * .14;
      ctx.fillRect(0, y, w, 1);
    }
  });
  const burn = new MeshBasicMaterial({ map: char, transparent: true, side: DoubleSide, depthWrite: false, toneMapped: false });
  const steps = tear.seam.length - 1;
  mask.sheet.children.forEach((paper, i) => {
    const strip = gridSkin(steps, 1, (u, v, point) => {
      point.set(tear.seam[Math.round(u * steps)] + (i ? 1 : -1) * v * 6, 50 - u * 100, .012);
    }, { closed: false });
    paper.add(new Mesh(strip, burn));
  });
  const portal = gate(set.glowMap);
  const fog = mist(set.glowMap);
  scene.add(...fog.banks, portal.crack);
  const kid = createKid(scene, camera, set.portrait);
  const beast = createBeast();
  scene.add(kid.root, beast.root);
  const { torch, shine, radio } = kid;
  const { ball, texture } = paperBall(title);
  scene.add(ball);
  const textures = [...kid.textures, ...beast.textures, texture];
  const trail = Array.from({ length: 5 }, (_, i) => new Mesh(ball.geometry, new MeshBasicMaterial({ color: 0xffe6e0, transparent: true, opacity: .3 - i * .05, depthWrite: false })));
  scene.add(...trail);
  const shadow = ground(scene, set.glowMap, kid.root, 2.1, kid.feet);
  const beastShadow = ground(scene, set.glowMap, beast.root, 3.3);
  const glare = color => new Sprite(new SpriteMaterial({ map: set.glowMap, color, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false }));
  // The flash as the gate shuts, in the air in front of it.
  const flare = glare(0xffd8dc);
  flare.position.copy(GATE).add(FACING);
  // The other side's red, behind the beast while it is at the page.
  const rift = glare(NEON);
  rift.scale.set(6.5, 8, 1);
  scene.add(flare, rift);
  const strands = createStrands(scene, STRANDS);
  const parts = burstParts();
  const embers = createFlecks(scene, 40, [parts.ember, parts.cinder]);
  const crackle = createFlecks(scene, 16, [parts.static]);
  const breach = createFlecks(scene, 26, [{ ...parts.ember, size: .03 }]);
  const spit = createFlecks(scene, 24, [parts.ember, parts.static]);
  const smack = createFlecks(scene, 20, [parts.spark, parts.static]);

  const hands = [new Vector3(), new Vector3()];
  const feet = [new Vector3(), new Vector3()];
  const p = { ...STANCE };
  const face = { ...FACE };
  const b = { ...BEAST };
  const at = new Vector3();
  const to = new Vector3();
  const holster = new Vector3();
  const speaker = new Vector3();
  const wrist = new Vector3();
  const grip = new Vector3();
  const outward = new Vector3();
  const fingers = new Vector3();
  const edge = { x: 0, y: 0 };
  const stride = [new Vector3(), new Vector3()];
  const { x: camX, y: camY, z: camZ } = camera.position;
  camera.updateMatrixWorld();
  const toCamera = new Vector3(0, 0, 1).applyQuaternion(camera.quaternion);
  // Once through the page the beast stands this far from the camera: its
  // open head fills the middle of a window of any shape.
  const near = Math.min(11.25, Math.max(3.4, 8.2 / camera.aspect));
  const standoff = t => near * keys(t, B.depth);
  // The unseen page stays between the beast's body and its claws until the
  // beast is through it. Let it fall behind the actors but stay in front
  // of the roots, so the tree never appears pasted over the page.
  const pageDepth = t => t < LUNGE ? standoff(t) - 1.15 : mix(standoff(LUNGE) + 1, camZ + 1, smooth(range(t, LUNGE, 1.4)));
  const gap = (t, along) => mask.edge(t, 1, along, 0, edge).x - mask.edge(t, -1, along, 0, edge).x;
  // Each strand gives once the tear is as wide as it is long, in percent of
  // the screen: the time that happens, found once.
  const snaps = Array.from({ length: STRANDS }, (_, i) => {
    const along = 5 + 90 * fract(i * .618 + .1), length = 5 + 22 * fract(i * .377 + .2);
    let from = .15, until = 1.25;
    for (let step = 0; step < 20; step++) {
      const middle = (from + until) / 2;
      if (gap(middle, along) < length) from = middle;
      else until = middle;
    }
    return { along, length, at: until };
  });

  function pose(t) {
    for (const key of ['x', 'yaw', 'y', 'crouch', 'lean', 'twist', 'tilt', 'nod', 'turn', 'toMouth']) p[key] = keys(t, Y[key]);
    p.z = 1.5;
    const shake = pulse(t, 1.12, 1.58);
    p.sway = Math.sin(t * 47) * .012 * shake;
    p.tilt += Math.sin(t * 39) * .03 * shake;
    p.lean += Math.sin(t * 5.2) * .012;
    p.sway += .05 * pulse(t, 2.35, 2.618) - .043 * pulse(t, 3.48, 4.03);
    p.nod += .057 * pulse(t, 3.705, 3.94);
    keysV(t, Y.left, hands[0]);
    keysV(t, Y.right, hands[1]);
    // The torch sweeps the woods while the kid creeps about.
    hands[0].x += Math.sin(t * 2.2) * .06 * (1 - range(t, .85, .95));
    hands[0].y += Math.sin(t * 50) * .01 * shake;
    keysV(t, Y.footL, feet[0]);
    keysV(t, Y.footR, feet[1]);
    for (const foot of feet) foot.x = (foot.x - p.x) / p.size;
    poseKid(kid, p, hands, feet, [keys(t, Y.toeL), keys(t, Y.toeR)]);
    const f = sample(Y.face, t, face);
    f.jaw = Math.max(f.jaw, keys(t, Y.speech));
    f.blink = Math.max(blinkAt(t, .67), blinkAt(t, 1.53), blinkAt(t, 3.402), blinkAt(t, 4.56));
    kid.face(f);
    kid.bobble.rotation.set(wobble(t, .95, 14, 4) * .5 + wobble(t, RELEASE, 12, 4) * .4 + wobble(t, 4.3, 14, 4) * .4, 0, wobble(t, 2.9, 10, 4) * .4);
    // His curls, cap and rucksack trail his jumps, nods and turns, and settle.
    kid.loose(trailing(Y, t));
  }

  // How far the beast has gone from the page to its den, and from there to
  // the gate.
  const gone = t => smooth(range(t, 1.6, 2.32));
  const thrown = t => out(range(t, HIT, 3.29));

  function poseBeast(t) {
    const away = gone(t), back = thrown(t), gallop = away * Math.PI * 4, running = Math.sin(away * Math.PI);
    b.size = mix(1, 1.3, away) * (1 - smooth(range(t, HIT + .04, 3.3)));
    b.x = mix(mix(camX, DEN.x, away), GATE.x, back);
    b.z = mix(mix(camZ - standoff(t), DEN.z, away), GATE.z, back);
    b.y = back * (GATE.y - 1.3 * b.size) + Math.sin(back * Math.PI) * .7;
    b.yaw = keys(t, B.yaw);
    b.pitch = -back * .72;
    const roar = pulse(t, 1.02, 1.5) + pulse(t, 2.6, 2.95);
    b.roll = Math.sin(gallop) * .07 * running + Math.sin(t * 29) * .02 * roar;
    for (const key of ['crouch', 'lean', 'turn', 'bloom']) b[key] = keys(t, B[key]);
    b.crouch += Math.sin(gallop) ** 2 * .12 * running + .09 * pulse(t, 2.25, 2.48);
    b.nod = keys(t, B.face) - b.lean;
    // It heaves as it roars, its chest pumping, and its head trails its body:
    // when the back swings, the bud lags and catches up.
    b.crouch += Math.sin(t * 9) * .07 * roar;
    b.lean += Math.sin(t * 9 + 1.2) * .1 * roar;
    const bend = time => keys(time, B.lean);
    b.nod += bound((chase(bend, t, 160, 9) - bend(t)) * 1.3, .35);
    // It casts about behind the page before it finds the way through.
    b.turn += Math.sin(t * 11) * .22 * (1 - range(t, .7, .9));
    b.flutter = t * 46;
    beast.settle(b);

    const held = 1 - smooth(range(t, .8, LUNGE));
    const curl = keys(t, B.curl);
    beast.arms.forEach((arm, i) => {
      const { side } = arm;
      // The far arm follows the near one a beat late and a little lower, so
      // the two never move as a mirrored pair.
      keysV(t - i * .07, B.hand, wrist);
      wrist.x *= side;
      wrist.y -= i * .12;
      wrist.z += i * .1;
      wrist.y += Math.sin(t * 40 + i) * .03 * roar;
      wrist.z += side * Math.sin(gallop) * .45 * running;
      // Reach past the jaw rather than blocking it with the near forearm.
      const reach = smooth(range(t, 2.46, 2.66)) * (1 - smooth(range(t, 2.95, HIT + .08)));
      wrist.y -= reach * (i ? .12 : .53);
      wrist.z += reach * (i ? .1 : .78);
      beast.root.localToWorld(wrist);
      if (held > 0) {
        // Each claw punches through the page on its own beat, hooks over the
        // torn edge of its paper and stays on it as the paper swings away.
        // Each holds a notch of its own paper, so the arms never cross, with
        // the knuckles on the edge, the fingers out over the page and the
        // claws sunk into it.
        const through = out(range(t, .04 + i * .06, .12 + i * .06));
        const swing = tear.pose(t).papers[i].rotate * Math.PI / 180;
        mask.edge(t, side, i ? 45.5 : 36.4, 0, edge);
        screenPoint(camera, edge.x, edge.y, pageDepth(t) + mix(.4, -.24, through), grip);
        outward.set(side * Math.cos(swing), -side * Math.sin(swing), 0).applyQuaternion(camera.quaternion);
        wrist.lerp(grip.addScaledVector(outward, -.2), held);
        fingers.copy(outward).addScaledVector(toCamera, .25).normalize();
      }
      beast.reach(arm, wrist);
      beast.aim(arm, fingers, toCamera, held);
      beast.flex(arm, curl, 1 - .5 * held);
    });
    beast.legs.forEach((leg, i) => {
      const swing = gallop + i * Math.PI;
      // It steps into the lunge, one foot and then the other, instead of
      // sliding forward on planted feet.
      const lunge = smooth(range(t, .78 + i * .1, .98 + i * .1)) * (1 - smooth(range(t, 1.3, 1.6)));
      const lift = pulse(t, .78 + i * .1, .98 + i * .1) * .25;
      beast.step(leg, stride[i].set(leg.side * (.27 + .12 * running), Math.max(0, Math.cos(swing)) * .32 * running + back * .5 + lift, leg.side * .15 - Math.sin(swing) * .52 * running + back * .7 + lunge * .55));
    });
  }

  function render(t) {
    // The camera moves first: the page and the claws on it are placed from it.
    const push = smooth(range(t, 1.48, 2.92)) - .7 * out(range(t, HIT, 3.63));
    const recoil = .09 * wobble(t, LUNGE, 24, 7) + .06 * wobble(t, HIT, 26, 8) + .12 * wobble(t, SHUT, 21, 8);
    camera.position.x = camX - .18 * push - .86 * pan * gone(t) + recoil * .32;
    camera.position.y = camY - .19 * push + recoil;
    camera.position.z = camZ - 1.45 * push + recoil * 1.7;
    camera.updateMatrixWorld();

    pose(t);
    // The torch points ahead and a little down, at the beast through the
    // wind-up, and up with the fist at the end.
    const aimBeast = pulse(t, 2.62, 3.15);
    const punch = smooth(range(t, 4.12, 4.24));
    carry(kid, torch, kid.left, [mix(.25 - Math.sin(t * 2.2) * .05, -.1, aimBeast) - punch * 1.6, mix(-.25 + Math.sin(t * 1.3) * .25, .9, aimBeast) * (1 - punch) - range(t, .95, 1.05) * .4 * (1 - range(t, 1.6, 1.9)), 0]);
    shine(1 - .7 * pulse(t, .94, 1.1) - .5 * punch);

    // The walkie-talkie hangs on the jacket until the throwing hand fetches it.
    const drawn = t >= 3.13;
    kid.catchPage(drawn, keys(t, Y.curl));
    if (t < 3.21) {
      kid.chest.localToWorld(holster.set(.17, .03, .26));
      kid.root.worldToLocal(holster);
      radio.walkie.position.copy(holster);
      radio.walkie.rotation.set(-.1, .5, -.15);
      // Meet the clip with the wrist before switching the hand meshes.
      if (t > 3.046) {
        const pickup = smooth(range(t, 3.046, 3.13)) * (1 - smooth(range(t, 3.13, 3.21)));
        radio.walkie.translateZ(-RADIO_GRIP);
        kid.hand(kid.right, hands[1].lerp(radio.walkie.position, pickup), 0);
        radio.walkie.position.copy(holster);
      }
    }
    if (drawn) {
      const lift = smooth(range(t, 3.13, 3.39));
      carry(kid, radio.walkie, kid.right, [-.1 + p.nod * .35 * lift, mix(.5, -1.68, lift) + .9 * smooth(range(t, 4, 4.3)), mix(-.15, -.055, lift)]);
    }
    radio.aerial(.25 + .75 * smooth(range(t, 3.255, 3.445)), wobble(t, 3.32, 16, 4) * .63 + Math.sin(t * 7) * .06 + wobble(t, 4.3, 16, 4) * .5, wobble(t, 3.32, 12, 4) * .35 + Math.sin(t * 5) * .04);
    radio.lamp(p.toMouth);

    poseBeast(t);
    beast.root.visible = t < 3.3;
    mask.sheet.visible = t < 2.65;
    mask.update(t, pageDepth(t));
    burn.opacity = smooth(range(t, .035, .18)) * (1 - smooth(range(t, 1.38, 2.42)));
    const skin = pageDepth(Math.min(t, LUNGE - .01)) - .03;
    snaps.forEach((strand, i) => {
      screenPoint(camera, mask.edge(t, -1, strand.along, 0, edge).x, edge.y, skin, at);
      screenPoint(camera, mask.edge(t, 1, strand.along, 0, edge).x, edge.y, skin, to);
      strands.draw(i, at, to, t - strand.at, gap(t, strand.along) / strand.length);
    });
    const away = gone(t);
    rift.position.set(camX, 2.5, camZ - standoff(t) - 2.4);
    rift.material.opacity = (.35 + .12 * Math.sin(t * 12)) * (1 - smooth(range(t, 1.45, 1.9)));
    rift.visible = t < 1.9;
    fling(breach, t - .16, screenPoint(camera, 50, 50, skin, at), 3, .05, .2, .8);
    fling(spit, t - 1.08, maw, 4.5, .1, .5, .7);

    // Once caught, the paper stays in his hand through the wind-up.
    const caught = range(t, 2.3, 2.48);
    ball.visible = t > 2.3 && t < HIT;
    if (t < RELEASE) {
      kid.inPalm(at);
      ball.position.lerpVectors(SWOOP, at, smooth(caught));
      ball.position.y += Math.sin(caught * Math.PI) * .35;
      ball.scale.setScalar(back(range(t, 2.3, 2.46), 2));
      kid.right.grip.getWorldQuaternion(ball.quaternion);
      ball.rotateX(4 * (caught - 1));
    } else {
      flight(t, ball.position);
      ball.scale.setScalar(1);
      ball.quaternion.copy(releaseTurn);
      ball.rotateX((t - RELEASE) * 19);
    }
    trail.forEach((ghost, i) => {
      const when = t - (i + 1) * .014;
      ghost.visible = when > RELEASE && t < HIT + .04;
      flight(when, ghost.position);
      ghost.scale.setScalar(1 - i * .12);
    });
    fling(smack, t - HIT, gullet, 4, .4, .8, .5);

    // The gate gapes for the beast and snaps shut on SHUT.
    const shut = whip(range(t, SHUT, SHUT + .07));
    const open = (1 - shut) * (1 + .5 * pulse(t, 3.2, SHUT));
    const strain = .8 * pulse(t, .1, 1.5) + pulse(t, HIT, SHUT);
    const heat = 1 - out(range(t, SHUT + .07, SHUT + 1.1));
    const storm = .62 * pulse(t, .82, 1.23) + .36 * pulse(t, 1.28, 1.64) + .88 * pulse(t, HIT, SHUT + .22);
    set.update(t, push, .66 + .39 * storm, storm);
    stage.key.intensity = 1.1 + storm * 1.25;
    portal.pose(t, open, strain, heat, wobble(t, SHUT + .07, 38, 7));
    fog.drift(t, heat + .4 * storm);
    const age = t - SHUT;
    flare.visible = age > -.1 && age < .6;
    flare.scale.setScalar(2 + 5 * out(clamp((age + .1) / .25)) * (1 - clamp(age / .6)));
    flare.material.opacity = (1 - clamp(age / .6)) ** 2 * .6;
    fling(embers, age, GATE, 7, .2, .8, 1.1);
    kid.root.localToWorld(speaker.copy(radio.walkie.position).add(at.set(0, .1, 0)));
    fling(crackle, t - SHUT, speaker, .86, .6, .4, .29);

    shadow();
    beastShadow();
    // The red lights the beast from behind while it is at the page, then
    // goes back to the gate.
    glow.position.set(mix(camX, -1.8, away), mix(2.7, 2.4, away), mix(camZ - standoff(t) - 1.3, -2.5, away));
    glow.intensity = (6 + Math.sin(t * 2.1) * 1.5 + strain * 12 + 20 * (1 - away)) * (1 - shut * .85) + pulse(t, SHUT, 3.6) * 10;
    renderer.render(scene, camera);
  }

  pose(RELEASE);
  const origin = kid.inPalm(new Vector3());
  const releaseTurn = kid.right.grip.getWorldQuaternion(new Quaternion());
  poseBeast(1.08);
  const maw = beast.head.localToWorld(new Vector3(0, 0, .45));
  poseBeast(HIT);
  const gullet = beast.head.getWorldPosition(new Vector3());
  // From the throwing hand to the beast's open head, hard and nearly flat.
  function flight(t, target) {
    const s = range(t, RELEASE, HIT);
    target.lerpVectors(origin, gullet, s);
    target.y += Math.sin(s * Math.PI) * .25;
    return target;
  }
  return set.play(render, textures);
}

// PR opened. Two tries on the walkie-talkie get nothing but static; on the
// overlay's `lands` the kid calls once more and the lights answer, bulb by
// bulb, then all at once.
const COPY = 3.05;
const SWEEP = .042;

const R = {
  yaw: [[0, -.2], [.62, .09], [1.27, -.08], [1.84, .04], [2.42, -.12], [3.32, -.15], [3.8, .12], [4.4, .03]],
  // Hold still for the answer, then spring up once and absorb the landing.
  y: [[3.65, 0], [3.8, .135, out], [3.95, 0, fall]],
  crouch: [[0, .04], [.93, .028], [1.14, .064], [1.48, .045], [1.84, .013], [2.02, .02], [2.23, .084], [2.56, .032], [2.98, .066], [3.39, .012], [3.56, .15], [3.66, 0], [3.94, .012], [4.045, .155, out], [4.29, .022], [4.49, .04]],
  lean: [[0, .1], [.84, .03], [1.18, .1], [1.51, .075], [1.86, -.024], [2.01, 0], [2.23, .135], [2.69, .075], [2.99, .115], [3.4, -.044], [3.58, .084], [3.76, -.089], [4.06, .13], [4.31, 0]],
  tilt: [[1.48, 0], [1.84, .078], [2.18, -.038], [2.48, 0], [2.9, -.034], [3.29, .037], [3.63, -.044], [3.92, .031], [4.31, 0]],
  nod: [[0, .08], [.71, .14], [.97, .055], [1.22, .105], [1.51, .033], [1.76, -.32], [1.97, -.29], [2.22, .23], [2.49, .085], [2.75, .014], [3.04, .11], [3.28, -.31], [3.58, -.19], [3.77, -.26], [4.07, .076], [4.34, -.044]],
  turn: [[0, -.48], [.47, .37], [.83, .12], [1.45, .18], [1.73, .26], [1.96, -.12], [2.25, .21], [2.89, .18], [3.08, .07], [3.26, -.4], [3.66, .42], [4.14, .035]],
  sway: [[0, -.052], [.76, .038], [1.29, .02], [1.82, -.047], [2.36, .042], [3.04, .036], [3.57, -.036], [3.89, 0], [4.07, -.049], [4.35, .014]],
  // Torch hand: sweeps low, then up at the lights while listening, raps
  // the walkie-talkie, and is flung up for joy.
  left: [[0, -.32, 1.1, .32], [.9, -.32, 1.06, .32], [1.51, -.34, 1.14, .3], [1.85, -.4, 1.45, .35], [2.0, -.35, 1.4, .36], [2.155, .04, 1.36, .42], [2.22, -.02, 1.41, .43], [2.46, -.3, 1.13, .32], [2.88, -.32, 1.08, .27], [3.22, -.38, 1.25, .37], [3.54, -.41, 1.07, .21], [3.76, -.36, 2.06, .19, out], [3.92, -.41, 1.92, .26], [4.1, -.46, 1.39, .32], [4.32, -.4, 1.51, .29]],
  right: [[0, .32, 1.0, .18], [.6, .32, 1.05, .22], [1.2, .28, 1.45, .37], [1.81, .31, 1.34, .48], [2.17, .24, 1.3, .48], [2.6, .29, 1.4, .39], [3.12, .32, 1.36, .44], [3.5, .39, 1.32, .37], [3.61, .45, 1.2, .29], [3.81, .48, 1.86, .24, out], [4.05, .4, 1.26, .34], [4.32, .33, 1.36, .34]],
  toMouth: [[.64, 0], [.98, 1], [1.48, 1], [1.75, 0], [2.26, 0], [2.46, 1], [3.08, 1], [3.42, 0]],
  // Separate the syllables from the head movement. The last call cuts
  // short when the first bulb lights; his smile follows the recognition.
  speech: [[.98, 0], [1.05, .47], [1.13, .11], [1.23, .76], [1.34, 0], [1.4, .32], [1.49, 0], [2.42, 0], [2.53, .84], [2.64, .12], [2.7, .53], [2.81, 0], [2.93, 0], [3.032, .58], [3.13, 0]],
  face: [
    [0, mood({ smile: -.1, worry: .45, lookX: -.5 })],
    [.3, mood({ smile: -.1, worry: .5, lookX: .7 })],
    [.78, mood({ smile: 0, worry: .32, lookX: .55, lookY: -.7 })],
    [1.03, mood({ smile: .06, brow: .25, lookX: .12, lookY: -.16 })],
    [1.46, mood({ smile: .16, brow: .38, lookX: .12 })],
    [1.56, mood({ smile: .09, brow: .4, lookX: .35, lookY: .86 })],
    [1.8, mood({ smile: -.15, worry: .54, lookY: .48, lookX: -.23, jaw: .13 })],
    [1.98, mood({ smile: -.3, worry: .7, lookY: .43, lookX: -.38 })],
    [2.13, mood({ smile: -.4, brow: -.51, lookX: .65, lookY: -.79 })],
    [2.34, mood({ smile: -.24, worry: .47, lookX: .45, lookY: -.43 })],
    [2.77, mood({ smile: -.08, brow: -.2, worry: .61, lookX: .14 })],
    [COPY, mood({ smile: -.12, worry: .63, brow: .22, lookX: .16 })],
    [3.13, mood({ smile: -.08, brow: .61, wide: .7, lookY: .87, lookX: -.85, jaw: .15 })],
    [3.27, mood({ smile: .11, jaw: .27, brow: .86, wide: .82, lookY: .58, lookX: -.28 })],
    [3.37, mood({ smile: .38, jaw: .18, brow: .73, wide: .52, lookY: .6, lookX: .83 })],
    [3.56, mood({ smile: .87, brow: .5, jaw: .35, lookY: .55, lookX: .63 })],
    [3.8, mood({ smile: .98, brow: .51, jaw: .83, lookY: .38, lookX: .24 })],
    [4.06, mood({ smile: .8, jaw: .38 })],
    [4.4, mood({ smile: .9, brow: .4, jaw: .14, lookY: .55 })],
  ],
};

function createCallScene(container, _title, word) {
  const stage = createStage(container);
  const { scene, camera, glow, renderer } = stage;
  const set = createSet(stage, SCENES.pr, word);
  const bulbs = lights(scene, set.glowMap);
  const kid = createKid(scene, camera, set.portrait);
  scene.add(kid.root);
  const { torch, shine, radio, textures } = kid;
  const shadow = ground(scene, set.glowMap, kid.root, 2.25, kid.feet);
  const parts = burstParts();
  const fizz = [1.62, 2.95].map(() => createFlecks(scene, 10, [parts.static]));

  const hands = [new Vector3(), new Vector3()];
  const feet = [new Vector3(), new Vector3()];
  const p = { ...STANCE };
  const face = { ...FACE };
  const speaker = new Vector3();
  const lift = new Vector3(0, .12, 0);
  const { x: camX, y: camY, z: camZ } = camera.position;

  function render(t) {
    const push = smooth(range(t, .35, 2.93)) - .85 * smooth(range(t, COPY, 3.98));
    camera.position.set(camX + push * .32, camY - .46 * push, camZ - 2.65 * push);
    camera.updateMatrixWorld();
    for (const key of ['yaw', 'y', 'crouch', 'lean', 'tilt', 'nod', 'turn', 'sway', 'toMouth']) p[key] = keys(t, R[key]);
    p.x = .28;
    p.z = 1.7;
    p.twist = .25 * keys(t - .085, R.turn);
    p.cock = .112 * pulse(t, 1.53, 2.13) - .078 * pulse(t, 3.13, 3.6);
    p.nod += .018 * Math.sin(t * 5);
    keysV(t, R.left, hands[0]);
    keysV(t, R.right, hands[1]);
    const rattle = pulse(t, 2.08, 2.32);
    hands[1].x += Math.sin(t * 60) * .035 * rattle;
    hands[0].x += Math.sin(t * 2.6) * .06 * (1 - range(t, .8, .95));
    const tuck = pulse(t, 3.68, 3.94);
    feet[0].set(-.18, tuck * .035, .1 - tuck * .046);
    feet[1].set(.17, tuck * .115, -.1 - tuck * .12);
    poseKid(kid, p, hands, feet);
    const f = sample(R.face, t, face);
    f.jaw = Math.max(f.jaw, keys(t, R.speech));
    f.blink = Math.max(blinkAt(t, .58), blinkAt(t, 2.065), blinkAt(t, 4.01));
    kid.face(f);
    kid.bobble.rotation.set(wobble(t, 3.62, 12, 4) * .35 + wobble(t, 3.94, 15, 5) * .41, 0, Math.sin(t * 60) * .1 * rattle);
    // His curls, cap and rucksack trail his jumps, nods and turns, and settle.
    kid.loose(trailing(R, t));

    // Held out to listen, turned to the mouth to talk.
    carry(kid, radio.walkie, kid.right, [mix(-.15, -.095 + p.nod * .35, p.toMouth), mix(-.35, -1.7, p.toMouth), mix(.08, -.06, p.toMouth) + Math.sin(t * 60) * .15 * rattle]);
    const raised = out(range(t, .62, .82));
    radio.aerial(.22 + .78 * raised, wobble(t, .72, 18, 4) * 1.1 + wobble(t, 2.08, 22, 3) * .8 + wobble(t, 3.68, 14, 4) * .6 + wobble(t, 4.04, 14, 4) * .6 + Math.sin(t * 6) * .05, wobble(t, .8, 14, 5) * .4 + Math.sin(t * 4.3) * .05);
    const heard = range(t, COPY, COPY + .05);
    const fuzz = pulse(t, 1.6, 2.05) + pulse(t, 2.95, COPY);
    radio.lamp(Math.max(p.toMouth, fuzz * (Math.sin(t * 70) > 0 ? 1 : .2), heard * (1 - range(t, 3.6, 4))), heard);

    const aim = range(t, 1.62, 1.75) * (1 - range(t, 2.0, 2.12)) + pulse(t, 2.92, COPY);
    const joyUp = pulse(t, 3.56, 4.17);
    carry(kid, torch, kid.left, [mix(.3, -.75, aim) - joyUp * 1.2 + Math.sin(t * 2.2) * .05 * (1 - range(t, .8, .95)), mix(-.3 + Math.sin(t * 1.4) * .4 * (1 - range(t, .8, .95)), .1, aim) + .6 * pulse(t, 2.1, 2.3), 0]);
    shine(1 - .32 * fuzz);

    // The power cuts out before the reply. As it travels across the wire,
    // the same pool of light sweeps over the kid and across the floor.
    const reply = range(t, COPY, COPY + 16 * SWEEP);
    const power = 1 - smooth(range(t, 2.63, 2.89)) + smooth(reply);
    bulbs(t, power);
    set.update(t, push, .08 + .75 * power, .72 * pulse(t, 1.42, 1.92) + .9 * pulse(t, 2.78, 3.27));
    stage.key.intensity = .24 + 1.61 * power;
    glow.color.set(t < COPY ? NEON : 0xffc084);
    glow.position.set(mix(-5, 5, reply), 3.15, .52);
    glow.intensity = t < COPY ? 3 + fuzz * 5 : 19 * Math.sin(reply * Math.PI);

    kid.root.localToWorld(speaker.copy(radio.walkie.position).add(lift));
    fizz.forEach((burst, i) => fling(burst, t - [1.62, 2.95][i], speaker, .86, .5, .6, .29));
    shadow();
    renderer.render(scene, camera);
  }
  return set.play(render, textures);
}

export default {
  factory: (container, options) => createFactory(container, factorySkin, options),
  yeet: createGateScene, pr: createCallScene,
  look: {
    drawsWord: true,
    words: { yeet: 'GATE CLOSED.', pr: 'PR, DO YOU COPY?' },
    background: 'radial-gradient(ellipse at 50% 60%,light-dark(#fbe9c8,#3a0f1c) 0%,light-dark(#e6c39c,#0d1424) 50%,light-dark(#a9a0b8,#03050a) 100%)',
    ink: 'light-dark(#1d1410,#f4f6fb)',
    glow: '0 5px 0 light-dark(#8a0d1e,#7a0f1c),0 0 70px light-dark(#c8102e50,#ff2d3f70)',
    flash: 'light-dark(#c8102e,#ff2d3f)',
    flashGlow: 'light-dark(#c8102e90,#ff2d3f90)',
  },
};
