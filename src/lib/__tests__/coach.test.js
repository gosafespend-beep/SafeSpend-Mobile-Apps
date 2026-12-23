import { richLines } from '../richText';
import { coachChat } from '../coachChat';
import { forgetAll } from '../kept';

const plain = (lines) => lines.map((l) => (l.mark ? `${l.mark} ` : '') + l.parts.map((p) => p.text).join(''));

describe('AI answers without the symbols', () => {
  test('bold, bullets, numbers and headings', () => {
    const lines = richLines('## Your month\n\n**Dining Out** is up.\n\n- Set a *weekly* limit\n* Cook `twice`\n1. Move $20');
    expect(plain(lines)).toEqual(['Your month', '', 'Dining Out is up.', '', '• Set a weekly limit', '• Cook twice', '1. Move $20']);
    expect(lines[2].parts).toEqual([{ text: 'Dining Out', bold: true }, { text: ' is up.', bold: false }]);
  });

  test('sums and plain text are left alone', () => {
    expect(plain(richLines('3 * 4 * 5 is 60, and -$20 is a loss.'))).toEqual(['3 * 4 * 5 is 60, and -$20 is a loss.']);
    expect(plain(richLines('5.50 a day'))).toEqual(['5.50 a day']);
    expect(richLines('')).toEqual([]);
    expect(richLines(null)).toEqual([]);
  });
});

describe('the conversation', () => {
  afterEach(() => coachChat.clear());

  test('an answer that comes later is kept', () => {
    const answer = coachChat.ask('Can I?');
    expect(coachChat.get().busy).toBe(true);
    answer({ text: 'Yes.' });
    expect(coachChat.get().messages.map((m) => m.text)).toEqual(['Can I?', 'Yes.']);
    expect(coachChat.get().busy).toBe(false);
  });

  test('trying again replaces the failed attempt', () => {
    coachChat.ask('Can I?')({ text: 'No connection', soft: true });
    const [asked] = coachChat.get().messages;
    coachChat.ask('Can I?', { replacing: asked.id })({ text: 'Yes.' });
    expect(coachChat.get().messages.map((m) => m.text)).toEqual(['Can I?', 'Yes.']);
  });

  test('signing out wipes it, including an answer still on its way', () => {
    const answer = coachChat.ask('How much do I owe?');
    forgetAll();
    answer({ text: '$5,000' });
    expect(coachChat.get().messages).toEqual([]);
  });
});
