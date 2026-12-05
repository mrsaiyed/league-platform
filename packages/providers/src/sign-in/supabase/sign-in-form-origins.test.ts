import { describe, expect, it } from 'vitest';
import { signInFormOrigins } from './sign-in-form-origins.ts';

describe('signInFormOrigins', () => {
  it('names the project’s origin and Google’s sign-in, and nothing more', () => {
    expect(signInFormOrigins('https://abcdefgh.supabase.co/')).toEqual([
      'https://abcdefgh.supabase.co',
      'https://accounts.google.com',
    ]);
  });

  it('keeps only the origin of an address with a path', () => {
    expect(signInFormOrigins('http://127.0.0.1:54321/auth/v1')[0]).toBe('http://127.0.0.1:54321');
  });
});
