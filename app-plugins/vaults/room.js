// The star field a new vault is made in, with what it draws on going past. It
// opens behind New vault, and carries on over the vault's screen until its
// first page is there. travel.js draws the sky and loads when it is needed.
import { esc } from '/js/core.js';
import { reducedMotion } from '/js/motion.js';

// How far above the middle the vault sits while there is a form under it, as
// a share of half the height.
const RISE = .27;
const SETTLE_MS = 700;
const wait = ms => new Promise(done => setTimeout(done, ms));
const painted = () => new Promise(done => requestAnimationFrame(() => setTimeout(done)));

function part(className) {
  const node = document.createElement('div');
  node.className = className;
  return node;
}

/** The one trip there is at a time. It moves from New vault to the vault it made. */
export function openRoom() {
  let node = null, ahead = null, sky = null, opening = null, seen = '';
  let references = { pictures: [], words: [] };
  let pace = 'drift';

  // Half the width and height of what stands ahead, and its middle, so the
  // stars keep off the words.
  function named() {
    const at = ahead.getBoundingClientRect(), box = ahead.firstElementChild.getBoundingClientRect();
    return [box.width / 2, box.height / 2, box.top + box.height / 2 - at.top];
  }
  function follow() {
    node?.classList.toggle('is-flying', pace !== 'drift');
    sky?.[pace]();
    // A jump is made once: a sky opened later joins the trip part way.
    if (sky && pace === 'launch') pace = 'cruise';
  }
  async function open() {
    const host = node.firstElementChild, here = node;
    ahead.style.transform = `translateY(${-RISE * 50}cqh)`;
    // The vault is there at once: making the sky holds up the window for a moment.
    const [{ openSky }] = await Promise.all([import('./travel.js'), painted()]);
    if (node !== here) return;
    sky = openSky(host, { rise: RISE, named, onFrame: ({ x, y }) => { ahead.style.transform = `translate(${x}px, ${y}px)`; } });
    sky?.setReferences(references);
    follow();
  }

  return {
    /** Puts the room in `host`. `head` is what stands ahead: an element, or {icon, name, line}. */
    enter(host, head = null) {
      if (!node) {
        node = part('vault-room');
        ahead = part('pp-ahead');
        node.append(part('pp-sky'), ahead);
      }
      if (node.parentElement !== host) host.append(node);
      if (head instanceof Element) ahead.replaceChildren(head);
      else if (head && !ahead.childElementCount) ahead.innerHTML = `<div><span class="pp-logo">${head.icon}</span><h2>${esc(head.name)}</h2><p>${esc(head.line)}</p></div>`;
      opening ||= open().catch(() => {});
    },
    /** What goes past: {pictures: [address], words: [{kind, text}]}. */
    lend(next) {
      references = next;
      sky?.setReferences(next);
    },
    /** 'drift' behind the form, 'launch' as a build starts, 'cruise' part way through one. */
    go(next) {
      if (pace === next || (pace === 'launch' && next === 'cruise')) return;
      pace = next;
      follow();
    },
    /** What the builder just read goes past next. */
    pass(text) {
      if (text === seen) return;
      seen = text;
      sky?.pass('Reading', text);
    },
    /** The last stretch: the light at the end becomes what is under the room. */
    async arrive() {
      const here = node;
      if (!here) return;
      if (sky && !reducedMotion() && !document.hidden) {
        const { ARRIVE_MS } = await import('./travel.js');
        here.append(Object.assign(part('pp-dawn'), { style: ahead.style.cssText }));
        sky.arrive();
        here.classList.add('is-arriving');
        await wait(ARRIVE_MS);
        here.classList.add('has-arrived');
        await wait(SETTLE_MS);
      }
      // The screen may have been left part way, which closed the room already.
      if (node === here) this.leave();
    },
    leave() {
      sky?.dispose();
      node?.remove();
      node = ahead = sky = opening = null;
      references = { pictures: [], words: [] };
      [pace, seen] = ['drift', ''];
    },
  };
}
