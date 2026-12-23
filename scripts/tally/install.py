import sys,json,os,shutil,glob
from PIL import Image
out,proj=sys.argv[1],sys.argv[2]; dst=proj+'/assets/mascot/tally'; os.makedirs(dst,exist_ok=True)
m=json.load(open(out+'/meta.json')); sc=json.load(open(out+'/scenes.json'))
todo=[]
fn=lambda n:n.replace('_','-').lower()
def cp(n):
    assert os.path.exists(f'{out}/{n}.png'),n; todo.append(n); return f"require('../../../assets/mascot/tally/{fn(n)}.png')"
L=["/* Made by the script that cuts the artwork. Boxes are [x, y, width, height] in the pixels of the drawing. */","","export const BOX = {"]
for n in('body','armL','armR','legL','legR','lidU','lidD','joyL','joyR'): L.append(f"  {n}: {json.dumps(m['safe_'+n])},")
for n in('white','rim','browL','browR','smile','open','flat'): L.append(f"  {n}: {json.dumps(m[n])},")
L.append(f"  iris: {json.dumps(m['iris_teal'])},"); L+=["};","","export const PARTS = {"]
for n in('white','rim','browL','browR','smile','open','flat'): L.append(f"  {n}: {cp(n)},")
for mood in('safe','caution','steady'):
    L.append(f"  {mood}: {{")
    L.append(f"    iris: {cp('iris_teal' if mood=='safe' else 'iris_amber')},")
    for n in('body','armL','armR','legL','legR','lidU','lidD')+(('joyL','joyR') if mood=='safe' else ()):
        assert m[f'{mood}_{n}']==m['safe_'+n]; L.append(f"    {n}: {cp(mood+'_'+n)},")
    L.append("  },")
L+=["};","","export const SCENES = {"]
key={'categories':'categories'}
for n in('wallet','coffee','receipt','calendar','jar','card','categories','globe','payslip'):
    sz=list(Image.open(f'{out}/juggler.png' if n=='categories' else f'{proj}/assets/mascot/scene-{n}.png').size); d=sc.get(n)
    src=cp('juggler') if n=='categories' else f"require('../../../assets/mascot/scene-{n}.png')"
    L.append(f"  {n}: {{"); L.append(f"    source: {src},"); L.append(f"    size: {json.dumps(sz)},")
    if d: L.append(f"    blink: {json.dumps(d['blink'])},"); L.append(f"    blinkSource: {cp('blink_'+n)},")
    if d and 'balls' in d:
        L.append("    balls: ["); [L.append(f"      {{ name: '{b}', box: {json.dumps(d['balls'][b])}, source: {cp('ball_'+b)} }},") for b in('blue','red','yellow','purple')]; L.append("    ],")
    L.append("  },")
L+=["};",""]
for n in todo: shutil.copy(f'{out}/{n}.png',f'{dst}/{fn(n)}.png')
open(proj+'/src/components/tally/parts.js','w',newline='\n').write('\n'.join(L)); print(len(glob.glob(dst+'/*.png')),sum(os.path.getsize(f) for f in glob.glob(dst+'/*.png')))
