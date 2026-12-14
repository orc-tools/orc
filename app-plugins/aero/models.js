import {
  BoxGeometry, CatmullRomCurve3, ConeGeometry, Group, Mesh, MeshBasicMaterial, MeshPhongMaterial,
  SphereGeometry, TubeGeometry, Vector3,
} from 'three';
import { pulse } from '../../ui/yeet/stage.js';

// One set per stage. The stage releases shared geometries and materials on disposal.
export function models() {
  const sphere = new SphereGeometry(1, 32, 20);
  const box = new BoxGeometry();
  const cone = new ConeGeometry(1, 1, 18);
  const enamel = color => new MeshPhongMaterial({ color, specular: 0x486475, shininess: 46 });
  const shine = new MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const glass = new MeshPhongMaterial({
    color: 0x26cdff, specular: 0xafffff, shininess: 75, transparent: true, opacity: .7, depthWrite: false,
  });
  const green = enamel(0x83dc1d), sea = enamel(0x177e3c), blue = enamel(0x0070b6);
  const white = enamel(0xf7faff), ink = enamel(0x021529), hair = enamel(0x54212a);
  const pink = enamel(0xff267c), gold = enamel(0xffaf09), red = enamel(0xde341f);

  function put(parent, shape, material, x, y, z, w, h, d) {
    const mesh = new Mesh(shape, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    parent.add(mesh);
    return mesh;
  }
  const oval = (parent, color, ...args) => put(parent, sphere, color, ...args);
  const tile = (parent, color, x, y, z, w, h, d = .06) => put(parent, box, color, x, y, z, w, h, d);

  function bubble(parent, size) {
    const orb = new Group();
    parent.add(orb);
    orb.scale.setScalar(size);
    oval(orb, glass, 0, 0, 0, 1, 1, 1);
    oval(orb, shine, -.4, .63, .68, .22, .1, .08).rotation.z = .55;
    oval(orb, shine, -.69, .35, .66, .07, .075, .065);
    return orb;
  }

  function orc(sheila) {
    const head = new Group(), eyes = [], wings = [], hands = [];
    oval(head, green, 0, 0, 0, 1, 1.04, .91);
    const grin = new CatmullRomCurve3([new Vector3(-.44, -.42, .72), new Vector3(0, -.57, .78), new Vector3(.44, -.42, .72)]);
    head.add(new Mesh(new TubeGeometry(grin, 14, .043, 8), ink));
    put(head, cone, sea, 0, -.24, .94, .128, .19, .12);
    for (const side of [-1, 1]) {
      const hinge = new Group();
      hinge.position.set(.68 * side, -.08, -.33);
      head.add(hinge);
      wings.push(hinge);
      oval(hinge, glass, .53 * side, .56, 0, .34, 1.05, .16).rotation.z = -.52 * side;
      oval(hinge, glass, .55 * side, -.34, 0, .33, .62, .16).rotation.z = .89 * side;
      oval(hinge, shine, .77 * side, 1.1, .12, .048, .24, .04).rotation.z = -.5 * side;
      oval(hinge, shine, .88 * side, -.44, .13, .105, .052, .032).rotation.z = -.58 * side;
      put(head, cone, green, 1.11 * side, .04, .04, .285, .72, .19).rotation.z = -1.08 * side;
      put(head, cone, sea, 1.07 * side, .04, .17, .14, .47, .072).rotation.z = -1.08 * side;
      const eye = new Group();
      head.add(eye);
      eyes.push(eye);
      eye.position.set(side * .393, -.09, .795);
      oval(eye, white, 0, 0, 0, .243, .27, .175);
      oval(eye, ink, -side * .036, -.003, .14, .148, .169, .091);
      oval(eye, shine, -side * .036 - .045, .056, .223, .046, .046, .022);
      oval(head, sheila ? hair : ink, side * .4, .233, .84, .273, sheila ? .056 : .085, .095).rotation.z = side * .32;
      put(head, cone, white, side * .382, -.414, .779, .09, .32, .106).rotation.z = -side * .24;
      const hand = new Group();
      hand.position.set(side * .86, -.48, .46);
      head.add(hand);
      hands.push(hand);
      oval(hand, green, 0, 0, 0, .235, .216, .2);
      oval(hand, green, -.17 * side, .06, .082, .105, .119, .115);
      if (sheila) {
        oval(head, hair, side * .867, -.29, .12, .211, .66, .27);
        oval(head, hair, side * .87, -.95, .2, .175, .235, .18);
        oval(head, gold, side * .87, -.802, .195, .186, .082, .19);
      }
    }
    if (sheila) {
      oval(head, hair, 0, .525, -.05, 1.022, .6, .922);
      oval(head, hair, -.28, .72, .57, .685, .272, .264).rotation.z = .38;
      oval(head, hair, .61, .588, .5, .44, .24, .31).rotation.z = -.9;
      for (let i = 0; i < 5; i++) {
        const angle = i * Math.PI * .4;
        oval(head, pink, .61 + Math.sin(angle) * .168, .791 + Math.cos(angle) * .168, .787, .127, .127, .082);
      }
      oval(head, gold, .61, .791, .89, .128, .128, .09);
    }

    function pose(t, turn, wave) {
      const beat = Math.sin(t * 19 + Number(sheila));
      const blink = 1 - .97 * (pulse(t, 1.12, 1.27) + pulse(t, 2.73, 2.89) + pulse(t, 4.31, 4.46));
      for (let i = 0; i < 2; i++) {
        const side = i ? 1 : -1;
        eyes[i].scale.y = blink;
        wings[i].rotation.y = side * (.42 + beat * .56);
        wings[i].rotation.z = side * beat * .16;
        const lift = i === (sheila ? 0 : 1) ? wave : 0;
        hands[i].position.set(side * (.84 + .31 * lift), -.54 + .82 * lift + .07 * Math.sin(t * 6 + i), .58);
        hands[i].rotation.z = side * (lift * 1.7 - .6);
      }
      head.rotation.set(Math.sin(t * 4) * .09, turn, -.28 * turn + .06 * Math.sin(t * 6));
    }
    return { head, pose };
  }

  // A glazed title bar and a recessed page, with the same controls as the hall.
  function pane() {
    const frame = new Group();
    tile(frame, blue, 0, 0, 0, 3.26, 2.32, .14);
    tile(frame, glass, 0, 0, .08, 3.21, 2.27);
    tile(frame, white, 0, -.13, .14, 3.06, 1.87);
    tile(frame, red, 1.21, .999, .14, .52, .26);
    tile(frame, shine, 0, 1.122, .175, 3.13, .027);
    for (const side of [-1, 1]) tile(frame, shine, 1.21, .999, .19, .18, .03).rotation.z = side * .785;
    oval(frame, green, -1.38, .968, .158, .116, .116, .06);
    for (let i = 0; i < 3; i++) {
      tile(frame, blue, -1.19, .338 - i * .475, .184, .185, .185);
      tile(frame, blue, -.07 - .09 * i, .338 - i * .475, .185, 1.72 - .18 * i, .077);
    }
    return frame;
  }

  function tick() {
    const seal = new Group();
    oval(seal, green, 0, 0, 0, .64, .64, .23);
    oval(seal, shine, -.168, -.08, .225, .11, .26, .065).rotation.z = .75;
    oval(seal, shine, .121, .05, .225, .11, .431, .065).rotation.z = -.63;
    return seal;
  }

  return { orc, bubble, pane, tick };
}
