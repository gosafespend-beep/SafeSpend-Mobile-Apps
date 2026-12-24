// Alert is all the code under test needs from React Native.
jest.mock('react-native', () => ({ Alert: { alert: jest.fn() } }), { virtual: true });
import { Alert } from 'react-native';
import { confirmDelete } from '../confirm';
import { goneIds, hide, unhide, without } from '../gone';

const press = async () => { const [, , buttons] = Alert.alert.mock.calls[0]; await buttons[1].onPress(); };

describe('deleting', () => {
  beforeEach(() => { jest.useFakeTimers(); Alert.alert = jest.fn(); });
  afterEach(() => { jest.useRealTimers(); });

  it('leaves the list before the server has answered', async () => {
    let finish; const run = () => new Promise((r) => { finish = r; });
    confirmDelete({ id: 'd1', title: 'Delete?', run });
    expect(goneIds().has('d1')).toBe(false); // asked, not confirmed
    const done = press();
    expect(goneIds().has('d1')).toBe(true);
    finish(); await done;
    expect(goneIds().has('d1')).toBe(true);
  });

  it('comes back, with a message, when the delete fails', async () => {
    confirmDelete({ id: 'd2', title: 'Delete?', run: async () => { throw new Error('no'); } });
    await press();
    expect(goneIds().has('d2')).toBe(false);
    expect(Alert.alert).toHaveBeenLastCalledWith('Not deleted', expect.any(String));
  });

  it('stays when its page closed first and the delete then failed quickly', async () => {
    const done = jest.fn();
    confirmDelete({ id: 'd3', title: 'Delete?', done, run: async () => { throw new Error('no'); } });
    await press(); jest.runAllTimers();
    expect(done).toHaveBeenCalled();
    expect(goneIds().has('d3')).toBe(false);
  });

  it('gives back the same rows when nothing is hidden from them', () => {
    const rows = [{ id: 'a' }, { id: 'b' }];
    expect(without(rows, new Set(['z']))).toBe(rows);
    hide('a'); expect(without(rows, goneIds())).toEqual([{ id: 'b' }]); unhide('a');
    expect(without(null, new Set(['a']))).toBe(null);
  });
});
