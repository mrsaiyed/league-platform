// The request header the proxy (src/proxy.ts) writes the address into, as it arrived.
// Only the proxy sets it, overwriting whatever the browser sent.
export const pathHeader = 'x-srleagues-path';

// The refusal status (403 or 404) the proxy set on its answer for this whole page (step
// 2.217, record 108), or absent. Only the proxy sets it, deleting whatever the browser sent;
// a layout draws the refusal screen itself only when this and its own gate agree.
export const refusalHeader = 'x-srleagues-refused';
