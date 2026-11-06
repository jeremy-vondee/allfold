/* ==================================================================
   Allfold — render and boot
   ==================================================================

   The render loop, flip-to-hide, and the boot sequence. Loaded last:
   every other module must exist before render() can be called.
*/

/* ---------------- render ---------------- */
let sheetEl = null;

function renderSheet(keepFocus) {
  if (!S.sheet) { if (sheetEl) { sheetEl.remove(); sheetEl = null; } return; }
  const html = S.sheet === "add" ? sheetAdd()
             : S.sheet === "account" ? sheetAccount()
             : S.sheet === "wallet" ? sheetWallet()
             : S.sheet === "currency" ? sheetCurrency()
             : sheetInstrument();
  if (!sheetEl) {
    sheetEl = document.createElement("div");
    sheetEl.id = "sheetHost";
    $(".phone").appendChild(sheetEl);
  }
  sheetEl.innerHTML = html;
  if (keepFocus) {
    const i = ["#iq","#curq","#onbq","#txq"].map(sel => $(sel)).find(x => x && x.value != null);
    if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
  }
}

let lastKey = null, lastScroll = 0;

function render() {
  applyTheme();

  // Re-rendering replaces the scroll container, which would jump to the top.
  // Keep the position when the user is still on the same screen.
  const key = S.locked ? "lock" : !S.onboarded ? "onboarding"
    : S.route ? `${S.route.name}:${S.route.id}` : S.tab;
  const scroller = $(".screen");
  const keep = key === lastKey ? (scroller ? scroller.scrollTop : lastScroll) : 0;

  const body = S.locked ? screenLock()
    : !S.onboarded ? screenOnboarding()
    : (() => {
    if (S.route) {
      if (S.route.name === "wallet") return screenWallet(S.route.id);
      if (S.route.name === "account") return screenAccount(S.route.id);
      if (S.route.name === "holding") return screenHolding(S.route.id);
      if (S.route.name === "currency") return screenCurrency(S.route.id);
    }
    return { wallets:screenWallets, invest:screenInvest, budgets:screenBudgets, reports:screenReports, settings:screenSettings }[S.tab]();
  })();

  $("#app").innerHTML = `<div class="phone ${S.hidden?"hidden-figures":""}">${body}${S.toast?`<div class="toast">${esc(S.toast)}</div>`:""}</div>`;
  sheetEl = null;
  renderSheet(false);

  const next = $(".screen");
  if (next) next.scrollTop = keep;
  lastKey = key; lastScroll = keep;
}

/* ---------------- flip to hide (real DeviceMotion where permitted) ---------------- */
function initFlipToHide() {
  const onMotion = e => {
    const a = e.accelerationIncludingGravity;
    if (!a) return;
    // face-down: z strongly negative, x/y near flat
    const faceDown = a.z < -8 && Math.abs(a.x) < 3 && Math.abs(a.y) < 3;
    if (faceDown !== S.hidden) { S.hidden = faceDown; render(); }
  };
  const attach = () => window.addEventListener("devicemotion", onMotion);

  if (typeof DeviceMotionEvent !== "undefined" && typeof DeviceMotionEvent.requestPermission === "function") {
    // iOS: needs a user gesture. Expose via the settings toggle.
    window.__afRequestMotion = () => DeviceMotionEvent.requestPermission()
      .then(r => { if (r === "granted") { S.settings.motionAllowed = true; attach(); toast("Flip to hide enabled"); } else toast("Motion permission denied"); })
      .catch(() => toast("Motion unavailable"));
  } else if (window.DeviceMotionEvent) {
    attach();
  }
}

/* ---------------- boot ---------------- */
document.addEventListener("DOMContentLoaded", () => {
  if (!localStorage.getItem("af-theme")) {
    S.theme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "system" : "light";
  }
  // "t212" was a preset that has been removed; a stored value would leave the
  // theme selector with nothing selected.
  if (!["light","dark","system"].includes(S.theme)) S.theme = "light";
  initFlipToHide();
  render();
});
