// Synthwave's Factory floor (ui/yeet/factory.js): a neon grid running to a
// setting sun. The main agent's robot works a tape deck on a lit slab before
// the sun, every station is a slab with a robot on it, and the paths are
// night roads with a dashed centre line. While the robot works, the deck
// shows it: its reels spin and notes float up for commands, two lasers sweep
// the sky for reading, faders slide and the record light blinks for editing,
// and a hologram turns over the deck for thinking. Finished work stacks up
// as cassettes on a neon riser of its own. app-plugins/README.md documents
// the parts.

const ROBOT = (p, body, visor, eye, tip) => `<path d="M0 -8v-6" stroke="${body}" stroke-width="1.6"/><circle cy="-15" r="2.2" fill="${tip}"/>`
  + `<rect x="-9" y="-8" width="18" height="15" rx="4" fill="${body}"/><rect x="-6.5" y="-4.5" width="13" height="5" rx="2.5" fill="${visor}"/>`
  + `<circle class="ff-pulse" cx="-3" cy="-2" r="1.2" fill="${eye}"/><circle class="ff-pulse" cx="3" cy="-2" r="1.2" fill="${eye}"/>`;

export default {
  palette: {
    dark: {
      ground: '#170a36', gridA: '#2de2e6', gridB: '#ff5fd2', gridOpacity: '.2', shadow: 'rgba(0, 0, 0, 0.4)',
      sun: '#ffb347', band: '#ff5fd2',
      slabLeft: '#2a1260', slabRight: '#1e0c48', slabTop: '#3a1a80', slabEdge: '#2de2e6', corner: '#ffe66d',
      towerTop: '#4a22a0', towerEdge: '#ff5fd2', bars: '#2de2e6',
      padLeft: '#7b1fa0', padRight: '#1e0c48', padTop: '#2b1263', padEdge: '#ff5fd2', padInner: '#3a1a80', padInnerEdge: '#2de2e6',
      robot: '#d9c9ff', robotB: '#2de2e6', visor: '#1a0b3d', eye: '#2de2e6', eyeB: '#ff5fd2', tip: '#ff5fd2',
      roadGlow: '#ff5fd2', road: '#12062c', roadLine: '#ffe66d',
      post: '#2de2e6', crate: '#2de2e6', blip: '#ffe66d', ruin: '#1d0d44', ruinSide: '#1e0c48', ruinEdge: '#5d3f9c', off: '#1d0d44',
      note: '#ffe66d', beam: '#2de2e6', knob: '#ffe66d', rec: '#ff5c7a', holo: '#6dfacb',
      tape: '#d9c9ff', tapeShade: '#9a84e0', tapeLabel: '#2de2e6', tapeWindow: '#1a0b3d', mark: '#ff5c7a',
    },
    light: {
      ground: '#f2ddf7', gridA: '#1aa6b0', gridB: '#d63fae', gridOpacity: '.24', shadow: 'rgba(80, 20, 110, 0.18)',
      sun: '#ff9f3a', band: '#ff5fd2',
      slabLeft: '#b058c8', slabRight: '#8e3fae', slabTop: '#ead0f6', slabEdge: '#1aa6b0', corner: '#e0a400',
      towerTop: '#d7b2ee', towerEdge: '#d63fae', bars: '#1aa6b0',
      padLeft: '#c86ad9', padRight: '#a24bbf', padTop: '#f8e9fc', padEdge: '#d63fae', padInner: '#ecd2f6', padInnerEdge: '#1aa6b0',
      robot: '#7c63d6', robotB: '#1aa6b0', visor: '#1a0b3d', eye: '#2de2e6', eyeB: '#ff5fd2', tip: '#d63fae',
      roadGlow: '#d63fae', road: '#3a1a80', roadLine: '#ffd23f',
      post: '#1aa6b0', crate: '#1aa6b0', blip: '#e0a400', ruin: '#e8d8f0', ruinSide: '#d2bfdd', ruinEdge: '#b89ccb', off: '#e8d8f0',
      note: '#d63fae', beam: '#1aa6b0', knob: '#ffd23f', rec: '#c41f4d', holo: '#08795a',
      tape: '#7c63d6', tapeShade: '#4f3aa8', tapeLabel: '#2de2e6', tapeWindow: '#1a0b3d', mark: '#c41f4d',
    },
  },

  // The grid: cyan lines running back to the horizon and pink ones across.
  ground(kit) {
    const p = kit.palette;
    const back = [0, 50, 100, 150, 200].map(x => `<path d="M${x} 0L${x - 150} 300" stroke="${p.gridA}" stroke-opacity="${p.gridOpacity}"/>`).join('');
    const across = Array.from({ length: 10 }, (_, row) => `<path d="M0 ${row * 30}H50" stroke="${p.gridB}" stroke-opacity="${p.gridOpacity}"/>`).join('');
    return { tile: { width: 50, height: 300, svg: back + across } };
  },

  // A lit slab before the setting sun, with the tape deck's tower on it.
  hall(kit) {
    const p = kit.palette;
    const bars = [[-18, -1, 9], [-10, 3, 17], [-2, 7, 12], [6, 11, 21], [14, 15, 10]]
      .map(([x, y, h], index) => `<path class="ff-pulse" style="animation-delay: ${-index * 0.31}s" d="M${x} ${y}v${-h}" stroke="${p.bars}" stroke-width="4"/>`).join('');
    return {
      svg: `<ellipse cy="17" rx="102" ry="47" fill="${p.shadow}"/>`
        + `<path d="M-58 -14A58 58 0 0 1 58 -14Z" fill="${p.sun}"/>`
        + `<path d="M-52 -38A58 58 0 0 0 -58 -14H58A58 58 0 0 0 52 -38Z" fill="${p.band}"/>`
        + `<path d="M-60 -40h120" stroke="${p.ground}" stroke-width="2"/><path d="M-60 -28h120" stroke="${p.ground}" stroke-width="3.5"/>`
        + `<polygon points="-92,12 0,58 0,46 -92,0" fill="${p.slabLeft}"/><polygon points="0,58 92,12 92,0 0,46" fill="${p.slabRight}"/>`
        + `<polygon points="-92,0 0,46 92,0 0,-46" fill="${p.slabTop}" stroke="${p.slabEdge}" stroke-width="1.5" stroke-linejoin="round"/>`
        + `<circle cx="0" cy="46" r="2.6" fill="${p.corner}"/>`
        + `<polygon points="-24,2 20,24 20,-14 -24,-36" fill="${p.slabLeft}"/><polygon points="20,24 64,2 64,-36 20,-14" fill="${p.slabRight}"/>`
        + `<polygon points="-24,-36 20,-14 64,-36 20,-58" fill="${p.towerTop}" stroke="${p.towerEdge}" stroke-width="1.5" stroke-linejoin="round"/>`
        + `<ellipse cx="7" cy="-36" rx="10" ry="5" fill="none" stroke="${p.towerEdge}" stroke-width="2.5"/>`
        + `<ellipse cx="33" cy="-36" rx="10" ry="5" fill="none" stroke="${p.towerEdge}" stroke-width="2.5"/>`
        + bars
        + `<path d="M28 10l28 -14M28 0l28 -14" stroke="${p.towerEdge}" stroke-opacity=".7" stroke-width="2"/>`,
      creature: [-46, 8], creatureScale: 1.5, lamps: [[-88, 2], [88, 2]], label: 70, rim: { rx: 92, ry: 46 },
    };
  },

  // A small slab lit at its edges.
  station(kit) {
    const p = kit.palette;
    return {
      svg: kit.slab({ rx: 36, ry: 18, side: 9, top: 'padTop', left: 'padLeft', right: 'padRight', rim: 'padEdge' })
        + `<polygon points="-22.3,0 0,11.2 22.3,0 0,-11.2" fill="${p.padInner}" stroke="${p.padInnerEdge}" stroke-opacity=".7"/>`
        + `<circle cx="-36" cy="0" r="2.2" fill="${p.corner}"/><circle cx="0" cy="18" r="2.2" fill="${p.corner}"/>`,
      creature: [-3, -7], lamp: [21, -5], job: [-19, 10], label: 44, rim: { rx: 36, ry: 18 },
    };
  },

  // Robots, some lavender with cyan eyes and some cyan with pink ones.
  creature(kit, kind, spot) {
    const p = kit.palette;
    if (spot && (spot.index + (kind === 'worker' ? 1 : 0)) % 3 === 2) return ROBOT(p, p.robotB, p.visor, p.eyeB, p.tip);
    return ROBOT(p, p.robot, p.visor, p.eye, p.tip);
  },

  // A dark slab, its lights out.
  ruin(kit) {
    return { svg: kit.slab({ rx: 36, ry: 18, side: 9, top: 'ruin', left: 'ruin', right: 'ruinSide', rim: 'ruinEdge', dash: '4 4' }) };
  },

  // A slab of its own with a stack of books and an open one.
  advisor(kit) {
    return {
      svg: kit.slab({ rx: 44, ry: 22, side: 10, top: 'slabTop', left: 'slabLeft', right: 'slabRight', rim: 'ring', rimWidth: 2 })
        + kit.books(),
      front: kit.openBook(),
      creature: [-6, -8], creatureScale: 1.35, lamp: [-30, -2], page: [44, 6], label: 50, rim: { rx: 44, ry: 22 },
    };
  },

  // The robot's work at the tape deck, whose reels sit on its lid at 7,-36
  // and 33,-36, with faders in the slots on its right side.
  work(kit, kind) {
    const p = kit.palette;
    const at = (x, y, markup) => `<g transform="translate(${x} ${y})">${markup}</g>`;
    const delay = (seconds, more = '') => `style="animation-delay: ${seconds}s${more}"`;
    if (kind === 'run') {
      // The reels turning, seen lying on the lid, and notes floating up.
      const spokes = [0, 120, 240].map(turn => `<path d="M0 -2.4V-8.4" transform="rotate(${turn})" stroke="${p.towerEdge}" stroke-width="2.6" stroke-linecap="round"/>`).join('');
      const reel = x => `<ellipse cx="${x}" cy="-36" rx="8.4" ry="4.2" fill="${p.towerTop}"/>`
        + `<g transform="translate(${x} -36) scale(1 .5)"><g class="ff-spin" style="animation-duration: 1.4s"><circle r="8.4" fill="none" stroke="${p.towerTop}" stroke-width=".1"/>${spokes}</g></g>`
        + `<ellipse cx="${x}" cy="-36" rx="2" ry="1.2" fill="${p.bars}"/>`;
      const note = colour => `<ellipse cx="-2.2" rx="3" ry="2.2" fill="${colour}"/><path d="M0.6 -0.4V-10.4L5.4 -8.4" stroke="${colour}" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
      return reel(7) + reel(33)
        + [[0, -40, 'note', 0], [20, -44, 'eyeB', -0.8], [40, -40, 'bars', -1.6]]
          .map(([x, y, key, d]) => at(x, y, `<g class="ff-rise" ${delay(d)}>${note(p[key])}</g>`)).join('');
    }
    if (kind === 'read') {
      // Two lasers sweeping the sky from the deck's corners.
      const beam = `<polygon points="-1.6,0 1.6,0 7,-26 -7,-26" fill="${p.beam}" opacity=".4"/><path d="M0 0V-26" stroke="${p.beam}" stroke-width="1.4" stroke-linecap="round"/>`;
      return [[-24, -36, 0], [64, -36, -0.6]]
        .map(([x, y, d]) => at(x, y, `<g class="ff-sway" ${delay(d, '; animation-duration: 2s')}>${beam}</g><circle r="2.6" fill="${p.beam}"/>`)).join('');
    }
    if (kind === 'edit') {
      // Faders sliding up and down their slots on the deck's side, the
      // record light blinking on the lid and the tape head sparking.
      const knob = `<rect x="-3" y="-2.2" width="6" height="4.4" rx="1" fill="${p.knob}"/>`;
      const spark = '<path d="M0 -3.2L0.9 -0.9L3.2 0L0.9 0.9L0 3.2L-0.9 0.9L-3.2 0L-0.9 -0.9Z"';
      return `<g transform="matrix(1 -0.5 0 1 36 6)"><g class="ff-drift" style="animation-duration: 1.3s">${knob}</g></g>`
        + `<g transform="matrix(1 -0.5 0 1 46 -9)"><g class="ff-drift" ${delay(-0.65, '; animation-duration: 1.3s')}>${knob}</g></g>`
        + `<circle cx="20" cy="-21" r="3.6" fill="${p.visor}"/><circle class="ff-blink" cx="20" cy="-21" r="2.4" fill="${p.rec}"/>`
        + [[17, -40, 0], [23, -43, -0.4], [20, -36, -0.75]].map(([x, y, d]) => at(x, y, `${spark} class="ff-flick" fill="${p.note}" ${delay(d)}/>`)).join('');
    }
    // A hologram over the deck: a wireframe crystal glowing in a cone of
    // light, three sparks circling it.
    const orbit = [0, 120, 240].map(turn => `<circle cx="${(10 * Math.cos(turn * Math.PI / 180)).toFixed(1)}" cy="${(10 * Math.sin(turn * Math.PI / 180)).toFixed(1)}" r="1.9" fill="${p.eyeB}"/>`).join('');
    return `<polygon points="14,-38 26,-38 33,-56 7,-56" fill="${p.holo}" opacity=".16"/>`
      + at(20, -48, `<g class="ff-pulse" style="animation-duration: 2.6s"><polygon points="0,-8 6,0 0,8 -6,0" fill="${p.holo}" fill-opacity=".25" stroke="${p.holo}" stroke-width="1.4" stroke-linejoin="round"/>`
        + `<path d="M-6 0Q0 2.6 6 0M0 -8V8" stroke="${p.holo}" stroke-width="1" fill="none"/></g>`)
      + `<g transform="translate(20 -48) scale(1 .4)"><g class="ff-spin" style="animation-duration: 3.6s"><circle r="12.5" fill="none"/><circle r="10" fill="none" stroke="${p.holo}" stroke-width="1.6" opacity=".45"/>${orbit}</g></g>`;
  },

  // A long neon riser of its own, where the cassettes stack up.
  pile(kit) {
    const p = kit.palette;
    return {
      svg: `<ellipse cy="10" rx="52" ry="8" fill="${p.shadow}"/>`
        + `<polygon points="-50,0 -34,14 34,14 50,0 50,6 34,18 -34,18 -50,6" fill="${p.slabRight}"/>`
        + `<polygon points="-50,0 -34,14 -34,18 -50,6" fill="${p.slabLeft}"/>`
        + `<polygon points="-50,0 -34,-14 34,-14 50,0 34,14 -34,14" fill="${p.padTop}" stroke="${p.padEdge}" stroke-width="1.5" stroke-linejoin="round"/>`
        + `<polygon points="-38,0 -27,-9.5 27,-9.5 38,0 27,9.5 -27,9.5" fill="none" stroke="${p.padInnerEdge}" stroke-opacity=".6"/>`
        + `<circle cx="-50" cy="0" r="2" fill="${p.corner}"/><circle cx="50" cy="0" r="2" fill="${p.corner}"/>`
        + `<path d="M-32 9H32M-28 12H28" stroke="${p.padInnerEdge}" stroke-width="1.2"/>`
        + `<path d="M-35 5l-4-4M35 5l4-4M-30 5l-4-4M30 5l4-4" stroke="${p.padEdge}" stroke-width="1.5"/>`,
      from: [20, -36], step: [11.25, 9.2],
    };
  },

  piece(kit, failed) {
    const p = kit.palette;
    return `<rect x="-5.3" y="-8.8" width="10.6" height="8.8" rx="1.2" fill="${p.tape}" stroke="${p.tapeWindow}" stroke-width=".85"/>`
      + `<path d="M-3.7-.5l1-2h5.4l1 2Z" fill="${p.tapeShade}"/>`
      + `<rect x="-4.4" y="-8" width="8.8" height="5.4" rx=".85" fill="${failed ? p.mark : p.tapeLabel}"/>`
      + (failed ? kit.failureMark({ y: -5.3, fill: null })
        : `<rect x="-4" y="-7.1" width="8" height="3.8" rx="1.9" fill="${p.tapeWindow}"/>`
          + `<circle cx="-2" cy="-5.2" r="1.1" fill="${p.tapeLabel}"/><circle cx="2" cy="-5.2" r="1.1" fill="${p.tapeLabel}"/>`);
  },

  crate(kit) {
    return kit.cube({ size: 6, height: 7, color: 'crate' });
  },

  blip(kit) {
    return `<rect x="-2.6" y="-2.6" width="5.2" height="5.2" transform="rotate(45)" fill="${kit.palette.blip}"/>`;
  },

  path(kit) {
    const p = kit.palette;
    return [{ color: p.roadGlow, width: 8, opacity: 0.55 }, { color: p.road, width: 5.5 }, { color: p.roadLine, width: 1.2, dash: '5 7' }];
  },
};
