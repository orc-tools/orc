// The mark for a wait Orc can count: a ring with one piece per job, clockwise
// from the top. The words beside it say the same, so screen readers skip it.
// Its colours are .counted-ring's, in shell-base.css.
const ORDER = ['done', 'asks', 'working', 'waiting', 'stopped', 'failed'];
const RADIUS = 9.5;
const STROKE = 3.2;
const TURN = 2 * Math.PI;
// More pieces than this are too short to tell apart, so each state is one arc.
const MOST_PIECES = 12;

const point = turn => {
  const angle = (turn - .25) * TURN;
  return `${(12 + RADIUS * Math.cos(angle)).toFixed(2)} ${(12 + RADIUS * Math.sin(angle)).toFixed(2)}`;
};
const svg = (paths, name = '') => `<svg${name && ` class="${name}"`} width="20" height="20" viewBox="0 0 24 24">${paths.join('')}</svg>`;

// `count` answers how many jobs are in each state of ORDER.
export function countedRing(count) {
  const states = ORDER.map(state => ({ state, jobs: count(state) })).filter(each => each.jobs);
  const total = states.reduce((sum, each) => sum + each.jobs, 0);
  const pieces = total > MOST_PIECES ? states
    : states.flatMap(({ state, jobs }) => Array(jobs).fill({ state, jobs: 1 }));
  // A round end reaches half the stroke past its piece, so the gap starts there.
  // One piece alone closes the ring.
  const gap = pieces.length > 1 ? STROKE / 2 / RADIUS / TURN + Math.min(.028, .1 / pieces.length) : .0005;
  const [still, live] = [[], []];
  let from = 0;
  for (const { state, jobs } of pieces) {
    const share = jobs / total;
    const inset = Math.min(gap, share / 2 - .0005);
    (state === 'working' ? live : still).push(`<path class="is-${state}" d="M${point(from + inset)}A${RADIUS} ${RADIUS} 0 ${share - 2 * inset > .5 ? 1 : 0} 1 ${point(from + share - inset)}"/>`);
    from += share;
  }
  // Running pieces pulse, in a layer of their own so the page never repaints for it.
  return `<span class="counted-ring" aria-hidden="true">${svg(still)}${live.length ? svg(live, 'is-live') : ''}</span>`;
}
