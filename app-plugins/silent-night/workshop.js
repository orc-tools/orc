import {
  BoxGeometry, CatmullRomCurve3, CircleGeometry, ConeGeometry, Group, LatheGeometry, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three';

// Each stage owns its mesh resources. The portrait renderer uses the same cast as the send-offs.
export function workshop() {
  const sphere = new SphereGeometry(1, 32, 22);
  // An open mouth: the lower half of a disc hanging from the line of the lips,
  // bent to lie just proud of the muzzle.
  const bowl = new CircleGeometry(1, 28, Math.PI, Math.PI);
  for (let i = 0, at = bowl.attributes.position; i < at.count; i++) {
    at.setZ(i, .244 + .74 * Math.sqrt(1 - (at.getX(i) * .36 / .84) ** 2));
  }
  const cone = new ConeGeometry(1, 1, 20);
  const block = new BoxGeometry();
  // A knitted shell: a profile of [radius, height] pairs spun about the hat's
  // axis, a little narrower front to back as the head is, with `ribs` wales
  // pressed into it. The seam is at the back.
  function knit(profile, ribs, depth) {
    const rows = profile.length, turns = ribs * 6;
    const shape = new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), turns, Math.PI);
    const at = shape.attributes.position;
    for (let i = 0; i < at.count; i++) {
      const x = at.getX(i), z = at.getZ(i);
      const wale = 1 + depth * Math.cos(ribs * Math.atan2(x, z)) * Math.min(1, Math.hypot(x, z) / .35);
      at.setXYZ(i, x * wale, at.getY(i), z * wale * .9);
    }
    shape.computeVertexNormals();
    // The first and last columns are the same points, so they share one normal.
    const normal = shape.attributes.normal, a = new Vector3(), b = new Vector3();
    for (let j = 0; j < rows; j++) {
      a.fromBufferAttribute(normal, j).add(b.fromBufferAttribute(normal, turns * rows + j)).normalize();
      normal.setXYZ(j, a.x, a.y, a.z);
      normal.setXYZ(turns * rows + j, a.x, a.y, a.z);
    }
    return shape;
  }
  let cuff, dome;
  const matte = color => new MeshStandardMaterial({ color, roughness: .81 });
  const light = color => new MeshBasicMaterial({ color, toneMapped: false });
  const snow = matte(0xe4f3ff), blue = matte(0x5d89af), night = matte(0x263d61);
  const pine = matte(0x235465), skin = matte(0x6cbdad), ear = matte(0x398b89);
  const hair = matte(0x533239), ink = matte(0x122234), paper = matte(0xffefd1);
  const gold = matte(0xe6a450), wick = light(0xffdfa1), glint = light(0xffffff);

  function put(parent, shape, mat, x, y, z, w = 1, h = w, d = w) {
    const obj = new Mesh(shape, mat);
    obj.position.set(x, y, z);
    obj.scale.set(w, h, d);
    parent.add(obj);
    return obj;
  }
  const oval = (group, mat, ...args) => put(group, sphere, mat, ...args);
  const box = (group, mat, ...args) => put(group, block, mat, ...args);
  function seam(group, mat, radius, ...coords) {
    const path = new CatmullRomCurve3(coords.map(point => new Vector3(...point)));
    return put(group, new TubeGeometry(path, 18, radius, 8), mat, 0, 0, 0);
  }
  function part(parent, x, y, z) {
    const group = new Group();
    group.position.set(x, y, z);
    parent.add(group);
    return group;
  }

  // The pose an actor rests in. Angles are radians; the rest are 0..1 or -1..1.
  const REST = {
    turn: 0, nod: 0, tilt: 0,       // the head, leaning from the scarf: to its left, down, toward its right shoulder
    squash: 1,                      // 1 at rest, under 1 squashed, over 1 stretched; the volume holds
    lookX: 0, lookY: 0,             // where the pupils point
    blink: 0, wink: 0, wide: 1,     // both lids, the lid on the far side alone, and the size of the eyes
    joy: 0,                         // over a half, the eyes close into two arcs
    brow: 0, scowl: .35,            // how high the brows sit, and their slant: 1 set, -1 soft
    smile: 1, open: 0,              // the curve of the mouth and how far it opens
    ears: 0,                        // ear tips up (+) or drooping (-)
    pomX: 0, pomZ: 0, hat: 0,       // the pom-pom's lag and the hat's lift
    sway: 0,                        // Sheila's braids
    hands: [{ x: -.92, y: -1.05, z: .74, roll: -.38 }, { x: .92, y: -1.05, z: .74, roll: .38 }],
  };

  function orc(sheila) {
    const root = new Group(), eyes = [], arcs = [], irises = [], brows = [], ears = [], hands = [], braids = [];
    // The head turns about its scarf, so a lean moves the crown most.
    const lean = part(root, 0, -.9, 0), head = part(lean, 0, .9, 0);
    const wool = sheila ? blue : night;
    oval(head, skin, 0, 0, 0, .94, .99, .85);
    oval(head, skin, 0, -.43, .23, .84, .58, .74);
    oval(head, wool, 0, -.89, -.04, .99, .28, .84);
    oval(head, sheila ? night : blue, 0, -1.04, -.08, .91, .215, .8);
    const mouth = part(head, 0, -.46, 0);
    seam(mouth, ink, .026, [-.39, 0, .894], [0, -.114, .953], [.39, 0, .894]);
    const gape = put(head, bowl, ink, 0, -.46, 0, .36, .1, 1);
    oval(head, ear, 0, -.21, .945, .165, .097, .102);
    for (const side of [-1, 1]) {
      const earTilt = -1.02 * side;
      const flap = part(head, side * .72, -.2, -.05);
      ears.push(flap);
      put(flap, cone, skin, side * .365, .215, -.03, .295, .94, .22).rotation.z = earTilt;
      put(flap, cone, ear, side * .388, .236, .103, .17, .66, .114).rotation.z = earTilt;
      const eye = part(head, side * .367, .022, .775);
      eyes.push(eye);
      oval(eye, snow, 0, 0, 0, .223, .248, .144);
      const iris = part(eye, 0, 0, 0);
      irises.push(iris);
      oval(iris, ink, -side * .037, -.013, .106, .143, .173, .077);
      oval(iris, glint, -side * .037 - .045, .046, .173, .04);
      const arc = part(head, side * .367, .022, .775);
      arcs.push(arc);
      seam(arc, ink, .034, [-.19, -.06, .08], [0, .075, .15], [.19, -.06, .08]);
      brows.push(oval(head, sheila ? hair : night, side * .39, .325, .767, .263, .067, .081));
      put(head, cone, paper, side * .376, -.424, .91, .088, .326, .09).rotation.z = -side * .24;
      oval(head, ear, side * .637, -.282, .74, .103, .052, .022).rotation.y = side * .68;
      // A mitten turns about its cuff, so a roll is a wave from the wrist.
      const hand = new Group();
      hands.push(hand);
      root.add(hand);
      oval(hand, wool, 0, .2, 0, .247, .285, .22);
      oval(hand, wool, -side * .18, .184, .08, .116, .143, .11);
      oval(hand, snow, 0, 0, 0, .23, .115, .205);
      hand.grip = new Object3D();
      hand.grip.position.set(0, .72, .1);
      hand.add(hand.grip);
      if (sheila) {
        oval(head, hair, side * .81, -.16, .04, .218, .806, .29);
        const braid = part(head, side * .85, -.4, .3);
        braids.push(braid);
        for (let i = 0; i < 4; i++) {
          oval(braid, hair, side * (.006 + i * .038), -.07 - i * .183, .002, .16, .209, .19).rotation.z = side * (i % 2 ? .59 : -.37);
        }
        oval(braid, gold, side * .114, -.504, .02, .148, .068, .172);
        // An earmuff: a fleece pad against the ear and a cup outside it. The ear's tip shows behind.
        oval(head, snow, side * .96, .08, .2, .16, .34, .34);
        oval(head, blue, side * 1.05, .08, .2, .1, .26, .26);
      }
    }
    let hat, pom;
    if (sheila) {
      // Her hair covers the head from a hairline on the forehead to the nape,
      // with more of it on top, and falls at the sides into the braids.
      oval(head, hair, 0, 0, -.1, .985, 1.04, .9);
      oval(head, hair, 0, .62, 0, .84, .5, .73);
      // A fringe swept across the forehead from a parting on her right: two
      // locks one after the other, and a shorter one the other way. Each is
      // [how far round the head, height, length, depth, slope] and lies on the head.
      for (const [around, y, long, deep, slope] of [[.08, .69, .34, .15, -.2], [.6, .575, .3, .13, -.42], [-.64, .65, .27, .125, .46]]) {
        const girth = 1.04 * Math.sqrt(1 - (y / .99) ** 2);
        const lock = oval(head, hair, .94 * girth * Math.sin(around), y, .85 * girth * Math.cos(around), long, deep, .1);
        lock.rotation.set(0, around, slope);
      }
      // The earmuffs' band lies over the hair from ear to ear, and a star clip holds the fringe.
      const half = [[1.02, .05], [.99, .32], [.9, .52], [.7, .86], [.47, 1.04], [.24, 1.13]];
      seam(head, blue, .07, ...half.map(([x, y]) => [-x, y, .15]), [0, 1.16, .15], ...half.reverse().map(([x, y]) => [x, y, .15]));
      star(head, .6, .55, .71, .115).rotation.y = .66;
    } else {
      cuff ||= knit([[.8, .33], [.9, .3], [.955, .33], [.975, .4], [.975, .47], [.955, .545], [.9, .575], [.84, .56]], 36, .02);
      dome ||= knit([[.9, .5], ...Array.from({ length: 15 }, (_, k) => {
        const a = k / 14 * Math.PI / 2;
        return [.93 * Math.cos(a) ** .8, .54 + .74 * Math.sin(a)];
      })], 18, .016);
      hat = new Group();
      head.add(hat);
      // Worn as a knitted hat sits: level from side to side and pulled down
      // at the back, so the cuff crosses the forehead above the brows and
      // comes down behind the ears.
      hat.rotation.x = -.26;
      put(hat, dome, night, 0, 0, 0);
      put(hat, cuff, blue, 0, 0, 0);
      star(hat, 0, .44, .905, .125);
      // The pom-pom: a ball of tufts, sewn on at the top of the crown.
      pom = part(hat, 0, 1.25, 0);
      oval(pom, snow, 0, .19, 0, .2);
      for (let i = 0; i < 16; i++) {
        const rise = 1 - 2 * (i + .5) / 16, round = Math.sqrt(1 - rise * rise), a = i * 2.4;
        oval(pom, snow, .15 * round * Math.cos(a), .19 + .15 * rise, .15 * round * Math.sin(a), .115);
      }
    }
    // The top of the head, for whatever lands on it.
    const crown = new Object3D();
    crown.position.set(.05, sheila ? 1.2 : 1.25, sheila ? .25 : .22);
    (hat || head).add(crown);
    const slant = sheila ? .08 : .14;

    function pose(given) {
      const p = { ...REST, ...given };
      lean.rotation.set(p.nod, p.turn, p.tilt);
      const girth = 1 / Math.sqrt(p.squash);
      lean.scale.set(girth, p.squash, girth);
      eyes.forEach((eye, i) => {
        const shut = Math.min(1, p.blink + (i ? 0 : p.wink));
        eye.scale.set(p.wide, p.wide * Math.max(.05, 1 - shut), 1);
        eye.visible = p.joy <= .5;
        arcs[i].visible = p.joy > .5;
      });
      irises.forEach(iris => iris.position.set(p.lookX * .06, p.lookY * .055, 0));
      brows.forEach((brow, i) => {
        const side = i ? 1 : -1;
        brow.position.y = .325 + .1 * p.brow;
        brow.rotation.z = side * slant * p.scowl / .35;
      });
      mouth.scale.y = Math.max(.12, p.smile);
      gape.visible = p.open > .03;
      gape.scale.y = p.open * (.114 * p.smile + .07);
      ears.forEach((flap, i) => {
        const side = i ? 1 : -1;
        flap.rotation.z = side * p.ears;
        flap.rotation.y = -side * .5 * Math.max(0, -p.ears);
      });
      if (pom) {
        pom.rotation.set(p.pomX, 0, p.pomZ);
        // The head squashes; the pom-pom keeps its shape.
        pom.scale.set(1 / girth, 1 / p.squash, 1 / girth);
        hat.position.y = p.hat;
      }
      braids.forEach(braid => { braid.rotation.z = p.sway; });
      hands.forEach((hand, i) => {
        const at = p.hands[i];
        hand.position.set(at.x, at.y, at.z);
        hand.rotation.z = at.roll;
      });
    }

    return { root, head, hands, crown, mitten: hands[sheila ? 0 : 1], pose };
  }

  function star(parent, x, y, z, size) {
    const group = new Group();
    parent.add(group);
    group.position.set(x, y, z);
    group.scale.setScalar(size);
    for (let i = 0; i < 5; i++) {
      const angle = i * (2 * Math.PI / 5);
      put(group, cone, wick, -Math.sin(angle) * .46, Math.cos(angle) * .46, 0, .4, 1.16, .4).rotation.z = angle;
    }
    return group;
  }

  // The tiers are groups now, so the tree can shiver from the top down, and
  // each candle knows its tier, so the light can run down from the star.
  function fir() {
    const tree = new Group(), candles = new Group(), tiers = [];
    tree.add(candles);
    oval(tree, snow, 0, .05, 0, 1.52, .21, 1.18);
    box(tree, night, 0, .55, 0, .28, 1, .28);
    // Curl the boughs and scallop their ends. One mesh serves all four tiers and their snow.
    const bough = new ConeGeometry(1, 1, 64, 6);
    const vertices = bough.attributes.position;
    for (let i = 0; i < vertices.count; i++) {
      const x = vertices.getX(i), z = vertices.getZ(i), y = vertices.getY(i);
      const depth = .5 - y;
      const lobe = Math.cos(8 * Math.atan2(x, z)) * depth ** 3;
      const spread = .55 + .45 * depth + .085 * lobe;
      vertices.setXYZ(i, x * spread, y - .055 * lobe, z * spread);
    }
    bough.computeVertexNormals();
    for (let i = 0; i < 4; i++) {
      const r = 1.48 - .29 * i, y = 1.28 + .765 * i;
      const angle = i * Math.PI / 8;
      const tier = part(tree, 0, y, 0);
      tiers.push(tier);
      put(tier, bough, pine, 0, 0, 0, r, 1.45, r).rotation.y = angle;
      put(tier, bough, snow, 0, .23, 0, r * .88, 1.19, r * .88).rotation.y = angle;
      for (let j = 0; j < 7 - i; j++) {
        const a = (j + .54) * Math.PI / (7 - i);
        const reach = r * (.94 + .08 * Math.cos(8 * (a + angle)));
        const candle = oval(candles, wick, reach * Math.cos(a), y - .61, reach * Math.sin(a), .055);
        candle.userData.tier = i;
      }
    }
    const tip = star(tree, 0, 4.52, 0, .37);
    return { tree, tip, candles, tiers };
  }

  // A lump of snow, for what the boughs let go of.
  function clump(size) {
    const group = new Group();
    oval(group, snow, 0, 0, 0, size, size * .78, size * .92);
    oval(group, snow, size * .62, -size * .12, size * .1, size * .62, size * .5, size * .6);
    oval(group, snow, -size * .55, -size * .16, -size * .08, size * .55, size * .46, size * .56);
    return group;
  }

  function letter(plan) {
    const group = new Group();
    box(group, paper, 0, 0, 0, 1.98, 1.36, .1);
    if (plan) {
      for (const y of [-.69, .69]) oval(group, snow, 0, y, 0, 1.15, .113, .119);
      for (const y of [.32, .076, -.168]) {
        box(group, blue, -.17, y, .061, 1.06, .054, .033);
        oval(group, pine, -.812, y, .062, .051);
      }
    } else {
      for (const side of [-1, 1]) box(group, blue, side * .48, .277, .061, 1.22, .05, .026).rotation.z = side * .67;
    }
    const x = plan ? .631 : 0, y = plan ? -.25 : -.19;
    put(group, new TorusGeometry(.208, .047, 8, 32), gold, x, y, .114);
    oval(group, pine, x, y, .091, .198, .198, .062);
    star(group, x, y, .166, .154);
    return group;
  }
  // What a burst of snow is made of, for createFlecks in ui/yeet/cast.js.
  const flake = [{ geometry: sphere, materials: [snow], size: .12 }];
  return { orc, fir, letter, clump, flake };
}
