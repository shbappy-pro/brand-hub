/* ================= FACEBOOK PAGES + INSTAGRAM =================
   The app talks to your own "Meta bridge" (a Google Apps Script). Page tokens stay there, never on this phone.
   The bridge also shares each day's LinkedIn post to the Pages / Instagram you switch on. */
const META_SCOPES = "pages_show_list,pages_read_engagement,pages_manage_posts,pages_manage_engagement,pages_read_user_content,instagram_basic,instagram_content_publish,instagram_manage_comments,business_management";
const metaReady = () => !!(LS.get("metaUrl") && LS.get("metaKey"));
const metaAppId = () => LS.get("metaAppId") || S.appCfg?.metaAppId || "";
S.meta = JSON.parse(LS.get("metaCache", "null") || "null");

async function metaCall(action, body = {}) {
  if (DEMO) return demoMeta(action, body);
  if (!metaReady()) throw new Error(t("meta_not_set"));
  const r = await fetch(LS.get("metaUrl"), { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ action, key: LS.get("metaKey"), ...body }) });
  const d = await r.json().catch(() => ({ ok: false, error: t("meta_bad_reply") }));
  if (!d.ok && d.error) throw new Error(d.error);
  return d;
}
async function metaStatus(stats = true, force = false) {
  if (!DEMO && !metaReady()) return null;
  if (!force && S.meta && Date.now() - (S.meta._at || 0) < 10 * 60000) return S.meta;
  try { S.meta = { ...(await metaCall("status", { stats })), _at: Date.now() }; LS.set("metaCache", JSON.stringify(S.meta)); } catch (e) { S.metaErr = e.message; }
  return S.meta;
}
const fmtK = (n) => (n >= 1000 ? numLoc(Math.round(n / 100) / 10) + "k" : numLoc(n || 0));

/* ---------- channel strip (Content) + tiles (Home) ---------- */
function channelRows(m) {
  const li = `<div class="ch"><span class="logo li">in</span><div class="sp"><b>LinkedIn</b><div class="muted">${S.repo ? t("ch_li_daily") : t("no_autopost")}</div></div><span class="pill ${S.repo ? "ok" : ""}"><span class="dot"></span>${S.repo ? t("on") : t("off")}</span></div>`;
  if (!m?.connected) return li + `<div class="ch"><span class="logo fb">f</span><div class="sp"><b>Facebook &amp; Instagram</b><div class="muted">${t("meta_off_hint")}</div></div><button class="btn sec small" data-goto="me" data-open="sec-connect">${t("connect_now")}</button></div>`;
  return li + m.pages.map((p) => `<div class="ch"><span class="logo fb">f</span><div class="sp"><b class="clip">${esc(p.name)}</b><div class="muted">${p.fbFollowers != null ? t("n_followers", { n: fmtK(p.fbFollowers) }) + " · " : ""}${p.fbAuto ? t("ch_auto_share") : t("ch_manual")}</div></div></div>` +
    (p.ig ? `<div class="ch"><span class="logo ig">◎</span><div class="sp"><b>@${esc(p.ig.username)}</b><div class="muted">${p.igFollowers != null ? t("n_followers", { n: fmtK(p.igFollowers) }) + " · " : ""}${p.igAuto ? t("ch_auto_share") : t("ch_manual")}</div></div></div>` : "")).join("");
}
async function renderChannels() {
  const box = $("#channelsCard"); if (!box) return;
  box.innerHTML = `<div class="row head"><h3 class="sp">${t("channels")}</h3>${S.meta?.lastShared ? `<span class="muted">${t("last_shared", { d: fmt(S.meta.lastShared + "T00:00", { day: "numeric", month: "short" }) })}</span>` : ""}</div>${channelRows(S.meta)}`;
  const m = await metaStatus(); if (m) box.innerHTML = `<div class="row head"><h3 class="sp">${t("channels")}</h3>${m.lastShared ? `<span class="muted">${t("last_shared", { d: fmt(m.lastShared + "T00:00", { day: "numeric", month: "short" }) })}</span>` : ""}</div>${channelRows(m)}` +
    ((m.lastLog || []).filter((x) => !x.ok).map((x) => `<p class="muted" style="color:var(--bad)">⚠️ ${esc(x.where)}: ${esc(x.error)}</p>`).join(""));
}
async function renderHomeChannels(attn) {
  const box = $("#homeChannels"); if (!box) return;
  const m = await metaStatus();
  if (!m?.connected) { box.innerHTML = ""; return; }
  const tiles = m.pages.flatMap((p) => [`<button class="tile" data-goto="content"><span class="lbl">f · ${esc(p.name)}</span><b class="num">${fmtK(p.fbFollowers || 0)}</b><span class="sub">${t("followers")}</span></button>`,
    ...(p.ig ? [`<button class="tile" data-goto="content"><span class="lbl">◎ @${esc(p.ig.username)}</span><b class="num">${fmtK(p.igFollowers || 0)}</b><span class="sub">${t("followers")} · ${t("n_posts", { n: numLoc(p.igPosts || 0) })}</span></button>`] : [])]);
  box.innerHTML = `<div class="bento">${tiles.join("")}</div>`;
  (m.lastLog || []).filter((x) => !x.ok).slice(0, 2).forEach((x) => attn?.push({ kind: "bad", icon: "⚠️", title: t("share_failed", { w: x.where }), sub: x.error, go: () => go("content") }));
}

/* ---------- choose where a new post goes ---------- */
function renderPostTargets() {
  const box = $("#qChannels"); if (!box) return;
  const m = S.meta, opts = [`<label><input type="checkbox" data-tg="li" ${S.repo ? "checked" : "disabled"}> LinkedIn</label>`];
  (m?.connected ? m.pages : []).forEach((p) => {
    opts.push(`<label><input type="checkbox" data-tg="fb" data-page="${p.id}" data-name="${esc(p.name)}"> f · ${esc(p.name)}</label>`);
    if (p.ig) opts.push(`<label><input type="checkbox" data-tg="ig" data-page="${p.id}" data-name="@${esc(p.ig.username)}"> ◎ @${esc(p.ig.username)}</label>`);
  });
  box.innerHTML = opts.join("") + (m?.connected ? "" : `<p class="muted" style="width:100%;margin:4px 0 0">${t("meta_off_hint")}</p>`);
}
function selectedTargets() {
  const out = { linkedin: false, meta: [], names: [] }, by = {};
  $$("#qChannels input:checked").forEach((i) => {
    if (i.dataset.tg === "li") { out.linkedin = true; out.names.push("LinkedIn"); return; }
    const p = (by[i.dataset.page] = by[i.dataset.page] || { page: i.dataset.page, fb: false, ig: false, label: [] });
    p[i.dataset.tg] = true; p.label.push(i.dataset.name); out.names.push(i.dataset.name);
  });
  out.meta = Object.values(by).map((x) => ({ ...x, label: x.label.join(" + ") }));
  return out;
}
/* Facebook and Instagram fetch the image from a public link: save it (as JPEG) to your repo first */
async function uploadPublicImage(img) {
  if (DEMO) return "https://example.com/demo.jpg";
  const repo = isOwner() ? appRepo() : S.repo; if (!repo) throw new Error(t("need_token"));
  const jpg = await new Promise((res) => { const im = new Image(); im.onload = () => { const c = document.createElement("canvas"), k = Math.min(1, 1440 / Math.max(im.width, im.height)); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); res(c.toDataURL("image/jpeg", 0.9).split(",")[1]); }; im.src = `data:image/${img.ext === "png" ? "png" : "jpeg"};base64,${img.b64}`; });
  const path = `media/${new Date().toISOString().replace(/\D/g, "").slice(0, 14)}.jpg`;
  await putFile(path, jpg, "media: image for a post", null, repo);
  const info = await gh("GET", `/repos/${repo}`);
  return `https://raw.githubusercontent.com/${repo}/${info.default_branch || "main"}/${path}`;
}

/* ---------- comments inbox ---------- */
async function loadInbox() {
  const box = $("#inboxBox");
  if (!DEMO && !metaReady()) { box.innerHTML = `<div class="card empty-state"><div class="es-ico">💬</div><p class="muted">${t("inbox_setup")}</p><button class="btn pri" data-goto="me" data-open="sec-connect">${t("connect_now")}</button></div>`; return; }
  box.innerHTML = `<div class="card"><div class="skel"></div><div class="skel"></div></div>`;
  try {
    const d = await metaCall("comments"), list = (d.comments || []).filter((c) => !c.error), errs = (d.comments || []).filter((c) => c.error);
    S.inbox = list;
    box.innerHTML = (errs.length ? errs.map((e) => `<p class="muted" style="color:var(--bad)">⚠️ ${esc(e.where)}: ${esc(e.error)}</p>`).join("") : "") +
      (list.length ? `<div class="card">${list.map((c, i) => `<div class="cmt"><div class="row"><span class="logo ${c.platform === "instagram" ? "ig" : "fb"}" style="width:26px;height:26px;border-radius:8px;font-size:12px;display:grid;place-items:center;color:#fff">${c.platform === "instagram" ? "◎" : "f"}</span><span class="who sp clip">${esc(c.who)}</span><span class="muted">${ago(c.time)}</span></div>
        <div class="txt">${esc(c.text)}</div><div class="ctx clip">${esc(c.where)} · “${esc(c.post)}”${c.replies ? " · " + t("n_replies", { n: numLoc(c.replies) }) : ""}</div>
        <div class="row" style="gap:8px;margin-top:8px"><button class="chip" data-rep="${i}">↩ ${t("reply")}</button><button class="chip" data-aid="${i}">✨ ${t("ai_draft")}</button>${c.link ? `<a class="chip" href="${esc(c.link)}" target="_blank" rel="noopener">↗</a>` : ""}</div><div id="rp${i}"></div></div>`).join("")}</div>`
        : `<div class="card empty-state"><div class="es-ico">🎉</div><p class="muted">${t("inbox_empty")}</p></div>`);
    const openReply = (i, draft = "") => {
      $("#rp" + i).innerHTML = `<textarea id="rt${i}">${esc(draft)}</textarea><button class="btn pri small" id="rs${i}" style="margin-top:8px">${t("send_reply")}</button>`;
      $("#rt" + i).focus();
      $("#rs" + i).onclick = async () => {
        const c = S.inbox[i], text = $("#rt" + i).value.trim(); if (!text) return;
        if (!(await ask(t("send_reply_q"), `${c.where}: ${text.slice(0, 120)}`, t("send_reply")))) return;
        const b = $("#rs" + i); busy(b, true);
        try { await metaCall("reply", { platform: c.platform, page: c.page, commentId: c.id, text }); $("#rp" + i).innerHTML = `<p class="muted">✅ ${t("replied")}</p>`; }
        catch (e) { busy(b, false); toast("❌ " + e.message, 6000); }
      };
    };
    $$("#inboxBox [data-rep]").forEach((b) => b.onclick = () => openReply(b.dataset.rep));
    $$("#inboxBox [data-aid]").forEach((b) => b.onclick = async () => {
      const c = S.inbox[b.dataset.aid]; busy(b, true);
      try { const r = await callAI(systemPrompt("") + "\nWrite ONE short, warm reply to this comment from the page owner. Same language as the comment. No hashtags. Reply text only.", [{ role: "user", text: `Post: ${c.post}\nComment by ${c.who}: ${c.text}` }]); openReply(b.dataset.aid, r.trim()); }
      catch (e) { toast(e.message, 5000); }
      busy(b, false);
    });
  } catch (e) { box.innerHTML = `<div class="card"><p>⚠️ ${esc(e.message)}</p></div>`; }
}

/* ---------- Me → Connections → Facebook & Instagram ---------- */
async function loadMetaSettings() {
  $("#metaUrl").value = DEMO ? "" : LS.get("metaUrl"); $("#metaKey").value = DEMO ? "" : LS.get("metaKey"); $("#metaAppId").value = metaAppId();
  $("#metaAppBox").hidden = !!S.appCfg?.metaAppId && !isOwner();
  $("#metaConnect").hidden = !metaReady() && !DEMO;
  renderMetaPages(S.meta);
}
function renderMetaPages(m) {
  const box = $("#metaPages");
  if (!m?.connected) { box.innerHTML = metaReady() ? `<p class="muted">${t("meta_not_connected")}</p>` : ""; return; }
  box.innerHTML = `<p class="muted" style="margin:14px 0 4px">${t("meta_auto_hint")}</p>` + m.pages.map((p) => `<div class="ch"><span class="logo fb">f</span><div class="sp"><b class="clip">${esc(p.name)}</b></div><label class="toggle"><input type="checkbox" data-fb="${p.id}" ${p.fbAuto ? "checked" : ""}><span></span></label></div>` +
    (p.ig ? `<div class="ch"><span class="logo ig">◎</span><div class="sp"><b>@${esc(p.ig.username)}</b></div><label class="toggle"><input type="checkbox" data-ig="${p.id}" ${p.igAuto ? "checked" : ""}><span></span></label></div>` : `<p class="muted" style="margin:0 0 6px 48px">${t("no_ig_linked")}</p>`)).join("") +
    `<div class="grid2" style="margin-top:10px"><button class="btn sec" id="metaShareNow">${t("share_now")}</button><button class="btn sec" id="metaRefresh">↻ ${t("refresh")}</button></div>`;
  box.querySelectorAll("[data-fb],[data-ig]").forEach((i) => i.onchange = async () => {
    const pages = m.pages.map((p) => ({ id: p.id, fbAuto: !!box.querySelector(`[data-fb="${p.id}"]`)?.checked, igAuto: !!box.querySelector(`[data-ig="${p.id}"]`)?.checked }));
    try { S.meta = { ...(await metaCall("settings", { pages, autopostRepo: S.repo || m.autopostRepo })), _at: Date.now() }; LS.set("metaCache", JSON.stringify(S.meta)); toast(t("saved") + " ✅"); } catch (e) { toast("❌ " + e.message); }
  });
  $("#metaShareNow").onclick = async () => {
    if (!(await ask(t("share_now_q"), t("share_now_body"), t("share_now")))) return;
    const b = $("#metaShareNow"); busy(b, true);
    try { const r = await metaCall("shareNow"); toast(r.skipped ? r.skipped : (r.results || []).map((x) => `${x.ok ? "✅" : "❌"} ${x.where}`).join(" · "), 7000); } catch (e) { toast("❌ " + e.message, 6000); }
    busy(b, false);
  };
  $("#metaRefresh").onclick = async () => { renderMetaPages(await metaStatus(true, true)); };
}
$("#metaSave").onclick = async () => {
  if (DEMO) return toast(t("demo_only"));
  LS.set("metaUrl", $("#metaUrl").value.trim()); LS.set("metaKey", $("#metaKey").value.trim());
  const id = $("#metaAppId").value.trim(); LS.set("metaAppId", id); if (id && isOwner()) saveAppConfig({ metaAppId: id }).catch(() => {});
  const b = $("#metaSave"); busy(b, true, t("checking"));
  try { const m = await metaStatus(true, true); if (!m) throw new Error(S.metaErr || t("meta_bad_reply")); toast("✅ " + t(m.connected ? "meta_ok_connected" : "meta_ok")); renderMetaPages(m); $("#metaConnect").hidden = false; }
  catch (e) { toast("❌ " + e.message, 6000); }
  busy(b, false);
};
/* Facebook's own login page; it sends you back here with a short token, which the bridge turns into Page tokens */
$("#metaConnect").onclick = () => {
  if (DEMO) return toast(t("demo_only"));
  if (!metaAppId()) return toast(t("meta_need_app"), 5000);
  const back = location.origin + location.pathname;
  location.href = `https://www.facebook.com/dialog/oauth?client_id=${encodeURIComponent(metaAppId())}&redirect_uri=${encodeURIComponent(back)}&response_type=token&state=bh&scope=${META_SCOPES}`;
};
$("#metaTokenUse").onclick = () => connectMeta($("#metaToken").value.trim(), $("#metaTokenUse"));
async function connectMeta(token, btn) {
  if (!token) return;
  busy(btn, true, t("checking"));
  try { const m = await metaCall("connect", { userToken: token }); S.meta = { ...m, _at: Date.now() }; LS.set("metaCache", JSON.stringify(S.meta));
    if (S.repo) metaCall("settings", { autopostRepo: S.repo, pages: m.pages.map((p) => ({ id: p.id, fbAuto: p.fbAuto, igAuto: p.igAuto })) }).catch(() => {});
    toast("✅ " + t("meta_connected", { n: numLoc(m.pages.length) }), 5000); renderMetaPages(S.meta); }
  catch (e) { toast("❌ " + e.message, 7000); }
  busy(btn, false);
}
function handleFacebookReturn() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (!h.get("access_token") || h.get("state") !== "bh") { if (h.get("error_description")) toast("Facebook: " + h.get("error_description"), 6000); return false; }
  history.replaceState(null, "", location.pathname + location.search);
  go("me"); const d = $("#sec-connect"); if (d) d.open = true;
  connectMeta(h.get("access_token"), $("#metaConnect"));
  return true;
}

/* ---------- demo ---------- */
function demoMeta(action) {
  const pages = [{ id: "p1", name: "SH Bappy Design", ig: { id: "i1", username: "shbappy.design" }, fbAuto: true, igAuto: true, fbFollowers: 1840, igFollowers: 3260, igPosts: 142 }];
  if (action === "status" || action === "settings" || action === "connect") return Promise.resolve({ ok: true, connected: true, pages, lastShared: todayISO(), lastLog: [] });
  if (action === "comments") return Promise.resolve({ ok: true, comments: [
    { platform: "instagram", page: "p1", where: "@shbappy.design", id: "c1", who: "@nusrat.creates", text: "এই কালার কম্বিনেশনটা দারুণ! কোন font ব্যবহার করেছেন?", time: new Date(Date.now() - 40 * 60000).toISOString(), post: "Variable fonts for scalable brand typography" },
    { platform: "facebook", page: "p1", where: "SH Bappy Design", id: "c2", who: "Rahim Uddin", text: "Do you take freelance logo projects?", time: new Date(Date.now() - 5 * 3600000).toISOString(), post: "Two typefaces are enough", replies: 1 }] });
  if (action === "post") return Promise.resolve({ ok: true, results: [{ ok: true, where: "SH Bappy Design", platform: "facebook" }] });
  return Promise.resolve({ ok: true });
}
