/*
 * node scripts/pangolin/build.js [folder for the web app's pictures]
 *
 * Draws each layer in Chrome, trims it, and writes assets/mascot/*.png and
 * src/components/pangolin/parts.js. With a folder, also writes each whole
 * picture there as an SVG that moves by itself (public/mascot in the web app).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');
const { layers, movingPictures } = require('./draw');

const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const root = path.resolve(__dirname, '..', '..');
const assets = path.join(root, 'assets', 'mascot');
const DENSITY = 3; // pixels to one unit of the board: sharp at 172 points tall on a 3x phone
const web = process.argv[2];

const page = `<body><script>
const layers=${JSON.stringify(layers)}, D=${DENSITY}, M=20;
const load=(svg)=>new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src='data:image/svg+xml,'+encodeURIComponent(svg)});
const svg=(inner,box,w,h)=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+box+'" width="'+w+'" height="'+h+'">'+inner+'</svg>';
const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
(async()=>{const out={};
for(const [name,inner] of Object.entries(layers)){
  const S=(200+2*M)*D,c=canvas(S,S),g=c.getContext('2d',{willReadFrequently:true});
  g.drawImage(await load(svg(inner,[-M,-M,200+2*M,200+2*M].join(' '),S,S)),0,0);
  const p=g.getImageData(0,0,S,S).data;let x0=S,y0=S,x1=0,y1=0;
  for(let y=0;y<S;y++)for(let x=0;x<S;x++)if(p[(y*S+x)*4+3]){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}
  const w=x1-x0+1,h=y1-y0+1,t=canvas(w,h);t.getContext('2d').drawImage(c,-x0,-y0);
  out[name]={box:[x0/D-M,y0/D-M,w/D,h/D].map(n=>Math.round(n*100)/100),png:t.toDataURL('image/png').split(',')[1]};
}
document.body.innerHTML='<pre id="out"></pre>';document.getElementById('out').textContent=JSON.stringify(out);})();
</script></body>`;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pangolin-'));
const file = path.join(tmp, 'page.html');
fs.writeFileSync(file, page);
const dom = execFileSync(CHROME, ['--headless=new', '--disable-gpu', `--user-data-dir=${path.join(tmp, 'profile')}`, '--virtual-time-budget=20000', '--dump-dom', pathToFileURL(file).href], { maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
const found = dom.match(/<pre id="out">(.*?)<\/pre>/s);
if (!found) throw new Error('Chrome drew nothing');
const parts = JSON.parse(found[1]);

fs.mkdirSync(assets, { recursive: true });
const names = Object.keys(parts);
const slug = (n) => n.replace(/[A-Z]/g, (l) => `-${l.toLowerCase()}`);
names.forEach((n) => fs.writeFileSync(path.join(assets, `${slug(n)}.png`), Buffer.from(parts[n].png, 'base64')));
fs.writeFileSync(path.join(root, 'src', 'components', 'pangolin', 'parts.js'), `/* Made by scripts/pangolin/build.js. Boxes are [x, y, width, height] on the 200 x 200 board it is drawn on. */
export const PARTS = {
${names.map((n) => `  ${n}: { box: [${parts[n].box.join(', ')}], source: require('../../../assets/mascot/${slug(n)}.png') },`).join('\n')}
};
`);
const whole = web ? movingPictures() : {};
if (web) {
  fs.mkdirSync(web, { recursive: true });
  Object.entries(whole).forEach(([n, svg]) => fs.writeFileSync(path.join(web, `${n}.svg`), svg));
}
fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
console.log(`${names.length} pieces, ${Object.keys(whole).length} whole pictures`);
