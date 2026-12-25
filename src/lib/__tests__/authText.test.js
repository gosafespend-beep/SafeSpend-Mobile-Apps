import { passwordNeeds, passwordStrength, authErrorText } from '../authText';

it('asks for exactly what the server will ask for', () => {
  expect(passwordNeeds('abc')).toBe('5 more characters needed');
  expect(passwordNeeds('abcdefgh')).toBe('Add a capital letter, a number and a symbol, such as !');
  expect(passwordNeeds('Abcdefg1')).toBe('Add a symbol, such as !');
  expect(passwordNeeds('Abcdef1€')).toBe('Add a symbol, such as !'); // the server does not count this one
  "!@#$%^&*()_+-=[]{};'\\:\"|<>?,./`~".split('').forEach((s) => expect(passwordNeeds(`Abcdef1${s}`)).toBeNull());
});
it('never calls a password good that would be refused', () => {
  expect(passwordStrength('alllowercaseandlong')).toMatchObject({ score: 1, tone: 'fgMuted' });
  expect(passwordStrength('Abcdef1!')).toMatchObject({ score: 2, label: 'Good password' });
  expect(passwordStrength('Abcdefghijk1!')).toMatchObject({ label: 'Strong password' });
});
it('explains the server’s refusals', () => {
  expect(authErrorText({ message: 'Password should contain at least one character of each: abc, ABC, 012' })).toMatch(/capital, a number and a symbol/);
  expect(authErrorText({ message: 'Email not confirmed' })).toMatch(/Confirm your email first/);
});
