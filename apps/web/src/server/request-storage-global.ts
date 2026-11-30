// The framework's per-request store needs Node's AsyncLocalStorage on `globalThis`. The
// server sets it before any page code runs; this does the same where the server is not
// running (a test, a script), so that reading the store there finds no request instead
// of failing (T-778). Imported before the framework's store, by messages.ts.
import { AsyncLocalStorage } from 'node:async_hooks';

const global = globalThis as { AsyncLocalStorage?: unknown };
global.AsyncLocalStorage ??= AsyncLocalStorage;
