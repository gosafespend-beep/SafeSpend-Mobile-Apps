/**
 * The name to call someone by, or '' when we don't have one. An account can
 * carry its email address in the name field, and nobody is called that.
 */
export function realName({ saved, meta = {}, email = '' } = {}) {
  const local = String(email).split('@')[0];
  return [saved, [meta.first_name, meta.last_name].filter(Boolean).join(' '), meta.full_name, meta.name]
    .map((x) => String(x || '').trim())
    // The web app fills in the first half of the address when it has nothing better.
    .find((x) => x && !x.includes('@') && x !== local) || '';
}

/** For a greeting. Two letters alone are initials or half a name: "AG Samuel", "Li Wei". */
export function callName(real) {
  const [first = '', ...rest] = String(real || '').split(/\s+/);
  return rest.length && Array.from(first.replace(/\./g, '')).length <= 2 ? real : first;
}

/** What to show where something must be shown, such as the top of Settings. */
export function shownName(real, email = '') {
  return real || String(email).split('@')[0] || 'Your account';
}

export function initialsFrom(name) {
  const parts = String(name || '').trim().split(/[\s@._-]+/).filter(Boolean);
  const first = (w) => (w ? Array.from(w)[0] : '');
  return `${first(parts[0])}${parts.length > 1 ? first(parts[parts.length - 1]) : ''}`.toUpperCase() || '?';
}
