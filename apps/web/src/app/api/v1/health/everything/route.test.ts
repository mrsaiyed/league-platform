// The route handler of the one outside check (step 2.209 part 2): its status, its no-store
// header, and that it asks the app's real start-up (webPorts).
import { beforeEach, describe, expect, it, vi } from 'vitest';

const webPorts = vi.fn();
vi.mock('../../../../../server/container.ts', () => ({ webPorts }));

const { GET } = await import('./route.ts');

const figures = (secondsSinceBeat: number) => ({
  lastBeatAt: new Date(Date.now() - secondsSinceBeat * 1000).toISOString(),
  secondsSinceBeat,
  waitingJobs: 2,
  oldestWaitingSeconds: 40,
  queueWaitingJobs: 0,
  queueOldestWaitingSeconds: null,
});

beforeEach(() => {
  webPorts.mockReset();
});

describe('GET /api/v1/health/everything', () => {
  it('answers 200, ok and no-store when the website, database and worker are well', async () => {
    const workerFigures = vi.fn(async () => figures(3));
    webPorts.mockResolvedValue({ databaseCheck: async () => true, workerFigures });
    const response = await GET();
    expect(webPorts).toHaveBeenCalledTimes(1);
    expect(workerFigures).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({
      status: 'ok',
      checks: { website: 'ok', database: 'ok', worker: 'ok', jobs: 'ok' },
    });
  });

  it('answers 503, still no-store, when the worker last beat 61 s ago', async () => {
    webPorts.mockResolvedValue({
      databaseCheck: async () => true,
      workerFigures: async () => figures(61),
    });
    const response = await GET();
    expect(response.status).toBe(503);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({
      status: 'down',
      checks: { website: 'ok', database: 'ok', worker: 'late', jobs: 'ok' },
    });
  });
});
