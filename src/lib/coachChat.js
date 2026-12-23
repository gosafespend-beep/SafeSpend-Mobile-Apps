/**
 * The conversation with the coach, held while the app is open so that leaving
 * the screen loses neither the chat nor an answer on its way. In memory only:
 * it is about someone's money, and it goes when they sign out.
 */
const EMPTY = { messages: [], busy: false };
let chat = EMPTY;
let round = 0; // a new one starts whenever the chat is cleared
const listeners = new Set();
const put = (next) => { chat = next; listeners.forEach((l) => l()); };

export const coachChat = {
  get: () => chat,
  subscribe: (l) => { listeners.add(l); return () => listeners.delete(l); },
  /** Adds the question and returns how to answer it. Late answers to a cleared chat are dropped. */
  ask(question, { replacing = null } = {}) {
    const mine = round;
    const kept = chat.messages.filter((x) => !x.soft && x.id !== replacing);
    const id = `${mine}-${Date.now()}`;
    put({ messages: [...kept, { id: `u${id}`, role: 'user', text: question }], busy: true });
    return (reply) => {
      if (mine === round) put({ messages: [...chat.messages, { id: `c${id}`, role: 'coach', ...reply }], busy: false });
    };
  },
  clear() { round += 1; if (chat !== EMPTY) put(EMPTY); },
};
