// The send-off scenes' timing, with no page or theme in it, so anything that
// plays a scene shares one choreography.
export function sceneRange(time, from, to) { return Math.max(0, Math.min(1, (time - from) / (to - from))); }
export function sceneEase(t) { return t * t * (3 - 2 * t); }

const TORN = [0, 4, -3, 6, -5, 3, -6, 5, -2, 4, -4, 0];
const STRAIGHT = [0, 0];

// Each scene's pose(time) is the whole choreography: play() in the send-offs
// plugin lays it out in the DOM, recordScene() paints
// the same pose onto a canvas, and the landing page plays it inside a
// window. Paper translate is a
// percentage of the paper's box, as in CSS.
export const SCENES = {
  yeet: {
    name: 'yeet', title: 'Merging', seam: TORN, length: 4.95,
    lands: 3.32,
    pose(time) {
      const open = sceneEase(sceneRange(time, .15, 1.25));
      const gather = sceneEase(sceneRange(time, 1.85, 2.55));
      const reveal = sceneEase(sceneRange(time, .08, 1.1));
      return {
        papers: [-1, 1].map(side => ({
          x: side * open * (1 - gather) * 35 + gather * 17, y: gather * -5,
          rotate: side * open * (1 - gather) * 13 + gather * 38, scale: 1 - gather * .94,
          opacity: 1 - sceneRange(time, 2.35, 2.65),
        })),
        reveal: reveal < 1 ? [42 * (1 - reveal), 49 * (1 - reveal)] : null,
        zoom: 1,
        word: {
          opacity: sceneRange(time, 3.32, 3.48) * (1 - sceneRange(time, 4.15, 4.55)),
          rotate: -7, y: 0, scale: .87 + .13 * sceneEase(sceneRange(time, 3.32, 3.65)),
        },
        flash: 0,
        layer: 1 - sceneRange(time, 4.55, 4.95),
      };
    },
  },
  pr: {
    name: 'pr', title: 'Opening PR', seam: STRAIGHT, length: 5.1,
    lands: 3.05,
    pose(time) {
      const doors = sceneEase(sceneRange(time, .1, .95)) - sceneEase(sceneRange(time, 3.95, 4.5));
      const pop = sceneEase(sceneRange(time, 3.05, 3.35));
      return {
        papers: doorPapers(doors),
        reveal: doors < 1 ? [0, 50 * (1 - doors)] : null,
        zoom: 1,
        word: { opacity: sceneRange(time, 3.05, 3.2) * (1 - sceneRange(time, 4.2, 4.5)), rotate: -4, y: (1 - pop) * 30, scale: .8 + .2 * pop },
        flash: Math.sin(sceneRange(time, 4.42, 4.8) * Math.PI),
        layer: 1 - sceneRange(time, 4.7, 5.1),
      };
    },
  },
};

// A plain send-off for a theme with no cast (Basics): the page parts down a
// straight seam and stays open, and the scene draws its own word, so the
// host's word and flash stay out. It keeps each event's length and beat.
const plainScene = ({ name, title, length, lands }) => ({
  name, title, seam: STRAIGHT, length, lands,
  pose(time) {
    const doors = sceneEase(sceneRange(time, .1, .95));
    return {
      papers: doorPapers(doors),
      reveal: doors < 1 ? [0, 50 * (1 - doors)] : null,
      zoom: 1,
      word: { opacity: 0, rotate: 0, y: 0, scale: 1 },
      flash: 0,
      layer: 1 - sceneEase(sceneRange(time, length - .45, length)),
    };
  },
});
const PLAIN_SCENES = { yeet: plainScene(SCENES.yeet), pr: plainScene(SCENES.pr) };

// The choreography a theme's look asks for: `plain: true` takes the plain one.
export function sceneSpec(name, look) {
  if (look?.plain) return PLAIN_SCENES[name];
  const spec = SCENES[name];
  if (!look?.drawsWord || !spec) return spec;
  // A cast can letter its own caption while keeping the paper choreography.
  // Live playback and export must both leave the host's copy out.
  return {
    ...spec,
    pose(time) {
      const pose = spec.pose(time);
      pose.word.opacity = 0;
      return pose;
    },
  };
}

// Some themes tell the story entirely in the picture, without an overlay.
export function sendOffWord(spec, look, caption) {
  const word = look.words[spec.name];
  if (word === '') return '';
  // A preview can celebrate the ending. Live actions supply their current
  // status, since a request can still be in flight when the animation ends.
  return caption ?? (look.previewWords?.[spec.name] ? word : spec.title);
}

function doorPapers(doors) {
  return [-1, 1].map(side => ({ x: side * doors * 51, y: 0, rotate: 0, scale: 1, opacity: 1 }));
}

// One paper's outline as [x%, y%] points of its own box: the left half up to
// the seam, or the right half from it.
export function seamOutline(seam, side) {
  const points = seam.map((x, i) => [50 + x, i / (seam.length - 1) * 100]);
  return side < 0 ? [[0, 0], ...points, [0, 100]] : [[100, 0], [100, 100], ...points.reverse()];
}
