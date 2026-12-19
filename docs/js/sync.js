/* ================= GOOGLE SYNC =================
   "Sign in with Google" keeps a copy of this app's settings in YOUR Google Drive, in the hidden
   app-data area that only this app can see (scope drive.appdata: it cannot read your other files).
   New phone, cleared data, or logged out: sign in again and everything comes back.
   Google handles the email + password on its own page; this app never sees your password. */
const SYNC_KEYS = ["token", "repo", "lang", "profile", "avatarData", "sheetUrl", "sheetKey", "sheetTab", "taskCharts",
  "tgToken", "aiProv", "aiKey", "aiModel", "aiCtx", "featMoney", "moneyRepo", "onboarded", "isOwner", "syncMoney"];
const G_SCOPE = "https://www.googleapis.com/auth/drive.appdata openid email profile";
const VAULT_NAME = "brandhub-vault.json";
const GS = { token: "", exp: 0, pushT: null, quiet: false, loading: null };

const gClientId = () => LS.get("gClientId") || S.appCfg?.googleClientId || S.profile.googleClientId || "";
const gSignedIn = () => !!LS.get("gEmail");
const gTokenOk = () => GS.token && Date.now() < GS.exp - 60000;
const syncMoneyOn = () => LS.get("syncMoney", "1") === "1";

function gLoad() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (GS.loading) return GS.loading;
  GS.loading = new Promise((res, rej) => {
    const s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.async = true;
    s.onload = () => res(); s.onerror = () => { GS.loading = null; rej(new Error("Google script blocked")); };
    document.head.appendChild(s);
  });
  return GS.loading;
}
function gPreload() { if (!DEMO && gClientId()) gLoad().catch(() => {}); }

/* must run inside a tap (Google opens a popup) */
function gToken() {
  return new Promise((res, rej) => {
    if (gTokenOk()) return res(GS.token);
    if (!window.google?.accounts?.oauth2) { gPreload(); return rej(new Error(t("g_loading"))); }
    const client = google.accounts.oauth2.initTokenClient({
      client_id: gClientId(), scope: G_SCOPE, prompt: "", login_hint: LS.get("gEmail") || undefined,
      callback: (r) => { if (r.error) return rej(new Error(r.error_description || r.error)); GS.token = r.access_token; GS.exp = Date.now() + (Number(r.expires_in) || 3600) * 1000; res(GS.token); },
      error_callback: (e) => rej(new Error(e?.type === "popup_closed" ? t("g_cancelled") : e?.message || e?.type || "Google error")),
    });
    client.requestAccessToken();
  });
}
async function gFetch(url, opt = {}) {
  const r = await fetch(url, { ...opt, headers: { Authorization: `Bearer ${GS.token}`, ...(opt.headers || {}) } });
  if (r.status === 401) { GS.token = ""; throw new Error(t("g_expired")); }
  if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.error?.message || `Google ${r.status}`); }
  return r.status === 204 ? null : r.json();
}
async function vaultFind() {
  const q = encodeURIComponent(`name='${VAULT_NAME}'`);
  const d = await gFetch(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)&pageSize=10`);
  return d.files?.[0] || null;
}
async function vaultPull() {
  const f = await vaultFind(); if (!f) return null;
  const v = await gFetch(`https://www.googleapis.com/drive/v3/files/${f.id}?alt=media`);
  return { id: f.id, vault: v };
}
function vaultBuild() {
  const data = {};
  SYNC_KEYS.forEach((k) => { const v = localStorage.getItem(k); if (v !== null) data[k] = v; });
  if (syncMoneyOn() && localStorage.getItem("money")) data.money = localStorage.getItem("money");
  return { v: 1, app: "Brand Hub", updated: Number(localStorage.getItem("vaultUpdated") || Date.now()), data };
}
async function vaultPush(id) {
  const body = JSON.stringify(vaultBuild());
  if (!id) id = (await vaultFind())?.id;
  if (id) await gFetch(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body });
  else {
    const b = "bh" + Date.now(), meta = JSON.stringify({ name: VAULT_NAME, parents: ["appDataFolder"] });
    await gFetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart", { method: "POST", headers: { "Content-Type": `multipart/related; boundary=${b}` },
      body: `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${b}--` });
  }
  localStorage.removeItem("gPending"); localStorage.setItem("gSyncedAt", String(Date.now())); gUI();
}
function vaultApply(v) {
  GS.quiet = true;
  try {
    Object.entries(v.data || {}).forEach(([k, val]) => {
      if (k === "money") {
        let local = {}; try { local = JSON.parse(localStorage.getItem("money") || "{}"); } catch (e) { /* none */ }
        let remote = {}; try { remote = JSON.parse(val); } catch (e) { return; }
        localStorage.setItem("money", JSON.stringify(mergeMoney({ ...EMPTY_MONEY(), ...local }, { ...EMPTY_MONEY(), ...remote })));
      } else if (SYNC_KEYS.includes(k)) localStorage.setItem(k, val);
    });
    localStorage.setItem("vaultUpdated", String(v.updated || Date.now()));
  } finally { GS.quiet = false; }
}

/* sign in: restore if the cloud copy is newer (or this device is empty), else back up this device */
async function gSignIn(btn, opts = {}) {
  if (DEMO) return toast(t("demo_only"));
  if (!gClientId()) { const d = $("#sec-account"); if (d) d.open = true; return toast(t("g_need_client"), 5000); }
  let tok;
  try { tok = gToken(); } catch (e) { return toast(e.message); }
  busy(btn, true, t("checking"));
  try {
    await tok;
    const me = await gFetch("https://www.googleapis.com/oauth2/v3/userinfo");
    localStorage.setItem("gEmail", me.email || "Google");
    if (!S.profile.name && me.name) { S.profile.name = me.name; if (me.picture && !S.avatarData) S.profile.avatar = me.picture; S.profile.updated = Date.now(); LS.set("profile", JSON.stringify(S.profile)); applyProfile(); }
    const remote = await vaultPull(), localTime = Number(localStorage.getItem("vaultUpdated") || 0);
    if (remote && (remote.vault.updated > localTime || !localStorage.getItem("token"))) {
      vaultApply(remote.vault); localStorage.setItem("gSyncedAt", String(Date.now())); localStorage.setItem("onboarded", "1");
      toast(t("g_restored"), 3000); setTimeout(() => location.reload(), 900); return;
    }
    if (!localStorage.getItem("vaultUpdated")) localStorage.setItem("vaultUpdated", String(Date.now()));
    await vaultPush(remote?.id); toast(t("g_backed"));
    if (opts.after) { busy(btn, false); return opts.after(); }
  } catch (e) { toast(t("g_err") + " " + e.message, 6000); }
  busy(btn, false); gUI();
}
async function gSyncNow(btn) {
  let tok; try { tok = gToken(); } catch (e) { return toast(e.message); }
  busy(btn, true, t("syncing"));
  try {
    await tok;
    const remote = await vaultPull(), localTime = Number(localStorage.getItem("vaultUpdated") || 0);
    if (remote && remote.vault.updated > localTime) { vaultApply(remote.vault); toast(t("g_restored")); setTimeout(() => location.reload(), 900); return; }
    await vaultPush(remote?.id); toast(t("g_backed"));
  } catch (e) { toast(t("g_err") + " " + e.message, 6000); }
  busy(btn, false);
}
function gSignOut() {
  try { if (GS.token) google.accounts.oauth2.revoke(GS.token, () => {}); } catch (e) { /* ignore */ }
  GS.token = ""; ["gEmail", "gPending", "gSyncedAt"].forEach((k) => localStorage.removeItem(k)); gUI(); toast(t("g_signed_out"));
}

/* any change to a synced setting → back it up a few seconds later (if Google access is still open) */
window.onLSChange = (k) => {
  if (GS.quiet || DEMO || !(SYNC_KEYS.includes(k) || (k === "money" && syncMoneyOn()))) return;
  localStorage.setItem("vaultUpdated", String(Date.now()));
  if (!gSignedIn()) return;
  clearTimeout(GS.pushT);
  GS.pushT = setTimeout(() => {
    if (gTokenOk()) vaultPush().catch(() => { localStorage.setItem("gPending", "1"); gUI(); });
    else { localStorage.setItem("gPending", "1"); gUI(); }
  }, 3000);
};

/* Me → Account UI */
function gUI() {
  const st = $("#gStatus"); if (!st) return;
  const email = LS.get("gEmail");
  $("#gClient").value = gClientId();
  $("#gClientBox").hidden = !!(S.appCfg?.googleClientId) && !isOwner();
  $("#gSyncMoney").checked = syncMoneyOn();
  $("#gSignIn").textContent = email ? t("g_sync_now") : t("g_signin");
  $("#gSignOut").hidden = !email;
  $("#meEmail").textContent = email ? "☁️ " + email : "";
  const at = Number(LS.get("gSyncedAt", "0"));
  st.textContent = !email ? t("g_status_off") : LS.get("gPending") ? "⏳ " + t("g_pending") : "✅ " + t("g_status_on", { a: at ? ago(at) : "–" });
  const chip = $("#stAccount"); chip.textContent = email ? (LS.get("gPending") ? "⏳" : "☁️") : ""; chip.className = "state" + (email ? " ok" : "");
}
$("#gSignIn").onclick = () => (gSignedIn() ? gSyncNow($("#gSignIn")) : gSignIn($("#gSignIn")));
$("#gSignOut").onclick = gSignOut;
$("#gSyncMoney").onchange = (e) => { LS.set("syncMoney", e.target.checked ? "1" : "0"); window.onLSChange("token"); };
$("#gClientSave").onclick = () => {
  const id = $("#gClient").value.trim();
  if (id && !/\.apps\.googleusercontent\.com$/.test(id)) return toast(t("g_client_bad"), 5000);
  LS.set("gClientId", id); S.appCfg = { ...(S.appCfg || {}), googleClientId: id };
  if (S.token && !DEMO && isOwner()) {   // share it with everyone who opens this app
    const repo = appRepo();
    getFile(`${APP_DIR}/app.json`, repo).then((f) => putFile(`${APP_DIR}/app.json`, b64enc(JSON.stringify({ googleClientId: id }, null, 2)), "app: Google Client ID", f?.sha, repo)).catch(() => {});
  }
  gPreload(); toast(t("saved") + " ✅"); gUI();
};
