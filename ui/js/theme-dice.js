// The die on the Themes page's Random button. Pressed, it leaves the button,
// tumbles over the screens, bounces off one theme's icon in the strip and lands
// on another. theme-page.js changes themes in time with it.
// Only transforms and opacity move, so it stays smooth while pictures swap.
import { esc } from './core.js';

// Where the spots sit on a three by three grid, by count.
const SPOTS = [[4], [2, 6], [2, 4, 6], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
const spots = places => `<svg viewBox="0 0 12 12">${places.map(place => `<circle cx="${3 + place % 3 * 3}" cy="${3 + Math.floor(place / 3) * 3}" r="1.2"/>`).join('')}</svg>`;

// Six sides in the order front, right, top, bottom, left, back. Opposite ones
// add up to seven, and which number faces you is different every time. A thrown
// die carries the picked theme's icon in front.
export function dieHtml(icon = '') {
  const [a, b, c] = [[0, 5], [1, 4], [2, 3]].map(pair => [Math.random(), Math.random() < .5 ? pair : pair.reverse()])
    .sort((one, two) => one[0] - two[0]).map(([, pair]) => pair);
  const sides = [a[0], b[0], c[0], c[1], b[1], a[1]].map(number => spots(SPOTS[number]));
  if (icon) sides[0] = `<img src="${esc(icon)}" alt="">`;
  return `<span class="tp-cube">${sides.map(side => `<i>${side}</i>`).join('')}</span>`;
}

// Rising slows down and falling speeds up, exactly as a thrown thing does.
const RISE = 'cubic-bezier(.3333, .6667, .6667, 1)';
const FALL = 'cubic-bezier(.3333, 0, .6667, .3333)';
const FALL_MS = 310;

// Throws a die from `from` up to `peak`, down onto `bounce` and on to `land`
// (the middle of each in the window, and the size it has there). One gravity
// sets every time, so each leg moves as fast as its height says. `touch` and
// `end` say when it bounces and when it lands, in ms from now.
export function throwDie(view, { from, peak, bounce, land, icon }) {
  const edge = Math.min(150, innerWidth * .3);
  const hop = Math.min(110, (bounce.y - peak) * .2);
  const fallFor = height => Math.sqrt(height / (bounce.y - peak)) * FALL_MS;
  const up = fallFor(from.y - peak), touch = up + FALL_MS, over = touch + fallFor(hop), end = over + fallFor(hop);
  const box = document.createElement('div');
  box.className = 'tp-throw';
  box.style.setProperty('--edge', `${edge}px`);
  box.innerHTML = `<div><span class="tp-die">${dieHtml(icon)}</span></div>`;
  view.append(box);
  const play = (element, frames) => element.animate(frames, { duration: end, fill: 'both' });
  const small = land.size / edge;
  const way = Math.sign(land.x - from.x) || 1;
  const turn = (z, x, y) => `translateZ(${-edge / 2}px) rotateZ(${z}deg) rotateX(${x}deg) rotateY(${y}deg)`;
  play(box, [
    { transform: `translateX(${from.x}px)` },
    { transform: `translateX(${bounce.x}px)`, offset: touch / end },
    { transform: `translateX(${land.x}px)` },
  ]);
  play(box.firstChild, [
    { transform: `translateY(${from.y}px) scale(${from.size / edge})`, easing: RISE },
    { transform: `translateY(${peak}px) scale(1)`, easing: FALL, offset: up / end },
    { transform: `translateY(${bounce.y}px) scale(${small})`, easing: RISE, offset: touch / end },
    { transform: `translateY(${bounce.y - hop}px) scale(${small * 1.3})`, easing: FALL, offset: over / end },
    { transform: `translateY(${land.y}px) scale(${small})` },
  ]);
  // It starts with the icon at the back and ends with it square to the front.
  play(box.querySelector('.tp-cube'), [
    { transform: turn(-6, -746, way * -574) },
    { transform: turn(way * 20, -250, way * -150), offset: touch / end },
    { transform: turn(0, 0, 0) },
  ]);
  return {
    touch,
    end,
    remove() { box.remove(); },
    // Something else was asked for while it was in the air.
    drop() {
      const gone = () => box.remove();
      box.animate({ opacity: [1, 0] }, { duration: 110, fill: 'forwards' }).finished.then(gone, gone);
    },
  };
}

// What a landing does to the strip: the icon it lands on squashes, the ones
// beside it hop, further ones later and lower, and small copies of that icon
// fly up from `from` with the die's spots.
export function cheer(view, icons, index, from) {
  icons.forEach((icon, place) => {
    const far = Math.abs(place - index);
    const height = 24 * Math.exp(-far / 3.4);
    if (!far) {
      icon.animate([
        { transform: 'translateY(8px) scale(1.24, .68)' }, { transform: 'translateY(-9px) scale(.9, 1.14)', offset: .38 },
        { transform: 'translateY(2px) scale(1.06, .95)', offset: .7 }, { transform: 'none' },
      ], { duration: 460, easing: 'ease-out' });
    } else if (height > 1) {
      icon.animate([{ transform: 'none', easing: RISE }, { transform: `translateY(${-height}px)`, easing: FALL }, { transform: 'none' }],
        { duration: 140 + height * 11, delay: far * 32 });
    }
  });
  const picture = icons[index].querySelector('img');
  const box = document.createElement('div');
  box.className = 'tp-bits';
  box.style.transform = `translate(${from.x}px, ${from.y}px)`;
  const count = 30, seconds = 1.15, gravity = 1500;
  const flights = Array.from({ length: count }, (_, bit) => {
    const copy = bit % 2 === 0;
    const piece = copy ? picture.cloneNode() : document.createElement('i');
    const size = copy ? 20 + Math.random() * 20 : 6 + Math.random() * 7;
    piece.style.cssText = `width:${size}px;height:${size}px;margin:${-size / 2}px`;
    box.append(piece);
    // A fan that opens upwards, then falls out of the window.
    const angle = ((bit + Math.random()) / count - .5) * 2.1;
    const speed = 560 + Math.random() * 460;
    const spin = (Math.random() - .5) * 760;
    const frames = Array.from({ length: 13 }, (__, step) => {
      const t = step / 12 * seconds;
      return { transform: `translate(${Math.sin(angle) * speed * t}px, ${gravity / 2 * t * t - Math.cos(angle) * speed * t}px) rotate(${spin * t}deg)`, opacity: Math.min(1, (12 - step) / 3) };
    });
    return piece.animate(frames, { duration: seconds * 1000, fill: 'both' }).finished;
  });
  view.append(box);
  Promise.allSettled(flights).then(() => box.remove());
}
