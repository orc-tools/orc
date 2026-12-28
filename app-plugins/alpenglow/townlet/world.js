// A little mountain railway. The station windows and the locomotive's
// headlamp face the viewer across the tracks.
const front = Math.PI / 4;
const sideways = Math.PI / 2;

export const agents = {
  backdrop: time => `url("${new URL(`../${time}.webp`, import.meta.url)}") center top / cover no-repeat`,
  day: { brass: '#da9631', iron: '#263937', fir: '#276052', train: '#a8351f', snow: '#fff9dc' },
  night: { water: '#0c2532', brass: '#fcbd55', iron: '#20293a', fir: '#235449', train: '#bb4228', snow: '#becdd0' },
  ground(kit) {
    kit.post('rock', [4.5, .88], [0, -.94, 0], { sides: 12 });
    kit.post('ground', [4.4, .13], [0, -.13, 0], { sides: 12 });
    for (const [x, z, h] of [[-3.6, .8, 2.6], [-3.2, 1.9, 1.7], [2.9, -2.1, 2.1]]) {
      kit.post('wood', [.12, .68], [x, 0, z]);
      kit.cone('fir', [.78, h], [x, .42, z], { sides: 7 });
      kit.cone('snow', [.44, h * .6], [x, .45 + h * .42, z], { sides: 7 });
    }
  },
  bridge(kit, { length }) {
    const span = length + 1.4;
    const ties = Math.ceil(span / .45);
    for (let i = 0; i < ties; i++) kit.box('wood', [1.36, .14, .29], [0, -.1, (i + .5) * span / ties - .7]);
    for (const x of [-.48, .48]) kit.box('brass', [.075, .08, span], [x, .04, length / 2]);
  },
  hall(kit, { busy }) {
    const roof = kit.pick(['roof.0', 'roof.1', 'roof.2']);
    kit.group({ turn: front }, () => {
      kit.box('wall', [3.56, 2.25, 2.4]);
      kit.box('wood', [3.7, .21, 2.56], [0, 1.2, 0]);
      kit.box('iron', [.68, 1.22, .12], [0, 0, 1.22]);
      for (const side of [-1, 1]) {
        kit.box(roof, [4.08, .2, 1.86], [0, 2.52, side * .79], { tilt: side * .5 });
        for (const y of [.42, 1.55]) kit.window([.72, .49], [side * 1.1, y, 1.22], { lit: busy });
      }
      kit.box('train', [.4, 1.2, .44], [-1.3, 2.38, -.44]);
      if (busy) kit.light('light', 4, [0, 1.5, 1.7], { strength: 1, day: .18 });
    });
  },
  landmark(kit) {
    kit.group({ turn: front - .9 }, () => {
      kit.box('train', [1.94, .36, 5.35], [0, .65, 0]);
      kit.box('train', [1.88, 1.82, 1.58], [0, 1, -1.72]);
      kit.box('iron', [2.2, .23, 1.92], [0, 2.82, -1.72]);
      kit.post('iron', [.74, 3.13], [0, 1.64, -.94], { tilt: sideways, sides: 16 });
      kit.post('iron', [.26, .96, .46], [0, 2.24, 1.54]);
      for (const z of [-.68, .52, 1.82]) kit.ring('brass', [.76, .06], [0, 1.64, z], { tilt: sideways });
      for (const side of [-1, 1]) {
        kit.box('light', [.08, .78, .94], [side * .94, 1.82, -1.72], { glow: .78 });
        for (const z of [-1.78, -.6, .6, 1.78]) {
          kit.post('iron', [.54, .2], [side * 1.04, .54, z], { lean: side * sideways, sides: 12 });
          kit.post('brass', [.26, .24], [side * 1.08, .54, z], { lean: side * sideways });
        }
      }
      kit.ball('light', .32, [0, 1.65, 2.24], { glow: 1 });
      kit.light('light', 4, [0, 1.65, 2.6], { strength: 1.2, halo: 1.3 });
      kit.smoke('smoke', [0, 3.23, 1.54], { count: 4, height: 1.7, size: .38 });
    });
  },
};

export default color => ({
  air: { day: 'petals', night: 'fireflies' },
  day: {
    ground: '#97b77e', water: '#45a5b4', wall: '#fff2ce',
    roof: ['#cf3829', '#125354', '#34917c', '#98591c'],
    accent: color('--alpenglow-red'),
  },
});
