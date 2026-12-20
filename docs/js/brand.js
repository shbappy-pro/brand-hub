/* ================= BRAND: projects + autopost ================= */
function setBrandTab(tab) { go(tab === "autopost" ? "content" : "projects"); }
/* ================= PROJECTS ================= */
const LANG_DOT = { JavaScript: "#f1e05a", TypeScript: "#3178c6", Python: "#3572A5", HTML: "#e34c26", CSS: "#563d7c", Vue: "#41b883", Dart: "#00B4AB", Kotlin: "#A97BFF" };
const TEXT_EXT = /\.(html?|css|scss|js|jsx|mjs|ts|tsx|json|md|mdx|txt|ya?ml|py|svg|xml|toml|ini|csv|sh|gs)$/i;
const IMG_EXT = /\.(png|jpe?g|gif|webp|ico)$/i;

async function loadProjects() {
  if (!S.token) { $("#projList").innerHTML = `<div class="empty">${t("need_token")}</div>`; return; }
  try {
    const repos = await getRepos();
    $("#projCount").textContent = t("n_projects", { n: repos.length });
    renderProjects();
    repos.forEach((r) => gh("GET", `/repos/${r.full_name}/actions/runs?per_page=1`).then((d) => {
      const run = d?.workflow_runs?.[0]; const el = document.querySelector(`[data-repo="${CSS.escape(r.full_name)}"] .runstate`);
      if (el && run) el.innerHTML = runLabel(run);
    }).catch(() => {}));
  } catch (e) { $("#projList").innerHTML = `<div class="empty">${esc(explain(e))}</div>`; }
}
function renderProjects() {
  const q = $("#projSearch").value.trim().toLowerCase();
  const list = (S.repos || []).filter((r) => !q || r.name.toLowerCase().includes(q) || (r.description || "").toLowerCase().includes(q));
  $("#projList").innerHTML = list.length ? list.map((r) => `
    <div class="card" data-repo="${esc(r.full_name)}" style="cursor:pointer">
      <div class="row"><b style="font:700 15px Poppins,sans-serif" class="clip">${esc(r.name)}</b>
        ${r.private ? `<span class="chip">Private</span>` : ""}${r.full_name === S.repo ? `<span class="pill acc" style="padding:2px 8px">${t("nav_autopost")}</span>` : ""}
        <div class="sp"></div><span class="runstate"></span></div>
      ${r.description ? `<p class="muted clip" style="margin:6px 0 0">${esc(r.description)}</p>` : ""}
      <div class="row" style="margin-top:8px;gap:14px;flex-wrap:wrap">
        ${r.language ? `<span class="lang"><span class="dot" style="background:${LANG_DOT[r.language] || "#888"}"></span> ${esc(r.language)}</span>` : ""}
        <span class="lang">${t("updated")} ${ago(r.pushed_at)}</span>${r.homepage ? `<span class="lang">🌐 ${t("has_site")}</span>` : ""}
      </div></div>`).join("") : `<div class="empty">${t("no_projects")}</div>`;
  $$("#projList [data-repo]").forEach((c) => c.onclick = () => openProject(c.dataset.repo));
}
$("#projSearch").oninput = renderProjects;
$("#projBack").onclick = () => go("projects");

async function openProject(full) {
  showView("project");
  const box = $("#projDetail"); box.innerHTML = `<div class="empty"><span class="spin"></span></div>`;
  try {
    const [repo, wfs, commits, issues, pages, deps] = await Promise.all([
      gh("GET", `/repos/${full}`), ghSoft("GET", `/repos/${full}/actions/workflows`), ghSoft("GET", `/repos/${full}/commits?per_page=5`),
      ghSoft("GET", `/repos/${full}/issues?state=open&per_page=10`), ghSoft("GET", `/repos/${full}/pages`), ghSoft("GET", `/repos/${full}/deployments?per_page=1`)]);
    S.P.repo = repo;
    const site = repo.homepage || pages?.html_url || "";
    let deploy = "";
    if (deps && deps[0]) {
      const st = await ghSoft("GET", `/repos/${full}/deployments/${deps[0].id}/statuses?per_page=1`); const s0 = st && st[0];
      const ok = s0?.state === "success", bad = /failure|error/.test(s0?.state || "");
      deploy = `<div class="item"><div class="sp"><div>${t("last_deploy")} <span class="muted">(${esc(deps[0].environment)})</span></div><div class="muted">${ago(deps[0].created_at)}</div></div><span class="pill ${ok ? "ok" : bad ? "bad" : "run"}"><span class="dot"></span>${ok ? t("live") : bad ? t("failed") : esc(s0?.state || t("running"))}</span></div>`;
    }
    const workflows = (wfs?.workflows || []).filter((w) => !/^dynamic\//.test(w.path));
    const wfRuns = await Promise.all(workflows.map((w) => ghSoft("GET", `/repos/${full}/actions/workflows/${w.id}/runs?per_page=1`)));
    const iss = (issues || []).filter((i) => !i.pull_request);
    box.innerHTML = `
      <div class="card"><div class="row"><b style="font:700 18px Poppins,sans-serif" class="sp clip">${esc(repo.name)}</b><span class="chip">${repo.private ? "Private" : "Public"}</span></div>
        ${repo.description ? `<p class="muted" style="margin:6px 0 0">${esc(repo.description)}</p>` : ""}
        <div class="grid2" style="margin-top:14px">${site ? `<a class="btn pri" href="${esc(site)}" target="_blank" rel="noopener">🌐 ${t("open_site")}</a>` : `<span></span>`}<a class="btn sec" href="${esc(repo.html_url)}" target="_blank" rel="noopener">GitHub ↗</a></div>
        ${full === S.repo ? `<button class="btn sec" style="margin-top:10px" data-goto="content">🚀 ${t("autopost_dash")}</button>` : ""}</div>
      ${deploy ? `<h2>Deploy</h2><div class="card list">${deploy}</div>` : ""}
      <h2>${t("workflows")}</h2>
      <div class="card list">${workflows.length ? workflows.map((w, i) => { const run = wfRuns[i]?.workflow_runs?.[0];
        return `<div class="item"><div class="sp"><div class="clip">${esc(w.name)}</div><div class="muted">${run ? ago(run.created_at) + " · " : ""}${w.state === "active" ? t("on") : t("off")}</div></div>${run ? runLabel(run) : ""}
          <button class="btn sec small" data-run="${w.id}" data-file="${esc(w.path)}" aria-label="Run">▶</button><label class="toggle"><input type="checkbox" data-wf="${w.id}" ${w.state === "active" ? "checked" : ""}><span></span></label></div>`; }).join("") : `<div class="empty">${t("no_workflows")}</div>`}</div>
      <h2>${t("files")}</h2><div class="card list" id="fileList"><div class="empty"><span class="spin"></span></div></div>
      <h2>${t("recent_changes")}</h2>
      <div class="card list">${(commits || []).map((c) => `<a class="item" href="${esc(c.html_url)}" target="_blank" rel="noopener"><div class="sp"><div class="clip">${esc(c.commit.message.split("\n")[0])}</div><div class="muted">${esc(c.commit.author?.name || "")} · ${ago(c.commit.author?.date)}</div></div></a>`).join("") || `<div class="empty">–</div>`}</div>
      <h2>${t("open_issues")} (${iss.length})</h2>
      <div class="card list">${iss.map((i) => `<div class="item"><div class="sp"><div class="clip">${esc(i.title)}</div><div class="muted">#${i.number} · ${ago(i.created_at)}</div></div><button class="btn sec small" data-issue="${i.number}">${t("close")}</button></div>`).join("") || `<div class="empty">${t("no_issues")}</div>`}</div>`;
    $$("#projDetail [data-wf]").forEach((tg) => tg.onchange = async () => {
      try { await gh("PUT", `/repos/${full}/actions/workflows/${tg.dataset.wf}/${tg.checked ? "enable" : "disable"}`); toast(tg.checked ? t("turned_on") : t("turned_off")); }
      catch (e) { tg.checked = !tg.checked; toast(explain(e), 5000); }
    });
    $$("#projDetail [data-run]").forEach((b) => b.onclick = () => runAnyWorkflow(full, repo.default_branch, b));
    $$("#projDetail [data-issue]").forEach((b) => b.onclick = async () => {
      if (!(await ask(t("close_issue_q", { n: b.dataset.issue }), t("close_issue_body"), t("close")))) return;
      busy(b, true);
      try { await gh("PATCH", `/repos/${full}/issues/${b.dataset.issue}`, { state: "closed" }); toast(t("closed")); openProject(full); }
      catch (e) { busy(b, false); toast(explain(e)); }
    });
    loadFiles("");
  } catch (e) { box.innerHTML = `<div class="empty">${esc(explain(e))}</div>`; }
}
async function runAnyWorkflow(full, branch, btn) {
  const f = await getFile(btn.dataset.file, full, branch).catch(() => null);
  const text = f?.content ? b64dec(f.content) : "";
  if (full === S.repo && /daily-post/.test(btn.dataset.file)) return go("content");
  if (!/workflow_dispatch/.test(text)) return toast(t("no_dispatch"), 4500);
  if (/required:\s*true/.test(text)) return toast(t("needs_inputs"), 4500);
  if (!(await ask(t("run_now_q"), btn.dataset.file.split("/").pop(), t("run")))) return;
  busy(btn, true);
  try { await gh("POST", `/repos/${full}/actions/workflows/${btn.dataset.run}/dispatches`, { ref: branch }); toast(t("started")); }
  catch (e) { toast(explain(e), 5000); }
  busy(btn, false);
}
async function loadFiles(path) {
  const box = $("#fileList"); if (!box) return;
  const repo = S.P.repo;
  try {
    const items = await gh("GET", `/repos/${repo.full_name}/contents/${path}?ref=${repo.default_branch}`);
    const list = (Array.isArray(items) ? items : []).sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "dir" ? -1 : 1));
    const parts = path ? path.split("/") : [];
    box.innerHTML = `<div class="crumbs"><button data-p="">📁 ${esc(repo.name)}</button>${parts.map((p, i) => `<button data-p="${esc(parts.slice(0, i + 1).join("/"))}">${esc(p)}</button>`).join("")}</div>` +
      list.map((f) => `<div class="item" data-f="${esc(f.path)}" data-t="${f.type}" style="cursor:pointer"><span class="fileicon">${f.type === "dir" ? "📁" : IMG_EXT.test(f.name) ? "🖼" : TEXT_EXT.test(f.name) ? "📝" : "📄"}</span><div class="sp clip">${esc(f.name)}</div>${f.type === "file" ? `<span class="muted">${(f.size / 1024).toFixed(1)} KB</span>` : ""}</div>`).join("");
    box.querySelectorAll("[data-p]").forEach((b) => b.onclick = () => loadFiles(b.dataset.p));
    box.querySelectorAll("[data-f]").forEach((r) => r.onclick = () => (r.dataset.t === "dir" ? loadFiles(r.dataset.f) : openFile(r.dataset.f)));
  } catch (e) { box.innerHTML = `<div class="empty">${esc(explain(e))}</div>`; }
}
async function openFile(path) {
  showView("file");
  const repo = S.P.repo;
  $("#filePath").textContent = `${repo.name} / ${path}`;
  $("#fileBody").innerHTML = `<div class="empty"><span class="spin"></span></div>`; $("#fileSave").hidden = true; $("#fileMsg").textContent = "";
  try {
    const f = await gh("GET", `/repos/${repo.full_name}/contents/${path}?ref=${repo.default_branch}`); S.P.file = f;
    if (IMG_EXT.test(path) && f.content) {
      const mime = /\.png$/i.test(path) ? "image/png" : /\.gif$/i.test(path) ? "image/gif" : /\.webp$/i.test(path) ? "image/webp" : "image/jpeg";
      $("#fileBody").innerHTML = `<img class="fileimg" src="data:${mime};base64,${f.content.replace(/\n/g, "")}" alt="">`;
    } else if (TEXT_EXT.test(path) && f.content) {
      $("#fileBody").innerHTML = `<textarea class="code" id="fileText" spellcheck="false"></textarea>`; $("#fileText").value = b64dec(f.content); $("#fileSave").hidden = false;
    } else {
      $("#fileBody").innerHTML = `<div class="empty">${t("cant_preview")} <a href="${esc(f.html_url)}" target="_blank" rel="noopener">GitHub ↗</a></div>`;
    }
  } catch (e) { $("#fileBody").innerHTML = `<div class="empty">${esc(explain(e))}</div>`; }
}
$("#fileBack").onclick = () => showView("project");
$("#fileSave").onclick = async () => {
  const f = S.P.file, repo = S.P.repo;
  if (!(await ask(t("save_file_q"), t("save_file_body", { f: f.path }), t("save")))) return;
  const btn = $("#fileSave"); busy(btn, true, t("saving"));
  try {
    const res = await gh("PUT", `/repos/${repo.full_name}/contents/${f.path}`, { message: `edit ${f.name} from phone`, content: b64enc($("#fileText").value), sha: f.sha, branch: repo.default_branch });
    S.P.file = { ...f, sha: res.content.sha }; $("#fileMsg").textContent = "✅ " + t("saved"); toast(t("saved") + " ✅");
  } catch (e) { $("#fileMsg").textContent = "❌ " + explain(e); }
  busy(btn, false);
};

/* ================= AUTOPOST ================= */
let apTab = "dash";
$$("#apSeg button").forEach((b) => b.onclick = () => { apTab = b.dataset.ap; loadAutopost(); });
function loadAutopost() {
  $$("#apSeg button").forEach((b) => b.classList.toggle("on", b.dataset.ap === apTab));
  ["dash", "new", "posts", "inbox"].forEach((k) => { $("#ap-" + k).hidden = k !== apTab; });
  renderChannels();
  if (apTab === "inbox") return loadInbox();
  if (apTab === "new") renderPostTargets();
  if (!S.token) return;
  if (!S.repo) { $("#previewBox").innerHTML = `<div class="empty">${t("no_autopost")}</div>`; return; }
  ({ dash: loadApDash, new: loadQueue, posts: loadPosts })[apTab]();
}
function cronToLocal(text) {
  const m = text && text.match(/cron:\s*["']?(\d+)\s+(\d+)\s+\*\s+\*\s+\*/); if (!m) return null;
  const d = new Date(); d.setUTCHours(Number(m[2]), Number(m[1]), 0, 0);
  return { label: fmt(d, { hour: "numeric", minute: "2-digit" }), hh: String(d.getHours()).padStart(2, "0"), mm: String(d.getMinutes()).padStart(2, "0") };
}
async function loadApDash() {
  try {
    const repo = await api("GET", ""); S.branch = repo.default_branch || "main";
    const [wf, wfFile, hist, runs, issues] = await Promise.all([api("GET", `/actions/workflows/${WF}`), getFile(`.github/workflows/${WF}`),
      getFile("data/history.json"), api("GET", `/actions/workflows/${WF}/runs?per_page=6`), api("GET", "/issues?state=open&per_page=10")]);
    const active = wf.state === "active";
    $("#autoPill").className = "pill " + (active ? "ok" : "bad");
    $("#autoPill").innerHTML = `<span class="dot"></span>${active ? t("auto_on") : t("auto_off")}`;
    if (wfFile) { S.cronText = b64dec(wfFile.content); S.cronSha = wfFile.sha; }
    const c = cronToLocal(S.cronText);
    $("#nextPost").textContent = active && c ? t("daily_at", { t: c.label }) : "";
    S.history = hist ? JSON.parse(b64dec(hist.content)) : [];
    $("#statPosts").textContent = S.history.length;
    const last = S.history[S.history.length - 1];
    $("#statLast").textContent = last ? fmt(last.date + "T12:00:00Z", { day: "numeric", month: "short" }) : "–";
    renderAlerts(issues.filter((i) => !i.pull_request));
    $("#runsBox").innerHTML = (runs.workflow_runs || []).length ? runs.workflow_runs.map((r) => `<a class="item" href="${esc(r.html_url)}" target="_blank" rel="noopener"><div class="sp"><div>${r.event === "schedule" ? "⏰ " + t("daily_run") : "📱 " + t("manual_run")}</div><div class="muted">${fmt(r.created_at, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} · ${ago(r.created_at)}</div></div>${runLabel(r)}</a>`).join("") : `<div class="empty">${t("no_runs")}</div>`;
    loadPreview();
  } catch (e) { toast(explain(e), 5000); }
}
function renderAlerts(list) {
  const nb = $("#navBadge"); nb.style.display = list.length ? "block" : "none"; nb.textContent = list.length;
  $("#alertsBox").innerHTML = list.map((i) => `<div class="card" style="border-color:#4a2522"><div class="row"><span class="pill bad"><span class="dot"></span>${t("alert")}</span><div class="sp"></div><span class="muted">${ago(i.created_at)}</span></div>
    <p style="margin:10px 0 4px"><b>${esc(i.title)}</b></p><p class="muted" style="margin:0 0 12px">${esc((i.body || "").replace(/```/g, "").slice(0, 220))}</p>
    <button class="btn sec small" data-close="${i.number}">${t("resolved_close")}</button></div>`).join("");
  $$("#alertsBox [data-close]").forEach((b) => b.onclick = async () => {
    busy(b, true);
    try { await api("PATCH", `/issues/${b.dataset.close}`, { state: "closed" }); toast(t("closed")); loadApDash(); }
    catch (e) { busy(b, false); toast(explain(e)); }
  });
}
async function loadPreview() {
  const box = $("#previewBox");
  const info = await getFile("data/preview/info.json").catch(() => null);
  if (!info) { box.innerHTML = `<div class="empty">${t("no_preview")}</div>`; return; }
  const p = JSON.parse(b64dec(info.content));
  let img = "";
  if (p.has_card) { const card = await getFile("data/preview/card.png").catch(() => null); if (card?.content) img = `<img class="cardimg" src="data:image/png;base64,${card.content.replace(/\n/g, "")}" alt="${esc(p.alt_text)}">`; }
  box.innerHTML = `<div class="row" style="margin-bottom:10px"><span class="pill acc">${esc(p.keyword || p.pillar || "preview")}</span><div class="sp"></div><span class="muted">${ago(p.created)}</span></div>${img}
    <p style="margin:12px 0 0"><b>${esc(p.topic)}</b></p><span class="chip">LinkedIn</span><pre class="post">${esc(p.linkedin)}</pre>
    ${p.facebook ? `<details><summary>${t("fb_caption")}</summary><pre class="post">${esc(p.facebook)}</pre></details>` : ""}
    <div class="grid2" style="margin-top:14px"><button class="btn sec" id="pvAgain">🔄 ${t("another")}</button><button class="btn pri" id="pvPost">✅ ${t("post_this")}</button></div>`;
  $("#pvAgain").onclick = () => runWorkflow(true, false, $("#pvAgain"));
  $("#pvPost").onclick = async () => {
    const btn = $("#pvPost");
    if (!(await ask(t("post_this_q"), t("post_this_body"), t("post")))) return;
    busy(btn, true, t("sending"));
    try {
      const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 12);
      await putFile(`queue/${stamp}-preview.txt`, b64enc(p.linkedin), "queue: post preview from app");
      const card = p.has_card ? await getFile("data/preview/card.png") : null;
      if (card?.content) await putFile(`queue/${stamp}-preview.png`, card.content.replace(/\n/g, ""), "queue: preview card from app");
      busy(btn, false); await runWorkflow(false, postedToday(), btn, true);
    } catch (e) { busy(btn, false); toast(explain(e), 5000); }
  };
}
const todayStr = () => new Date().toISOString().slice(0, 10);
const postedToday = () => S.history.some((h) => h.date === todayStr());
async function runWorkflow(dry, force, btn, confirmed = false) {
  if (!dry && !force && postedToday()) {
    if (!(await ask(t("already_posted_q"), t("already_posted_body"), t("post_anyway")))) return;
    force = true;
  } else if (!dry && !confirmed) {
    if (!(await ask(t("post_now_q"), t("post_now_body"), t("post")))) return;
  }
  const started = Date.now(); busy(btn, true, dry ? t("making_preview") : t("posting"));
  const status = $("#runStatus");
  try {
    await api("POST", `/actions/workflows/${WF}/dispatches`, { ref: S.branch, inputs: { dry_run: String(dry), force: String(!!force) } });
    status.textContent = t("starting_run");
    let run = null; const deadline = started + 12 * 60000;
    while (Date.now() < deadline) {
      await sleep(DEMO ? 900 : 7000);
      const runs = (await api("GET", `/actions/workflows/${WF}/runs?per_page=5&event=workflow_dispatch`)).workflow_runs || [];
      run = runs.find((r) => new Date(r.created_at) >= started - 60000) || run;
      if (!run) continue;
      status.textContent = run.status === "completed" ? "" : t("running_secs", { n: Math.round((Date.now() - started) / 1000) });
      if (run.status === "completed") break;
    }
    busy(btn, false); status.textContent = "";
    if (run?.conclusion === "success") toast(dry ? t("preview_ready") : t("posted_done"), 4500);
    else if (run?.status === "completed") toast(t("run_failed"), 5000);
    else toast(t("still_running"));
    loadApDash();
  } catch (e) { busy(btn, false); status.textContent = ""; toast(e.status === 422 && /input/i.test(e.message) ? t("ap_needs_update") : explain(e), 6000); }
}
$("#btnPreview").onclick = () => runWorkflow(true, false, $("#btnPreview"));
$("#btnPostNow").onclick = () => runWorkflow(false, false, $("#btnPostNow"));

let qImg = null;
$("#qText").oninput = () => { $("#qCount").textContent = t("n_chars", { n: $("#qText").value.length }); };
$("#qImage").onchange = (e) => {
  const f = e.target.files[0]; qImg = null; $("#qPreview").hidden = true; if (!f) return;
  if (f.size > 5 * 1024 * 1024) { toast(t("image_too_big")); e.target.value = ""; return; }
  const rd = new FileReader();
  rd.onload = () => { qImg = { b64: rd.result.split(",")[1], ext: f.type === "image/png" ? "png" : "jpg" }; $("#qPreview").src = rd.result; $("#qPreview").hidden = false; $("#qImageLbl").textContent = t("change_image"); };
  rd.readAsDataURL(f);
};
async function saveQueue(btn) {
  const text = $("#qText").value.trim();
  if (text.length < 20) { toast(t("text_too_short")); return false; }
  busy(btn, true, t("saving"));
  try {
    const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 12);
    await putFile(`queue/${stamp}-app.txt`, b64enc(text), "queue: new post from app");
    if (qImg) await putFile(`queue/${stamp}-app.${qImg.ext}`, qImg.b64, "queue: image from app");
    $("#qText").value = ""; $("#qImage").value = ""; $("#qPreview").hidden = true; qImg = null;
    $("#qImageLbl").textContent = t("pick_image"); $("#qCount").textContent = t("n_chars", { n: 0 });
    busy(btn, false); return true;
  } catch (e) { busy(btn, false); toast(explain(e), 5000); return false; }
}
$("#qSave").onclick = async () => { if (await saveQueue($("#qSave"))) { toast(t("queued")); loadQueue(); } };
$("#qPost").onclick = async () => {
  const text = $("#qText").value.trim();
  if (text.length < 20) return toast(t("text_too_short"));
  const sel = selectedTargets();
  if (!sel.linkedin && !sel.meta.length) return toast(t("pick_channel"));
  if (sel.meta.some((x) => x.ig) && !qImg) return toast(t("ig_needs_image"), 4500);
  if (!(await ask(t("post_now_q"), t("post_to_list", { l: sel.names.join(", ") }), t("post")))) return;
  const btn = $("#qPost");
  if (sel.meta.length) {
    busy(btn, true, t("posting"));
    try {
      const imageUrl = qImg ? await uploadPublicImage(qImg) : "";
      const r = await metaCall("post", { text, imageUrl, targets: sel.meta });
      const bad = (r.results || []).filter((x) => !x.ok);
      toast(bad.length ? "⚠️ " + bad.map((x) => `${x.where}: ${x.error}`).join(" · ") : "✅ " + t("posted_to", { l: sel.meta.map((x) => x.label).join(", ") }), 7000);
    } catch (e) { toast("❌ " + e.message, 7000); }
    busy(btn, false);
  }
  if (sel.linkedin) { if (await saveQueue(btn)) { apTab = "dash"; loadAutopost(); runWorkflow(false, true, $("#btnPostNow"), true); } }
  else { $("#qText").value = ""; $("#qImage").value = ""; $("#qPreview").hidden = true; qImg = null; $("#qImageLbl").textContent = t("pick_image"); }
};
async function loadQueue() {
  const box = $("#queueBox");
  try {
    const files = (await getFile("queue")) || [];
    const all = Array.isArray(files) ? files : [];
    const txt = all.filter((f) => f.name.endsWith(".txt")).sort((a, b) => a.name.localeCompare(b.name));
    if (!txt.length) { box.innerHTML = `<div class="empty">${t("queue_empty")}</div>`; return; }
    const rows = await Promise.all(txt.map(async (f) => {
      const stem = f.name.replace(/\.txt$/, ""), img = all.find((x) => x.name !== f.name && x.name.startsWith(stem + "."));
      const body = await getFile(`queue/${f.name}`); return { f, img, text: body ? b64dec(body.content) : "" };
    }));
    box.innerHTML = rows.map((r, i) => `<div class="item">${r.img ? `<img class="thumb" src="${esc(raw(S.repo, S.branch, "queue/" + r.img.name))}" alt="">` : ""}<div class="sp"><div class="clip">${esc(r.text)}</div><div class="muted">${i === 0 ? t("next_run") : t("nth", { n: i + 1 })}</div></div><button class="btn bad small" data-del="${i}">${t("delete")}</button></div>`).join("");
    box.querySelectorAll("[data-del]").forEach((b) => b.onclick = async () => {
      const r = rows[Number(b.dataset.del)];
      if (!(await ask(t("delete_q"), r.text.slice(0, 120), t("delete")))) return;
      busy(b, true);
      try { await delFile(`queue/${r.f.name}`, r.f.sha, "queue: remove from app"); if (r.img) await delFile(`queue/${r.img.name}`, r.img.sha, "queue: remove image from app"); toast(t("deleted")); loadQueue(); }
      catch (e) { busy(b, false); toast(explain(e)); }
    });
  } catch (e) { box.innerHTML = `<div class="empty">${esc(explain(e))}</div>`; }
}
async function loadPosts() {
  const box = $("#postsBox");
  try {
    if (!S.history.length) { const h = await getFile("data/history.json"); S.history = h ? JSON.parse(b64dec(h.content)) : []; }
    const list = [...S.history].reverse();
    box.innerHTML = list.length ? list.map((h) => {
      const li = String(h.id || "").startsWith("urn:") ? `https://www.linkedin.com/feed/update/${h.id}/` : null;
      const fb = h.facebook_id ? `https://www.facebook.com/${h.facebook_id}` : null;
      return `<div class="item">${h.image ? `<img class="thumb" loading="lazy" src="${esc(raw(S.repo, S.branch, `data/cards/${h.date}.png`))}" alt="">` : ""}<div class="sp"><div class="clip"><b>${esc(h.topic)}</b></div>
        <div class="muted">${fmt(h.date + "T12:00:00Z", { day: "numeric", month: "short", year: "numeric" })} · ${esc(h.keyword || h.pillar || "")}</div>
        <div class="row" style="gap:8px;margin-top:6px">${li ? `<a class="chip" href="${li}" target="_blank" rel="noopener">LinkedIn ↗</a>` : ""}${fb ? `<a class="chip" href="${fb}" target="_blank" rel="noopener">Facebook ↗</a>` : ""}</div></div></div>`;
    }).join("") : `<div class="empty">${t("no_posts")}</div>`;
  } catch (e) { box.innerHTML = `<div class="empty">${esc(explain(e))}</div>`; }
}

