import { sharedLoad, forgetAll } from '../kept';

describe('sharedLoad', () => {
  beforeEach(forgetAll);
  const counter = () => { let n = 0; const f = () => { n += 1; return Promise.resolve(n); }; f.count = () => n; return f; };

  it('reads once for everyone asking at the same time', async () => {
    const load = counter();
    expect(await Promise.all([1, 2, 3].map(() => sharedLoad('a', 0, load)))).toEqual([1, 1, 1]);
  });
  it('reads again after a change, for another person, and once the answer is old', async () => {
    const load = counter(); let t = 0; const clock = () => t;
    await sharedLoad('a', 0, load, clock);
    await sharedLoad('a', 1, load, clock); expect(load.count()).toBe(2);
    await sharedLoad('b', 1, load, clock); expect(load.count()).toBe(3);
    t = 29999; await sharedLoad('b', 1, load, clock); expect(load.count()).toBe(3);
    t = 30000; await sharedLoad('b', 1, load, clock); expect(load.count()).toBe(4);
  });
  it('does not hold on to a failure', async () => {
    await expect(sharedLoad('a', 0, () => Promise.reject(new Error('x')))).rejects.toThrow('x');
    await expect(sharedLoad('a', 0, () => Promise.resolve('ok'))).resolves.toBe('ok');
  });
});
