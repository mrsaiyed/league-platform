// createSupabaseUserRemover (T-695): Supabase's answer, read as removed, already gone or not.
import { describe, expect, it } from 'vitest';
import type { FetchLike } from './gotrue-client.ts';
import { createSupabaseUserRemover } from './supabase-user-remover.ts';

const remover = (status: number, body?: string) => {
  const seen: string[] = [];
  const fetch: FetchLike = async (url, init) => {
    seen.push(`${init?.method ?? 'GET'} ${url}`);
    return new Response(body ?? (status === 200 ? '{}' : '{"msg":"no"}'), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  };
  const remove = createSupabaseUserRemover({
    projectUrl: 'https://fake-project.supabase.test/',
    secretKey: 'sb_secret_fake_for_tests_only',
    fetch,
  });
  return { remove, seen };
};

describe('removing a sign-in user at Supabase (T-695)', () => {
  it.each([
    [200, '{}', 'removed'],
    [404, '{"code":"user_not_found","msg":"User not found"}', 'already-gone'],
    [404, '{"msg":"no"}', 'not-removed'],
    [404, '<html>Not Found</html>', 'not-removed'],
    [403, '{"msg":"no"}', 'not-removed'],
  ] as const)('answered %i %s: %s', async (status, body, answer) => {
    const { remove, seen } = remover(status, body);
    expect(await remove('user-1')).toBe(answer);
    expect(seen).toEqual(['DELETE https://fake-project.supabase.test/auth/v1/admin/users/user-1']);
  });

  it('a server error rejects, for the worker to try again', async () => {
    const { remove } = remover(500);
    await expect(remove('user-1')).rejects.toThrow();
  });
});
