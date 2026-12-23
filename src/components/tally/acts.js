/**
 * What Tally can do, written as data.
 *
 * Each act lists, for the joints it uses, a run of [value, milliseconds, ease?].
 * Joints an act leaves out go back to rest, and so does every joint when the act
 * is over, so any act can be cut short by another without leaving a hand in the
 * air. Nothing here knows about React.
 *
 * Joints, and what 1 (or the number) means:
 *   armL armR   degrees raised outwards from hanging
 *   legL legR   0..1 foot lifted
 *   sway        -1..1 lean left or right, feet planted
 *   dip         -1..1 body down (a nod, a crouch) or up on its toes
 *   hop         0..1 off the ground
 *   squash      0..1 pressed flat; negative is stretched tall
 *   gazeX gazeY -1..1 where the eyes look
 *   lid         0..1 eyes closed;  squint 0..1 cheeks pushed up
 *   brow        -1..1 eyebrows down or up
 *   smile open  mouths, 0..1. With neither, the mouth is a straight line
 *   joyL joyR   0..1 the happy closed eye
 */
export const JOINTS = ['armL', 'armR', 'legL', 'legR', 'sway', 'dip', 'hop', 'squash', 'gazeX', 'gazeY', 'lid', 'squint', 'brow', 'smile', 'open', 'joyL', 'joyR'];

/** How each mood stands when nothing is happening. Joints not named rest at 0. */
export const REST = {
  safe: { smile: 1 },
  caution: { brow: 0.35, armL: 6, armR: 6 },
  steady: { lid: 0.16 },
};
export const restOf = (mood, joint) => (REST[mood] || REST.safe)[joint] || 0;

/** Straight back to rest takes this long. */
export const SETTLE = 220;

const hold = (v, ms, inn = 90) => [[v, inn], [v, ms]];
const beat = (a, b, n, ms) => Array.from({ length: n * 2 }, (_, i) => [i % 2 ? b : a, ms, 'both']);

export const ACTS = {
  blink: { lid: [[1, 70], [0, 110]] },
  blinkTwice: { lid: [[1, 70], [0, 100], [1, 70], [0, 120]] },
  lookLeft: { gazeX: hold(-1, 750, 120), sway: hold(-0.3, 700, 260), brow: hold(0.5, 650, 160), lid: [[0.7, 60], [0, 90]] },
  lookRight: { gazeX: hold(1, 750, 120), sway: hold(0.3, 700, 260), brow: hold(0.5, 650, 160), lid: [[0.7, 60], [0, 90]] },
  // Leans over to read the number it stands beside.
  peek: { sway: hold(-0.85, 900, 280), gazeX: hold(-1, 1000, 160), gazeY: hold(-0.8, 1000, 160), brow: hold(1, 900, 180), armR: hold(24, 850, 280), dip: [[-0.5, 260], [-0.5, 800]] },
  wave: {
    armR: [[126, 260, 'out'], ...beat(90, 126, 3, 130)], sway: hold(-0.45, 900, 260), open: hold(1, 860, 80), smile: hold(0, 860, 80),
    brow: hold(1, 860, 140), squint: hold(0.5, 860, 140), dip: [[-0.6, 220], [-0.4, 760]],
  },
  wink: { joyR: hold(1, 420, 50), sway: hold(0.45, 460, 180), brow: hold(0.7, 420, 120), armL: hold(20, 420, 180), squint: hold(0.35, 420, 90) },
  // Two steps each way, arms swinging against the feet.
  dance: {
    sway: beat(-0.75, 0.75, 3, 230), legL: beat(0, 0.8, 3, 230), legR: beat(0.8, 0, 3, 230), armL: beat(12, 62, 3, 230), armR: beat(62, 12, 3, 230),
    dip: beat(0.5, -0.4, 6, 115), squint: hold(0.55, 1250), brow: hold(0.8, 1250), open: hold(1, 1250), smile: hold(0, 1250),
  },
  stretch: { armL: hold(122, 620, 380), armR: hold(122, 620, 380), squash: hold(-0.5, 620, 380), lid: [[0, 200], [1, 160], [1, 560], [0, 120]], dip: hold(-1, 620, 380) },
  jump: {
    squash: [[0.9, 100], [-0.8, 130], [0, 130], [0.7, 90], [0, 170]], dip: [[0.8, 100], [0, 120]], hop: [[0, 100], [1, 190, 'out'], [0, 170, 'in']],
    armL: [[-8, 100], [124, 180, 'out'], [104, 170]], armR: [[-8, 100], [124, 180, 'out'], [104, 170]],
    joyL: [[0, 100], ...hold(1, 420, 40)], joyR: [[0, 100], ...hold(1, 420, 40)], open: [[0, 100], ...hold(1, 420, 40)], smile: [[1, 100], ...hold(0, 420, 40)],
  },
  giggle: { sway: beat(-0.4, 0.4, 4, 70), dip: beat(0.35, 0, 4, 70), joyL: hold(1, 560, 40), joyR: hold(1, 560, 40), open: hold(1, 560, 40), smile: hold(0, 560, 40), armL: hold(26, 520), armR: hold(26, 520) },
  // The big one, for a real win: two jumps with both arms up.
  cheer: {
    squash: [[0.9, 110], [-0.9, 130], [0, 130], [0.8, 90], [-0.9, 130], [0, 130], [0.7, 90], [0, 180]],
    hop: [[0, 110], [1, 190, 'out'], [0, 170, 'in'], [0, 70], [0.85, 180, 'out'], [0, 160, 'in']],
    armL: [[-10, 110], [126, 190, 'out'], ...beat(98, 126, 3, 130)], armR: [[-10, 110], [126, 190, 'out'], ...beat(98, 126, 3, 130)],
    joyL: [[0, 110], ...hold(1, 1100, 40)], joyR: [[0, 110], ...hold(1, 1100, 40)], open: [[0, 110], ...hold(1, 1100, 40)], smile: [[1, 110], ...hold(0, 1100, 40)],
    brow: hold(1, 1200),
  },
  // For the hard moments: slow, small, and never joyful.
  nod: { dip: [[0.9, 170], [0, 190], [0.7, 170], [0, 200]], lid: [[0.75, 170], [0.16, 200]], gazeY: [[0.5, 170], [0, 200]] },
  reassure: { smile: hold(1, 1300, 160), dip: [[0.8, 180], [0, 200], [0.6, 180], [0, 200]], squint: hold(0.35, 1200, 200), brow: hold(0.5, 1200, 200), armR: hold(20, 1100, 260), sway: hold(-0.25, 1100, 260) },
  think: { gazeX: [[-0.9, 160], [-0.9, 650], [0.9, 220], [0.9, 650]], gazeY: hold(-0.7, 1500, 160), brow: hold(0.9, 1500, 160), sway: [[-0.3, 240], [-0.3, 600], [0.3, 280], [0.3, 600]] },
  tapFoot: { legR: beat(0.45, 0, 4, 120), gazeX: hold(0.6, 850, 140), brow: hold(0.7, 850, 140) },
  // Follows an amount from the Add form up into the number, on the left.
  follow: { gazeX: [[-0.4, 200], [-0.7, 500], [-1, 200], [-1, 500]], gazeY: [[1, 200], [0.2, 260], [-1, 240], [-1, 500]], brow: hold(0.8, 900, 200), sway: [[0, 250], [-0.5, 400], [-0.5, 500]] },
};

/** What it does by itself while someone is looking, likelier acts listed more than once. */
export const IDLE = {
  safe: ['blink', 'blink', 'blinkTwice', 'lookLeft', 'lookRight', 'peek', 'peek', 'dance', 'wave', 'wink', 'stretch'],
  caution: ['blink', 'blink', 'blinkTwice', 'lookLeft', 'lookRight', 'think', 'tapFoot'],
  steady: ['blink', 'blink', 'blinkTwice', 'lookLeft', 'nod'],
};
/** On being tapped, in turn. */
export const TAPPED = { safe: ['jump', 'giggle', 'wave', 'dance', 'wink'], caution: ['reassure', 'think'], steady: ['reassure', 'nod'] };
/** On first appearing. */
export const HELLO = { safe: 'wave', caution: 'think', steady: 'nod' };

/** Acts that show joy. They never belong to the moods for a tight month. */
export const JOYFUL = ['wave', 'wink', 'dance', 'stretch', 'jump', 'giggle', 'cheer'];

/** Total length of an act, with the return to rest. */
export const lengthOf = (name) => Math.max(...Object.values(ACTS[name]).map((k) => k.reduce((n, [, ms]) => n + ms, 0))) + SETTLE;

/**
 * When to do the next thing, and whether it may be more than a blink. Lively at
 * first; after LIVELY it only breathes and blinks, so that it never nags someone
 * who has stopped to read.
 */
export const LIVELY = 30000;
export function nextIdle(mood, awakeFor, random = Math.random) {
  const lively = awakeFor < LIVELY;
  const list = lively ? IDLE[mood] || IDLE.safe : ['blink', 'blinkTwice'];
  return { act: list[Math.floor(random() * list.length)], after: lively ? 700 + random() * 1500 : 2600 + random() * 3000 };
}
