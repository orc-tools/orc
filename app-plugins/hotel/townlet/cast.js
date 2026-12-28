// Who works and who stays at the hotel. They are built the way the theme draws
// them: square heads on small bodies, out of whole pixels. A number in here is a
// pixel of that picture, and everyone stands on y = 0 and looks at +z.
export const TURN = Math.PI / 2;
export const FRONT = Math.PI / 4;
export const TAU = Math.PI * 2;

/** A spot this many radians around, and this far out. */
export const spot = (angle, far, y = 0) => [Math.cos(angle) * far, y, Math.sin(angle) * far];
/** Draws something for the left side of whoever it belongs to, and for the right. */
export const both = draw => [-1, 1].forEach(side => draw(side));

// ── The staff ────────────────────────────────────────────────────────────────────────────────────

/** How tall the picture of a bellhop is. */
export const ORC = 38;

export function orcHead(kit, { hat = 'livery', cap = pillbox } = {}) {
  kit.box('orc', [19, 15, 15], [0, 0, 0]);
  kit.box('orc', [11, 1.2, 1], [0, 2.4, 7.3], { shade: 0.5 });
  kit.box('orc', [3.4, 2.4, 2], [0, 4.6, 7.8], { shade: 0.82 });
  both(side => {
    kit.box('orc', [2.6, 4, 4.4], [side * 10.4, 6.4, 0], { shade: 0.8 });
    kit.box('paper', [3.4, 4.2, 1], [side * 4.1, 6, 7.3]);
    kit.box('outline', [2.2, 3, 1], [side * 3.7, 6, 7.7]);
    kit.box('orc', [5, 1.4, 1.6], [side * 4.4, 10.2, 7.4], { shade: 0.56 });
    kit.box('paper', [2, 3.6, 1.6], [side * 4.7, 2, 7.8]);
  });
  cap(kit, hat);
}

function pillbox(kit, color) {
  kit.box(color, [15.4, 6.2, 12.6], [0, 15, -0.6]);
  kit.box('brass', [16.2, 2, 13.4], [0, 14.8, -0.6]);
  kit.box('brass', [2, 1.4, 2], [0, 21.2, -0.6]);
}

/** What a chambermaid wears: a white cap with a frill. */
export function frill(kit) {
  kit.box('paper', [16.4, 3, 13.6], [0, 14.6, -0.8]);
  kit.box('paper', [12.6, 3.6, 10.4], [0, 17.4, -1.4], { shade: 0.95 });
}

/** What an inspector wears. */
export function bowler(kit) {
  kit.box('suit', [21, 1.6, 18], [0, 14.8, 0]);
  kit.box('suit', [13.6, 5.6, 11.6], [0, 16, 0]);
  kit.box('reviewing', [14.2, 1.8, 12.2], [0, 16.2, 0]);
}

export function orcBody(kit, suit = 'livery') {
  both(side => kit.box('suit', [4, 4.4, 6.4], [side * 3.2, 0, 0.6]));
  kit.box(suit, [11.6, 10.4, 8], [0, 4, 0]);
  both(side => kit.box('brass', [1.6, 7, 0.8], [side * 2.4, 5.8, 3.9]));
}

/** An arm that hangs from the shoulder it is drawn at. */
export function orcArm(kit, suit = 'livery') {
  kit.box(suit, [2.8, 7, 4.4], [0, -6.4, 0]);
  kit.box('orc', [2.8, 2.6, 4.4], [0, -9, 0]);
}

/** The orc bellhop. `arms` turns the left and the right one forwards, in radians. */
export function bellhop(kit, { suit = 'livery', hat = suit, cap, arms = [0, 0] } = {}) {
  kit.group({ scale: 1 / ORC }, () => {
    orcBody(kit, suit);
    both(side => kit.group({ at: [side * 7.4, 13.4, 0], tilt: -arms[side < 0 ? 0 : 1] }, () => orcArm(kit, suit)));
    kit.group({ at: [0, 14, 0] }, () => orcHead(kit, { hat, cap }));
  });
}

// ── The guests ───────────────────────────────────────────────────────────────────────────────────

/** The four guests of the theme. */
export const GUESTS = [
  { hair: 'hair.0', skin: 'skin.0', shirt: 'pink', legs: 'denim' },
  { hair: 'hair.1', skin: 'skin.1', shirt: 'azure', legs: 'suit' },
  { hair: 'hair.2', skin: 'skin.2', shirt: 'gold', legs: 'blue' },
  { hair: 'hair.3', skin: 'skin.3', shirt: 'leaf.0', legs: 'violet' },
];

function guestHead(kit, { hair, skin }) {
  kit.box(skin, [9, 7.4, 8]);
  both(side => kit.box('outline', [1.3, 2.4, 0.8], [side * 2.1, 2.6, 3.8]));
  kit.box(hair, [10.6, 3.6, 9.4], [0, 6.2, -0.2]);
  kit.box(hair, [10.6, 6.6, 3], [0, 0.4, -3.4]);
  both(side => kit.box(hair, [1.2, 3.4, 5], [side * 4.8, 3.2, -0.6]));
}

/** `up` names the arms that are in the air: 'left', 'right' or 'both'. */
export function guest(kit, look, up = '') {
  const { skin, shirt, legs } = look;
  kit.group({ scale: 1 / 25 }, () => {
    both(side => {
      kit.box('paper', [3.6, 1.4, 5.4], [side * 2.3, 0, 0.5]);
      kit.box(legs, [3.2, 4.8, 4], [side * 2.2, 1.2, 0]);
      const raised = up === 'both' || up === (side < 0 ? 'left' : 'right');
      kit.box(shirt, [2.2, 6, 3.6], [side * 5.2, raised ? 10.6 : 7.4, 0]);
      kit.box(skin, [2.2, 1.8, 3.6], [side * 5.2, raised ? 16.6 : 5.6, 0]);
    });
    kit.box(shirt, [8.2, 7.6, 5], [0, 5.8, 0]);
    kit.group({ at: [0, 13.6, 0] }, () => guestHead(kit, look));
  });
}
