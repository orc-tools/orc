// An Agents map has one worker per building. The larger board in Hive uses
// the full plots, outbuildings and construction stages from the same theme.
const front = Math.PI / 4;

function delivered(kit) {
  kit.group({ at: [-1.35, 0, 2.85], turn: front + Math.PI }, () => {
    kit.post('metal', [.12, 4.95], [0, 0, 0], { sides: 7 });
    kit.ball('ink', .17, [0, 4.98, 0], { glow: .7 });
    kit.flag('done', [2.05, 1.35], [.06, 3.38, 0], { glow: .72 });
    kit.light('done', 2.4, [0, 3.8, 0], { strength: .42, halo: .75 });
  });
}

export function miniatureTown(world, art) {
  const { parts = {} } = world;
  const {
    ground = parts.ground, landmark = parts.landmark, bridge = parts.bridge, hall = parts.hall,
    scale = 1.3, monument = 1.22,
  } = art;
  const base = (kit, centre) => {
    // Shared streets, corridors and grids meet halfway between plots.
    art.underlay?.(kit);
    kit.group({ scale: centre ? 1 : .86 }, () => {
      ground(kit, { wild: false, centre });
      if (!centre) art.verge?.(kit);
    });
  };
  // Shore distance includes vacant cells. Keep that texture continuous
  // where only open water or sky should be visible between the piers.
  const palette = mode => {
    const colors = { ...world[mode], ...art[mode] };
    const water = colors.water ?? world.day.water;
    return { ...colors, water, shallow: water, foam: water, deep: water };
  };
  return {
    ...world,
    // On the diagonal grid the rows step around the landmark, leaving
    // room for the taller roofs and the labels behind them.
    shape: 'square',
    around: world.around === 'space' ? 'space' : 'land',
    day: palette('day'),
    night: palette('night'),
    look: { ...world.look, clouds: 0, miniature: true, backdrop: art.backdrop },
    parts: {
      ...parts,
      // Townlet marks the central plot as wild too. Its landmark supplies
      // its own base, leaving the outer ring clear of unoccupied islands.
      ground(kit, { wild }) { if (!wild) base(kit, false); },
      wild(kit, { room }) {
        if (room > 1.6 && kit.chance(.38)) art.edge?.(kit);
      },
      home() {},
      works() {},
      landmark(kit, info) {
        base(kit, true);
        kit.group({ scale: monument, at: [.48, .04, .48] }, () => landmark(kit, info));
        kit.light('light', 6, [1.8, 2, 2], { strength: .92, day: .15 });
      },
      bridge(kit, { length }) {
        // Bridges start at the old shoreline. Extend both ends to meet the
        // smaller plots, including links between two occupied plots.
        kit.group({ at: [0, 0, -.95] }, () => bridge(kit, { length: length + 1.9 }));
      },
      hall(kit, place) {
        // Keep the same silhouette when a result arrives or work resumes.
        kit.group({ at: [.58, .03, .58], scale }, () => hall(kit, { ...place, level: 3 }));
      },
      flag: delivered,
    },
  };
}
