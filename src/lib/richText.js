/**
 * AI answers come with light markdown. Turns it into lines a Text can show:
 * [{ kind: 'text' | 'bullet' | 'heading' | 'gap', mark, parts: [{ text, bold }] }]
 */
const partsOf = (line) => line
  .split(/(\*\*[^*]+\*\*|__[^_]+__)/)
  .filter(Boolean)
  .map((bit) => {
    const bold = /^(\*\*|__).+\1$/.test(bit);
    const text = (bold ? bit.slice(2, -2) : bit)
      .replace(/`([^`]+)`/g, '$1')
      .replace(/(^|[\s(])\*(\S(?:[^*]*\S)?)\*(?=[\s).,;:!?]|$)/g, '$1$2') // *slanted*
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
    return { text, bold };
  });

export function richLines(input) {
  const out = [];
  String(input || '').replace(/\r/g, '').trim().split('\n').forEach((raw) => {
    const line = raw.trim();
    if (!line || /^([-*_])\1{2,}$/.test(line)) { if (out.length && out[out.length - 1].kind !== 'gap') out.push({ kind: 'gap', parts: [] }); return; }
    const heading = line.match(/^#{1,6}\s+(.*)$/);
    if (heading) { out.push({ kind: 'heading', parts: partsOf(heading[1].replace(/\*\*/g, '')) }); return; }
    const bullet = line.match(/^(?:[-*•]|(\d{1,2})[.)])\s+(.*)$/);
    if (bullet) { out.push({ kind: 'bullet', mark: bullet[1] ? `${bullet[1]}.` : '•', parts: partsOf(bullet[2]) }); return; }
    out.push({ kind: 'text', parts: partsOf(line) });
  });
  while (out.length && out[out.length - 1].kind === 'gap') out.pop();
  return out;
}
