// The league's words are kept per request on the framework's own store (T-778): a server
// action's answers, outside any render, are in the league's words too.
import './request-storage-global.ts';
import { workUnitAsyncStorage } from 'next/dist/server/app-render/work-unit-async-storage.external.js';
import { describe, expect, it } from 'vitest';
import { keepLeagueWording, t, wordingOfThisRequest } from './messages.ts';

type Store = Parameters<typeof workUnitAsyncStorage.run>[0];
const aRequest = (): Store => ({ type: 'request' }) as unknown as Store;
const conference = { division: { one: 'conference', many: 'conferences' } };

describe('the league words of a request', () => {
  it('are the league’s inside the request that kept them, after an await too', async () => {
    const said = await workUnitAsyncStorage.run(aRequest(), async () => {
      await Promise.resolve();
      keepLeagueWording(conference);
      await new Promise((done) => setTimeout(done, 1));
      return t('adminDivisions.title');
    });
    expect(said).toBe('Conferences');
  });

  it('never reach another request, nor code outside one', async () => {
    const other = workUnitAsyncStorage.run(aRequest(), async () => {
      await new Promise((done) => setTimeout(done, 2));
      return wordingOfThisRequest();
    });
    await workUnitAsyncStorage.run(aRequest(), async () => keepLeagueWording(conference));
    expect(await other).toBeUndefined();
    keepLeagueWording(conference);
    expect(wordingOfThisRequest()).toBeUndefined();
  });
});
