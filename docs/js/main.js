/* ================= START ================= */
if (DEMO && !MONEY.data.tx.length) { MONEY.data = demoMoney(); }
if (DEMO && !AI.msgs.length) AI.msgs = [];
applyI18n(); applyProfile();
if (S.token && !DEMO && LS.get("isOwner") === "") gh("GET", "/user").then((me) => setOwner(me.login)).catch(() => {});
loadRemoteProfile().then(() => { gPreload(); if (S.wizStep === 0 && $("#wizard").classList.contains("on")) wizard(0); });
if ("serviceWorker" in navigator && !DEMO) navigator.serviceWorker.register("sw.js").catch(() => {});
const startView = new URLSearchParams(location.search).get("v");
if (!S.token && !LS.get("onboarded") && !DEMO) wizard(0); else go(startView && VIEW_TITLES[startView] ? startView : "home");
