/* ================= HOME: "Today" — what needs you, then the numbers ================= */
S.feed = [];
async function loadHome() {
  const h = new Date().getHours();
  $("#helloDate").textContent = fmt(new Date(), { weekday: "long", day: "numeric", month: "long" });
  $("#helloName").textContent = `${t(h < 12 ? "good_morning" : h < 17 ? "good_afternoon" : "good_evening")}${S.profile.name ? ", " + S.profile.name.split(" ")[0] : ""}`;
  const attn = [];
  $("#homeMoney").hidden = !FEAT.money; $("#addFeatures").hidden = FEAT.money;
  if (FEAT.money) homeMoney(attn);
  renderAttention(attn);
  if (!S.token) {
    ["#hRate", "#hProjects"].forEach((x) => { $(x).textContent = "–"; }); $("#hRuns").textContent = t("not_connected");
    $("#hNextPost").textContent = "";
    $("#feedMini").innerHTML = `<div class="empty">${t("connect_github_hint")}<br><button class="btn sec small" style="margin:10px auto 0" data-goto="me" data-open="sec-connect">${t("connect_now")}</button></div>`;
  }
  const jobs = [homeTasks(), S.token ? homeGithub(attn) : Promise.resolve()];
  await Promise.allSettled(jobs);
  renderAttention(attn);
}

function homeMoney(attn) {
  const m = moneyMonth(monthKey(new Date()));
  const budget = MONEY.data.budget.total;
  const left = budget ? budget - m.out : m.in - m.out;
  countUp($("#hMoneyLeft"), left, (v) => money(v, v < 0));
  const pct = budget ? Math.min(100, (m.out / budget) * 100) : m.in ? Math.min(100, (m.out / m.in) * 100) : 0;
  const bar = $("#hBudgetBar"); bar.style.width = pct + "%";
  $("#hBudgetTxt").textContent = budget ? t("budget_used", { p: Math.round(pct), b: money(budget) }) : m.in ? t("of_income_spent", { p: Math.round(pct) }) : t("set_budget_hint");
  const today = todayISO();
  countUp($("#hSpentToday"), MONEY.data.tx.filter((x) => x.type === "expense" && x.date === today).reduce((s, x) => s + x.amount, 0), (v) => money(v));
  // last 7 days spending
  const days = [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return todayISO(d); });
  const vals = days.map((d) => MONEY.data.tx.filter((x) => x.type === "expense" && x.date === d).reduce((s, x) => s + x.amount, 0));
  chart("chSpend7", { type: "bar", data: { labels: days.map((d) => fmt(d + "T00:00", { weekday: "short" })), datasets: [{ data: vals, backgroundColor: days.map((d) => (d === today ? S.profile.accent : "rgba(255,255,255,.16)")), borderRadius: 8, borderSkipped: false }] },
    options: { scales: { x: { grid: { display: false } }, y: { display: false, beginAtZero: true } }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => money(c.raw) } } } } });
  // attention: bills due, over budget
  dueBills(4).forEach((b) => attn.push({ kind: b.days < 0 ? "bad" : "warn", icon: "🧾", title: t(b.days < 0 ? "bill_overdue" : b.days === 0 ? "bill_today" : "bill_soon", { n: b.name, d: numLoc(b.days) }), sub: money(b.amount), go: () => { go("money"); setMoneyTab("planner"); } }));
  if (budget && m.out > budget) attn.push({ kind: "bad", icon: "⚠️", title: t("over_budget"), sub: money(m.out - budget), go: () => go("money") });
  overCats().forEach((c) => attn.push({ kind: "warn", icon: c.emoji, title: t("cat_over", { c: c.name }), sub: `${money(c.spent)} / ${money(c.limit)}`, go: () => { go("money"); setMoneyTab("planner"); } }));
}

async function homeTasks() {
  if (!S.sheet.url) { $("#hTasksToday").textContent = "–"; $("#hTasksMonth").textContent = "–"; $("#hTasksSub").textContent = t("not_connected"); return; }
  try { const a = analyze(await sheetData()); countUp($("#hTasksToday"), a.today); countUp($("#hTasksMonth"), a.month); $("#hTasksSub").textContent = t("n_this_week", { n: numLoc(a.week) }); }
  catch (e) { $("#hTasksSub").textContent = t("sheet_error"); }
}

async function homeGithub(attn) {
  try {
    const repos = await getRepos();
    countUp($("#hProjects"), repos.length);
    const since = new Date(Date.now() - 13 * 86400000); since.setHours(0, 0, 0, 0);
    const lists = await pool(repos.slice(0, 30), 6, (r) => gh("GET", `/repos/${r.full_name}/actions/runs?per_page=100&created=>=${since.toISOString().slice(0, 10)}`));
    const runs = [];
    lists.forEach((l, i) => (l?.workflow_runs || []).forEach((r) => runs.push({ ...r, _repo: repos[i] })));
    const done = runs.filter((r) => r.status === "completed"), ok = done.filter(runOk).length;
    countUp($("#hRate"), done.length ? Math.round((ok / done.length) * 100) : 0, (v) => numLoc(Math.round(v)) + "%");
    $("#hRuns").textContent = t("n_runs_14", { n: numLoc(runs.length) });
    const days = [...Array(14)].map((_, i) => { const d = new Date(since); d.setDate(d.getDate() + i); return todayISO(d); });
    const okD = Object.fromEntries(days.map((d) => [d, 0])), badD = { ...okD };
    done.forEach((r) => { const k = todayISO(new Date(r.created_at)); if (k in okD) (runOk(r) ? okD : runBad(r) ? badD : okD)[k]++; });
    chart("chActivity", { type: "bar", legend: true, data: { labels: days.map((d) => fmt(d + "T00:00", { day: "numeric", month: "short" })),
      datasets: [{ label: t("success"), data: days.map((d) => okD[d]), backgroundColor: S.profile.accent, borderRadius: 5, stack: "a" },
        { label: t("failed"), data: days.map((d) => badD[d]), backgroundColor: "#FF6B5E", borderRadius: 5, stack: "a" }] },
      options: { scales: { x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 5 } }, y: { beginAtZero: true, ticks: { precision: 0 } } } } });
    // recent failures need attention (last 24h, latest run of that workflow failed)
    const latest = {};
    runs.forEach((r) => { const k = r._repo.name + "|" + r.name; if (!latest[k] || new Date(r.created_at) > new Date(latest[k].created_at)) latest[k] = r; });
    Object.values(latest).filter((r) => runBad(r) && Date.now() - new Date(r.created_at) < 86400000 * 2).slice(0, 3)
      .forEach((r) => attn.push({ kind: "bad", icon: "❌", title: t("run_broke", { r: r._repo.name }), sub: `${r.name} · ${ago(r.created_at)}`, href: r.html_url }));
    // autopost alerts + history
    if (S.repo) {
      const [hist, issues] = await Promise.all([getFile("data/history.json").catch(() => null), ghSoft("GET", `/repos/${S.repo}/issues?state=open&per_page=10`)]);
      S.history = hist ? JSON.parse(b64dec(hist.content)) : [];
      countUp($("#hPosts"), S.history.length);
      const wfFile = await getFile(`.github/workflows/${WF}`).catch(() => null), c = wfFile ? cronToLocal(b64dec(wfFile.content)) : null;
      $("#hNextPost").textContent = c ? t("daily_at", { t: c.label }) : "";
      const iss = (issues || []).filter((i) => !i.pull_request);
      const nb = $("#navBadge"); nb.style.display = iss.length ? "block" : "none"; nb.textContent = iss.length;
      iss.slice(0, 2).forEach((i) => attn.push({ kind: "warn", icon: "🔔", title: i.title, sub: t("autopost_alert"), go: () => go("content") }));
    }
    // feed
    S.feed = [
      ...done.map((r) => ({ at: r.updated_at, icon: runOk(r) ? "✅" : runBad(r) ? "❌" : "⏹", t: r._repo.name, s: r.name, url: r.html_url })),
      ...runs.filter((r) => r.status !== "completed").map((r) => ({ at: r.created_at, icon: "⏳", t: r._repo.name, s: r.name + " · " + t("running"), url: r.html_url })),
      ...repos.slice(0, 15).map((r) => ({ at: r.pushed_at, icon: "📦", t: r.name, s: t("code_updated"), url: r.html_url })),
    ].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 40);
    const lastSeen = Number(LS.get("lastSeen", "0"));
    S.feedNew = lastSeen ? S.feed.filter((e) => new Date(e.at) > lastSeen).length : 0;
    const bb = $("#bellBadge"); bb.style.display = S.feedNew ? "block" : "none"; bb.textContent = S.feedNew > 9 ? "9+" : S.feedNew;
    $("#feedMini").innerHTML = feedHTML(S.feed.slice(0, 5), lastSeen);
  } catch (e) { $("#feedMini").innerHTML = `<div class="empty">${esc(explain(e))}</div>`; }
}
function feedHTML(list, lastSeen) {
  if (!list.length) return `<div class="empty">${t("no_updates")}</div>`;
  return list.map((e) => `<a class="item" href="${esc(e.url)}" target="_blank" rel="noopener"><span class="emoji">${e.icon}</span><div class="sp"><div class="clip"><b>${esc(e.t)}</b> · ${esc(e.s)}${lastSeen && new Date(e.at) > lastSeen ? `<span class="new">NEW</span>` : ""}</div><div class="muted">${ago(e.at)}</div></div></a>`).join("");
}
function openFeed() {
  const lastSeen = Number(LS.get("lastSeen", "0"));
  openSheet(t("updates"), `<div class="list">${feedHTML(S.feed, lastSeen)}</div>`);
  LS.set("lastSeen", String(Date.now())); $("#bellBadge").style.display = "none";
}
$("#bellBtn").onclick = openFeed; $("#seeAll").onclick = openFeed;

function renderAttention(list) {
  const box = $("#attention");
  if (!list.length) { box.innerHTML = ""; return; }
  box.innerHTML = `<h3 style="margin:0 4px 10px">${t("needs_you")} · ${numLoc(list.length)}</h3>` + list.slice(0, 3).map((a, i) =>
    a.href ? `<a class="attn ${a.kind}" href="${esc(a.href)}" target="_blank" rel="noopener"><span class="ai">${a.icon}</span><span class="sp"><b class="clip">${esc(a.title)}</b><small>${esc(a.sub)}</small></span><span class="go">›</span></a>`
      : `<button class="attn ${a.kind}" data-attn="${i}"><span class="ai">${a.icon}</span><span class="sp"><b class="clip">${esc(a.title)}</b><small>${esc(a.sub)}</small></span><span class="go">›</span></button>`).join("") + (list.length > 3 ? `<p class="muted" style="margin:-2px 4px 12px">${t("and_more", { n: numLoc(list.length - 3) })}</p>` : "");
  box.querySelectorAll("[data-attn]").forEach((b) => b.onclick = () => list[b.dataset.attn].go());
}

/* ---------- "+" quick add, grouped by category ---------- */
function quickItems() {
  const g = [
    ["cat_brand", [["post", "✍️", "ap_new", "q_post"], ["ai", "✨", "ask_ai", "q_ai"]]],
    ["cat_work", [["task", "📋", "add_task", "q_task"]]],
  ];
  if (FEAT.money) g.push(["cat_money", [["expense", "💸", "add_expense", "q_expense"], ["income", "💰", "add_income", "q_income"], ["bill", "🧾", "add_bill", "q_bill"]]]);
  return g;
}
$("#fab").onclick = () => openSheet(t("quick_add"), quickItems().map(([cat, items]) => `<div class="sec" style="margin:14px 2px 8px"><b>${t(cat)}</b></div><div class="quick">${items.map(([q, e, ti, sub]) => `<button data-q="${q}"><span>${e}</span><b>${t(ti)}</b><small>${t(sub)}</small></button>`).join("")}</div>`).join(""), (box) => {
  box.querySelectorAll("[data-q]").forEach((b) => b.onclick = () => {
    const q = b.dataset.q;
    if (q === "expense" || q === "income") return txSheet({ type: q });
    if (q === "task") return openTaskSheet();
    if (q === "bill") return billSheet();
    if (q === "ai") return go("ai");
    go("content"); apTab = "new"; loadAutopost(); setTimeout(() => $("#qText").focus(), 300);
  });
});

/* ---------- app launcher: every feature, by category ---------- */
$("#appsBtn").onclick = () => {
  const cats = [
    ["cat_brand", [["projects", "📦", "nav_projects", "app_projects"], ["content", "🚀", "nav_content", "app_content"], ["ai", "✨", "ai_assistant", "app_ai"]]],
    ["cat_work", [["work", "📋", "nav_work", "app_work"]]],
    ["extras", [["money", "💰", "money_manager", FEAT.money ? "app_money" : "app_money_off"]]],
    ["app_cat", [["me", "👤", "nav_me", "app_me"]]],
  ];
  openSheet(t("all_apps"), `<div class="applist">${cats.map(([c, items]) => `<div class="sec"><b>${t(c)}</b></div>` + items.map(([v, e, ti, sub]) =>
    `<button class="app ${v === "money" && !FEAT.money ? "off" : ""}" data-app="${v}"><span class="emoji">${e}</span><span class="sp"><b>${t(ti)}</b><small>${t(sub)}</small></span><span class="muted">›</span></button>`).join("")).join("")}</div>`, (box) => {
    box.querySelectorAll("[data-app]").forEach((b) => b.onclick = () => {
      if (b.dataset.app === "money" && !FEAT.money) { go("me"); const d = $("#sec-extras"); d.open = true; setTimeout(() => d.scrollIntoView({ behavior: "smooth" }), 150); return; }
      go(b.dataset.app);
    });
  });
};
