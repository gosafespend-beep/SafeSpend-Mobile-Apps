import { isNetworkError } from './query';

export const MIN_PASSWORD = 8;

// The server turns away anything short of this, so the app says it up front.
export const PASSWORD_RULE = 'A capital, a number and a symbol';
const WANTS = [[/[a-z]/, 'a small letter'], [/[A-Z]/, 'a capital letter'], [/\d/, 'a number'], [/[!@#$%^&*()_+\-=[\]{};'\\:"|<>?,./`~]/, 'a symbol, such as !']];

/** What a new password still lacks, as a sentence; null when it will be accepted. */
export function passwordNeeds(pw) {
  const p = pw || '';
  if (p.length < MIN_PASSWORD) return `${MIN_PASSWORD - p.length} more character${MIN_PASSWORD - p.length === 1 ? '' : 's'} needed`;
  const missing = WANTS.filter(([r]) => !r.test(p)).map(([, w]) => w);
  return missing.length ? `Add ${missing.length > 1 ? `${missing.slice(0, -1).join(', ')} and ${missing[missing.length - 1]}` : missing[0]}` : null;
}

/** Said in words as well as in colour. */
export function passwordStrength(pw) {
  if (!pw) return null;
  const needs = passwordNeeds(pw);
  if (needs) return { score: 1, label: needs, tone: 'fgMuted' };
  const score = 2 + (pw.length >= 12 ? 1 : 0) + (pw.length >= 16 ? 1 : 0);
  return { score, label: score >= 3 ? 'Strong password' : 'Good password', tone: 'income' };
}

// The server's own wording is for developers. Anything unknown gets a plain
// sentence rather than being shown as it came.
export function authErrorText(error) {
  const m = String(error?.message || error || '').toLowerCase();
  if (isNetworkError(error) || m.includes('network') || m.includes('fetch')) return 'No connection. Check it and try again.';
  if (m.includes('invalid login credentials')) return 'That email and password don’t match an account.';
  if (m.includes('email not confirmed')) return 'Confirm your email first. The link is in your inbox.';
  if (m.includes('already registered') || m.includes('already been registered')) return 'There is already an account with this email. Sign in instead.';
  if (m.includes('should be different') || m.includes('same password')) return 'That is your current password. Choose a new one.';
  if (m.includes('current password') || m.includes('incorrect')) return 'Your current password is not right.';
  if (m.includes('password should') || m.includes('weak')) return `Use at least ${MIN_PASSWORD} characters, with a small letter, a capital, a number and a symbol.`;
  if (m.includes('validate email') || m.includes('invalid format') || m.includes('is invalid')) return 'That email address doesn’t look right.';
  if (m.includes('rate limit') || m.includes('too many') || m.includes('security purposes')) return 'Too many tries. Wait a minute, then try again.';
  return 'That didn’t work. Please try again.';
}
