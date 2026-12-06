/* Allfold — the OAuth redirect hop.

   Google will only send a *web* OAuth client back to an https address, and the
   phone needs its own scheme to come back to the app. This is the step in
   between: the browser lands here with Google's answer and the page hands it to
   `allfold://oauth`, which Android resolves to the app.

   It decides nothing. The code exchange happens in the app with the PKCE
   verifier that never leaves the device, so there is no client secret here and
   nothing on this page worth stealing. Only the four parameters OAuth defines
   are carried, by name — a hop that passed the whole query through would let
   anything on the way add a parameter the app then trusts. The app's half of
   this rule is `parseRedirect` in `src/logic/googleAuth.ts`. */

const APP_REDIRECT = 'allfold://oauth';
const KEEP = ['code', 'state', 'error', 'error_description'];

/** `allfold://oauth?...`, carrying the OAuth parameters and nothing else. */
export function oauthTarget(search) {
  const from = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const keep = new URLSearchParams();
  for (const key of KEEP) {
    const value = from.get(key);
    if (value) keep.set(key, value);
  }
  const query = keep.toString();
  return query ? `${APP_REDIRECT}?${query}` : APP_REDIRECT;
}

/** The page. The link is the reliable way to open a custom scheme — browsers
    refuse a script-initiated jump without a gesture — so the script tries once
    and the button is there when it is refused. */
export function oauthPage(target) {
  const href = target.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  const jump = JSON.stringify(target).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Back to Allfold</title>
<style>
  html,body{margin:0;height:100%}
  body{display:grid;place-items:center;background:#0b0e14;color:#e6e9ef;
       font:16px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,sans-serif}
  main{max-width:20rem;padding:2rem;text-align:center}
  h1{margin:0;font-size:1.2rem}
  p{margin:.6rem 0 0;color:#98a2b3;font-size:.95rem}
  a{display:inline-block;margin-top:1.4rem;padding:.85rem 1.5rem;border-radius:999px;
    background:#2f6bff;color:#fff;text-decoration:none;font-weight:600}
</style>
<main>
  <h1>Back to Allfold</h1>
  <p>Tap below to finish signing in.</p>
  <a href="${href}">Open Allfold</a>
</main>
<script>location.replace(${jump})</script>
</html>`;
}
