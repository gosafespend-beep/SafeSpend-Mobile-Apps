import { plainError, mustSucceed } from '../query';

describe('what a person reads when something fails', () => {
  const other = 'Something went wrong on our side. Please try again.';

  test('our own sentences are shown', () => {
    expect(plainError(new Error('Choose an account first.'))).toBe('Choose an account first.');
  });

  test('a lost connection says so', () => {
    expect(plainError(new TypeError('Network request failed'))).toMatch(/No connection/);
  });

  test('the server’s wording never is', async () => {
    const rls = { message: 'new row violates row-level security policy for table "expenses"', code: '42501', details: null };
    expect(plainError(rls)).toBe(other);
    expect(plainError(Object.assign(new Error(rls.message), rls))).toBe(other);
    const sent = await mustSucceed(Promise.resolve({ error: { message: 'Internal Server Error' } })).catch((e) => e);
    expect(plainError(sent)).toBe(other);
    const fn = new Error('Edge Function returned a non-2xx status code'); fn.name = 'FunctionsHttpError';
    expect(plainError(fn)).toBe(other);
    expect(plainError(null)).toBe(other);
    expect(plainError(new RangeError('Invalid time value'))).toBe(other);
  });
});
