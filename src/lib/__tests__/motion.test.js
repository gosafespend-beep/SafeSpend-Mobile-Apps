import fs from 'fs';
import path from 'path';
import { setMonthStatus, monthIsTight } from '../mood';
import { ACTS, HELLO, IDLE, JOINTS, JOYFUL, LIVELY, REST, TAPPED, lengthOf, nextIdle, restOf, talkOf } from '../../components/pangolin/acts';
import { mergeRows } from '../flow';
import { shouldFly, inView, fly, onFlight, setFlightTarget, untilLanding } from '../flight';

const keys = (rows) => rows.map((r) => r.key + (r.leaving ? '-' : r.fresh ? '+' : ''));
const rows = (s) => s.split('').map((key) => ({ key }));

describe('mergeRows', () => {
  it('marks new rows and leaves the rest alone', () => {
    expect(keys(mergeRows(rows('ab'), rows('xab')))).toEqual(['x+', 'a', 'b']);
  });
  it('keeps a removed row in its place until it has folded', () => {
    expect(keys(mergeRows(rows('abc'), rows('ac')))).toEqual(['a', 'b-', 'c']);
    expect(keys(mergeRows(rows('abc'), rows('c')))).toEqual(['a-', 'b-', 'c']);
    expect(keys(mergeRows(rows('ab'), []))).toEqual(['a-', 'b-']);
  });
  it('gives the same answer when run twice, as React may do', () => {
    const once = mergeRows(rows('abc'), rows('axc'));
    expect(keys(mergeRows(once, rows('axc')))).toEqual(keys(once));
  });
  it('brings back a row whose delete was undone', () => {
    const gone = mergeRows(rows('abc'), rows('ac'));
    expect(keys(mergeRows(gone, rows('abc')))).toEqual(['a', 'b+', 'c']);
  });
  it('follows the new order', () => {
    expect(keys(mergeRows(rows('abc'), rows('cba')))).toEqual(['c', 'b', 'a']);
  });
});

describe('flight', () => {
  const entry = { accountId: 'a', date: '2026-12-20', today: '2026-12-23', another: false };
  it('flies only when the entry changes the number on screen', () => {
    expect(shouldFly(entry)).toBe(true);
    expect(shouldFly({ ...entry, date: '2026-12-24' })).toBe(false);
    expect(shouldFly({ ...entry, accountId: null })).toBe(false);
    expect(shouldFly({ ...entry, another: true })).toBe(false);
  });
  it('needs the number to be in view', () => {
    expect(inView({ y: 160, height: 48 }, 800)).toBe(true);
    expect(inView({ y: -40, height: 48 }, 800)).toBe(false);
    expect(inView({ y: 720, height: 48 }, 800)).toBe(false);
    expect(inView({ y: 160, height: 0 }, 800)).toBe(false);
  });
  it('holds the number only when a chip is really on its way', () => {
    const seen = [];
    const off = onFlight((e) => seen.push(e));
    setFlightTarget({ measureInWindow: (cb) => cb(20, -200, 100, 40) });
    fly({ text: '-$5' }, 800);
    expect(seen).toHaveLength(0);
    expect(untilLanding()).toBe(0);
    setFlightTarget({ measureInWindow: (cb) => cb(20, 160, 100, 40) });
    fly({ text: '-$5' }, 800);
    expect(seen[0].to).toEqual({ x: 70, y: 180 });
    expect(untilLanding()).toBeGreaterThan(0);
    off(); setFlightTarget(null);
  });
});

describe('celebrating', () => {
  const src = (f) => fs.readFileSync(path.resolve(__dirname, '..', '..', f), 'utf8');
  it('knows a tight month', () => {
    ['caution', 'danger'].forEach((s) => { setMonthStatus(s); expect(monthIsTight()).toBe(true); });
    ['safe', 'new', undefined].forEach((s) => { setMonthStatus(s); expect(monthIsTight()).toBe(false); });
  });
  it('asks before the confetti, not after', () => {
    const code = src('contexts/CelebrationContext.js');
    expect(code.indexOf('monthIsTight()')).toBeGreaterThan(0);
    expect(code.indexOf('monthIsTight()')).toBeLessThan(code.indexOf('setTrigger((n)'));
  });
  it('hears the status from every place that works it out first', () => {
    expect(src('hooks/useDashboardData.js')).toContain('setMonthStatus(available.status)');
    expect(src('navigation/RootNavigator.js')).toContain('setMonthStatus(monthStatus)');
  });
});

describe('the pangolin', () => {
  const moods = Object.keys(REST);
  it('only does things it knows, with joints it has', () => {
    moods.forEach((m) => [...IDLE[m], ...TAPPED[m], HELLO[m]].forEach((a) => expect(ACTS[a]).toBeTruthy()));
    Object.values(ACTS).forEach((act) => Object.entries(act).forEach(([joint, keys]) => {
      expect(JOINTS).toContain(joint);
      keys.forEach(([to, ms]) => { expect(Number.isFinite(to)).toBe(true); expect(ms).toBeGreaterThan(0); });
    }));
  });
  it('is never joyful in a tight month', () => {
    ['caution', 'steady'].forEach((m) => [...IDLE[m], ...TAPPED[m], HELLO[m], talkOf(m), 'notice'].forEach((a) => {
      expect(JOYFUL).not.toContain(a);
      ['joy', 'open', 'hop', 'toss', 'ball'].forEach((joint) => expect(ACTS[a][joint]).toBeUndefined());
    }));
  });
  it('faces the reader at rest, and only ever turns aside for a moment', () => {
    moods.filter((m) => m !== 'steady').forEach((m) => expect(restOf(m, 'you')).toBe(1));
    Object.values(ACTS).forEach((act) => expect((act.you || []).reduce((n, [, ms]) => n + ms, 0)).toBeLessThan(1300));
    Object.values(IDLE).forEach((list) => expect(list.filter((a) => ACTS[a].you).length / list.length).toBeLessThan(0.3));
  });
  it('keeps every act short', () => {
    Object.keys(ACTS).forEach((a) => expect(lengthOf(a)).toBeLessThan(2600));
  });
  it('calms down to breathing and blinking for someone who is reading', () => {
    for (let r = 0; r < 1; r += 0.05) expect(['blink', 'blinkTwice']).toContain(nextIdle('safe', LIVELY + 1, () => r).act);
    expect(nextIdle('safe', 0, () => 0.99).act).not.toMatch(/blink/);
  });
});
