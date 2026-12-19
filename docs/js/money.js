/* ================= MONEY: income, expense, budget, bills, goals =================
   Local-first: everything is saved on this phone instantly (works offline).
   Optional backup: a PRIVATE GitHub repo of yours gets money.json, merged safely across devices. */
const CATS = {
  expense: [["food", "🍚"], ["transport", "🚌"], ["rent", "🏠"], ["utilities", "⚡"], ["mobile", "📶"], ["shopping", "🛍️"],
    ["health", "💊"], ["family", "👪"], ["education", "📚"], ["fun", "🎬"], ["gifts", "🎁"], ["other", "📦"]],
  income: [["salary", "💼"], ["freelance", "💻"], ["sales", "🛒"], ["bonus", "🎉"], ["gift_in", "🎁"], ["other_in", "💵"]],
};
const CAT_COLORS = ["#C8FF00", "#2FD6B5", "#7CC4FF", "#B79CFF", "#FF9F6B", "#FF6B9A", "#FFD23F", "#7BE07B", "#5EC8E5", "#E58B5E", "#A3A3A0", "#6E8BFF"];
const EMPTY_MONEY = () => ({ v: 1, currency: "৳", tx: [], budget: { total: 0, cats: {} }, bills: [], goals: [], deleted: [], settingsU: 0, updated: 0 });
const MONEY = { data: EMPTY_MONEY(), month: "", tab: "overview", sha: null, pushT: null, pulledAt: 0 };
try { MONEY.data = { ...EMPTY_MONEY(), ...JSON.parse(LS.get("money", "null") || "null") }; } catch (e) { /* fresh */ }
S.moneyRepo = LS.get("moneyRepo");

const monthKey = (d) => (typeof d === "string" ? d.slice(0, 7) : todayISO(d).slice(0, 7));
function catInfo(id, type) {
  const all = [...CATS.expense, ...CATS.income].find((c) => c[0] === id);
  return all ? { id, emoji: all[1], name: t("cat_" + id) } : { id, emoji: type === "income" ? "💵" : "📦", name: id };
}
function moneyMonth(key) {
  const tx = MONEY.data.tx.filter((x) => x.date.startsWith(key));
  const inn = tx.filter((x) => x.type === "income").reduce((s, x) => s + x.amount, 0);
  const out = tx.filter((x) => x.type === "expense").reduce((s, x) => s + x.amount, 0);
  return { tx, in: inn, out };
}
function spentByCat(key) {
  const m = {}; moneyMonth(key).tx.filter((x) => x.type === "expense").forEach((x) => { m[x.cat] = (m[x.cat] || 0) + x.amount; });
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
}
function overCats() {
  const lim = MONEY.data.budget.cats, spent = Object.fromEntries(spentByCat(monthKey(new Date())));
  return Object.entries(lim).filter(([c, l]) => l > 0 && (spent[c] || 0) > l).map(([c, l]) => ({ ...catInfo(c), limit: l, spent: spent[c] }));
}
function dueBills(withinDays) {
  const now = new Date(), key = monthKey(now), today = now.getDate();
  const dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return MONEY.data.bills.filter((b) => !b.paid?.[key]).map((b) => ({ ...b, days: Math.min(b.day, dim) - today })).filter((b) => b.days <= withinDays).sort((a, b) => a.days - b.days);
}

/* ---------- storage + sync ---------- */
function saveMoney(settings) {
  MONEY.data.updated = Date.now(); if (settings) MONEY.data.settingsU = Date.now();
  LS.set("money", JSON.stringify(MONEY.data));
  clearTimeout(MONEY.pushT); MONEY.pushT = setTimeout(pushMoney, 1500);
}
function mergeMoney(a, b) {
  const del = new Set([...(a.deleted || []), ...(b.deleted || [])]);
  const byId = (x, y) => { const m = new Map(); [...x, ...y].forEach((it) => { const o = m.get(it.id); if (!o || (it.u || 0) >= (o.u || 0)) m.set(it.id, it); }); return [...m.values()].filter((it) => !del.has(it.id)); };
  const newer = (a.settingsU || 0) >= (b.settingsU || 0) ? a : b;
  return { ...EMPTY_MONEY(), currency: newer.currency, budget: newer.budget, settingsU: newer.settingsU,
    tx: byId(a.tx || [], b.tx || []).sort((p, q) => (p.date + p.at).localeCompare(q.date + q.at)),
    bills: byId(a.bills || [], b.bills || []), goals: byId(a.goals || [], b.goals || []),
    deleted: [...del].slice(-2000), updated: Math.max(a.updated || 0, b.updated || 0) };
}
async function pullMoney(force) {
  if (!S.moneyRepo || DEMO || (!force && Date.now() - MONEY.pulledAt < 60000)) return;
  try {
    const f = await getFile("money.json", S.moneyRepo);
    MONEY.pulledAt = Date.now();
    if (f) { MONEY.sha = f.sha; MONEY.data = mergeMoney(MONEY.data, JSON.parse(b64dec(f.content))); LS.set("money", JSON.stringify(MONEY.data)); }
    syncLine("ok");
  } catch (e) { syncLine("err", e); }
}
async function pushMoney(retry = true) {
  if (!S.moneyRepo || DEMO) return syncLine();
  syncLine("busy");
  try {
    const res = await putFile("money.json", b64enc(JSON.stringify(MONEY.data)), "money: update from Brand Hub", MONEY.sha, S.moneyRepo);
    MONEY.sha = res.content.sha; LS.set("moneySyncAt", String(Date.now())); syncLine("ok");
  } catch (e) {
    if (retry && (e.status === 409 || e.status === 422)) { MONEY.pulledAt = 0; await pullMoney(true); return pushMoney(false); }
    syncLine("err", e);
  }
}
function syncLine(state, e) {
  const el = $("#mSync"); if (!el) return;
  if (DEMO) { el.textContent = t("demo_data"); return; }
  if (!S.moneyRepo) { el.innerHTML = `🔒 ${t("saved_phone_only")} · <button class="link" data-goto="me" data-open="sec-money">${t("turn_on_backup")}</button>`; return; }
  el.textContent = state === "busy" ? "⏳ " + t("syncing") : state === "err" ? "⚠️ " + t("sync_failed") + " " + (e ? explain(e) : "")
    : "☁️ " + t("backed_up", { r: S.moneyRepo.split("/")[1], a: ago(Number(LS.get("moneySyncAt", String(Date.now())))) });
}

/* ---------- view ---------- */
function setMoneyTab(tab) {
  MONEY.tab = tab;
  $$("#mSeg button").forEach((b) => b.classList.toggle("on", b.dataset.m === tab));
  ["overview", "history", "planner"].forEach((k) => { $("#m-" + k).hidden = k !== tab; });
  renderMoneyTab();
}
$$("#mSeg button").forEach((b) => b.onclick = () => setMoneyTab(b.dataset.m));
$("#mPrev").onclick = () => shiftMonth(-1);
$("#mNext").onclick = () => shiftMonth(1);
function shiftMonth(n) { const [y, m] = MONEY.month.split("-").map(Number); MONEY.month = monthKey(new Date(y, m - 1 + n, 1)); renderMoney(); }
$$("[data-add]").forEach((b) => b.onclick = () => txSheet({ type: b.dataset.add }));
$("#mSearch").oninput = () => renderHistory();

async function loadMoney() {
  if (!MONEY.month) MONEY.month = monthKey(new Date());
  renderMoney(); syncLine("ok");
  await pullMoney(); renderMoney();
}
function renderMoney() {
  const key = MONEY.month, [y, mo] = key.split("-").map(Number);
  $("#mLabel").textContent = fmt(new Date(y, mo - 1, 1), { month: "long", year: "numeric" });
  $("#mNext").disabled = key >= monthKey(new Date());
  const m = moneyMonth(key), bal = m.in - m.out, budget = MONEY.data.budget.total;
  countUp($("#mBalance"), bal, (v) => money(v, true));
  $("#mIn").innerHTML = `↓ ${t("income")} ${money(m.in)}`; $("#mOut").innerHTML = `↑ ${t("expense")} ${money(m.out)}`;
  const pct = budget ? (m.out / budget) * 100 : 0, bar = $("#mBudgetBar");
  bar.style.width = Math.min(100, pct) + "%"; bar.className = pct > 100 ? "over" : pct > 85 ? "near" : "";
  $("#mBudgetTxt").textContent = budget ? (pct > 100 ? t("over_by", { a: money(m.out - budget) }) : t("left_of_budget", { a: money(budget - m.out), b: money(budget) })) : t("set_budget_hint");
  renderMoneyTab();
}
function renderMoneyTab() { ({ overview: renderOverview, history: renderHistory, planner: renderPlanner })[MONEY.tab](); }

function renderOverview() {
  const key = MONEY.month, m = moneyMonth(key), cats = spentByCat(key);
  // insight
  const [y, mo] = key.split("-").map(Number), now = new Date(), isNow = key === monthKey(now);
  const prevKey = monthKey(new Date(y, mo - 2, 1)), dayLimit = isNow ? now.getDate() : 31;
  const prevOut = MONEY.data.tx.filter((x) => x.type === "expense" && x.date.startsWith(prevKey) && Number(x.date.slice(8)) <= dayLimit).reduce((s, x) => s + x.amount, 0);
  const lines = [];
  if (!m.tx.length) lines.push(t("no_tx_month"));
  else {
    if (prevOut) { const d = Math.round(((m.out - prevOut) / prevOut) * 100); lines.push(t(d > 0 ? "insight_more" : "insight_less", { p: Math.abs(d) })); }
    if (isNow && m.out) { const dim = new Date(y, mo, 0).getDate(); lines.push(t("insight_pace", { a: money((m.out / now.getDate()) * dim) })); }
    if (cats[0]) lines.push(t("insight_top", { c: catInfo(cats[0][0]).name, p: Math.round((cats[0][1] / (m.out || 1)) * 100) }));
  }
  $("#mInsight").innerHTML = `<div class="row" style="align-items:flex-start"><span class="emoji">💡</span><div class="sp">${lines.map((l) => `<div style="margin-bottom:4px">${esc(l)}</div>`).join("")}</div></div>
    <button class="btn sec small" style="margin-top:10px" id="mAskAi">✨ ${t("ask_ai_money")}</button>`;
  $("#mAskAi").onclick = () => { go("ai"); aiAsk(t("ai_q_money")); };
  // donut
  $("#mDonutC").textContent = money(m.out);
  chart("chCats", { type: "doughnut", data: { labels: cats.map((c) => catInfo(c[0]).name), datasets: [{ data: cats.length ? cats.map((c) => c[1]) : [1], backgroundColor: cats.length ? CAT_COLORS : ["rgba(255,255,255,.08)"], borderWidth: 0, spacing: 2, borderRadius: 6 }] },
    options: { cutout: "74%", plugins: { legend: { display: false }, tooltip: { enabled: !!cats.length, callbacks: { label: (c) => money(c.raw) } } } } });
  const lim = MONEY.data.budget.cats;
  $("#mCatList").innerHTML = cats.length ? cats.map(([c, v], i) => { const ci = catInfo(c), l = lim[c];
    return `<div class="it"><div class="row"><span class="dot" style="color:${CAT_COLORS[i % CAT_COLORS.length]}"></span><span>${ci.emoji}</span><span class="sp clip">${esc(ci.name)}</span><span class="muted">${Math.round((v / m.out) * 100)}%</span><b class="amt">${money(v)}</b></div>
      ${l ? `<div class="bar thin"><i class="${v > l ? "over" : v > l * 0.85 ? "near" : ""}" style="width:${Math.min(100, (v / l) * 100)}%"></i></div><span class="sub">${t("limit_x", { a: money(l) })}</span>` : ""}</div>`; }).join("")
    : `<div class="empty">${t("no_spending")}</div>`;
  // daily
  const dim = new Date(y, mo, 0).getDate(), days = [...Array(dim)].map((_, i) => `${key}-${String(i + 1).padStart(2, "0")}`);
  chart("chDaily", { type: "bar", data: { labels: days.map((d) => Number(d.slice(8))), datasets: [{ data: days.map((d) => m.tx.filter((x) => x.type === "expense" && x.date === d).reduce((s, x) => s + x.amount, 0)), backgroundColor: S.profile.accent, borderRadius: 4 }] },
    options: { scales: { x: { grid: { display: false }, ticks: { maxTicksLimit: 8, maxRotation: 0 } }, y: { beginAtZero: true, ticks: { maxTicksLimit: 4, callback: (v) => numLoc(v) } } }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => money(c.raw) } } } } });
  // six months
  const six = [...Array(6)].map((_, i) => monthKey(new Date(y, mo - 6 + i, 1))), sm = six.map(moneyMonth);
  chart("chSix", { type: "bar", legend: true, data: { labels: six.map((k) => fmt(k + "-01T00:00", { month: "short" })),
    datasets: [{ label: t("income"), data: sm.map((x) => x.in), backgroundColor: "#7BE07B", borderRadius: 5 }, { label: t("expense"), data: sm.map((x) => x.out), backgroundColor: "#FF6B5E", borderRadius: 5 }] },
    options: { scales: { x: { grid: { display: false } }, y: { beginAtZero: true, ticks: { maxTicksLimit: 4, callback: (v) => numLoc(v) } } }, plugins: { legend: { display: true, position: "bottom", labels: { boxWidth: 10, boxHeight: 10 } }, tooltip: { callbacks: { label: (c) => c.dataset.label + ": " + money(c.raw) } } } } });
}

function renderHistory() {
  const q = $("#mSearch").value.trim().toLowerCase();
  const list = moneyMonth(MONEY.month).tx.filter((x) => !q || (x.note || "").toLowerCase().includes(q) || catInfo(x.cat, x.type).name.toLowerCase().includes(q)).sort((a, b) => (b.date + b.at).localeCompare(a.date + a.at));
  if (!list.length) { $("#mTxList").innerHTML = `<div class="card empty-state"><div class="es-ico">🧾</div><p class="muted">${t(q ? "no_match" : "no_tx_month")}</p><button class="btn pri" data-add2="expense">${t("add_expense")}</button></div>`;
    $("#mTxList").querySelector("[data-add2]").onclick = () => txSheet({ type: "expense" }); return; }
  const groups = {}; list.forEach((x) => (groups[x.date] = groups[x.date] || []).push(x));
  $("#mTxList").innerHTML = Object.entries(groups).map(([d, xs]) => {
    const net = xs.reduce((s, x) => s + (x.type === "income" ? x.amount : -x.amount), 0);
    const label = d === todayISO() ? t("today") : fmt(d + "T00:00", { weekday: "short", day: "numeric", month: "short" });
    return `<div class="daygroup"><span>${label}</span><span>${money(net, true)}</span></div><div class="card list" style="padding:6px 16px">${xs.map((x) => { const c = catInfo(x.cat, x.type);
      return `<button class="item" data-tx="${x.id}"><span class="emoji">${c.emoji}</span><div class="sp"><div class="clip">${esc(x.note || c.name)}</div><div class="muted">${esc(c.name)}</div></div><span class="amt ${x.type === "income" ? "in" : ""}">${x.type === "income" ? "+" : "−"}${money(x.amount)}</span></button>`; }).join("")}</div>`;
  }).join("");
  $$("#mTxList [data-tx]").forEach((b) => b.onclick = () => txSheet({ tx: MONEY.data.tx.find((x) => x.id === b.dataset.tx) }));
}

function renderPlanner() {
  const key = monthKey(new Date()), m = moneyMonth(key), B = MONEY.data.budget, spent = Object.fromEntries(spentByCat(key));
  $("#mBudgetCard").innerHTML = B.total ? `<div class="row"><b class="num sp">${money(B.total - m.out, true)}</b><span class="muted">${t("left_of", { b: money(B.total) })}</span></div>
    <div class="bar"><i class="${m.out > B.total ? "over" : m.out > B.total * 0.85 ? "near" : ""}" style="width:${Math.min(100, (m.out / B.total) * 100)}%"></i></div>
    <div class="brk" style="margin-top:14px">${Object.entries(B.cats).filter(([, l]) => l > 0).map(([c, l]) => { const ci = catInfo(c), s = spent[c] || 0;
      return `<div class="it"><div class="row"><span>${ci.emoji}</span><span class="sp">${esc(ci.name)}</span><span class="muted">${money(s)} / ${money(l)}</span></div><div class="bar thin"><i class="${s > l ? "over" : s > l * 0.85 ? "near" : ""}" style="width:${Math.min(100, (s / l) * 100)}%"></i></div></div>`; }).join("")}</div>`
    : `<p class="muted" style="margin:0 0 10px">${t("budget_empty")}</p><button class="btn pri" id="mBudgetStart">${t("set_budget")}</button>`;
  $("#mBudgetStart") && ($("#mBudgetStart").onclick = budgetSheet);
  const bills = [...MONEY.data.bills].sort((a, b) => a.day - b.day);
  $("#mBills").innerHTML = bills.length ? bills.map((b) => { const paid = b.paid?.[key], c = catInfo(b.cat);
    return `<div class="item"><span class="emoji">${c.emoji}</span><button class="sp plain" data-bill="${b.id}"><div><div class="clip">${esc(b.name)}</div><div class="muted">${money(b.amount)} · ${t("due_day", { d: numLoc(b.day) })}</div></div></button>
      ${paid ? `<span class="pill ok">✓ ${t("paid")}</span>` : `<button class="btn pri small" data-pay="${b.id}">${t("pay")}</button>`}</div>`; }).join("")
    : `<p class="muted" style="margin:0">${t("bills_empty")}</p>`;
  $$("#mBills [data-bill]").forEach((b) => b.onclick = () => billSheet(MONEY.data.bills.find((x) => x.id === b.dataset.bill)));
  $$("#mBills [data-pay]").forEach((b) => b.onclick = () => payBill(MONEY.data.bills.find((x) => x.id === b.dataset.pay)));
  $("#mGoals").innerHTML = MONEY.data.goals.length ? MONEY.data.goals.map((g) => { const p = Math.min(100, (g.saved / g.target) * 100);
    return `<div class="goal"><div class="row"><span class="emoji">${esc(g.emoji || "🎯")}</span><div class="sp"><b>${esc(g.name)}</b><div class="muted">${money(g.saved)} / ${money(g.target)} · ${Math.round(p)}%</div></div><button class="btn sec small" data-goal="${g.id}">+ ${t("add")}</button></div><div class="bar"><i style="width:${p}%"></i></div></div>`; }).join("")
    : `<p class="muted" style="margin:0">${t("goals_empty")}</p>`;
  $$("#mGoals [data-goal]").forEach((b) => b.onclick = () => goalAddSheet(MONEY.data.goals.find((x) => x.id === b.dataset.goal)));
}
$("#mBudgetEdit").onclick = () => budgetSheet();
$("#mBillAdd").onclick = () => billSheet();
$("#mGoalAdd").onclick = () => goalSheet();

/* ---------- sheets ---------- */
function catGrid(type, sel) {
  return `<div class="catgrid">${CATS[type].map(([id, e]) => `<button type="button" class="cat ${id === sel ? "on" : ""}" data-cat="${id}"><span>${e}</span>${esc(t("cat_" + id))}</button>`).join("")}</div>`;
}
function txSheet({ type, tx }) {
  const edit = !!tx; let kind = tx?.type || type || "expense", cat = tx?.cat || (kind === "income" ? "salary" : "food");
  openSheet(t(edit ? "edit_entry" : kind === "income" ? "add_income" : "add_expense"), `
    <div class="seg typeseg" id="txType"><button data-k="expense" class="${kind === "expense" ? "on exp" : ""}">${t("expense")}</button><button data-k="income" class="${kind === "income" ? "on inc" : ""}">${t("income")}</button></div>
    <input type="text" inputmode="decimal" id="txAmt" class="amount" placeholder="${MONEY.data.currency}0" value="${tx ? tx.amount : ""}" aria-label="${t("amount")}">
    <label class="f">${t("category")}</label><div id="txCats">${catGrid(kind, cat)}</div>
    <label class="f" for="txNote">${t("note_opt")}</label><input type="text" id="txNote" value="${esc(tx?.note || "")}" placeholder="${t("note_ph")}">
    <label class="f" for="txDate">${t("date")}</label><input type="date" id="txDate" value="${tx?.date || (MONEY.month && MONEY.month !== monthKey(new Date()) ? MONEY.month + "-01" : todayISO())}">
    <button class="btn pri" id="txSave" style="margin-top:18px">${t(edit ? "save" : "save_entry")}</button>
    ${edit ? `<button class="btn danger" id="txDel">${t("delete")}</button>` : ""}`, (box) => {
    const bindCats = () => box.querySelectorAll("[data-cat]").forEach((b) => b.onclick = () => { cat = b.dataset.cat; box.querySelectorAll("[data-cat]").forEach((x) => x.classList.toggle("on", x === b)); });
    bindCats();
    box.querySelectorAll("#txType button").forEach((b) => b.onclick = () => {
      kind = b.dataset.k; cat = kind === "income" ? "salary" : "food";
      box.querySelectorAll("#txType button").forEach((x) => { x.className = x === b ? "on " + (kind === "income" ? "inc" : "exp") : ""; });
      $("#txCats").innerHTML = catGrid(kind, cat); bindCats();
      if (!edit) $("#sheetTitle").textContent = t(kind === "income" ? "add_income" : "add_expense");
    });
    setTimeout(() => !edit && $("#txAmt").focus(), 350);
    $("#txSave").onclick = () => {
      const amount = Number(String($("#txAmt").value).replace(/[^\d.]/g, ""));
      if (!amount || amount <= 0) { $("#txAmt").focus(); return toast(t("enter_amount")); }
      const rec = { id: tx?.id || uid(), type: kind, amount, cat, note: $("#txNote").value.trim(), date: $("#txDate").value || todayISO(), at: tx?.at || new Date().toISOString().slice(11, 19), u: Date.now() };
      if (edit) MONEY.data.tx = MONEY.data.tx.map((x) => (x.id === rec.id ? rec : x)); else MONEY.data.tx.push(rec);
      saveMoney(); closeSheet(); toast(t(edit ? "saved" : kind === "income" ? "income_added" : "expense_added") + " ✅");
      refreshMoneyViews();
    };
    if (edit) $("#txDel").onclick = async () => {
      if (!(await ask(t("delete_entry_q"), `${money(tx.amount)} · ${tx.note || catInfo(tx.cat, tx.type).name}`, t("delete")))) return;
      MONEY.data.tx = MONEY.data.tx.filter((x) => x.id !== tx.id); MONEY.data.deleted.push(tx.id);
      MONEY.data.bills.forEach((b) => { for (const k in b.paid || {}) if (b.paid[k] === tx.id) delete b.paid[k]; });
      saveMoney(); closeSheet(); toast(t("deleted")); refreshMoneyViews();
    };
  });
}
function refreshMoneyViews() {
  const v = document.querySelector(".view.on")?.id;
  if (v === "v-money") renderMoney(); else if (v === "v-home") loadHome();
}
function budgetSheet() {
  const B = MONEY.data.budget;
  openSheet(t("monthly_budget"), `<p class="muted" style="margin-top:0">${t("budget_help")}</p>
    <label class="f" for="bTotal">${t("total_budget")}</label><input type="text" inputmode="decimal" id="bTotal" class="amount" value="${B.total || ""}" placeholder="${MONEY.data.currency}0">
    <label class="f">${t("cat_limits")}</label>
    ${CATS.expense.map(([id, e]) => `<div class="row" style="margin-bottom:8px"><span class="emoji">${e}</span><span class="sp">${esc(t("cat_" + id))}</span><input type="text" inputmode="decimal" data-lim="${id}" value="${B.cats[id] || ""}" placeholder="–" style="width:110px;text-align:right"></div>`).join("")}
    <button class="btn pri" id="bSave" style="margin-top:14px">${t("save")}</button>`, (box) => {
    $("#bSave").onclick = () => {
      const cats = {}; box.querySelectorAll("[data-lim]").forEach((i) => { const v = Number(i.value.replace(/[^\d.]/g, "")); if (v > 0) cats[i.dataset.lim] = v; });
      let total = Number($("#bTotal").value.replace(/[^\d.]/g, "")) || 0;
      const sum = Object.values(cats).reduce((s, v) => s + v, 0); if (!total && sum) total = sum;
      MONEY.data.budget = { total, cats }; saveMoney(true); closeSheet(); toast(t("budget_saved")); refreshMoneyViews();
    };
  });
}
function billSheet(bill) {
  const edit = !!bill; let cat = bill?.cat || "utilities";
  openSheet(t(edit ? "edit_bill" : "add_bill"), `<p class="muted" style="margin-top:0">${t("bill_help")}</p>
    <label class="f" for="blName">${t("bill_name")}</label><input type="text" id="blName" value="${esc(bill?.name || "")}" placeholder="${t("bill_ph")}">
    <div class="grid2"><div><label class="f" for="blAmt">${t("amount")}</label><input type="text" inputmode="decimal" id="blAmt" value="${bill?.amount || ""}"></div>
    <div><label class="f" for="blDay">${t("due_day_lbl")}</label><input type="number" id="blDay" min="1" max="31" value="${bill?.day || 1}"></div></div>
    <label class="f">${t("category")}</label>${catGrid("expense", cat)}
    <button class="btn pri" id="blSave" style="margin-top:16px">${t("save")}</button>${edit ? `<button class="btn danger" id="blDel">${t("delete")}</button>` : ""}`, (box) => {
    box.querySelectorAll("[data-cat]").forEach((b) => b.onclick = () => { cat = b.dataset.cat; box.querySelectorAll("[data-cat]").forEach((x) => x.classList.toggle("on", x === b)); });
    $("#blSave").onclick = () => {
      const name = $("#blName").value.trim(), amount = Number($("#blAmt").value.replace(/[^\d.]/g, "")), day = Math.min(31, Math.max(1, Number($("#blDay").value) || 1));
      if (!name || !amount) return toast(t("fill_name_amount"));
      const rec = { id: bill?.id || uid(), name, amount, day, cat, paid: bill?.paid || {}, u: Date.now() };
      MONEY.data.bills = edit ? MONEY.data.bills.map((x) => (x.id === rec.id ? rec : x)) : [...MONEY.data.bills, rec];
      saveMoney(); closeSheet(); toast(t("saved") + " ✅"); refreshMoneyViews();
    };
    if (edit) $("#blDel").onclick = async () => {
      if (!(await ask(t("delete_bill_q"), bill.name, t("delete")))) return;
      MONEY.data.bills = MONEY.data.bills.filter((x) => x.id !== bill.id); MONEY.data.deleted.push(bill.id); saveMoney(); closeSheet(); refreshMoneyViews();
    };
  });
}
async function payBill(b) {
  if (!(await ask(t("pay_q", { n: b.name }), t("pay_body", { a: money(b.amount) }), t("pay")))) return;
  const tx = { id: uid(), type: "expense", amount: b.amount, cat: b.cat, note: b.name, date: todayISO(), at: new Date().toISOString().slice(11, 19), u: Date.now() };
  MONEY.data.tx.push(tx); b.paid = { ...(b.paid || {}), [monthKey(new Date())]: tx.id }; b.u = Date.now();
  saveMoney(); toast(t("paid") + " ✅"); refreshMoneyViews();
}
function goalSheet(goal) {
  openSheet(t("new_goal"), `<label class="f" for="gName">${t("goal_name")}</label><input type="text" id="gName" placeholder="${t("goal_ph")}">
    <div class="grid2"><div><label class="f" for="gTarget">${t("target")}</label><input type="text" inputmode="decimal" id="gTarget"></div><div><label class="f" for="gEmoji">${t("icon")}</label><input type="text" id="gEmoji" value="🎯" maxlength="4"></div></div>
    <button class="btn pri" id="gSave" style="margin-top:16px">${t("save")}</button>`, () => {
    $("#gSave").onclick = () => {
      const name = $("#gName").value.trim(), target = Number($("#gTarget").value.replace(/[^\d.]/g, ""));
      if (!name || !target) return toast(t("fill_name_amount"));
      MONEY.data.goals.push({ id: uid(), name, target, saved: 0, emoji: $("#gEmoji").value || "🎯", u: Date.now() }); saveMoney(); closeSheet(); refreshMoneyViews();
    };
  });
}
function goalAddSheet(g) {
  openSheet(`${g.emoji || "🎯"} ${g.name}`, `<p class="muted" style="margin-top:0">${money(g.saved)} / ${money(g.target)}</p>
    <input type="text" inputmode="decimal" id="gAdd" class="amount" placeholder="${MONEY.data.currency}0">
    <button class="btn pri" id="gAddSave" style="margin-top:14px">${t("add_to_goal")}</button><button class="btn danger" id="gDel">${t("delete_goal")}</button>`, () => {
    setTimeout(() => $("#gAdd").focus(), 350);
    $("#gAddSave").onclick = () => { const v = Number($("#gAdd").value.replace(/[^\d.-]/g, "")); if (!v) return; g.saved = Math.max(0, g.saved + v); g.u = Date.now(); saveMoney(); closeSheet(); toast(g.saved >= g.target ? "🎉 " + t("goal_done") : t("saved") + " ✅"); refreshMoneyViews(); };
    $("#gDel").onclick = async () => { if (!(await ask(t("delete_goal") + "?", g.name, t("delete")))) return; MONEY.data.goals = MONEY.data.goals.filter((x) => x.id !== g.id); MONEY.data.deleted.push(g.id); saveMoney(); closeSheet(); refreshMoneyViews(); };
  });
}

/* ---------- settings (in Me) ---------- */
function loadMoneySettings() {
  $("#mCur").value = MONEY.data.currency; $("#mRepo").value = S.moneyRepo || "";
  $("#stMoney").textContent = S.moneyRepo ? "☁️" : "📱"; $("#stMoney").className = "state" + (S.moneyRepo ? " ok" : "");
}
$("#mCur").onchange = () => { MONEY.data.currency = $("#mCur").value.trim() || "৳"; saveMoney(true); toast(t("saved")); };
$("#mRepoCreate").onclick = async () => {
  if (DEMO) return toast(t("demo_only"));
  if (!S.token) return toast(t("need_token"));
  const btn = $("#mRepoCreate"); busy(btn, true);
  try {
    const r = await gh("POST", "/user/repos", { name: "brand-hub-money", private: true, auto_init: true, description: "Private money data for Brand Hub" });
    $("#mRepo").value = r.full_name; $("#mRepoMsg").textContent = "✅ " + t("repo_created"); busy(btn, false); $("#mRepoSave").click();
  } catch (e) {
    busy(btn, false);
    $("#mRepoMsg").innerHTML = `${t("create_repo_manual")} <a href="https://github.com/new?name=brand-hub-money&visibility=private&description=Private+money+data" target="_blank" rel="noopener">github.com/new ↗</a>`;
  }
};
$("#mRepoSave").onclick = async () => {
  if (DEMO) return toast(t("demo_only"));
  const repo = $("#mRepo").value.trim().replace(/^https?:\/\/github\.com\//, "").replace(/\/$/, "");
  if (!repo) { S.moneyRepo = ""; LS.del("moneyRepo"); loadMoneySettings(); return; }
  const btn = $("#mRepoSave"); busy(btn, true, t("checking"));
  try {
    const r = await gh("GET", `/repos/${repo}`);
    if (!r.private) { busy(btn, false); $("#mRepoMsg").textContent = "⛔ " + t("repo_not_private"); return; }
    S.moneyRepo = r.full_name; LS.set("moneyRepo", S.moneyRepo);
    MONEY.pulledAt = 0; await pullMoney(true); await pushMoney();
    $("#mRepoMsg").textContent = "✅ " + t("backup_on", { r: r.full_name });
  } catch (e) { $("#mRepoMsg").textContent = "❌ " + explain(e); }
  busy(btn, false); loadMoneySettings();
};
function download(name, text, type) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
$("#mExport").onclick = () => {
  const rows = [["Date", "Type", "Category", "Amount", "Note"], ...MONEY.data.tx.map((x) => [x.date, x.type, catInfo(x.cat, x.type).name, x.amount, x.note || ""])];
  download(`money-${todayISO()}.csv`, "\ufeff" + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n"), "text/csv");
};
$("#mBackupJson").onclick = () => download(`money-backup-${todayISO()}.json`, JSON.stringify(MONEY.data, null, 1), "application/json");
$("#mImport").onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try { const d = JSON.parse(await f.text()); if (!Array.isArray(d.tx)) throw new Error("bad file");
    if (!(await ask(t("import_q"), t("import_body", { n: d.tx.length }), t("import")))) return;
    MONEY.data = mergeMoney(MONEY.data, d); saveMoney(true); toast(t("imported") + " ✅");
  } catch (err) { toast(t("import_bad")); }
  e.target.value = "";
};
