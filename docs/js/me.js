/* ================= SETTINGS ================= */
const SWATCHES = ["#C8FF00", "#7C5CFF", "#00D1B2", "#3DA9FC", "#FF7A3D", "#FF4D8D", "#FFD23F", "#F2F2EE"];
function renderSwatches(target, current, onPick) {
  target.innerHTML = SWATCHES.map((c) => `<button style="background:${c}" data-c="${c}" class="${c.toLowerCase() === current.toLowerCase() ? "on" : ""}" aria-label="${c}"></button>`).join("") +
    `<label style="width:36px;height:36px;border-radius:50%;border:2px dashed var(--line);display:grid;place-items:center;cursor:pointer;position:relative">+<input type="color" value="${current}" style="opacity:0;position:absolute;inset:0;width:100%;height:100%;cursor:pointer"></label>`;
  target.querySelectorAll("[data-c]").forEach((b) => b.onclick = () => onPick(b.dataset.c));
  target.querySelector("input[type=color]").oninput = (e) => onPick(e.target.value);
}
let draftAccent = null;
function loadSettings() {
  const p = S.profile; draftAccent = p.accent;
  $("#pName").value = p.name; $("#pTitle").value = p.title; $("#pApp").value = p.appName; $("#pLinkedin").value = p.linkedin; $("#pSite").value = p.site;
  const pick = (c) => { draftAccent = c; document.documentElement.style.setProperty("--acc", c); document.documentElement.style.setProperty("--acc-ink", inkFor(c)); renderSwatches($("#swatches"), c, pick); drawIcon(); };
  renderSwatches($("#swatches"), p.accent, pick);
  $("#sToken").value = DEMO ? "" : S.token; $("#sRepo").value = S.repo;
  $("#shUrl").value = DEMO ? "" : S.sheet.url; $("#shKey").value = DEMO ? "" : S.sheet.key;
  $("#tgToken").value = LS.get("tgToken");
  drawIcon(); renderLinks(); loadMoneySettings(); loadAISettings(); gUI(); gPreload();
  $("#featMoney").checked = FEAT.money; $("#sec-money").hidden = !FEAT.money;
  const st = $("#stConn"), n = [S.token, S.sheet.url, LS.get("tgToken")].filter(Boolean).length;
  st.textContent = `${n}/3`; st.className = "state" + (n ? " ok" : "");
  $("#sec-auto").hidden = !S.repo;
  if (S.token && S.repo) loadAutomation();
}
$("#avatarFile").onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  S.avatarData = await resizeImage(f, 256); LS.set("avatarData", S.avatarData); applyProfile(); drawIcon();
};
$("#pSave").onclick = async () => {
  Object.assign(S.profile, { name: $("#pName").value.trim(), title: $("#pTitle").value.trim(),
    linkedin: $("#pLinkedin").value.trim(), site: $("#pSite").value.trim(), updated: Date.now() });
  LS.set("profile", JSON.stringify(S.profile)); applyProfile();
  const btn = $("#pSave"); busy(btn, true, t("saving"));
  try { if (!S.token) throw { status: 0, message: "" }; await saveProfileRemote(); $("#pMsg").textContent = "✅ " + t("profile_saved"); }
  catch (e) { $("#pMsg").textContent = "✅ " + t("saved_on_phone") + (e.status ? " (" + explain(e) + ")" : ""); }
  busy(btn, false); renderLinks();
};

/* app icon */
let iconUpload = null;
function drawIcon(c = $("#iconPrev"), size = 144, pad = 0) {
  const x = c.getContext("2d"); const S2 = size; c.width = c.height = S2;
  const acc = draftAccent || S.profile.accent, src = $("#iconSrc").value;
  x.fillStyle = "#101010"; x.fillRect(0, 0, S2, S2);
  const inner = S2 * (1 - pad * 2), o = S2 * pad;
  const finish = () => {};
  if ((src === "photo" && (S.avatarData || S.profile.avatar)) || (src === "upload" && iconUpload)) {
    const img = new Image(); img.crossOrigin = "anonymous";
    img.onload = () => { x.save(); x.beginPath(); x.roundRect(o, o, inner, inner, inner * 0.2); x.clip(); const s = Math.min(img.width, img.height); x.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, o, o, inner, inner); x.restore(); };
    img.src = src === "upload" ? iconUpload : (S.avatarData || S.profile.avatar);
    return new Promise((r) => { const prev = img.onload; img.onload = () => { prev(); r(); }; img.onerror = () => r(); });
  }
  x.fillStyle = acc; x.beginPath(); x.roundRect(o + inner * 0.08, o + inner * 0.08, inner * 0.84, inner * 0.84, inner * 0.2); x.fill();
  x.fillStyle = inkFor(acc); x.font = `700 ${inner * 0.36}px Poppins, sans-serif`; x.textAlign = "center"; x.textBaseline = "middle";
  x.fillText(initials(S.profile.name || $("#pName").value || "Me"), S2 / 2, S2 / 2 + inner * 0.02);
  finish(); return Promise.resolve();
}
$("#iconSrc").onchange = () => { if ($("#iconSrc").value === "upload") $("#iconFile").click(); else drawIcon(); };
$("#iconFile").onchange = async (e) => { const f = e.target.files[0]; if (!f) return; iconUpload = await resizeImage(f, 512, "image/png"); drawIcon(); };
$("#iconSave").onclick = async () => {
  S.profile.appName = $("#pApp").value.trim() || "Brand Hub"; S.profile.accent = draftAccent || S.profile.accent; S.profile.updated = Date.now();
  LS.set("profile", JSON.stringify(S.profile)); applyProfile();
  const repo = appRepo();
  if (DEMO || !repo || !S.token || !isOwner()) return toast(t("saved_on_phone") + " ✅");
  if (!(await ask(t("update_icon_q"), t("update_icon_body"), t("update")))) return;
  saveProfileRemote().catch(() => {});
  const btn = $("#iconSave"); busy(btn, true, t("saving"));
  try {
    const make = async (size, pad) => { const c = document.createElement("canvas"); await drawIcon(c, size, pad); return c.toDataURL("image/png").split(",")[1]; };
    const files = [["icon-192.png", await make(192, 0)], ["icon-512.png", await make(512, 0)], ["maskable-512.png", await make(512, 0.1)], ["apple-touch-icon.png", await make(180, 0)]];
    for (const [name, b64] of files) { const ex = await getFile(`${APP_DIR}/icons/${name}`, repo); await putFile(`${APP_DIR}/icons/${name}`, b64, `icon: ${name} from app`, ex?.sha, repo); }
    const man = await getFile(`${APP_DIR}/manifest.webmanifest`, repo);
    const m = man ? JSON.parse(b64dec(man.content)) : {};
    Object.assign(m, { name: S.profile.appName || "Brand Hub", short_name: (S.profile.appName || "Brand Hub").slice(0, 12) });
    await putFile(`${APP_DIR}/manifest.webmanifest`, b64enc(JSON.stringify(m, null, 2)), "icon: update app name", man?.sha, repo);
    toast(t("icon_updated"), 5000);
  } catch (e) { toast(explain(e), 5000); }
  busy(btn, false);
};

/* GitHub connection */
$("#sSave").onclick = async () => {
  if (DEMO) return toast(t("demo_only"));
  S.token = $("#sToken").value.trim(); LS.set("token", S.token);
  const typed = $("#sRepo").value.trim().replace(/^https?:\/\/github\.com\//, "").replace(/\/$/, "");
  S.repo = typed; typed ? LS.set("repo", typed) : LS.del("repo");
  const btn = $("#sSave"); busy(btn, true, t("checking"));
  try { const me = await gh("GET", "/user"); setOwner(me.login); await getRepos(true); $("#sRepo").value = S.repo || ""; $("#sResult").textContent = `✅ ${t("connected_as", { u: me.login })}${S.repo ? ` · ${t("nav_autopost")}: ${S.repo}` : ""}`; }
  catch (e) { $("#sResult").textContent = "❌ " + explain(e); }
  busy(btn, false);
};
/* Sheet connection */
$("#shSave").onclick = async () => {
  if (DEMO) return toast(t("demo_only"));
  S.sheet.url = $("#shUrl").value.trim(); S.sheet.key = $("#shKey").value.trim(); LS.set("sheetUrl", S.sheet.url); LS.set("sheetKey", S.sheet.key);
  S.sheetTabs = null; S.sheetCache = null;
  const btn = $("#shSave"); busy(btn, true, t("checking"));
  try { const tabs = await sheetTabs(); $("#shMsg").textContent = `✅ ${S.sheetTitle} · ${t("n_tabs", { n: tabs.length })}`; }
  catch (e) { $("#shMsg").textContent = "❌ " + e.message; }
  busy(btn, false);
};
/* Telegram helper */
$("#tgFind").onclick = async () => {
  const tok = $("#tgToken").value.trim(); if (!tok) return toast(t("tg_need_token"));
  LS.set("tgToken", tok);
  const out = $("#tgOut");
  try {
    const r = await fetch(`https://api.telegram.org/bot${tok}/getUpdates`); const d = await r.json();
    if (!d.ok) throw new Error(d.description);
    const msg = [...(d.result || [])].reverse().find((u) => u.message || u.my_chat_member);
    const chat = msg?.message?.chat || msg?.my_chat_member?.chat;
    if (!chat) { out.innerHTML = t("tg_say_hi"); return; }
    S.tgChat = String(chat.id);
    const secrets = appRepo() ? `https://github.com/${appRepo()}/settings/secrets/actions` : "#";
    out.innerHTML = `✅ ${t("tg_found", { n: esc(chat.first_name || chat.title || chat.id) })}<br><br>${t("tg_add_secrets")}<br>
      <b>TELEGRAM_BOT_TOKEN</b> <button class="btn sec small" data-copy="${esc(tok)}">${t("copy")}</button><br>
      <b>TELEGRAM_CHAT_ID</b> <code>${esc(chat.id)}</code> <button class="btn sec small" data-copy="${esc(chat.id)}">${t("copy")}</button><br>
      <b>NOTIFY_GH_TOKEN</b> ${t("tg_same_token")} <button class="btn sec small" data-copy="${esc(S.token)}">${t("copy")}</button><br><br>
      <a class="btn pri" href="${secrets}" target="_blank" rel="noopener">${t("open_secrets")}</a>`;
    out.querySelectorAll("[data-copy]").forEach((b) => b.onclick = () => navigator.clipboard.writeText(b.dataset.copy).then(() => toast(t("copied"))));
  } catch (e) { out.innerHTML = `${t("tg_manual")}<br><code>https://api.telegram.org/bot&lt;TOKEN&gt;/getUpdates</code>`; }
};
$("#tgTest").onclick = async () => {
  const tok = $("#tgToken").value.trim(); if (!tok || !S.tgChat) return toast(t("tg_find_first"));
  try { const r = await fetch(`https://api.telegram.org/bot${tok}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: S.tgChat, text: "✅ " + t("tg_test_msg") }) });
    toast((await r.json()).ok ? t("tg_sent") : t("err_generic")); } catch (e) { toast(t("err_generic") + " " + e.message); }
};
/* automation */
async function loadAutomation() {
  try {
    const [wf, wfFile, cfg] = await Promise.all([api("GET", `/actions/workflows/${WF}`), getFile(`.github/workflows/${WF}`), getFile("config.yaml")]);
    $("#sEnabled").checked = wf.state === "active";
    if (wfFile) { S.cronText = b64dec(wfFile.content); S.cronSha = wfFile.sha; const c = cronToLocal(S.cronText); if (c) $("#sTime").value = `${c.hh}:${c.mm}`; }
    if (cfg) { $("#cfgText").value = b64dec(cfg.content); S.cfgSha = cfg.sha; }
  } catch (e) { /* not an autopost repo */ }
}
$("#sEnabled").onchange = async (e) => {
  const on = e.target.checked;
  try { await api("PUT", `/actions/workflows/${WF}/${on ? "enable" : "disable"}`); toast(on ? t("turned_on") : t("turned_off")); }
  catch (err) { e.target.checked = !on; toast(explain(err), 5000); }
};
$("#sTimeSave").onclick = async () => {
  const v = $("#sTime").value; if (!v || !S.cronText) return toast(t("pick_time"));
  const [h, m] = v.split(":").map(Number); const d = new Date(); d.setHours(h, m, 0, 0);
  const next = S.cronText.replace(/cron:\s*["']?\d+\s+\d+\s+\*\s+\*\s+\*["']?/, `cron: "${d.getUTCMinutes()} ${d.getUTCHours()} * * *"`);
  const btn = $("#sTimeSave"); busy(btn, true);
  try { const res = await putFile(`.github/workflows/${WF}`, b64enc(next), `schedule: post daily at ${v}`, S.cronSha); S.cronText = next; S.cronSha = res.content.sha; toast(t("time_saved", { t: cronToLocal(next).label }), 4000); }
  catch (e) { toast(e.status === 403 || e.status === 404 ? t("need_workflows_perm") : explain(e), 5000); }
  busy(btn, false);
};
$("#cfgSave").onclick = async () => {
  const text = $("#cfgText").value;
  try { const p = window.jsyaml ? jsyaml.load(text) : {}; if (window.jsyaml && (!p || !p.pillars || !p.author)) throw new Error(t("cfg_need")); }
  catch (e) { $("#cfgMsg").textContent = "❌ " + t("cfg_invalid") + " " + e.message.split("\n")[0]; return; }
  if (!(await ask(t("cfg_save_q"), t("cfg_save_body"), t("save")))) return;
  const btn = $("#cfgSave"); busy(btn, true, t("saving"));
  try { const res = await putFile("config.yaml", b64enc(text), "config: update from app", S.cfgSha); S.cfgSha = res.content.sha; $("#cfgMsg").textContent = "✅ " + t("saved"); }
  catch (e) { $("#cfgMsg").textContent = "❌ " + explain(e); }
  busy(btn, false);
};
function renderLinks() {
  const p = S.profile, links = [];
  if (p.site) links.push([t("website"), p.site]);
  if (p.linkedin) links.push(["LinkedIn", p.linkedin]);
  if (S.repo) links.push([t("all_runs"), `https://github.com/${S.repo}/actions`], [t("secrets"), `https://github.com/${S.repo}/settings/secrets/actions`]);
  links.push([t("new_token"), "https://github.com/settings/personal-access-tokens/new"]);
  $("#linksBox").innerHTML = links.map(([n, u]) => `<a class="item" href="${esc(u)}" target="_blank" rel="noopener"><div class="sp">${esc(n)}</div><span class="muted">↗</span></a>`).join("");
}
$("#resetBtn").onclick = async () => {
  if (!(await ask(t("reset_q"), t("reset_body"), t("reset")))) return;
  Object.keys(localStorage).filter((k) => DEMO === k.startsWith("demo_")).forEach((k) => localStorage.removeItem(k));
  location.reload();
};

/* ================= FIRST-RUN WIZARD ================= */
const TOKEN_URL = "https://github.com/settings/personal-access-tokens/new?name=Brand+Hub+app&description=Phone+app+for+my+repos&expires_in=366"
  + "&actions=write&contents=write&issues=write&workflows=write&variables=write&pages=read&deployments=read&metadata=read";
function wizard(step = 0) {
  const W = $("#wizard"), box = $("#wizInner"); W.classList.add("on"); S.wizStep = step;
  const steps = `<div class="steps">${[0, 1, 2].map((i) => `<i class="${i <= step ? "on" : ""}"></i>`).join("")}</div>`;
  if (step === 0) {
    box.innerHTML = `${steps}<div class="logo-mark">BH</div><h1>${t("wiz_hi")}</h1><p class="muted" style="font-size:15px">${t("wiz_intro")}</p>
      <div class="features"><div><span>🚀</span>${t("feat_brand")}</div><div><span>🔔</span>${t("feat_notify")}</div><div><span>📋</span>${t("feat_work")}</div><div><span>✨</span>${t("feat_ai")}</div><div style="opacity:.7"><span>🧩</span>${t("feat_extras")}</div></div>
      <div class="seg" style="margin-top:20px"><button data-l="en" class="${S.lang === "en" ? "on" : ""}">English</button><button data-l="bn" class="${S.lang === "bn" ? "on" : ""}">বাংলা</button></div>
      ${gClientId() ? `<button class="btn pri" id="wGoogle"><b style="font:700 16px Poppins,sans-serif">G</b>&nbsp; ${t("wiz_google")}</button><p class="muted center" style="margin:6px 0 4px">${t("wiz_google_hint")}</p><button class="btn sec" id="wNext">${t("wiz_no_account")}</button>` : `<button class="btn pri" id="wNext">${t("get_started")}</button>`}<button class="btn sec" id="wDemo" style="margin-top:10px">${t("try_demo")}</button>`;
    if ($("#wGoogle")) $("#wGoogle").onclick = () => gSignIn($("#wGoogle"), { after: () => wizard(1) });
    box.querySelectorAll("[data-l]").forEach((b) => b.onclick = () => { S.lang = b.dataset.l; LS.set("lang", S.lang); applyI18n(); wizard(0); });
    $("#wNext").onclick = () => wizard(1); $("#wDemo").onclick = () => { location.search = "?demo"; };
  } else if (step === 1) {
    let acc = S.profile.accent;
    box.innerHTML = `${steps}<h1>${t("wiz_profile")}</h1><p class="muted">${t("wiz_profile_hint")}</p>
      <div class="row" style="margin:14px 0"><div id="wAv" class="avatar" style="width:64px;height:64px;font-size:22px">${S.avatarData ? `<img src="${S.avatarData}" alt="">` : "?"}</div><label class="btn sec small" for="wAvF">${t("change_photo")}</label><input type="file" id="wAvF" accept="image/*" hidden></div>
      <label class="f">${t("your_name")}</label><input type="text" id="wName" value="${esc(S.profile.name)}">
      <label class="f">${t("your_title")}</label><input type="text" id="wTitle" value="${esc(S.profile.title)}">
      <label class="f">${t("brand_color")}</label><div class="swatches" id="wSw"></div>
      <button class="btn pri" id="wNext" style="margin-top:20px">${t("next")}</button>`;
    const pick = (c) => { acc = c; document.documentElement.style.setProperty("--acc", c); document.documentElement.style.setProperty("--acc-ink", inkFor(c)); renderSwatches($("#wSw"), c, pick); };
    renderSwatches($("#wSw"), acc, pick);
    $("#wAvF").onchange = async (e) => { const f = e.target.files[0]; if (!f) return; S.avatarData = await resizeImage(f, 256); LS.set("avatarData", S.avatarData); $("#wAv").innerHTML = `<img src="${S.avatarData}" alt="">`; };
    $("#wNext").onclick = () => { Object.assign(S.profile, { name: $("#wName").value.trim(), title: $("#wTitle").value.trim(), accent: acc, updated: Date.now() }); LS.set("profile", JSON.stringify(S.profile)); applyProfile(); wizard(2); };
  } else {
    box.innerHTML = `${steps}<h1>${t("wiz_github")}</h1><p class="muted">${t("wiz_github_hint")}</p>
      <ol class="guide"><li>${t("wiz_g1")}</li><li>${t("wiz_g2")}</li><li>${t("wiz_g3")}</li></ol>
      <a class="btn sec" href="${TOKEN_URL}" target="_blank" rel="noopener">${t("create_token")} ↗</a>
      <label class="f">GitHub token</label><input type="password" id="wTok" placeholder="github_pat_…" autocapitalize="off">
      <p class="muted" id="wMsg">${t("token_local")}</p><button class="btn pri" id="wNext">${t("finish")}</button>
      <button class="btn sec" id="wSkip">${t("skip_github")}</button><p class="muted center">${t("skip_hint")}</p>`;
    $("#wSkip").onclick = () => { LS.set("onboarded", "1"); W.classList.remove("on"); go("home"); };
    $("#wNext").onclick = async () => {
      const btn = $("#wNext"); S.token = $("#wTok").value.trim(); if (!S.token) return toast(t("need_token"));
      busy(btn, true, t("checking"));
      try {
        const me = await gh("GET", "/user"); LS.set("token", S.token); setOwner(me.login); await getRepos(true);
        $("#wMsg").textContent = "✅ " + t("connected_as", { u: me.login });
        saveProfileRemote().catch(() => {});
        LS.set("onboarded", "1"); await sleep(700); W.classList.remove("on"); go("home");
      } catch (e) { busy(btn, false); $("#wMsg").textContent = "❌ " + explain(e); }
    };
  }
}


/* extras: optional features, off by default */
$("#featMoney").onchange = async (e) => {
  const on = e.target.checked;
  if (!on && MONEY.data.tx.length && !(await ask(t("money_off_q"), t("money_off_body")))) { e.target.checked = true; return; }
  FEAT.money = on; LS.set("featMoney", on ? "1" : "0");
  $("#sec-money").hidden = !on; toast(on ? t("money_on_toast") : t("money_off_toast"), 4000);
  if (on) { $("#sec-money").open = true; }
};
