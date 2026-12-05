# 108 — Refused pages drawn by the server

Date: 2026-12-05. Step 2.217; changes [record 020](020-the-web-app-shell.md) ("A refused page is filled in by the browser"); decides T-980. Decided by a builder (technical), for the lead to read at landing.

## Measured first

- **Today, with scripts off, at 390 wide** (Playwright, `javaScriptEnabled: false`, on the built app and the stand-in): a scheduler at `/north-valley/admin/people` (403), `/nobody-has-this`, `/quiet-pines` (a draft, hidden from a visitor), a missing game `/north-valley/games/<no such id>` and `/north-valley/no-such-page` (404) each answer with the right status and a body of one hidden `div` (`<div hidden=""><!--$--><!--/$--></div>`): no word, no way on.
- **Why.** When `notFound()` or `forbidden()` reaches the top of the server render, Next.js 16.4.6 catches it in `renderToStream` (`app-render.js`, "errorRecovery"), sets the status and sends `getErrorRSCPayload`'s fixed error shell (`<html id="__next_error__">` with an empty body) with the page's data, which only the script draws. **Next.js 16.5.0** (2026-12-02, too new under record 079's two weeks anyway) has the same error shell: no newer release is the cheaper way.
- **A Suspense boundary alone** around the page draws its fallback on the server (React gives a boundary whose content failed its fallback), but the answer is then 200: Next.js sets the status only in that catch. Tried and measured: 200 with the screen drawn.
- **The proxy's status is kept.** Next.js copies the status of the proxy's answer onto the response before the page draws (`resolve-routes.js`: `res.statusCode = middlewareRes.status`), and a page that draws whole does not change it.

## What

- **The proxy works out the gate's answer** (`server/refusal-status.ts`) for a whole league page asked by GET or HEAD (never the app's own data requests, `RSC`, never a form sent): the kind of page from the address as the pages ask for it (`wantOfPath`: a public page, the admin's home, an admin area, the bin with no area, the tracker; ours, the invitation page and logos are left to the page), then `resolveLeagueRequest` and `leaguePageOutcome`, exactly the page's gate. "Not found" and "deleted" answer 404; "you do not have access" answers 403 for someone signed in (a visitor is sent to sign in by the page). Anything else, and a gate that cannot be asked, sets nothing.
- **The layouts draw the screen as a Suspense fallback.** The league layout, when the gate refuses with 404, wraps the page in a boundary whose fallback is the "not found" screen `[league]/not-found.tsx` draws (`PlatformNotFound`, or `LeagueDeleted` for a deleted league's own people); the admin layout, on 403, wraps the page in one whose fallback is `forbidden.tsx`'s screen, with its own frame. Both read the refusal from the request already worked out once (`leagueViewAndRefusal`, in one wait, as `leagueView`), not from a header, so nothing the browser sends can ask for it, and the proxy's status and the layout's screen come from the same function (`refusalOfResolved`). The page still refuses: with scripts on, Next.js's own boundary draws the same screen.
- **It tells nothing more than before.** A hidden league is "not found" in the proxy exactly as no league (`resolveLeagueRequest` reads the access of no league for a missing one), and its fallback is the same screen. `scripts/check-web-shell.mjs` passed unchanged (353 checks), its hidden-against-missing comparisons (`sameAsNoLeague`, `everyWaySameAsNoLeague`) among them. A first version that added a waiting component to the league layout made those comparisons fail for signed-in people (the page data's numbered rows came in another order); the layouts now wait no more than before on any page that is shown.
- **Session identifications for one request**, counted on the stand-in's `identify`: a signed-in person at a page the gate refuses, **2 before** (the page, and Next.js's error render again) **and 2 after** (the proxy, and the page); at a page that is shown, **1 before and 2 after** (since the review: an admin or tracker page 2 after, a public page of a shown league **1 after**, because the proxy first asks the gate as for a visitor and identifies the session only when a visitor would be refused: a league open to a visitor is open to anyone signed in, and a hidden league and no league take the same second way); at a page's own "not found", **2 before and 3 after**. A visitor, none. The proxy's answer is not passed on to the page: a header carrying who is signed in would be one more thing a page must not believe from the browser.

## Not done

- **A page's own "not found"** (a missing game, a hidden season, another league's game, `/admin/<no area>`) is still an empty shell with scripts off: it is not known before the page reads its data, and only the proxy can set a status that Next.js keeps. Ways out, each for a later step: the proxy reading each page's own data (a second read), or Next.js drawing refused pages on the server again.
- A visitor refused at the tracker or the admin is sent to sign in by the page, as before; a signed-in person refused at the tracker (403) is not yet drawn (the league layout does not import the refusal screen, to keep the admin's stylesheet off public pages).

## Considered

- **Taking Next.js 16.5.0.** Same error shell, and three days old.
- **Rendering the refusal as an ordinary page with the status 200.** Record 020 refused it: tools, tests and search engines would read it as a page that exists.
- **Passing the proxy's answer to the page in a header**, to save the second identification. One more header a page would have to trust; left until sign-in on the real service shows the cost.

## Revisit if

- Next.js draws `notFound()`/`forbidden()` on the server again: remove the proxy's part and the fallbacks.
- A page's area changes (`wantOfPath` must ask as the page asks, from a hand-written table of the admin's routes; an address that is no page asks for a public page, as `[...missing]` does): `refusal-status.test.ts` fails for a page folder it does not know, and `npm run test:web` fails with a status that differs.
