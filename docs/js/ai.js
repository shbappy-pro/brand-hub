/* ================= AI ASSISTANT =================
   Two honest ways to use AI:
   1) In-app chat with an API key you own (Gemini/Groq/OpenRouter are free; OpenAI/Claude keys are paid).
   2) "Continue in ChatGPT / Claude / Gemini": opens the official app with your question filled in,
      where you are already logged in with your own email (free or paid plan). */
const AI_PROVIDERS = {
  builtin: { name: "Free AI (no login, no key)", model: "", link: "" },
  gemini: { name: "Google Gemini (free key)", model: "", link: "https://aistudio.google.com/apikey" },
  groq: { name: "Groq (free key)", model: "llama-3.3-70b-versatile", link: "https://console.groq.com/keys", url: "https://api.groq.com/openai/v1/chat/completions" },
  openrouter: { name: "OpenRouter (free models)", model: "meta-llama/llama-3.3-70b-instruct:free", link: "https://openrouter.ai/keys", url: "https://openrouter.ai/api/v1/chat/completions" },
  openai: { name: "OpenAI / ChatGPT API (paid key)", model: "gpt-4o-mini", link: "https://platform.openai.com/api-keys", url: "https://api.openai.com/v1/chat/completions" },
  anthropic: { name: "Anthropic / Claude API (paid key)", model: "claude-haiku-5-5", link: "https://console.anthropic.com/settings/keys" },
};
const AI = {
  prov: LS.get("aiProv", LS.get("aiKey") ? "gemini" : "builtin"), key: LS.get("aiKey"), model: LS.get("aiModel"),
  ctx: JSON.parse(LS.get("aiCtx", '{"projects":false}')),
  msgs: JSON.parse(LS.get("aiMsgs", "[]")), busy: false,
};
if (DEMO && !AI.key) AI.key = "demo";

function loadAI() {
  renderCtx(); renderAISetup(); renderMsgs();
  $("#aiOpen").innerHTML = `<button data-open="chatgpt">↗ ChatGPT</button><button data-open="claude">↗ Claude</button><button data-open="gemini">↗ Gemini</button>${AI.msgs.length ? `<button data-open="clear">🗑 ${t("clear_chat")}</button>` : ""}`;
  $$("#aiOpen [data-open]").forEach((b) => b.onclick = () => openIn(b.dataset.open));
}
function renderCtx() {
  const items = [["projects", "📦 " + t("ctx_projects")]];
  $("#aiCtx").innerHTML = `<span class="muted" style="width:100%">${t("ai_can_see")}</span>` + items.map(([k, l]) => `<button data-ctx="${k}" class="${AI.ctx[k] ? "on" : ""}" aria-pressed="${AI.ctx[k]}">${l}</button>`).join("");
  $$("#aiCtx [data-ctx]").forEach((b) => b.onclick = () => { AI.ctx[b.dataset.ctx] = !AI.ctx[b.dataset.ctx]; LS.set("aiCtx", JSON.stringify(AI.ctx)); renderCtx(); });
}
function renderAISetup() {
  if (AI.prov === "builtin") {
    $("#aiSetup").innerHTML = `<div class="row" style="margin-bottom:8px;flex-wrap:wrap"><span class="pill acc">✨ ${t("ai_builtin_on")}</span><span class="muted" style="font-size:12px">${t("ai_free_note")}</span></div>`;
    return;
  }
  $("#aiSetup").innerHTML = aiReady() ? "" : `<div class="card glow"><h3>✨ ${t("ai_setup_title")}</h3><p class="muted" style="margin-top:0">${t("ai_setup_short")}</p>
    <button class="btn pri" id="aiConnect">${t("connect_gemini")}</button></div>`;
  if ($("#aiConnect")) $("#aiConnect").onclick = connectGemini;
}
/* "Connect my Gemini": AI Studio opens where the user is already signed in with Google → Create key → Copy → Paste here */
function connectGemini() {
  openSheet(t("connect_gemini"), `<ol class="guide"><li>${t("cg_1")}</li><li>${t("cg_2")}</li><li>${t("cg_3")}</li></ol>
    <a class="btn sec" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">${t("cg_open")} ↗</a>
    <button class="btn pri" id="cgPaste" style="margin-top:10px">📋 ${t("cg_paste")}</button>
    <input type="password" id="cgKey" placeholder="AIza…" style="margin-top:10px" autocapitalize="off">
    <p class="muted" id="cgMsg">${t("cg_note")}</p>`, () => {
    const use = async (k) => {
      k = (k || "").trim();
      if (!/^AIza[0-9A-Za-z_\-]{30,}$/.test(k)) { $("#cgMsg").textContent = t("cg_bad"); $("#cgKey").focus(); return; }
      AI.prov = "gemini"; AI.key = k; AI.model = ""; LS.set("aiProv", "gemini"); LS.set("aiKey", k); LS.set("aiModel", "");
      $("#cgMsg").textContent = t("checking");
      try { await callAI("Reply with exactly: OK", [{ role: "user", text: "ping" }]); closeSheet(); toast(t("cg_done"), 4000); loadAI(); }
      catch (e) { $("#cgMsg").textContent = "❌ " + (e.message || e); }
    };
    $("#cgPaste").onclick = async () => { try { use(await navigator.clipboard.readText()); } catch (e) { $("#cgMsg").textContent = t("cg_manual"); $("#cgKey").focus(); } };
    $("#cgKey").oninput = () => { if (/^AIza.{30,}$/.test($("#cgKey").value.trim())) use($("#cgKey").value); };
  });
}
function mdLite(s) {
  return esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, "<code>$1</code>").replace(/^#{1,4}\s*(.+)$/gm, "<b>$1</b>").replace(/^\s*[-*]\s+/gm, "• ");
}
function renderMsgs() {
  const box = $("#aiMsgs");
  if (!AI.msgs.length) {
    const sug = ["ai_s2", "ai_s5", "ai_s6", "ai_s7"].map((k) => t(k));
    box.innerHTML = `<div class="msg bot">${esc(t("ai_hello", { n: S.profile.name ? " " + S.profile.name.split(" ")[0] : "" }))}</div><div class="suggest">${sug.map((q) => `<button data-sug="${esc(q)}">${esc(q)}</button>`).join("")}</div>`;
    box.querySelectorAll("[data-sug]").forEach((b) => b.onclick = () => aiAsk(b.dataset.sug));
    return;
  }
  box.innerHTML = AI.msgs.map((m, i) => `<div class="msg ${m.role === "user" ? "me" : "bot"}${m.err ? " err" : ""}">${m.role === "user" ? esc(m.text) : mdLite(m.text)}${m.err && m.connect ? `<div class="tools"><button class="chip" data-connect="1">✨ ${t("connect_gemini")}</button></div>` : ""}${m.role !== "user" && !m.err ? `<div class="tools"><button class="chip" data-copy="${i}">${t("copy")}</button><button class="chip" data-cont="${i}">↗ Claude</button></div>` : ""}</div>`).join("")
    + (AI.busy ? `<div class="msg bot typing"><span></span><span></span><span></span></div>` : "");
  box.querySelectorAll("[data-connect]").forEach((b) => b.onclick = () => connectGemini());
  box.querySelectorAll("[data-copy]").forEach((b) => b.onclick = () => navigator.clipboard.writeText(AI.msgs[b.dataset.copy].text).then(() => toast(t("copied"))));
  box.querySelectorAll("[data-cont]").forEach((b) => b.onclick = () => openIn("claude", AI.msgs[b.dataset.cont - 1]?.text));
  setTimeout(() => scrollTo({ top: document.body.scrollHeight, behavior: "smooth" }), 50);
}

/* what the AI is allowed to see — only the switches you turned on */
async function aiContext() {
  const parts = [];
  if (AI.ctx.projects && S.repos) parts.push(`GITHUB PROJECTS: ${S.repos.slice(0, 20).map((r) => `${r.name}${r.description ? " (" + r.description + ")" : ""}`).join("; ")}` +
    (S.feed.length ? `\nRecent activity: ${S.feed.slice(0, 10).map((e) => `${e.icon} ${e.t} ${e.s}`).join("; ")}` : ""));
  return parts.join("\n\n");
}
function systemPrompt(ctx) {
  const p = S.profile;
  return `You are the assistant inside "${p.appName || "Brand Hub"}", a personal app for ${p.name || "the user"}${p.title ? `, ${p.title}` : ""}. ` +
    `Help with personal branding: LinkedIn/Facebook posts, portfolio, GitHub projects and content ideas. Be practical, warm and concise; use short lists. ` +
    `Reply in the same language the user writes in (Bangla script if they write Bangla or Banglish). ` +
    `Today is ${todayISO()}.` + (ctx ? `\n\nData the user chose to share:\n${ctx}` : "");
}

async function aiAsk(text) {
  text = (text || "").trim(); if (!text || AI.busy) return;
  if (!aiReady()) { AI.msgs.push({ role: "user", text }); AI.msgs.push({ role: "bot", text: t("ai_no_key"), err: true }); renderMsgs(); return; }
  AI.msgs.push({ role: "user", text }); AI.busy = true; renderMsgs(); loadAI();
  try {
    const reply = await callAI(systemPrompt(await aiContext()), AI.msgs.filter((m) => !m.err).slice(-12));
    AI.msgs.push({ role: "bot", text: reply.trim() });
  } catch (e) { AI.msgs.push({ role: "bot", text: (e.limit ? "" : t("ai_error") + " ") + (e.message || e), err: true }); }
  AI.busy = false; AI.msgs = AI.msgs.slice(-40); LS.set("aiMsgs", JSON.stringify(AI.msgs)); loadAI();
}
async function geminiModel() {
  if (AI.model) return AI.model;
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(AI.key)}&pageSize=200`);
  const d = await r.json(); if (!r.ok) throw new Error(d.error?.message || "Gemini key error");
  const ok = (d.models || []).filter((m) => (m.supportedGenerationMethods || []).includes("generateContent") && /flash/.test(m.name) && !/image|tts|audio|live|exp|lite/.test(m.name))
    .map((m) => m.name.replace("models/", "")).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  AI.model = ok[0] || "gemini-2.0-flash"; LS.set("aiModel", AI.model); return AI.model;
}
const proxyUrl = () => S.appCfg?.aiProxyUrl || "";
const aiReady = () => AI.prov === "builtin" || !!AI.key;
async function callAI(system, history) {
  if (DEMO) { await sleep(900); return t("ai_demo_reply"); }
  if (AI.prov === "builtin") {
    // 1) the owner's shared Gemini (if set up), 2) otherwise or when today's share is used up: free Pollinations AI
    if (proxyUrl()) {
      try {
        const r = await fetch(proxyUrl(), { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ system, device: deviceId(), messages: history.map((m) => ({ role: m.role === "user" ? "user" : "model", text: m.text })) }) });
        const d = await r.json();
        if (d.ok) { AI.via = "gemini"; return d.text; }
      } catch (e) { /* fall through to the free fallback */ }
    }
    return freeAI(system, history);
  }
  const P = AI_PROVIDERS[AI.prov], model = AI.model || P.model;
  const msgs = history.map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: m.text }));
  if (AI.prov === "gemini") {
    const mdl = await geminiModel();
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${mdl}:generateContent?key=${encodeURIComponent(AI.key)}`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: msgs.map((m) => ({ role: m.role === "user" ? "user" : "model", parts: [{ text: m.content }] })) }) });
    const d = await r.json(); if (!r.ok) throw new Error(d.error?.message || r.status);
    return d.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") || "…";
  }
  if (AI.prov === "anthropic") {
    const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": AI.key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" },
      body: JSON.stringify({ model, max_tokens: 1200, system, messages: msgs }) });
    const d = await r.json(); if (!r.ok) throw new Error(d.error?.message || r.status);
    return (d.content || []).map((c) => c.text || "").join("");
  }
  const r = await fetch(P.url, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${AI.key}`, ...(AI.prov === "openrouter" ? { "X-Title": "Brand Hub" } : {}) },
    body: JSON.stringify({ model, messages: [{ role: "system", content: system }, ...msgs], max_tokens: 1200 }) });
  const d = await r.json(); if (!r.ok) throw new Error(d.error?.message || r.status);
  return d.choices?.[0]?.message?.content || "…";
}

/* hand-off to the official apps (uses your own login there) */
async function openIn(where, text) {
  if (where === "clear") { AI.msgs = []; LS.set("aiMsgs", "[]"); return loadAI(); }
  let q = (text || $("#aiInput").value || [...AI.msgs].reverse().find((m) => m.role === "user")?.text || "").trim();
  if (!q) { $("#aiInput").focus(); return toast(t("type_first")); }
  const ctx = await aiContext(); if (ctx) q += `\n\n---\n${ctx.slice(0, 1800)}`;
  const enc = encodeURIComponent(q);
  if (where === "chatgpt") return window.open(`https://chatgpt.com/?q=${enc}`, "_blank", "noopener");
  if (where === "claude") return window.open(`https://claude.ai/new?q=${enc}`, "_blank", "noopener");
  try { await navigator.clipboard.writeText(q); toast(t("copied_paste"), 4500); } catch (e) { /* ignore */ }
  window.open("https://gemini.google.com/app", "_blank", "noopener");
}

/* composer */
const aiIn = $("#aiInput");
aiIn.addEventListener("input", () => { aiIn.style.height = "auto"; aiIn.style.height = Math.min(140, aiIn.scrollHeight) + "px"; });
aiIn.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !matchMedia("(pointer:coarse)").matches) { e.preventDefault(); $("#aiSend").click(); } });
$("#aiSend").onclick = () => { const v = aiIn.value; aiIn.value = ""; aiIn.style.height = "auto"; aiAsk(v); };

/* settings (in Me) */
function loadAISettings() {
  $("#aiShared").hidden = !isOwner(); $("#aiProxy").value = proxyUrl();
  $("#aiKeyRow").hidden = AI.prov === "builtin";
  $("#aiProv").innerHTML = Object.entries(AI_PROVIDERS).filter(([k]) => k !== "builtin" || proxyUrl()).map(([k, p]) => `<option value="${k}" ${k === AI.prov ? "selected" : ""}>${p.name}</option>`).join("");
  $("#aiKey").value = DEMO ? "" : AI.key; $("#aiModel").value = AI.model; $("#aiModel").placeholder = AI_PROVIDERS[AI.prov].model || t("auto_pick");
  const P = AI_PROVIDERS[AI.prov]; $("#aiKeyLink").href = P.link; $("#aiKeyLink").textContent = t("get_key", { p: P.name.split(" (")[0] }) + " ↗";
  $("#stAi").textContent = AI.key ? "✓" : ""; $("#stAi").className = "state" + (AI.key ? " ok" : "");
}
$("#aiProv").onchange = () => { AI.prov = $("#aiProv").value; $("#aiKeyRow").hidden = AI.prov === "builtin"; AI.model = ""; $("#aiModel").value = ""; const P = AI_PROVIDERS[AI.prov];
  $("#aiModel").placeholder = P.model || t("auto_pick"); $("#aiKeyLink").href = P.link; $("#aiKeyLink").textContent = t("get_key", { p: P.name.split(" (")[0] }) + " ↗"; };
$("#aiSave").onclick = async () => {
  if (DEMO) return toast(t("demo_only"));
  AI.prov = $("#aiProv").value; AI.key = $("#aiKey").value.trim(); AI.model = $("#aiModel").value.trim();
  LS.set("aiProv", AI.prov); LS.set("aiKey", AI.key); LS.set("aiModel", AI.model);
  if (!aiReady()) { loadAISettings(); return; }
  const btn = $("#aiSave"); busy(btn, true, t("checking"));
  try { const r = await callAI("Reply with exactly: OK", [{ role: "user", text: "ping" }]); $("#aiMsg").textContent = `✅ ${t("ai_works")} (${AI.model || AI_PROVIDERS[AI.prov].model}) · ${r.slice(0, 20)}`; }
  catch (e) { $("#aiMsg").textContent = "❌ " + (e.message || e); }
  busy(btn, false); loadAISettings();
};

$("#aiConnectBtn").onclick = connectGemini;
$("#aiProxySave").onclick = async () => {
  const u = $("#aiProxy").value.trim();
  if (u && !/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(u)) return toast(t("ai_proxy_bad"), 5000);
  const btn = $("#aiProxySave"); busy(btn, true, t("checking"));
  try {
    if (u) { const d = await fetch(u).then((r) => r.json()); if (d.app !== "brand-hub-ai") throw new Error(t("ai_proxy_bad")); }
    await saveAppConfig({ aiProxyUrl: u });
    if (u && !AI.key) { AI.prov = "builtin"; LS.set("aiProv", "builtin"); }
    $("#aiProxyMsg").textContent = "✅ " + t("ai_proxy_saved");
  } catch (e) { $("#aiProxyMsg").textContent = "❌ " + (e.message || e); }
  busy(btn, false); loadAISettings();
};

/* Free AI with no login and no key: Pollinations.ai (open source, anonymous; limited by IP to about 1 question every 15 seconds) */
async function freeAI(system, history) {
  const messages = [{ role: "system", content: system }, ...history.map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: m.text }))];
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await fetch("https://text.pollinations.ai/openai", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "openai", messages, private: true, referrer: "brand-hub" }) }).catch(() => null);
    if (r && r.ok) {
      const raw = await r.text(); let txt = raw;
      try { const d = JSON.parse(raw); txt = d.choices?.[0]?.message?.content ?? raw; } catch (e) { /* plain text answer */ }
      AI.via = "free"; return txt;
    }
    if (r && r.status === 429 && attempt === 0) { await sleep(15000); continue; }   // busy: wait once, then retry
    break;
  }
  throw new Error(t("ai_free_busy"));
}
