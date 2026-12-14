function fir(x, y, scale) {
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    <ellipse rx="13" ry="4" fill="#305777" opacity=".17"/>
    <path d="M0 0v-12" stroke="#5b4142" stroke-width="4"/>
    <path d="M-14-6l7-12h-4l7-11h-4l8-15 8 15H4l7 11H7L14-6Q0 0-14-6" fill="#205062"/>
    <path d="M-8-29l8-15 8 15Q0-34-8-29M-11-18l5-9q6 3 12 0l5 9Q0-22-11-18M-14-6l6-10q8 3 16 0l6 10Q0-12-14-6" fill="#edf7ff"/>
  </g>`;
}

function floe(kit, rx, ry) {
  return kit.disc({ rx, ry, side: 8, rim: 'rim' })
    + `<path d="M${-rx} 0a${rx} ${ry} 0 0 0 ${rx * 2} 0" stroke="#f1faff" stroke-width="2" fill="none"/>`;
}

const lodge = `<path d="M-8 4v-36L19-58 46-32V4Z" fill="#795448"/>
  <path d="M46 4l20-11v-33L46-32Z" fill="#513d42"/>
  <path d="M37-55V-70H49V-52" fill="#855a4d"/>
  <path d="M36-70H50" stroke="#f1faff" stroke-width="4" stroke-linecap="round"/>
  <path d="M-14-31L19-62l20-6 33 30-23 10L19-54-11-25Z" fill="#b6d2e5"/>
  <path d="M-14-31L19-62 52-31" stroke="#f4fbff" fill="none" stroke-linejoin="round" stroke-linecap="round" stroke-width="6"/>
  <circle cx="19" cy="-37" r="6" fill="#ffdb88" stroke="#503b37" stroke-width="2"/>
  <path d="M-2-23H13V-7H-2Z M26-23H40V-7H26Z M50-22l11-5v15l-11 5Z" fill="#ffdc9c"/>
  <path d="M5-24v18m28-18v18M-4-15h17m13 0h15" stroke="#845646" stroke-width="2"/>
  <path d="M-10 5Q0-6 18 2T49 3" stroke="#edf7ff" stroke-width="6" stroke-linecap="round" fill="none"/>`;

export default {
  palette: {
    light: {
      ground: '#d6e8fa', log: '#e6b77b', snow: '#f1faff', top: '#e4eff9', wall: '#92afc9', rim: '#63829c', shadow: '#334a6329',
      path: '#7193ae', ring: '#245583', spark: '#905719', post: '#284963', crate: '#ae702c',
    },
    dark: {
      ground: '#101722', log: '#eabc7c', snow: '#f1faff', top: '#9eb9d2', wall: '#405d79', rim: '#c9dfef', shadow: '#040b15a1',
      path: '#547a9b', ring: '#f3cb83', spark: '#ffe8b5', post: '#536a80', crate: '#eabc7c',
    },
  },
  ground({ palette: p }) {
    return { tile: { width: 124, height: 92, svg: `
      <path d="M9 22h9m-3 4h6m38 45h13m-7 4h4" stroke="${p.path}" stroke-linecap="round" opacity=".27"/>
      <path d="M88 14l1 4 4 1-4 1-1 4-1-4-4-1 4-1Z" fill="#f0f9ff" opacity=".42"/>
      <circle cx="31" cy="62" r="1.2" fill="white" opacity=".45"/>` } };
  },
  hall(kit) {
    return {
      svg: floe(kit, 92, 44) + fir(-45, -10, 1.3) + fir(-64, 1, .86) + lodge + fir(59, 13, .79),
      creature: [-22, 15], creatureScale: 1.65, lamps: [[-75, 10], [76, 1]], label: 92, rim: { rx: 92, ry: 44 },
    };
  },
  station(kit, kind, spot) {
    const size = kind === 'worker' ? .82 : .6;
    return {
      svg: floe(kit, 34, 18) + fir(-18, -4, size) + (spot.index % 2 ? fir(-25, 1, .39) : ''),
      creature: [0, 5], lamp: [21, -4], job: [-16, 10], label: 48, rim: { rx: 34, ry: 18 },
    };
  },
  creature(kit, kind) {
    const hat = { main: '#29466f', advisor: '#635874', worker: '#336b7d', subagent: '#46668e' }[kind];
    return `<ellipse rx="10" ry="3" fill="#264c6c" opacity=".31"/>
      <rect x="-8" y="-11" width="16" height="12" rx="5" fill="${hat}"/>
      <path d="M-7-14l-6-2 6 7m14-5 6-2-6 7" fill="#5aac9e" stroke="#205263"/>
      <rect x="-8" y="-20" width="16" height="15" rx="7" fill="#77c5af" stroke="#205263"/>
      <path d="M-8-16a8 8 0 0 1 16 0Z" fill="${hat}"/>
      <circle cy="-24" r="2.5" fill="white"/>
      <path d="M-8-16H8" stroke="#dbefff" stroke-width="3" stroke-linecap="round"/>
      <path d="M-3-12v1m6-1v1" stroke="#13283c" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M-5-6l1-4 2 4m7 0-1-4-2 4" fill="#fffceb"/>`;
  },
  ruin(kit) {
    return { svg: kit.disc({ top: 'ruin', wall: 'ruinEdge', dash: '4 4', rim: 'rim' }) + fir(-17, 0, .41) };
  },
  advisor(kit) {
    return {
      svg: floe(kit, 42, 22) + fir(24, -3, .86) + kit.books({ x: 15, y: 4 }),
      creature: [-6, -3], creatureScale: 1.35, lamp: [-28, -2], page: [3, 2], front: kit.openBook(),
      label: 53, rim: { rx: 42, ry: 22 },
    };
  },
  path({ palette: p }) {
    return [{ color: p.path, width: 7, opacity: .43 }, { color: p.rim, width: 2, dash: '3 6' }];
  },
  work({ palette: p }, kind) {
    switch (kind) {
      case 'think':
        return `<path class="ff-pulse" d="M-21-62l3 10 10 3-10 3-3 10-3-10-10-3 10-3Z" fill="${p.spark}"/>`;
      case 'read':
        return '<g class="ff-drift"><circle cx="15" cy="-15" r="9" fill="#c7e8f4" stroke="#213954" stroke-width="3"/><path d="M10-9L0 2" stroke="#213954" stroke-width="4"/></g>';
      case 'edit':
        return '<g class="ff-sway"><path d="M-4 12L10-9" stroke="#ffcb78" stroke-width="5"/><path d="M-2 11l-5 5 1-7Z" fill="#253b56"/></g>';
      case 'run':
        return '<g fill="#ecf7ff"><circle class="ff-puff" cx="43" cy="-74" r="4"/><circle class="ff-puff" style="animation-delay:-.54s" cx="46" cy="-75" r="3"/></g>';
    }
  },
  pile(kit) {
    const p = kit.palette;
    return {
      svg: `<ellipse cy="12.4" rx="52" ry="5.5" fill="${p.shadow}"/>`
        + `<path d="M-50 0H50L48.8 8 40 12 19 16-11 17-35 14-48 9Z" fill="${p.wall}"/>`
        + `<path d="M-49 1l10 2 4 11-13-5ZM-32 4l17 3 4 10-18-2.5ZM-10 7l18 1-2 8.4-17 .6ZM28 5l13-2-1 9-20 4Z" fill="${p.top}" opacity=".56"/>`
        + `<path d="M-50 0l7-5 20-3 45-.6L44-5 50 0 46 4 31 7.8 8 10-13 10-35 7-47 4Z" fill="${p.rim}"/>`
        + `<path d="M-50 0l7-5 20-3L22-8.6 44-5 50 0 46 3 29 6 8 8-13 8-35 5-47 2Z" fill="${p.snow}"/>`
        + `<path d="M-42 .8Q-19 5 37 2L30 5-13 7-39 5Z" fill="${p.top}"/>`
        + `<path d="M-40 1l2 2 74 1 7-3Z" fill="${p.top}"/><path d="M-40 5.1H36Q45 5.1 47-2" stroke="#513d42" stroke-width="2.4" fill="none"/>`
        + `<path d="M-39 5.3H36Q44 5.3 46.7-.9" stroke="#865338" stroke-width="1" fill="none"/>`
        + `<path d="M-34 0l2 5M-15 0l2 5M10 0l2 5M30 0l2 5" stroke="#503b37" stroke-width="2.8"/>`
        + `<path d="M-47-5l4-2H45l3 4-4 4H-45Z" fill="#795448"/><path d="M-44-3H42L44-.3H-44Z" fill="#503b37"/>`
        + `<path d="M-46-7L-43-1 40-1Q45-1 46-7L49-6Q47 2 41 2H-45L-48-6Z" fill="#513d42"/>`
        + `<path d="M-46-6L-44 0H42Q46-.6 47.4-6" stroke="#855a4d" stroke-width="2" fill="none"/>`
        + `<path d="M-44 .2H42M43-.3Q46-2 46.6-5" fill="none" stroke="${p.log}" stroke-width=".75"/>`
        + `<path d="M-45-5L-46.2-7M47-5l1-2" stroke="#ffdc9c" stroke-width="2"/>`
        + `<path d="M-48-7Q-46-9-44-7M46-7Q48-9 49-7M-44 4Q-40 1-36 4M28 6q4-2 7 0" stroke="${p.snow}" fill="none" stroke-width="1.6"/>`,
      from: [28, -20], step: [11, 9.25],
    };
  },
  piece(kit, failed) {
    const p = kit.palette;
    return `<path d="M-4.6-7L-.5-10Q2.7-11.4 5-8.6L5.6-5.7 4.6-3.4.3-.35-2.5-.2Z" fill="#513d42"/>`
      + `<path d="M-4.5-6.9L-.5-10Q2.7-11.4 5-8.6L1.5-5.5Z" fill="#855a4d"/>`
      + `<path d="M-2.9-7.8L.3-9.8 2.8-9.8M2.1-5.7L4.6-7.8" stroke="${p.log}" opacity=".76" stroke-width=".76"/>`
      + `<path d="M2.3-3.8L4.4-5.3" stroke="#855a4d" stroke-width=".8"/>`
      + `<path class="${failed ? 'silent-night-split' : 'silent-night-heart'}" d="M-5.4-4Q-5.25-8.2-1.6-8L.5-7.35 2-5.6 2.22-3Q1.7-.4-1.4-.06L-3.95-.7-5-2.1Z" fill="${failed ? p.fail : p.log}" stroke="#503b37" stroke-width=".98"/>`
      + (failed ? kit.failureMark({ x: -1.5, y: -4.1, fill: null })
        : `<g class="silent-night-grain"><path d="M-3.6-3.7C-3.7-6.2-.95-6.75.1-5L.47-4M-3.05-1.1L-2.5-3.35-1.27-4.1" fill="none" stroke="#865338" stroke-width=".82"/><path d="M-.92-2.78L-.15-3.1" stroke="#865338" stroke-width=".68" opacity=".74"/></g>`);
  },
};
