// A turntable for each agent, connected to the drum riser by patch leads.
const front = Math.PI / 4, face = { tilt: Math.PI / 2, sides: 18 };
const colours = {
  vinyl: '#21122d', groove: '#68436f', chrome: '#ede2ec', orc: '#d6ee28',
  raspberry: '#ff1971', aqua: '#0fe5eb', brass: '#ffcc17',
};

function punk(kit) {
  kit.box('vinyl', [.48, .56, .36], [0, 0, 0]);
  kit.ball('orc', .39, [0, .85, 0]);
  for (const side of [-1, 1]) {
    kit.cone('orc', [.17, .39], [side * .3, .86, 0], { lean: -side * 1.1 });
    kit.ball('vinyl', .066, [side * .15, .91, .35]);
    kit.cone('chrome', [.047, .15], [side * .12, .65, .32]);
  }
  for (let i = -1; i <= 1; i++) kit.cone('raspberry', [.14, .41], [0, 1.12, i * .18], { tilt: i * .6 });
}

export const agents = {
  backdrop: time => `url("${new URL(`../${time}.webp`, import.meta.url)}") center top / 100% auto no-repeat`,
  ground(kit, { centre }) {
    const label = centre ? 'brass' : kit.pick(['raspberry', 'aqua']);
    kit.post('vinyl', [4.36, .48], [0, -.48, 0], { sides: 32 });
    kit.ring(label, [4.32, .08], [0, -.16, 0], { sides: 32, glow: .56 });
    for (const r of [2.55, 3, 3.28, 3.96]) kit.ring('groove', [r, .045], [0, -.01, 0], { sides: 32 });
    kit.post(label, [1.94, .04], [0, 0, 0], { sides: 24 });
  },
  bridge(kit, { length }) {
    kit.bar('vinyl', [0, 0, -.6], [0, 0, length + .6], .22);
    for (const z of [0, length]) {
      kit.bar('brass', [0, 0, z - .53], [0, 0, z + .53], .31);
      kit.ring('vinyl', [.3, .045], [0, 0, z], face);
    }
  },
  hall(kit, { busy }) {
    const trim = kit.pick(['aqua', 'raspberry', 'brass']);
    kit.group({ turn: front }, () => {
      kit.box(trim, [3.4, 2.76, 1.62], [0, .04, 0]);
      kit.box('vinyl', [3.2, 2.51, 1.7], [0, .17, 0]);
      for (const x of [-.77, .77]) {
        kit.ring('chrome', [.64, .056], [x, 1.11, .86], face);
        kit.ring('groove', [.42, .15], [x, 1.11, .87], face);
        kit.ball('vinyl', .25, [x, 1.11, .92]);
        kit.box('vinyl', [.28, .24, .26], [x, 2.8, 0]);
      }
      kit.box('vinyl', [1.8, .19, .26], [0, 3.02, 0]);
      // Each moving group costs a draw per pass. Batch the level meter into
      // two alternating banks, and bake idle bars into the housing.
      if (busy) {
        for (const bank of [0, 1]) {
          kit.moving({ at: [0, 1.95, .89] }, bars => {
            for (let i = bank; i < 7; i += 2) bars.box(trim, [.25, .54, .08], [(i - 3) * .4, 0, 0], { glow: 1 });
          }, (bars, t) => { bars.scale.y = .66 + .34 * Math.sin(t * 8 + bank * 4); });
        }
      } else {
        for (let i = -3; i <= 3; i++) kit.box(trim, [.25, .108, .08], [i * .4, 1.95, .89], { glow: .12 });
      }
      if (busy) kit.light(trim, 4, [0, 2.2, 1.2], { day: .22, halo: .85 });
    });
  },
  landmark(kit) {
    kit.group({ turn: front }, () => {
      kit.group({ at: [0, 1.24, -.56], scale: 2.05 }, () => punk(kit));
      kit.post('raspberry', [1.15, 1.38], [0, 1.18, .1], face);
      kit.post('vinyl', [1.1, .1], [0, 1.18, 1.48], face);
      kit.ring('chrome', [1.12, .08], [0, 1.18, 1.55], face);
      for (const side of [-1, 1]) {
        const x = side * 1.86;
        kit.post('chrome', [.065, 2.15], [x, 0, .18]);
        kit.post('brass', [.76, .13, .45], [x, 2.07, .18], { lean: side * .17, sides: 16 });
        kit.moving({ at: [.52 * side, 2.04, 0] }, arm => {
          arm.bar('orc', [0, 0, 0], [side * .57, 0, .21], .23);
          arm.bar('chrome', [side * .57, 0, .21], [side * 1.05, .66, .63], .058);
        }, (arm, t) => { arm.rotation.z = side * .18 + .54 * Math.sin(t * 7); });
      }
      kit.bar('brass', [-.06, 1.16, 1.7], [.39, 1.98, 1.7], .14);
      kit.bar('brass', [-.24, 1.16, 1.7], [.24, 1.16, 1.7], .14);
      kit.bar('brass', [.06, 1.16, 1.7], [-.39, .4, 1.7], .14);
    });
  },
};

export default {
  day: { ...colours, water: '#f9cb7f', ground: '#fee5ae', roof: ['#ef216a', '#0fbfcd', '#ffb413'] },
  night: { ...colours, water: '#21132c', ground: '#57406a' },
  air: { day: 'petals', night: 'fireflies' },
  parts: { worker: punk, hall: agents.hall, landmark: agents.landmark, bridge: agents.bridge },
};
