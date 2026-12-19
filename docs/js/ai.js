/* ================= AI ASSISTANT =================
   Two honest ways to use AI:
   1) In-app chat with an API key you own (Gemini/Groq/OpenRouter are free; OpenAI/Claude keys are paid).
   2) "Continue in ChatGPT / Claude / Gemini": opens the official app with your question filled in,
      where you are already logged in with your own email (free or paid plan). */
const AI_PROVIDERS = {
  gemini: { name: "Google Gemini (free key)", model: "", link: "https://aistudio.google.com/apikey" },
  groq: { name: "Groq (free key)", model: "llama-3.3-70b-versatile", link: "https://console.groq.com/keys", url: "https://api.groq.com/openai/v1/chat/completions" },
  openrouter: { name: "OpenRouter (free models)", model: "meta-llama/llama-3.3-70b-instruct:free", link: "https://openrouter.ai/keys", url: "https://openrouter.ai/api/v1/chat/completions" },
  openai: { name: "OpenAI / ChatGPT API (paid key)", model: "gpt-4o-mini", link: "https://platform.openai.com/api-keys", url: "https://api.openai.com/v1/chat/completions" },
  anthropic: { name: "Anthropic / Claude API (paid key)", model: "claude-haiku-5-5", link: "https://console.anthropic.com/settings/keys" },
};
const AI = {
  prov: LS.get("aiProv", "gemini"), key: LS.get("aiKey"), model: LS.get("aiModel"),
  ctx: JSON.parse(LS.get("aiCtx", '{"money":false,"work":false,"projects":false}')),
  msgs: JSON.parse(LS.get("aiMsgs", "[]")), busy: false,
};
if (DEMO && !AI.key) AI.key = "demo";

function loadAI() {
  renderCtx(); renderAISetup(); renderMsgs();
  $("#aiOpen").innerHTML = `<button data-open="chatgpt">↗ ChatGPT</button><button data-open="claude">↗ Claude</button><button data-open="gemini">↗ Gemini</button>${AI.msgs.length ? `<button data-open="clear">🗑 ${t("clear_chat")}</button>` : ""}`;
  $$("#aiOpen [data-open]").forEach((b) => b.onclick = () => openIn(b.dataset.open));
}
function renderCtx() {
  const items = [["projects", "📦 " + t("ctx_projects")], ["work", "📋 " + t("ctx_work")], ...(FEAT.money ? [["money", "💰 " + t("ctx_money")]] : [])];
  $("#aiCtx").innerHTML = `<span class="muted" style="width:100%">${t("ai_can_see")}</span>` + items.map(([k, l]) => `<button data-ctx="${k}" class="${AI.ctx[k] ? "on" : ""}" aria-pressed="${AI.ctx[k]}">${l}</button>`).join("");
  $$("#aiCtx [data-ctx]").forEach((b) => b.onclick = () => { AI.ctx[b.dataset.ctx] = !AI.ctx[b.dataset.ctx]; LS.set("aiCtx", JSON.stringify(AI.ctx)); renderCtx(); });
}
function renderAISetup() {
  $("#aiSetup").innerHTML = AI.key ? "" : `<div class="card glow"><h3>✨ ${t("ai_setup_title")}</h3><p class="muted" style="margin-top:0">${t("ai_setup_short")}</p>
    <button class="btn pri" data-goto="me" data-open="sec-ai">${t("ai_setup_btn")}</button></div>`;
}
function mdLite(s) {
  return esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, "<code>$1</code>").replace(/^#{1,4}\s*(.+)$/gm, "<b>$1</b>").replace(/^\s*[-*]\s+/gm, "• ");
}
function renderMsgs() {
  const box = $("#aiMsgs");
  if (!AI.msgs.length) {
    const sug = ["ai_s2", "ai_s5", "ai_s3", "ai_s4", ...(FEAT.money ? ["ai_s1"] : [])].map((k) => t(k));
    box.innerHTML = `<div class="msg bot">${esc(t("ai_hello", { n: S.profile.name ? " " + S.profile.name.split(" ")[0] : "" }))}</div><div class="suggest">${sug.map((q) => `<button data-sug="${esc(q)}">${esc(q)}</button>`).join("")}</div>`;
    box.querySelectorAll("[data-sug]").forEach((b) => b.onclick = () => aiAsk(b.dataset.sug));
    return;
  }
  box.innerHTML = AI.msgs.map((m, i) => `<div class="msg ${m.role === "user" ? "me" : "bot"}${m.err ? " err" : ""}">${m.role === "user" ? esc(m.text) : mdLite(m.text)}${m.role !== "user" && !m.err ? `<div class="tools"><button class="chip" data-copy="${i}">${t("copy")}</button><button class="chip" data-cont="${i}">↗ Claude</button></div>` : ""}</div>`).join("")
    + (AI.busy ? `<div class="msg bot typing"><span></span><span></span><span></span></div>` : "");
  box.querySelectorAll("[data-copy]").forEach((b) => b.onclick = () => navigator.clipboard.writeText(AI.msgs[b.dataset.copy].text).then(() => toast(t("copied"))));
  box.querySelectorAll("[data-cont]").forEach((b) => b.onclick = () => openIn("claude", AI.msgs[b.dataset.cont - 1]?.text));
  setTimeout(() => scrollTo({ top: document.body.scrollHeight, behavior: "smooth" }), 50);
}

/* what the AI is allowed to see — only the switches you turned on */
async function aiContext() {
  const parts = [];
  if (AI.ctx.money && FEAT.money) {
    const key = monthKey(new Date()), m = moneyMonth(key), B = MONEY.data.budget;
    parts.push(`MONEY (${key}, currency ${MONEY.data.currency}): income ${m.in}, expense ${m.out}, balance ${m.in - m.out}` + (B.total ? `, monthly budget ${B.total}` : "") +
      `\nBy category: ${spentByCat(key).map(([c, v]) => `${catInfo(c).name} ${v}${B.cats[c] ? ` (limit ${B.cats[c]})` : ""}`).join(", ") || "none"}` +
      `\nLast month expense: ${moneyMonth(monthKey(new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1))).out}` +
      `\nBills: ${MONEY.data.bills.map((b) => `${b.name} ${b.amount} due day ${b.day}${b.paid?.[key] ? " (paid)" : ""}`).join("; ") || "none"}` +
      `\nGoals: ${MONEY.data.goals.map((g) => `${g.name} ${g.saved}/${g.target}`).join("; ") || "none"}` +
      `\nRecent: ${m.tx.slice(-15).map((x) => `${x.date} ${x.type} ${x.amount} ${catInfo(x.cat, x.type).name}${x.note ? " " + x.note : ""}`).join("; ")}`);
  }
  if (AI.ctx.work && S.sheet.url) {
    try { const d = await sheetData(), a = analyze(d);
      parts.push(`WORK LOG (${d.tab}): today ${a.today}, this week ${a.week}, this month ${a.month}, total ${a.total}.\n` + a.breakdowns.map((b) => `${b.col}: ${b.items.map(([v, c]) => `${v} ${c}`).join(", ")}`).join("\n") +
        `\nLatest entries: ${d.rows.slice(-10).map((r) => r.filter(Boolean).join(" | ")).join("\n")}`);
    } catch (e) { /* skip */ }
  }
  if (AI.ctx.projects && S.repos) parts.push(`GITHUB PROJECTS: ${S.repos.slice(0, 20).map((r) => `${r.name}${r.description ? " (" + r.description + ")" : ""}`).join("; ")}` +
    (S.feed.length ? `\nRecent activity: ${S.feed.slice(0, 10).map((e) => `${e.icon} ${e.t} ${e.s}`).join("; ")}` : ""));
  return parts.join("\n\n");
}
function systemPrompt(ctx) {
  const p = S.profile;
  return `You are the assistant inside "${p.appName || "Brand Hub"}", a personal app for ${p.name || "the user"}${p.title ? `, ${p.title}` : ""}. ` +
    `Help with personal branding (LinkedIn/Facebook posts, portfolio), work planning, and personal money management. Be practical, warm and concise; use short lists. ` +
    `Reply in the same language the user writes in (Bangla script if they write Bangla or Banglish). For money questions give budgeting tips, not investment advice. ` +
    `Today is ${todayISO()}.` + (ctx ? `\n\nData the user chose to share:\n${ctx}` : "");
}

async function aiAsk(text) {
  text = (text || "").trim(); if (!text || AI.busy) return;
  if (!AI.key) { AI.msgs.push({ role: "user", text }); AI.msgs.push({ role: "bot", text: t("ai_no_key"), err: true }); renderMsgs(); return; }
  if (FEAT.money && /money|spend|খরচ|টাকা|budget|বাজেট|taka|khoroch/i.test(text) && !AI.ctx.money && MONEY.data.tx.length) { AI.ctx.money = true; LS.set("aiCtx", JSON.stringify(AI.ctx)); renderCtx(); toast(t("ctx_money_on")); }
  AI.msgs.push({ role: "user", text }); AI.busy = true; renderMsgs(); loadAI();
  try {
    const reply = await callAI(systemPrompt(await aiContext()), AI.msgs.filter((m) => !m.err).slice(-12));
    AI.msgs.push({ role: "bot", text: reply.trim() });
  } catch (e) { AI.msgs.push({ role: "bot", text: t("ai_error") + " " + (e.message || e), err: true }); }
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
async function callAI(system, history) {
  if (DEMO) { await sleep(900); return t("ai_demo_reply"); }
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
  $("#aiProv").innerHTML = Object.entries(AI_PROVIDERS).map(([k, p]) => `<option value="${k}" ${k === AI.prov ? "selected" : ""}>${p.name}</option>`).join("");
  $("#aiKey").value = DEMO ? "" : AI.key; $("#aiModel").value = AI.model; $("#aiModel").placeholder = AI_PROVIDERS[AI.prov].model || t("auto_pick");
  const P = AI_PROVIDERS[AI.prov]; $("#aiKeyLink").href = P.link; $("#aiKeyLink").textContent = t("get_key", { p: P.name.split(" (")[0] }) + " ↗";
  $("#stAi").textContent = AI.key ? "✓" : ""; $("#stAi").className = "state" + (AI.key ? " ok" : "");
}
$("#aiProv").onchange = () => { AI.prov = $("#aiProv").value; AI.model = ""; $("#aiModel").value = ""; const P = AI_PROVIDERS[AI.prov];
  $("#aiModel").placeholder = P.model || t("auto_pick"); $("#aiKeyLink").href = P.link; $("#aiKeyLink").textContent = t("get_key", { p: P.name.split(" (")[0] }) + " ↗"; };
$("#aiSave").onclick = async () => {
  if (DEMO) return toast(t("demo_only"));
  AI.prov = $("#aiProv").value; AI.key = $("#aiKey").value.trim(); AI.model = $("#aiModel").value.trim();
  LS.set("aiProv", AI.prov); LS.set("aiKey", AI.key); LS.set("aiModel", AI.model);
  if (!AI.key) { loadAISettings(); return; }
  const btn = $("#aiSave"); busy(btn, true, t("checking"));
  try { const r = await callAI("Reply with exactly: OK", [{ role: "user", text: "ping" }]); $("#aiMsg").textContent = `✅ ${t("ai_works")} (${AI.model || AI_PROVIDERS[AI.prov].model}) · ${r.slice(0, 20)}`; }
  catch (e) { $("#aiMsg").textContent = "❌ " + (e.message || e); }
  busy(btn, false); loadAISettings();
};
