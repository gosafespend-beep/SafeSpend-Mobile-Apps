/**
 * What the pangolin can do, written as data.
 *
 * Each act lists, for the joints it uses, a run of [value, milliseconds, ease?].
 * Joints an act leaves out go back to rest, and so does every joint when the act
 * is over, so any act can be cut short by another without leaving it upside
 * down. Nothing here knows about React.
 *
 * Joints, and what 1 (or the number) means:
 *   you         1 her face is turned to you; 0 she looks to the side, at something
 *   head        degrees, nose up; negative is nose down
 *   tail        degrees, tip lifted towards its back
 *   arm paw     degrees each hand is raised: the one held out, and the free one
 *   sway        -1..1 lean forward (left) or back, feet planted
 *   dip         -1..1 body down (a nod, a crouch) or up on its toes
 *   hop         0..1 off the ground
 *   squash      0..1 pressed flat; negative is stretched tall
 *   gazeX gazeY -1..1 where the eye looks
 *   lid         0..1 eye closed
 *   brow        -1..1 eyebrow down or up
 *   smile open  mouths, 0..1. With neither, the mouth is a straight line
 *   joy         0..1 the happy closed eye
 *   toss turn   how high the coin is thrown, 0..1, and how many times it has flipped
 *   thing       -1..1 what it holds, or balances, tips from side to side
 *   ball roll   0..1 curled into a ball, and how far round the ball has gone
 *   peek        -1..1 curled up only: face tucked in, or out for a look
 */
export const JOINTS = ['you', 'head', 'tail', 'arm', 'paw', 'sway', 'dip', 'hop', 'squash', 'gazeX', 'gazeY', 'lid', 'brow', 'smile', 'open', 'joy', 'toss', 'turn', 'thing', 'ball', 'roll', 'peek'];

/** How each mood stands when nothing is happening. Joints not named rest at 0. */
export const REST = {
  safe: { you: 1, smile: 1 },
  holding: { you: 1, smile: 1 },
  saving: { you: 1, smile: 1 },
  balancing: { you: 1, smile: 1 },
  caution: { you: 1 },
  steady: { lid: 0.12 },
};
export const restOf = (mood, joint) => (REST[mood] || REST.safe)[joint] || 0;

/** Straight back to rest takes this long. */
export const SETTLE = 220;

/** Turns to look at something beside her for this long, and then back to you. */
const aside = (ms) => [[0, 150], [0, ms]];
const hold = (v, ms, inn = 90) => [[v, inn], [v, ms]];
const beat = (a, b, n, ms) => Array.from({ length: n * 2 }, (_, i) => [i % 2 ? b : a, ms, 'both']);
// A full turn looks like none, so the count goes back to 0 unseen.
const turns = (n, ms, wait) => [[0, wait], [n, ms, 'line'], [0, 1]];

export const ACTS = {
  // Says something: the mouth moves, the paw helps, and she looks at the words, then at you.
  talk: { open: beat(1, 0.15, 6, 105), smile: [[0, 60], [0, 1200]], head: [[7, 220], [-3, 260], [5, 260], [0, 300]], brow: [[1, 180], [0.3, 380], [0.9, 260], [0.9, 300]], paw: [[24, 220, 'out'], [8, 200], [20, 220], [6, 240]], gazeX: [[-1, 200], [-1, 340], [0, 180]], gazeY: [[0.5, 200], [0.5, 340], [0, 180]], dip: [[-0.4, 220], [0, 300], [-0.2, 260]], tail: beat(6, -3, 3, 180) },
  // The same with nothing to smile about: small, and no open mouth.
  tell: { smile: beat(0.7, 0, 5, 125), head: [[-5, 220], [2, 280], [-3, 260], [0, 300]], brow: hold(0.8, 1050, 180), gazeX: [[-1, 200], [-1, 380], [0, 200]], gazeY: [[0.4, 200], [0.4, 380], [0, 200]], peek: hold(0.7, 1000, 240), dip: [[-0.2, 220], [0, 400]] },
  // You came back: she looks up at once.
  notice: { brow: hold(1, 620, 130), dip: [[-0.7, 170, 'out'], [-0.3, 480]], lid: [[0, 420], [1, 60], [0, 90]], head: [[5, 180], [5, 480]], peek: hold(0.8, 640, 200), tail: beat(7, -2, 2, 160) },
  // Checks what is beside her with a glance, still facing you.
  glance: { gazeX: [[-1, 160], [-1, 620], [0, 160]], gazeY: [[0.5, 160], [0.5, 620], [0, 160]], head: [[-4, 200], [-4, 560]], brow: hold(0.5, 640, 160) },
  blink: { lid: [[1, 60], [0, 100]] },
  blinkTwice: { lid: [[1, 60], [0, 90], [1, 60], [0, 110]] },
  lookUp: { head: hold(9, 800, 260), gazeY: hold(-0.8, 800, 140), brow: hold(0.6, 760, 160), tail: hold(-5, 760, 300) },
  sniff: { you: aside(660), head: [[5, 160], [1, 90], [6, 90], [2, 90], [7, 100], [7, 260]], gazeX: hold(-1, 760, 120), tail: beat(4, -3, 3, 130), dip: [[-0.3, 160], [-0.3, 560]] },
  // Leans over to read the number it stands beside.
  peekAt: { you: aside(960), sway: hold(-0.9, 900, 280), head: hold(7, 900, 260), gazeX: hold(-1, 1000, 160), gazeY: hold(-0.7, 1000, 160), brow: hold(1, 900, 180), tail: hold(9, 900, 300) },
  wag: { tail: beat(13, -7, 4, 130), sway: beat(-0.15, 0.15, 4, 130), head: hold(4, 940, 160) },
  greet: { head: [[11, 220, 'out'], [3, 150], [10, 150], [3, 150], [9, 150], [6, 200]], open: hold(1, 900, 80), smile: hold(0, 900, 80), brow: hold(0.9, 900, 140), paw: [[26, 220, 'out'], ...beat(4, 28, 3, 130)], tail: beat(14, -6, 4, 125), dip: [[-0.6, 220], [-0.3, 760]] },
  // Throws the coin past its nose, watches it turn, and catches it.
  toss: {
    you: [[0, 130], [0, 660]], toss: [[-0.06, 130], [1, 330, 'out'], [0, 310, 'in']], turn: turns(2, 640, 130), arm: [[-12, 130], [14, 110, 'out'], [0, 330], [-9, 150], [0, 140]],
    head: [[-3, 130], [15, 330, 'out'], [-3, 310, 'in'], [2, 120]], gazeX: hold(-0.8, 640, 130), gazeY: [[0.6, 130], [-1, 330], [1, 310]], tail: [[-5, 130], [10, 330], [-4, 310]], open: [[0, 470], ...hold(1, 420, 60)], smile: [[1, 470], ...hold(0, 420, 60)],
  },
  admire: { thing: [[-0.5, 220], [0.5, 260], [-0.35, 240], [0, 200]], head: hold(-6, 860, 220), gazeX: hold(-0.6, 860, 160), gazeY: hold(1, 860, 160), tail: hold(6, 860, 260) },
  balance: { thing: [[-0.8, 260], [0.9, 340], [-0.6, 300], [0.3, 240], [0, 200]], head: [[3, 260], [-3, 340], [2, 300], [0, 240]], gazeX: hold(-1, 1050, 160), gazeY: hold(-1, 1050, 160), sway: [[0.35, 260], [-0.4, 340], [0.25, 300]], arm: [[16, 260], [-6, 340], [10, 300]], paw: [[-6, 260], [16, 340], [-3, 300]] },
  dance: { sway: beat(-0.7, 0.7, 3, 220), head: beat(7, -4, 3, 220), tail: beat(-9, 13, 3, 220), paw: beat(26, 0, 3, 220), arm: beat(0, 9, 3, 220), dip: beat(0.5, -0.4, 6, 110), thing: beat(-0.3, 0.3, 3, 220), open: hold(1, 1200), smile: hold(0, 1200), joy: hold(1, 1200) },
  stretch: { head: hold(15, 600, 380), tail: hold(-12, 600, 380), squash: hold(-0.45, 600, 380), joy: [[0, 200], [1, 100], [1, 600], [0, 100]], dip: hold(-0.8, 600, 380) },
  jump: {
    squash: [[0.9, 100], [-0.8, 130], [0, 130], [0.7, 90], [0, 170]], hop: [[0, 100], [1, 190, 'out'], [0, 170, 'in']], tail: [[-8, 100], [16, 190, 'out'], [-6, 170], [0, 120]],
    head: [[-6, 100], [10, 190, 'out'], [-3, 170]], paw: [[-8, 100], [36, 180, 'out'], [10, 170]], joy: [[0, 100], ...hold(1, 420, 40)], open: [[0, 100], ...hold(1, 420, 40)], smile: [[1, 100], ...hold(0, 420, 40)],
  },
  giggle: { sway: beat(-0.3, 0.3, 4, 70), dip: beat(0.35, 0, 4, 70), joy: hold(1, 560, 40), open: hold(1, 560, 40), smile: hold(0, 560, 40), head: hold(5, 520), tail: beat(8, -4, 4, 70) },
  // Curls up in the air, goes once round, and lands on its feet.
  somersault: {
    squash: [[0.9, 120], [-0.4, 120], [0, 330], [0.8, 90], [0, 190]], hop: [[0, 120], [0.75, 240, 'out'], [0, 230, 'in']], ball: [[0, 90], [1, 50], [1, 420], [0, 50]], roll: [[0, 110], [-1, 490, 'line'], [-1, 60], [0, 1]],
    joy: [[0, 90], [1, 60], [1, 860], [0, 80]], open: [[0, 90], [1, 60], [1, 860], [0, 80]], smile: [[1, 90], [0, 60], [0, 860], [1, 80]], tail: [[0, 620], [14, 110], [-6, 130], [6, 120]],
  },
  // The big one, for a real win: a jump, then the coin goes up with another.
  cheer: {
    squash: [[0.9, 110], [-0.9, 130], [0, 130], [0.8, 90], [-0.9, 130], [0, 130], [0.7, 90], [0, 180]], hop: [[0, 110], [1, 190, 'out'], [0, 170, 'in'], [0, 70], [0.85, 180, 'out'], [0, 160, 'in']],
    toss: [[0, 420], [1, 330, 'out'], [0, 320, 'in']], turn: turns(2, 650, 420), arm: [[-10, 110], [14, 190, 'out'], [-10, 120], [14, 130], [0, 300]], paw: [[-8, 110], [38, 190, 'out'], ...beat(10, 38, 3, 130)],
    head: [[-6, 110], [12, 190, 'out'], [0, 150], [14, 260, 'out'], [2, 330]], tail: beat(16, -8, 5, 120), joy: [[0, 110], ...hold(1, 1100, 40)], open: [[0, 110], ...hold(1, 1100, 40)], smile: [[1, 110], ...hold(0, 1100, 40)], brow: hold(1, 1200),
  },
  // For the hard moments: slow, small, and never joyful.
  nod: { head: [[-7, 180], [0, 200], [-5, 180], [0, 210]], lid: [[0.7, 180], [0.12, 210]], dip: [[0.4, 180], [0, 200], [0.3, 180], [0, 210]] },
  reassure: { smile: hold(1, 1300, 160), head: [[-6, 190], [1, 210], [-4, 190], [1, 210]], brow: hold(0.6, 1200, 200), gazeX: hold(0.7, 1200, 200), peek: hold(0.6, 1200, 260), tail: hold(5, 1100, 280) },
  think: { head: [[5, 260], [5, 600], [-4, 300], [-4, 560]], gazeX: [[-0.9, 180], [-0.9, 620], [0.8, 240], [0.8, 600]], gazeY: hold(-0.7, 1500, 180), brow: hold(0.9, 1500, 180), tail: hold(5, 1300, 300) },
  tapTail: { tail: beat(9, -3, 4, 130), gazeX: hold(-0.7, 900, 140), brow: hold(0.7, 900, 140) },
  keepClose: { thing: [[0.4, 260], [0.4, 800], [0, 220]], sway: hold(0.35, 850, 280), head: hold(-7, 850, 260), gazeY: hold(0.9, 900, 160) },
  lookOut: { peek: [[-0.9, 260], [-0.9, 220], [1, 340], [1, 900]], gazeX: [[0, 480], [-1, 180], [-1, 420], [0.8, 200], [0.8, 420]], lid: [[0.5, 200], [0.5, 240], [0, 160]], tail: [[0, 480], [4, 300], [4, 800]] },
  // Follows an amount from the Add form up into the number, on the left.
  follow: { you: aside(1050), head: [[-6, 200], [4, 300], [14, 240], [14, 480]], gazeX: [[-0.4, 200], [-0.7, 500], [-1, 200], [-1, 400]], gazeY: [[1, 200], [0.2, 260], [-1, 240], [-1, 480]], brow: hold(0.8, 900, 200), peek: [[0, 200], [0.7, 400], [0.7, 480]] },
};

const EYES = ['blink', 'blink', 'blinkTwice'];
/** What it does by itself while someone is looking, likelier acts listed more than once. */
export const IDLE = {
  safe: [...EYES, 'glance', 'glance', 'lookUp', 'sniff', 'peekAt', 'toss', 'toss', 'wag', 'greet', 'dance', 'somersault', 'stretch'],
  holding: [...EYES, 'glance', 'lookUp', 'admire', 'admire', 'wag', 'greet', 'stretch'],
  saving: [...EYES, 'glance', 'toss', 'wag', 'greet', 'lookUp'],
  balancing: [...EYES, 'balance', 'balance', 'balance', 'wag'],
  caution: [...EYES, 'glance', 'lookUp', 'think', 'tapTail', 'keepClose'],
  steady: [...EYES, 'lookOut', 'lookOut', 'nod'],
};
/** On being tapped, in turn. */
export const TAPPED = {
  safe: ['somersault', 'toss', 'giggle', 'jump', 'dance'], holding: ['jump', 'admire', 'giggle', 'somersault'], saving: ['toss', 'jump', 'giggle'], balancing: ['balance', 'giggle', 'jump'],
  caution: ['reassure', 'keepClose', 'think'], steady: ['reassure', 'lookOut'],
};
/** On first appearing. */
export const HELLO = { safe: 'greet', holding: 'greet', saving: 'toss', balancing: 'balance', caution: 'think', steady: 'lookOut' };

/** How she says something, and what she does when you come back to her. */
export const TALK = { caution: 'tell', steady: 'tell' };
export const talkOf = (mood) => TALK[mood] || 'talk';

/** Acts that show joy. They never belong to the moods for a tight month. */
export const JOYFUL = ['talk', 'greet', 'toss', 'wag', 'dance', 'stretch', 'jump', 'giggle', 'somersault', 'cheer'];

/** Total length of an act, with the return to rest. */
export const lengthOf = (name) => Math.max(...Object.values(ACTS[name]).map((k) => k.reduce((n, [, ms]) => n + ms, 0))) + SETTLE;

/**
 * When to do the next thing, and whether it may be more than a blink. Lively at
 * first; after LIVELY it only blinks, with a breath, so that it never nags someone
 * who has stopped to read.
 */
export const LIVELY = 30000;
export function nextIdle(mood, awakeFor, random = Math.random) {
  const lively = awakeFor < LIVELY;
  const list = lively ? IDLE[mood] || IDLE.safe : ['blink', 'blinkTwice'];
  return { act: list[Math.floor(random() * list.length)], after: lively ? 700 + random() * 1500 : 4000 + random() * 4000 };
}
