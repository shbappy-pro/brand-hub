/* Brand Hub: a free phone app to run your personal brand from GitHub.
   Everything talks straight to api.github.com (your token), your own Google Sheet
   (your Apps Script) and Telegram. No server, no tracking. Secrets stay on this phone. */
"use strict";

const WF = "daily-post.yml";
const DEMO = new URLSearchParams(location.search).has("demo");
const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
const LS = {
  get: (k, d = "") => localStorage.getItem((DEMO ? "demo_" : "") + k) ?? d,
  set: (k, v) => { localStorage.setItem((DEMO ? "demo_" : "") + k, v); window.onLSChange?.(k); },
  del: (k) => { localStorage.removeItem((DEMO ? "demo_" : "") + k); window.onLSChange?.(k); },
};
const DEFAULT_PROFILE = { name: "", title: "", appName: "Brand Hub", accent: "#C8FF00", linkedin: "", site: "", avatar: "", googleClientId: "", updated: 0 };
const S = {
  token: LS.get("token"), repo: LS.get("repo"), branch: "main", lang: LS.get("lang", "en"),
  profile: { ...DEFAULT_PROFILE, ...JSON.parse(LS.get("profile", "{}")) },
  avatarData: LS.get("avatarData"),
  sheet: { url: LS.get("sheetUrl"), key: LS.get("sheetKey"), tab: LS.get("sheetTab") },
  history: [], repos: null, reposAt: 0, charts: {}, cronText: null, cronSha: null, cfgSha: null, P: {},
};
if (DEMO) Object.assign(S, { token: "demo", repo: "demo-user/linkedin-autopost", sheet: { url: "demo", key: "demo", tab: "" } });

/* ---------------- i18n ---------------- */
function t(key, vars) {
  let s = (I18N[S.lang] && I18N[S.lang][key]) ?? I18N.en[key] ?? key;
  if (vars) for (const k in vars) s = s.replaceAll(`{${k}}`, vars[k]);
  return s;
}
function applyI18n() {
  document.documentElement.lang = S.lang;
  $$("[data-t]").forEach((el) => { el.textContent = t(el.dataset.t); });
  $("#projSearch").placeholder = t("search_projects");
  $("#qText").placeholder = t("post_placeholder");
  $("#aiInput").placeholder = t("ai_placeholder");
  $$("#langSeg button").forEach((b) => b.classList.toggle("on", b.dataset.l === S.lang));
}
function setLang(l) {
  S.lang = l; LS.set("lang", l); applyI18n();
  const v = document.querySelector(".view.on")?.id.slice(2);
  if (v && VIEW_TITLES[v]) go(v);
}
$$("#langSeg button").forEach((b) => b.onclick = () => setLang(b.dataset.l));

/* ---------------- helpers ---------------- */
const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const b64enc = (str) => { const u = new TextEncoder().encode(str); let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
const b64dec = (b) => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\n/g, "")), (c) => c.charCodeAt(0)));
const loc = () => (S.lang === "bn" ? "bn-BD" : "en-GB");
const fmt = (d, opt) => new Date(d).toLocaleString(loc(), opt);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function ago(d) {
  const m = Math.round((Date.now() - new Date(d)) / 60000);
  if (m < 1) return t("just_now");
  if (m < 60) return t("min_ago", { n: m });
  const h = Math.round(m / 60);
  return h < 24 ? t("hour_ago", { n: h }) : t("day_ago", { n: Math.round(h / 24) });
}
function toast(msg, ms = 3200) {
  const el = $("#toast"); el.textContent = msg; el.classList.add("on");
  clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.remove("on"), ms);
}
function ask(title, body, yes) {
  return new Promise((res) => {
    $("#cTitle").textContent = title; $("#cBody").textContent = body || "";
    $("#cYes").textContent = yes || t("yes"); $("#cNo").textContent = t("cancel");
    $("#confirm").classList.add("on");
    const done = (v) => { $("#confirm").classList.remove("on"); $("#cYes").onclick = $("#cNo").onclick = null; res(v); };
    $("#cYes").onclick = () => done(true); $("#cNo").onclick = () => done(false);
  });
}
/* bottom sheet: openSheet(title, html, onMount) */
function openSheet(title, html, onMount) {
  $("#sheetTitle").textContent = title; $("#sheetBody").innerHTML = html;
  $("#sheet").classList.add("on"); $("#sheet").setAttribute("aria-hidden", "false");
  onMount && onMount($("#sheetBody"));
}
function closeSheet() { $("#sheet").classList.remove("on"); $("#sheet").setAttribute("aria-hidden", "true"); }
$("#sheetClose").onclick = closeSheet;
$("#sheet").addEventListener("click", (e) => { if (e.target.id === "sheet") closeSheet(); });
/* money + numbers */
function money(n, sign) {
  const v = Math.round(Math.abs(n || 0)).toLocaleString(S.lang === "bn" ? "bn-BD" : "en-IN");
  return (sign && n < 0 ? "−" : sign && n > 0 ? "+" : "") + "৳" + v;
}
const numLoc = (n) => Number(n || 0).toLocaleString(S.lang === "bn" ? "bn-BD" : "en-IN");
function countUp(el, to, f = numLoc) {
  if (!el) return;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce || !isFinite(to)) { el.textContent = f(to); return; }
  const from = Number(el.dataset.v || 0), t0 = performance.now(), d = 700; el.dataset.v = to;
  const step = (now) => { const k = Math.min(1, (now - t0) / d), e = 1 - Math.pow(1 - k, 3); el.textContent = f(from + (to - from) * e); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
const todayISO = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
function busy(btn, on, label) {
  if (!btn) return;
  if (on) { btn.dataset.l = btn.innerHTML; btn.innerHTML = `<span class="spin"></span> ${label || ""}`; btn.disabled = true; }
  else { if (btn.dataset.l) btn.innerHTML = btn.dataset.l; btn.disabled = false; }
}
function initials(name) { return (name || "?").trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase() || "?"; }
function inkFor(hex) {
  const h = hex.replace("#", ""); const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.substr(i, 2), 16) / 255);
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b; return L > 0.55 ? "#101010" : "#FFFFFF";
}
async function pool(items, n, fn) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]).catch(() => null); } }));
  return out;
}

/* ---------------- GitHub ---------------- */
class ApiError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
async function gh(method, path, body) {
  if (DEMO) return demoGh(method, path, body);
  if (!S.token) throw new ApiError(401, "no token");
  const r = await fetch(`https://api.github.com${path}`, {
    method, cache: "no-store", body: body ? JSON.stringify(body) : undefined,
    headers: { Authorization: `Bearer ${S.token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
  });
  if (r.status === 204) return null;
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, data.message || `HTTP ${r.status}`);
  return data;
}
const ghSoft = (m, p, b) => gh(m, p, b).catch((e) => (e.status === 404 || e.status === 403 || e.status === 409 ? null : Promise.reject(e)));
const api = (m, p, b) => gh(m, `/repos/${S.repo}${p}`, b);
async function getFile(path, repo = S.repo, ref) {
  try { return await gh("GET", `/repos/${repo}/contents/${path}${ref ? `?ref=${ref}` : ""}`); }
  catch (e) { if (e.status === 404) return null; throw e; }
}
const putFile = (path, b64, message, sha, repo = S.repo) =>
  gh("PUT", `/repos/${repo}/contents/${path}`, { message, content: b64, ...(sha ? { sha } : {}) });
const delFile = (path, sha, message, repo = S.repo) => gh("DELETE", `/repos/${repo}/contents/${path}`, { message, sha });
function explain(e) {
  if (e.status === 401) return t("err_401");
  if (e.status === 403) return t("err_403");
  if (e.status === 404) return t("err_404");
  if (e.status === 409 || e.status === 422) return t("err_409");
  return t("err_generic") + " " + (e.message || e);
}
async function getRepos(force) {
  if (!force && S.repos && Date.now() - S.reposAt < 60000) return S.repos;
  S.repos = await gh("GET", "/user/repos?affiliation=owner,collaborator&sort=pushed&per_page=100");
  S.reposAt = Date.now();
  if (!S.repo) {
    for (const r of S.repos.slice(0, 30)) {
      if (await ghSoft("GET", `/repos/${r.full_name}/actions/workflows/${WF}`)) { S.repo = r.full_name; LS.set("repo", S.repo); break; }
    }
  }
  return S.repos;
}
function appRepo() {
  const h = location.hostname;
  if (h.endsWith(".github.io")) {
    const owner = h.split(".")[0], seg = location.pathname.split("/").filter(Boolean)[0];
    return seg && !seg.includes(".") ? `${owner}/${seg}` : `${owner}/${h}`;
  }
  return S.repo;
}
const APP_DIR = "docs";
const raw = (repo, branch, path) => `https://raw.githubusercontent.com/${repo}/${branch}/${path}`;

/* ---------------- profile & theme ---------------- */
function applyProfile() {
  const p = S.profile;
  document.documentElement.style.setProperty("--acc", p.accent);
  document.documentElement.style.setProperty("--acc-ink", inkFor(p.accent));
  document.title = p.appName || "Brand Hub";
  $("#meName").textContent = p.name || t("welcome"); $("#meTitle").textContent = p.title || "";
  const src = S.avatarData || (p.avatar ? p.avatar : "");
  ["#meBtn", "#setAvatar"].forEach((sel) => {
    const el = $(sel); if (!el) return;
    el.innerHTML = src ? `<img src="${esc(src)}" alt="">` : esc(initials(p.name));
  });
  if (window.Chart) { Chart.defaults.color = "#A3A3A0"; Chart.defaults.borderColor = "rgba(255,255,255,.07)"; Chart.defaults.font.family = "system-ui, sans-serif"; }
}
async function loadRemoteProfile() {
  if (DEMO) return;
  try {
    // app.json = settings for everyone who opens this app (public Google Client ID)
    const ac = await fetch("app.json", { cache: "no-store" }).then((x) => (x.ok ? x.json() : {})).catch(() => ({}));
    const r = await fetch("profile.json", { cache: "no-store" });
    const remote = r.ok ? await r.json() : {};
    S.appCfg = { ...ac, googleClientId: ac.googleClientId || remote.googleClientId || "" };
    // profile.json is the OWNER's profile: only the owner's devices use it, other users keep their own
    if (isOwner() && (remote.updated || 0) > (S.profile.updated || 0)) {
      S.profile = { ...DEFAULT_PROFILE, ...remote }; LS.set("profile", JSON.stringify(S.profile));
      if (remote.avatar) { S.avatarData = ""; LS.del("avatarData"); }
      applyProfile();
    }
  } catch (e) { /* offline or first run */ }
}
const isOwner = () => LS.get("isOwner") === "1";
/* app.json = public settings shared with everyone who opens this app (owner writes it) */
async function saveAppConfig(patch) {
  S.appCfg = { ...(S.appCfg || {}), ...patch };
  const repo = appRepo(); if (!repo || DEMO || !S.token || !isOwner()) return false;
  const f = await getFile(`${APP_DIR}/app.json`, repo);
  let cur = {}; try { cur = f ? JSON.parse(b64dec(f.content)) : {}; } catch (e) { /* new */ }
  await putFile(`${APP_DIR}/app.json`, b64enc(JSON.stringify({ ...cur, ...patch }, null, 2)), "app: shared settings", f?.sha, repo);
  return true;
}
const deviceId = () => { let d = localStorage.getItem("deviceId"); if (!d) { d = uid(); localStorage.setItem("deviceId", d); } return d; };
function setOwner(login) {
  const repo = appRepo(); LS.set("isOwner", repo && login && repo.split("/")[0].toLowerCase() === login.toLowerCase() ? "1" : "0");
}
async function saveProfileRemote() {
  const repo = appRepo(); if (!repo || DEMO || !isOwner()) return;
  const files = [];
  if (S.avatarData && S.avatarData.startsWith("data:")) {
    const ex = await getFile(`${APP_DIR}/avatar.jpg`, repo);
    await putFile(`${APP_DIR}/avatar.jpg`, S.avatarData.split(",")[1], "profile: update photo", ex?.sha, repo);
    S.profile.avatar = `avatar.jpg?v=${Date.now()}`; files.push("avatar");
  }
  S.profile.updated = Date.now();
  const ex = await getFile(`${APP_DIR}/profile.json`, repo);
  await putFile(`${APP_DIR}/profile.json`, b64enc(JSON.stringify(S.profile, null, 2)), "profile: update from app", ex?.sha, repo);
  LS.set("profile", JSON.stringify(S.profile));
}
function resizeImage(file, size, type = "image/jpeg") {
  return new Promise((res, rej) => {
    const img = new Image(); const fr = new FileReader();
    fr.onload = () => { img.src = fr.result; }; fr.onerror = rej;
    img.onload = () => {
      const c = document.createElement("canvas"); c.width = c.height = size; const x = c.getContext("2d");
      const s = Math.min(img.width, img.height); x.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      res(c.toDataURL(type, 0.9));
    };
    img.onerror = rej; fr.readAsDataURL(file);
  });
}

/* ---------------- navigation ---------------- */
const VIEW_TITLES = { home: "nav_home", projects: "nav_projects", content: "nav_content", me: "nav_me", ai: "ai_assistant" };
const NAV_OF = { project: "projects", file: "projects" };
const LOADERS = { home: () => loadHome(), projects: () => loadProjects(), content: () => loadAutopost(), me: () => loadSettings(), ai: () => loadAI() };
function showView(id) {
  $$(".view").forEach((v) => v.classList.toggle("on", v.id === "v-" + id));
  const navId = NAV_OF[id] || id;
  $$("nav [data-go]").forEach((b) => b.classList.toggle("on", b.dataset.go === navId));
  document.body.classList.toggle("ai-mode", id === "ai");
  $("#hdrTitle").textContent = t(VIEW_TITLES[navId] || "nav_home");
  $("#hdrSub").textContent = id === "home" ? (S.profile.appName || "Brand Hub") : fmt(new Date(), { weekday: "long", day: "numeric", month: "long" });
  scrollTo({ top: 0 });
}
function go(view) { const cur = document.querySelector(".view.on")?.id.slice(2); if (view === "ai" && cur && cur !== "ai") S.prevView = cur; closeSheet(); showView(view); LOADERS[view]?.(); }
$$("nav [data-go]").forEach((b) => b.addEventListener("click", () => go(b.dataset.go)));
document.addEventListener("click", (e) => {
  const g = e.target.closest("[data-goto]"); if (!g) return;
  go(g.dataset.goto);
  if (g.dataset.open) { const d = document.getElementById(g.dataset.open); if (d) { d.open = true; setTimeout(() => d.scrollIntoView({ behavior: "smooth", block: "start" }), 120); } }
});
$("#meBtn").onclick = () => go("me");
$("#aiBack").onclick = () => go(S.prevView && LOADERS[S.prevView] ? S.prevView : "home");

/* ---------------- charts ---------------- */
function chart(id, cfg) {
  if (!window.Chart) return;
  S.charts[id]?.destroy();
  S.charts[id] = new Chart($("#" + id), { ...cfg, options: { responsive: true, maintainAspectRatio: false, animation: { duration: 700, easing: "easeOutQuart" },
    plugins: { legend: { display: cfg.legend ?? false, position: "bottom", labels: { boxWidth: 10, boxHeight: 10 } } }, ...(cfg.options || {}) } });
}
const runOk = (r) => r.conclusion === "success";
const runBad = (r) => ["failure", "timed_out", "startup_failure"].includes(r.conclusion);
function runLabel(r) {
  if (r.status !== "completed") return `<span class="pill run"><span class="spin" style="width:10px;height:10px"></span>${t("running")}</span>`;
  return runOk(r) ? `<span class="pill ok"><span class="dot"></span>${t("success")}</span>`
    : runBad(r) ? `<span class="pill bad"><span class="dot"></span>${t("failed")}</span>` : `<span class="pill"><span class="dot"></span>${esc(r.conclusion)}</span>`;
}

