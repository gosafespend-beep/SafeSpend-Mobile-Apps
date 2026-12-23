import { isNetworkError } from './query';

export const MIN_PASSWORD = 8;

/** Length matters most, then variety. Said in words as well as in colour. */
export function passwordStrength(pw) {
  if (!pw) return null;
  if (pw.length < MIN_PASSWORD) return { score: 1, label: `${MIN_PASSWORD - pw.length} more character${MIN_PASSWORD - pw.length === 1 ? '' : 's'} needed`, tone: 'fgMuted' };
  const variety = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  const score = Math.min(4, 1 + (pw.length >= 12 ? 1 : 0) + (pw.length >= 16 ? 1 : 0) + (variety >= 3 ? 1 : 0));
  return score >= 3 ? { score, label: 'Strong password', tone: 'income' } : score === 2 ? { score, label: 'Good password', tone: 'income' } : { score, label: 'Easy to guess. A longer one is safer.', tone: 'warning' };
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
  if (m.includes('password should be') || m.includes('weak')) return 'Choose a longer password, with more than letters in it.';
  if (m.includes('validate email') || m.includes('invalid format') || m.includes('is invalid')) return 'That email address doesn’t look right.';
  if (m.includes('rate limit') || m.includes('too many') || m.includes('security purposes')) return 'Too many tries. Wait a minute, then try again.';
  return 'That didn’t work. Please try again.';
}
