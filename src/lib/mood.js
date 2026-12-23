/**
 * Is this month tight? Whoever works out Safe to Spend says so here, and the
 * celebration asks before throwing confetti: good news is still told, but
 * nobody jumps for joy over a number that worries the person reading it.
 */
let tight = false;
export const setMonthStatus = (status) => { tight = status === 'caution' || status === 'danger'; };
export const monthIsTight = () => tight;
