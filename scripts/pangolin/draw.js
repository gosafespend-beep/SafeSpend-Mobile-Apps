/*
 * The pangolin, drawn. Every piece that moves on its own is a layer: a string of
 * SVG on one shared 200 x 200 board, so the pieces line up when stacked.
 * `build.js` turns the layers into PNGs and writes src/components/pangolin/parts.js.
 */
const rad = (d) => (d * Math.PI) / 180;
const f = (n) => Math.round(n * 10) / 10;
const C = {
  scale: ['#0F8F78', '#14A88C', '#1BC0A0'], under: '#0A6555', edge: '#0B7462',
  skin: '#F6DFC3', skin2: '#E9C6A0', limb: '#DDB48C', claw: '#F8E8D3', ink: '#1B2430', blush: '#F2A488',
  gold: '#FFC53D', gold2: '#E79A12', paper: '#FFFFFF', line: '#B9C6D3', edgePaper: '#AEBCCB',
};
const scale = (x, y, a, l, w, i) => `<path transform="translate(${f(x)} ${f(y)}) rotate(${f(a)})" d="M${f(-l * 0.25)} ${f(-w / 2)}C${f(l * 0.45)} ${f(-w / 2)} ${f(l)} ${f(-w * 0.3)} ${f(l)} 0C${f(l)} ${f(w * 0.3)} ${f(l * 0.45)} ${f(w / 2)} ${f(-l * 0.25)} ${f(w / 2)}Z" fill="${C.scale[i % 3]}" stroke="${C.edge}" stroke-width="1.6"/>`;

/** Overlapping scales in rings round a centre, tips pointing clockwise. */
function rings(cx, cy, list, from, to) {
  const all = [];
  list.forEach(([r, l, w, step], i) => { for (let t = from + (i % 2 ? step / 2 : 0); t <= to; t += step) all.push([t, r, l, w, i]); });
  all.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  return all.map(([t, r, l, w, i]) => scale(cx + r * Math.cos(rad(t)), cy + r * Math.sin(rad(t)), t + 82, l, w, i + Math.abs(Math.round(t / 23)))).join('');
}
/** Scales laid three across along a curve, root to tip. */
function tail(p, w0, w1, n) {
  const at = (t) => { const u = 1 - t; return [0, 1].map((k) => u * u * u * p[0][k] + 3 * u * u * t * p[1][k] + 3 * u * t * t * p[2][k] + t * t * t * p[3][k]); };
  let out = '';
  for (let i = n; i >= 0; i--) {
    const t = i / n, [x, y] = at(t), [x2, y2] = at(Math.min(1, t + 0.02)), [x0, y0] = at(Math.max(0, t - 0.02));
    const a = Math.atan2(y2 - y0, x2 - x0) * 180 / Math.PI, w = w0 + (w1 - w0) * t, nx = -Math.sin(rad(a)) * w * 0.27, ny = Math.cos(rad(a)) * w * 0.27, l = w * 0.62 + 5;
    out += scale(x + nx, y + ny, a + 7, l, w * 0.6, i) + scale(x - nx, y - ny, a - 7, l, w * 0.6, i + 1) + scale(x - 5 * Math.cos(rad(a)), y - 5 * Math.sin(rad(a)), a, l, w * 0.56, i + 2);
  }
  return out;
}
const limb = (d, w = 13) => `<path d="${d}" fill="none" stroke="${C.limb}" stroke-width="${w}" stroke-linecap="round"/>`;
const coin = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${C.gold}" stroke="${C.gold2}" stroke-width="2.5"/><circle cx="${x}" cy="${y}" r="${f(r * 0.6)}" fill="none" stroke="${C.gold2}" stroke-width="2"/><path d="M${f(x - r * 0.5)} ${f(y - r * 0.6)}Q${x} ${f(y - r * 0.98)} ${f(x + r * 0.45)} ${f(y - r * 0.64)}" stroke="#FFF1C2" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
const stroke = (d, w = 3, c = C.ink) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const eye = (x, y, r) => `<ellipse cx="${x}" cy="${y}" rx="${f(r * 0.92)}" ry="${r}" fill="${C.ink}"/><circle cx="${f(x - r * 0.3)}" cy="${f(y - r * 0.38)}" r="${f(r * 0.36)}" fill="#fff"/>`;

/*
 * The face that looks at you. The head is a separate view, not a turned
 * profile: two eyes on the reader is what makes her company and not a picture.
 */
// Scales laid round the crown with their tips towards the face, outer over inner.
const crown = [[31, 13, 15, 20], [38, 13, 17, 20], [45, 13, 19, 20]].map(([r, l, w, step], i) => {
  let row = '';
  for (let t = 168 + (i % 2 ? step / 2 : 0); t <= 372; t += step) row += scale(81 + r * 0.92 * Math.cos(rad(t)), 61 + r * Math.sin(rad(t)), t + 180, l, w, i + Math.round(t / step));
  return row;
}).join('');
const you = {
  you: `<clipPath id="crown"><path d="M42 72C40 38 56 18 81 18C106 18 122 38 120 72C119 82 110 88 102 90H60C52 88 43 82 42 72Z"/></clipPath><g clip-path="url(#crown)"><rect x="36" y="14" width="90" height="80" fill="${C.under}"/>${crown}</g>`
    + `<path d="M42 72C40 38 56 18 81 18C106 18 122 38 120 72" fill="none" stroke="${C.edge}" stroke-width="1.8" stroke-linecap="round"/>`
    // Two lobes round the eyes, then a long muzzle: that is what makes it a pangolin.
    + `<path d="M81 48C75 36 53 38 51 58C49 74 62 80 67 90C70 100 75 106 81 106C87 106 92 100 95 90C100 80 113 74 111 58C109 38 87 36 81 48Z" fill="${C.skin}" stroke="${C.skin2}" stroke-width="1.6"/>`
    + `<path d="M73 74C72 82 72 90 76 96H86C90 90 90 82 89 74C86 70 76 70 73 74Z" fill="${C.skin2}" opacity=".45"/>`
    + `<ellipse cx="59" cy="74" rx="6" ry="4.2" fill="${C.blush}" opacity=".8"/><ellipse cx="103" cy="74" rx="6" ry="4.2" fill="${C.blush}" opacity=".8"/><ellipse cx="81" cy="87" rx="7" ry="5.4" fill="${C.ink}"/><ellipse cx="78.500" cy="85" rx="2" ry="1.300" fill="#fff" opacity=".7"/>`,
  eyes: eye(66, 62, 6.8) + eye(96, 62, 6.8),
  joys: stroke('M59 64Q66 54 73 64M89 64Q96 54 103 64', 3.4),
  brows: stroke('M58 53Q63 48 70 49M104 53Q99 48 92 49'),
  smiles: stroke('M72 94Q81 102 90 94', 2.8),
  flats: stroke('M75 98Q81 96.5 87 98', 2.8),
  opens: `<path d="M72 93Q81 96 90 93Q89 105 81 105Q73 105 72 93Z" fill="#B8453E" stroke="${C.ink}" stroke-width="2.4" stroke-linejoin="round"/>`,
};
// The same face, smaller, looking out of the curl.
const inCurl = (n) => `<g transform="translate(18 69) scale(.78)">${you[n]}</g>`;

const BALL_RINGS = [[27, 24, 25, 40], [43, 25, 27, 30], [57, 25, 27, 24]];
const WRAP = [[150, 158], [122, 186], [84, 186], [50, 160]];

const layers = {
  /* Sitting up */
  tail: tail([[128, 152], [150, 190], [188, 182], [184, 132]], 38, 9, 9),
  body: `<path d="M78 74C112 50 160 78 160 126C160 160 136 180 104 180C72 180 54 160 56 128C57 104 62 86 78 74Z" fill="${C.under}"/>`
    + rings(100, 126, [[30, 25, 26, 38], [44, 26, 27, 30], [57, 25, 27, 25]], -112, 72)
    + `<path d="M70 82C92 82 108 104 108 134C108 162 96 180 80 180C62 180 52 160 53 132C54 104 58 84 70 82Z" fill="${C.skin}"/>`
    + stroke('M62 146Q80 152 98 146M62 158Q80 164 96 158', 2.6, C.skin2),
  feet: `<ellipse cx="66" cy="180" rx="17" ry="8.5" fill="${C.limb}"/><ellipse cx="102" cy="181" rx="18" ry="8.5" fill="${C.limb}"/>` + stroke('M55 178v4M62 177v5M91 179v4M98 178v5', 2.4, C.claw),
  // Held out in front, or folded round whatever it is holding.
  armOut: limb('M72 112Q56 124 44 121'),
  armFree: limb('M84 134Q70 146 56 142'),
  armUnder: limb('M88 124Q80 148 60 149'),
  armOver: limb('M72 108Q60 104 52 111', 12),
  head: `<path d="M110 66C110 38 88 26 68 31C50 35 42 52 25 65C17 71 19 82 29 83C45 85 55 92 74 94C96 96 110 88 110 66Z" fill="${C.skin}"/>`
    + [[108, 84, 88], [115, 68, 74], [104, 74, 84], [110, 54, 58], [97, 58, 66], [101, 41, 42], [86, 46, 50], [89, 32, 20], [74, 37, 18]].map(([x, y, a], i) => scale(x, y, a, 21, 23, i)).join('')
    + `<path d="M91 78C98 72 102 80 97 86C93 89 88 86 91 78Z" fill="${C.skin2}"/><ellipse cx="23" cy="73" rx="5.4" ry="4.8" fill="${C.ink}"/><ellipse cx="73" cy="75" rx="7.5" ry="4.8" fill="${C.blush}" opacity=".8"/>`,
  eye: eye(60, 63, 6.4),
  joy: stroke('M53 65Q60 55 67 65', 3.4),
  brow: stroke('M50 53Q56 48 64 50'),
  smile: stroke('M38 79Q47 86 56 79', 2.8),
  flat: stroke('M39 80Q47 81.5 54 79', 2.8),
  open: `<path d="M37 77Q46 91 57 79Z" fill="#B8453E" stroke="${C.ink}" stroke-width="2.6" stroke-linejoin="round"/>`,
  ...you,
  coin: coin(30, 116, 16),
  coinHeld: coin(54, 128, 17),

  /* Curled up: closed for a roll, open with a face looking out for a tight month */
  ball: `<circle cx="104" cy="116" r="60" fill="${C.under}"/>` + rings(104, 116, [[9, 20, 22, 60], ...BALL_RINGS], -200, 160) + tail(WRAP, 36, 11, 9),
  shell: `<circle cx="104" cy="116" r="60" fill="${C.under}"/>` + rings(104, 116, BALL_RINGS, -200, 130) + `<path d="M46 138C40 112 56 92 80 92C104 92 118 108 116 128C114 150 96 162 76 160C58 158 49 150 46 138Z" fill="${C.under}"/>`,
  coinSafe: coin(97, 137, 15),
  youIn: inCurl('you'),
  eyesIn: inCurl('eyes'),
  flatsIn: inCurl('flats'),
  smilesIn: inCurl('smiles'),
  wrap: tail(WRAP, 36, 11, 9),

  /* Things it holds */
  wallet: `<path d="M30 112L36 95L70 101L66 116Z" fill="#7BD88F" stroke="#3C9A55" stroke-width="1.8" stroke-linejoin="round"/><path d="M24 114L26 100L60 98L62 114Z" fill="#A5E8B2" stroke="#3C9A55" stroke-width="1.8" stroke-linejoin="round"/><circle cx="43" cy="107" r="4.5" fill="none" stroke="#3C9A55" stroke-width="1.8"/><rect x="16" y="110" width="56" height="42" rx="8" fill="#A4693F" stroke="#754526" stroke-width="2"/><path d="M18 120H70" stroke="#754526" stroke-width="2"/><path d="M16 126H34A6 6 0 0 1 34 140H16Z" fill="#8A5530" stroke="#754526" stroke-width="2"/><circle cx="32" cy="133" r="3.4" fill="${C.gold}"/>`,
  coffee: `<path d="M22 108H56L52 152A4 4 0 0 1 48 156H30A4 4 0 0 1 26 152Z" fill="#fff" stroke="${C.edgePaper}" stroke-width="2" stroke-linejoin="round"/><path d="M23.500 120H54.500L52.500 140H25.500Z" fill="#8A5530"/><path d="M39 124C33 128 33 134 39 137C45 134 45 128 39 124ZM39 125C37 129 41 132 39 136" fill="#F6DFC3" stroke="#8A5530" stroke-width="1.4"/><rect x="19" y="101" width="40" height="8" rx="3.500" fill="#39414F"/><rect x="24" y="96" width="30" height="6" rx="3" fill="#4C5666"/>`,
  receipt: `<path d="M20 98H62V160L55 154L48 160L41 154L34 160L27 154L20 160Z" fill="#fff" stroke="${C.edgePaper}" stroke-width="2" stroke-linejoin="round"/>` + stroke('M28 107H54', 3.4, '#39414F') + stroke('M28 117H42M50 117H54M28 125H39M50 125H54M28 133H44M50 133H54', 2.6, C.line) + stroke('M28 144H40M47 144H54', 3.6, C.scale[1]),
  calendar: `<rect x="14" y="102" width="58" height="50" rx="7" fill="#fff" stroke="${C.edgePaper}" stroke-width="2"/><path d="M14 109A7 7 0 0 1 21 102H65A7 7 0 0 1 72 109V116H14Z" fill="${C.scale[1]}"/>` + stroke('M28 98V106M58 98V106', 4, '#39414F') + [0, 1, 2].map((r) => [0, 1, 2, 3].map((k) => (r === 1 && k === 2 ? '' : `<rect x="${20 + k * 12.5}" y="${121 + r * 9.5}" width="8" height="6" rx="2" fill="#D3DCE6"/>`)).join('')).join('') + `<circle cx="49" cy="133.500" r="7" fill="${C.gold}" stroke="${C.gold2}" stroke-width="2"/>`,
  card: `<g transform="rotate(-10 44 128)"><rect x="10" y="108" width="66" height="42" rx="7" fill="#5B6CF0" stroke="#3A48B8" stroke-width="2"/><path d="M11 118H75V126H11Z" fill="#2E3A9E"/><rect x="17" y="132" width="12" height="9" rx="2.500" fill="${C.gold}"/><circle cx="59" cy="139" r="5.500" fill="#FF8A65"/><circle cx="66" cy="139" r="5.500" fill="#FFD166" opacity=".85"/></g>`,
  payslip: `<rect x="18" y="98" width="50" height="58" rx="5" fill="#fff" stroke="${C.edgePaper}" stroke-width="2"/>` + stroke('M26 107H44', 3.6, '#39414F') + stroke('M26 116H60M26 124H52', 2.6, C.line) + `<rect x="24" y="132" width="38" height="17" rx="4" fill="#A5E8B2" stroke="#3C9A55" stroke-width="1.8"/><circle cx="43" cy="140.500" r="4.200" fill="none" stroke="#3C9A55" stroke-width="1.800"/>` + stroke('M29 140.500h2M55 140.500h2', 2.4, '#3C9A55'),
  globe: `<circle cx="42" cy="128" r="26" fill="#4DA3F5" stroke="#2A6FB8" stroke-width="2"/><path d="M24 112C32 106 42 108 42 114C42 120 34 118 32 125C30 131 22 130 18 127C17 121 20 115 24 112ZM48 122C55 117 64 119 67 124C68 133 64 141 58 146C52 146 53 138 49 135C44 131 44 125 48 122ZM30 139C36 137 40 142 37 148C35 150 31 149 28 147C26 144 27 140 30 139Z" fill="#6FD08C"/>` + stroke('M24 116Q28 107 38 105', 3, '#BFE0FF'),
  // Stands on the ground, under the coin it is about to drop in.
  jar: `<path d="M8 146C8 141 12 140 12 136H48C48 140 52 141 52 146V180A7 7 0 0 1 45 187H15A7 7 0 0 1 8 180Z" fill="#CFEFFF" fill-opacity=".55"/>` + [[18, 179], [30, 180], [42, 179], [23, 171], [36, 171], [30, 163]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="7.500" ry="6" fill="${C.gold}" stroke="${C.gold2}" stroke-width="1.8"/>`).join('') + `<path d="M8 146C8 141 12 140 12 136H48C48 140 52 141 52 146V180A7 7 0 0 1 45 187H15A7 7 0 0 1 8 180Z" fill="none" stroke="#86BCD6" stroke-width="2.4"/><rect x="9" y="131" width="42" height="7" rx="3.500" fill="#E4F6FF" stroke="#86BCD6" stroke-width="2.2"/>` + stroke('M15 150V168', 3, '#FFFFFF'),
  // Four chips she balances on her paw, bottom one first.
  ...Object.fromEntries([['chip1', '#5B8DEF', '#3566C4'], ['chip2', '#F2665E', '#BF3E37'], ['chip3', C.gold, C.gold2], ['chip4', '#A27BF0', '#7550C2']].map(([n, a, b], i) => { const y = 113 - i * 9, x = 34 + [0, 2, -1.5, 1][i]; return [n, `<path d="M${x - 14} ${y - 5}V${y}A14 4.6 0 0 0 ${x + 14} ${y}V${y - 5}Z" fill="${b}"/><ellipse cx="${x}" cy="${y - 5}" rx="14" ry="4.600" fill="${a}"/>`]; })),
};

/* How the pieces stack up in each picture; used for the web app's pictures. */
const face = ['you', 'eyes', 'smiles'];
const held = (thing) => ['tail', 'body', 'armUnder', thing, 'armOver', ...face, 'feet'];
const pictures = {
  safe: ['tail', 'body', 'armFree', 'armOut', 'you', 'eyes', 'opens', 'feet', 'coin'],
  caution: ['tail', 'body', 'armUnder', 'coinHeld', 'armOver', 'you', 'eyes', 'brows', 'flats', 'feet'],
  steady: ['shell', 'coinSafe', 'youIn', 'eyesIn', 'flatsIn', 'wrap'],
  ball: ['ball'],
  wallet: held('wallet'), coffee: held('coffee'), receipt: held('receipt'), calendar: held('calendar'), card: held('card'), payslip: held('payslip'), globe: held('globe'),
  jar: ['tail', 'body', 'armFree', 'armOut', ...face, 'feet', 'jar', 'coin'],
  categories: ['tail', 'body', 'armFree', 'chip1', 'chip2', 'chip3', 'chip4', 'armOut', ...face, 'feet'],
};

/*
 * The same pictures as SVG files that move by themselves inside a plain <img>.
 * A few loops of different lengths, so it never looks like a loop, and none at
 * all for people who ask for less motion.
 */
const HEAD = Object.keys(you);
const FACE = ['youIn', 'eyesIn', 'flatsIn'];
const CHIPS = ['chip1', 'chip2', 'chip3', 'chip4'];
const STILL = ['tail', 'feet', 'jar', 'coin', 'shell', 'coinSafe', 'wrap'];
const STYLE = `g{transform-box:view-box}
.tail{transform-origin:136px 164px;animation:tail 2.6s ease-in-out infinite}@keyframes tail{50%{transform:rotate(9deg)}}
.upper{transform-origin:96px 180px;animation:breathe 3s ease-in-out infinite}@keyframes breathe{50%{transform:translateY(-1.6px) rotate(-.8deg)}}
.headOf{transform-origin:81px 92px;animation:nod 5.2s ease-in-out infinite}@keyframes nod{0%,30%,100%{transform:none}42%,60%{transform:rotate(-5deg)}74%,88%{transform:rotate(4deg)}}
.eyes{transform-origin:81px 62px}.eyesIn{transform-origin:81px 117px}.eyes,.eyesIn{animation:blink 4.3s infinite}@keyframes blink{0%,92%,100%{transform:none}96%{transform:scaleY(.1)}}
.glance{animation:glance 7.3s ease-in-out infinite}@keyframes glance{0%,52%,72%,100%{transform:none}56%,68%{transform:translate(-2.4px,1.2px)}}
.thing{transform-origin:46px 128px;animation:tip 4.4s ease-in-out infinite}@keyframes tip{0%,55%,100%{transform:none}65%{transform:rotate(-4deg)}80%{transform:rotate(4deg)}}
.coin{transform-origin:30px 116px;animation:toss 4.8s infinite}@keyframes toss{0%,60%,86%,100%{transform:none;animation-timing-function:cubic-bezier(.2,.7,.4,1)}64%{transform:scaleX(.1)}68%{transform:translate(-13px,-66px)}73%{transform:translate(-17px,-90px) scaleX(.1);animation-timing-function:ease-in}78%{transform:translate(-13px,-66px)}82%{transform:translate(-5px,-26px) scaleX(.1)}}
.chip2{animation:slip 3s ease-in-out infinite}.chip3{animation:slip 3s ease-in-out infinite;--by:4px}.chip4{animation:slip 3s ease-in-out infinite;--by:6px}@keyframes slip{0%,100%{transform:translateX(calc(var(--by,2px)*-1))}50%{transform:translateX(var(--by,2px))}}
.faceOf{animation:look 5.6s ease-in-out infinite}@keyframes look{0%,25%,100%{transform:translate(3px,1px)}45%,80%{transform:translate(-4px,-2px)}}
.shell{transform-origin:104px 176px;animation:swell 3.4s ease-in-out infinite}@keyframes swell{50%{transform:scale(1.018)}}
@media(prefers-reduced-motion:reduce){g{animation:none!important}}`.replace(/\n/g, '');
function movingPictures() {
  const g = (name, inner) => `<g class="${name}">${inner}</g>`;
  const own = (n) => [HEAD, FACE, CHIPS, STILL].some((l) => l.includes(n)) || /^(body|arm)/.test(n);
  const piece = (n) => (/^eyes/.test(n) ? g('glance', g(n, layers[n])) : g(own(n) ? n : 'thing', layers[n]));
  const wrap = (list, inside, name) => { // puts neighbours that move together in one group
    const out = []; let run = '';
    list.forEach(([n, svg]) => { if (inside(n)) run += svg; else { if (run) out.push([name, g(name, run)]); run = ''; out.push([n, svg]); } });
    if (run) out.push([name, g(name, run)]);
    return out;
  };
  return Object.fromEntries(Object.entries(pictures).filter(([n]) => n !== 'ball').map(([name, list]) => {
    let all = list.map((n) => [n, piece(n)]);
    all = wrap(all, (n) => HEAD.includes(n), 'headOf');
    all = wrap(all, (n) => FACE.includes(n), 'faceOf');
    all = wrap(all, (n) => !STILL.includes(n) && n !== 'faceOf', 'upper');
    return [name, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 13 212 186"><style>${STYLE}</style>${all.map((x) => x[1]).join('')}</svg>\n`];
  }));
}
module.exports = { layers, movingPictures };
