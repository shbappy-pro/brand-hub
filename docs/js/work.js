/* ================= TASKS (Google Sheet) ================= */
async function sheetCall(params, post) {
  if (DEMO) return demoSheet(params);
  if (!S.sheet.url) throw new Error(t("sheet_connect_hint"));
  let r;
  if (post) r = await fetch(S.sheet.url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ ...params, key: S.sheet.key }) });
  else r = await fetch(S.sheet.url + "?" + new URLSearchParams({ ...params, key: S.sheet.key }));
  const d = await r.json().catch(() => ({ ok: false, error: t("sheet_bad_reply") }));
  if (!d.ok) throw new Error(d.error || "Sheet error");
  return d;
}
async function sheetTabs() {
  if (S.sheetTabs) return S.sheetTabs;
  const d = await sheetCall({ action: "tabs" }); S.sheetTitle = d.title; S.sheetTabs = d.tabs; return d.tabs;
}
function guessTab(tabs) {
  const score = (tb) => (/task|log|work|কাজ/i.test(tb.name) ? 5 : 0) + (tb.header.some((h) => /date|তারিখ/i.test(h)) ? 3 : 0)
    + (tb.header.some((h) => /task|title|work/i.test(h)) ? 3 : 0) - (/dash|summary|report|chart/i.test(tb.name) ? 6 : 0) + Math.min(3, tb.rows / 50);
  return [...tabs].sort((a, b) => score(b) - score(a))[0]?.name || "";
}
async function sheetData(force) {
  if (!force && S.sheetCache && Date.now() - S.sheetCache.at < 60000) return S.sheetCache.d;
  const tabs = await sheetTabs();
  if (!S.sheet.tab || !tabs.some((x) => x.name === S.sheet.tab)) { S.sheet.tab = guessTab(tabs); LS.set("sheetTab", S.sheet.tab); }
  const d = await sheetCall({ action: "read", tab: S.sheet.tab });
  S.sheetCache = { at: Date.now(), d }; return d;
}
function parseDate(s) {
  s = String(s || "").trim(); if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/);
  if (m) { let [, a, b, y] = m.map(Number); if (y < 100) y += 2000; if (b > 12 && a <= 12) [a, b] = [b, a]; return new Date(y, b - 1, a); }
  const d = new Date(s.replace(/^\w+day,?\s*/i, "")); return isNaN(d) ? null : d;
}
function analyze(d) {
  const H = d.header, rows = d.rows, n = rows.length;
  const col = (i) => rows.map((r) => (r[i] ?? "").toString().trim());
  const info = H.map((h, i) => {
    const v = col(i), filled = v.filter(Boolean), distinct = [...new Set(filled)];
    const dates = filled.filter((x) => parseDate(x) && /\d/.test(x)).length;
    const nums = filled.filter((x) => /^-?\d+(\.\d+)?$/.test(x.replace(/,/g, ""))).length;
    const avgLen = filled.reduce((a, x) => a + x.length, 0) / (filled.length || 1);
    return { h, i, filled: filled.length, distinct, isDate: filled.length && dates / filled.length > 0.7, isNum: filled.length && nums / filled.length > 0.9, avgLen };
  });
  let dateCol = info.find((c) => c.isDate && /date|day|তারিখ/i.test(c.h)) || info.find((c) => c.isDate);
  const freeText = (h) => /desc|note|detail|remark|link|url|title|task|comment/i.test(h) && !/categ|type|status|project|assign/i.test(h);
  const WEEKDAY = /^(sat|sun|mon|tue|wed|thu|fri)[a-z]*\.?$|^(শনি|রবি|সোম|মঙ্গল|বুধ|বৃহস্পতি|শুক্র)(বার)?$/i;
  const MONTHNAME = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(\s+\d{2,4})?$/i;
  const timeCol = (c) => /calendar|weekday|day name|^day$|week|month|year|বার|মাস|সপ্তাহ/i.test(c.h) || (c.distinct.length && c.distinct.every((v) => WEEKDAY.test(v) || MONTHNAME.test(v)));
  const allCats = info.filter((c) => c !== dateCol && !c.isNum && c.h && !freeText(c.h) && c.distinct.length >= 2 && c.distinct.length <= 20 && c.filled >= n * 0.5 && c.avgLen < 40)
    .sort((a, b) => (/categ|project|assign|status|type|client|brand/i.test(b.h) ? 1 : 0) - (/categ|project|assign|status|type|client|brand/i.test(a.h) ? 1 : 0));
  const chosen = JSON.parse(LS.get("taskCharts", "{}"))[d.tab];
  const cats = chosen ? allCats.filter((c) => chosen.includes(c.h)) : allCats.filter((c) => !timeCol(c)).slice(0, 3);
  const now = new Date(), sod = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const sow = new Date(sod); sow.setDate(sod.getDate() - ((sod.getDay() + 1) % 7)); // week starts Saturday (Bangladesh)
  const dates = dateCol ? col(dateCol.i).map(parseDate) : [];
  const inRange = (from) => dates.filter((x) => x && x >= from).length;
  const months = [...Array(6)].map((_, k) => new Date(now.getFullYear(), now.getMonth() - 5 + k, 1));
  const perMonth = months.map((m) => dates.filter((x) => x && x.getFullYear() === m.getFullYear() && x.getMonth() === m.getMonth()).length);
  const breakdowns = cats.map((c) => {
    const cnt = {}; col(c.i).forEach((v) => { if (v) cnt[v] = (cnt[v] || 0) + 1; });
    return { col: c.h, items: Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 6) };
  });
  return { info, dateCol, cats, allCats, freeText, total: n, today: dateCol ? dates.filter((x) => x && x >= sod).length : 0, week: dateCol ? inRange(sow) : 0,
    month: dateCol ? inRange(new Date(now.getFullYear(), now.getMonth(), 1)) : n, months, perMonth, breakdowns };
}
async function loadTasks() {
  const ready = !!S.sheet.url;
  $("#taskSetup").hidden = ready; $("#taskMain").hidden = !ready;
  if (!ready) return;
  $("#taskErr")?.remove();
  try {
    const d = await sheetData(); const a = analyze(d); S.taskA = a; S.taskD = d;
    $("#taskTitle").textContent = S.sheetTitle || t("nav_work");
    $("#taskTab").innerHTML = S.sheetTabs.map((x) => `<option ${x.name === S.sheet.tab ? "selected" : ""}>${esc(x.name)}</option>`).join("");
    countUp($("#tMonth"), a.month); countUp($("#tWeek"), a.week); countUp($("#tToday"), a.today); countUp($("#tTotal"), a.total);
    chart("chMonths", { type: "bar", data: { labels: a.months.map((m) => fmt(m, { month: "short" })), datasets: [{ label: t("tasks"), data: a.perMonth, backgroundColor: a.perMonth.map((_, i) => (i === 5 ? S.profile.accent : "rgba(255,255,255,.18)")), borderRadius: 8 }] },
      options: { scales: { x: { grid: { display: false } }, y: { beginAtZero: true, ticks: { precision: 0 } } } } });
    $("#taskBreakdowns").innerHTML = a.breakdowns.map((b) => { const tot = b.items.reduce((s, x) => s + x[1], 0) || 1;
      return `<div class="card"><h3>${t("by_x", { x: esc(b.col) })}</h3><div class="brk">${b.items.map(([v, c], i) => `<div class="it"><div class="row"><span class="dot" style="color:${CAT_COLORS[i % CAT_COLORS.length]}"></span><span class="sp clip" style="font-size:13.5px">${esc(v)}</span><span class="muted">${Math.round((c / tot) * 100)}%</span><b class="amt" style="min-width:30px;text-align:right">${numLoc(c)}</b></div><div class="bar thin"><i style="width:${(c / b.items[0][1]) * 100}%;background:${CAT_COLORS[i % CAT_COLORS.length]}"></i></div></div>`).join("")}</div></div>`; }).join("");
    $("#taskBreakdowns").insertAdjacentHTML("beforeend", `<button class="btn sec small" id="taskCharts" style="margin:0 0 12px">⚙ ${t("choose_charts")}</button>`);
    $("#taskCharts").onclick = () => chooseCharts(d, a);
    const show = a.info.filter((c) => c.filled && !c.isNum).slice(0, 3);
    $("#taskRecent").innerHTML = d.rows.slice(-8).reverse().map((r) => `<div class="item"><span class="emoji">📝</span><div class="sp"><div class="clip"><b>${esc(r[show[1]?.i ?? 0] || r[0])}</b></div><div class="muted clip">${show.filter((_, k) => k !== 1).map((c) => esc(r[c.i])).filter(Boolean).join(" · ")}</div></div></div>`).join("") || `<div class="empty">–</div>`;
  } catch (e) {
    $("#taskMain").insertAdjacentHTML("afterbegin", `<div class="card" id="taskErr"><p>⚠️ ${esc(e.message)}</p><button class="btn sec" data-goto="me" data-open="sec-connect">${t("open_settings")}</button></div>`);
  }
}
$("#taskTab").onchange = () => { S.sheet.tab = $("#taskTab").value; LS.set("sheetTab", S.sheet.tab); S.sheetCache = null; loadTasks(); };
$("#taskAdd").onclick = () => openTaskSheet();
async function openTaskSheet() {
  if (!S.sheet.url) { go("work"); return; }
  openSheet(t("add_task"), `<div class="skel"></div><div class="skel"></div><div class="skel"></div>`);
  try {
    const d = await sheetData(), a = analyze(d);
    const skip = new Set(d.formulaCols || []);
    const fields = a.info.filter((c) => c.h && !skip.has(c.h));
    const iso = todayISO();
    $("#sheetBody").innerHTML = fields.map((c) => {
      const id = "tf_" + c.i, opts = (d.options && d.options[c.h] && d.options[c.h].length ? d.options[c.h] : null) || (a.cats.includes(c) ? c.distinct : null);
      let input;
      if (c === a.dateCol || /date|তারিখ/i.test(c.h)) input = `<input type="date" id="${id}" value="${iso}">`;
      else if (opts && opts.length) input = `<select id="${id}" data-other="${id}_o"><option value=""></option>${opts.map((o) => `<option>${esc(o)}</option>`).join("")}<option value="__other">${t("other_type")}</option></select><input type="text" id="${id}_o" hidden style="margin-top:6px">`;
      else if (c.isNum) input = `<input type="number" id="${id}" inputmode="decimal">`;
      else if (c.avgLen > 40 || a.freeText(c.h)) input = `<textarea id="${id}" rows="2"></textarea>`;
      else input = `<input type="text" id="${id}">`;
      return `<label class="f" for="${id}">${esc(c.h)}</label>${input}`;
    }).join("") + (skip.size ? `<p class="muted">${t("auto_cols", { c: [...skip].join(", ") })}</p>` : "") +
      `<p class="muted">${t("saving_to", { s: esc(d.tab) })}</p><button class="btn pri" id="taskSave">${t("save_to_sheet")}</button>`;
    $$("#sheetBody select[data-other]").forEach((s) => s.onchange = () => { $("#" + s.dataset.other).hidden = s.value !== "__other"; });
    const first = fields.find((c) => a.freeText(c.h)); first && setTimeout(() => $("#tf_" + first.i)?.focus(), 350);
    $("#taskSave").onclick = async () => {
      const row = {};
      fields.forEach((c) => { const el = $("#tf_" + c.i); if (!el) return; let v = el.value; if (v === "__other") v = $("#tf_" + c.i + "_o").value; if (String(v).trim()) row[c.h] = v; });
      if (Object.keys(row).length < 2) return toast(t("fill_more"));
      const btn = $("#taskSave"); busy(btn, true, t("saving"));
      try { await sheetCall({ action: "append", tab: S.sheet.tab, row }, true); closeSheet(); toast(t("task_saved")); S.sheetCache = null;
        const v = document.querySelector(".view.on")?.id; if (v === "v-work") loadTasks(); else if (v === "v-home") loadHome(); }
      catch (e) { toast(e.message, 5000); busy(btn, false); }
    };
  } catch (e) { $("#sheetBody").innerHTML = `<p>⚠️ ${esc(e.message)}</p>`; }
}

/* pick which columns get a breakdown chart (saved per tab) */
function chooseCharts(d, a) {
  const saved = JSON.parse(LS.get("taskCharts", "{}")), cur = new Set(a.cats.map((c) => c.h));
  openSheet(t("choose_charts"), `<p class="muted" style="margin-top:0">${t("choose_charts_hint")}</p>` +
    a.allCats.map((c, i) => `<div class="row" style="padding:12px 0;border-top:1px solid var(--line)"><span class="sp"><b>${esc(c.h)}</b><span class="muted" style="display:block">${esc(c.distinct.slice(0, 4).join(", "))}${c.distinct.length > 4 ? "…" : ""}</span></span><label class="toggle"><input type="checkbox" data-col="${i}" ${cur.has(c.h) ? "checked" : ""}><span></span></label></div>`).join("") +
    `<button class="btn pri" id="ccSave" style="margin-top:14px">${t("save")}</button><button class="btn sec" id="ccAuto">${t("auto_pick")}</button>`, (box) => {
    $("#ccSave").onclick = () => { saved[d.tab] = [...box.querySelectorAll("[data-col]:checked")].map((x) => a.allCats[x.dataset.col].h); LS.set("taskCharts", JSON.stringify(saved)); closeSheet(); loadTasks(); };
    $("#ccAuto").onclick = () => { delete saved[d.tab]; LS.set("taskCharts", JSON.stringify(saved)); closeSheet(); loadTasks(); };
  });
}
