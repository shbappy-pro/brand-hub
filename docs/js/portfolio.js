/* ================= PORTFOLIO LAUNCH: calendar for Behance / Dribbble + social =================
   Data: docs/portfolio/plan.json in this app's repo. Everything you change here is saved there.
   The "Portfolio launch" workflow (src/portfolio.py) reads it every hour: it sends the Telegram
   reminder with ready-to-copy text when a project's time comes, and after you mark a project
   published your autopost repo posts it on LinkedIn by itself. */
const PF_FILE = `${APP_DIR}/portfolio/plan.json`;
const PF_WF = "portfolio.yml";
const L = (en, bn) => (S.lang === "bn" ? bn : en);
const PF_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
VIEW_TITLES.portfolio = "pf_title";
LOADERS.portfolio = () => loadPortfolio();
NAV_OF.portfolio = "home";
I18N.en.pf_title = "Portfolio launch"; I18N.bn.pf_title = "পোর্টফোলিও লঞ্চ";
S.pfTab = "up";

const pfDate = (iso) => new Date(`${iso}T12:00:00`);
const pfDay = (iso, opt) => pfDate(iso).toLocaleDateString(loc(), opt || { weekday: "short", day: "numeric", month: "short" });
const pfToday = () => todayISO(new Date(Date.now() + (6 * 60 + new Date().getTimezoneOffset()) * 60000)); // Dhaka date
const pfTime = (hm) => { const [h, m] = (hm || "20:30").split(":").map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString(loc(), { hour: "numeric", minute: "2-digit" }); };
const pfAddDays = (iso, n) => { const d = pfDate(iso); d.setDate(d.getDate() + n); return todayISO(d); };
const pfDraftUrl = (id) => `https://www.behance.net/portfolio/editor?project_id=${id}`;
const pfCanEdit = () => !!S.token && !DEMO && isOwner();

async function pfLoad(force) {
  if (S.pf && !force && Date.now() - S.pfAt < 30000) return S.pf;
  const repo = appRepo();
  let plan = null, sha = null;
  if (S.token && repo && !DEMO) {
    const f = await getFile(PF_FILE, repo).catch(() => null);
    if (f) { plan = JSON.parse(b64dec(f.content)); sha = f.sha; }
  }
  if (!plan) plan = await fetch("portfolio/plan.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  S.pf = plan; S.pfSha = sha; S.pfAt = Date.now();
  return plan;
}

/* save = re-read the newest file, apply the change to it, write it back (so the hourly job and the app never overwrite each other) */
async function pfSave(change, message) {
  if (!pfCanEdit()) { toast(L("Connect GitHub as the owner to save changes.", "পরিবর্তন সেভ করতে মালিকের GitHub token দিন।")); return false; }
  const repo = appRepo();
  for (let i = 0; i < 3; i++) {
    const f = await getFile(PF_FILE, repo);
    const plan = JSON.parse(b64dec(f.content));
    change(plan);
    try {
      const r = await putFile(PF_FILE, b64enc(JSON.stringify(plan, null, 1) + "\n"), message, f.sha, repo);
      S.pf = plan; S.pfSha = r.content.sha; S.pfAt = Date.now();
      return true;
    } catch (e) { if (e.status !== 409 && e.status !== 422) { toast(explain(e)); return false; } }
  }
  toast(L("Could not save, please try again.", "সেভ হয়নি, আবার চেষ্টা করুন।")); return false;
}
const pfItem = (plan, n) => plan.items.find((x) => x.n === n);
async function pfRunJob(reason) {
  try { await gh("POST", `/repos/${appRepo()}/actions/workflows/${PF_WF}/dispatches`, { ref: "main", inputs: { reason } }); return true; }
  catch (e) { toast(explain(e)); return false; }
}

function pfStatus(it) {
  const today = pfToday();
  if (it.status === "published") return `<span class="pill ok"><span class="dot"></span>${L("Published", "প্রকাশিত")}</span>`;
  if (it.status === "held") return `<span class="pill"><span class="dot"></span>${L("On hold", "স্থগিত")}</span>`;
  if (it.date < today) return `<span class="pill bad"><span class="dot"></span>${L("Overdue", "বাকি পড়েছে")}</span>`;
  if (it.date === today) return `<span class="pill run"><span class="dot"></span>${L("Today", "আজ")}</span>`;
  return `<span class="pill"><span class="dot"></span>${L("Scheduled", "নির্ধারিত")}</span>`;
}
const pfWhere = (it) => (it.where || []).map((w) => `<span class="chip">${esc(w[0].toUpperCase() + w.slice(1))}</span>`).join(" ");
const pfNext = (plan) => plan.items.filter((x) => x.status === "scheduled").sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time) || a.n - b.n)[0];

/* ---------- home card ---------- */
async function pfHome() {
  const box = $("#homePortfolio"); if (!box) return;
  const plan = await pfLoad().catch(() => null);
  if (!plan) { box.innerHTML = ""; return; }
  const done = plan.items.filter((x) => x.status === "published").length, total = plan.items.length, nx = pfNext(plan);
  box.innerHTML = `<button class="tile span2" data-goto="portfolio" style="width:100%;margin-bottom:12px">
    <span class="lbl">🎨 ${t("pf_title")} · ${numLoc(done)}/${numLoc(total)}</span>
    <b style="display:block;margin-top:6px;font-size:15px">${nx ? esc(nx.title) : L("All projects are live", "সব প্রজেক্ট লাইভ")}</b>
    <span class="sub">${nx ? `${L("Next", "পরের")}: ${pfDay(nx.date, { weekday: "long", day: "numeric", month: "short" })} · ${pfTime(nx.time)}` : ""}</span>
    <div class="bar thin"><i style="width:${Math.round((done / total) * 100)}%"></i></div></button>`;
}

/* ---------- main view ---------- */
async function loadPortfolio() {
  const v = $("#v-portfolio");
  $("#hdrTitle").textContent = t("pf_title");
  v.innerHTML = `<div class="skel tall"></div><div class="skel tall"></div>`;
  const plan = await pfLoad(true).catch(() => null);
  if (!plan) { v.innerHTML = `<div class="card empty">${L("No portfolio plan found (docs/portfolio/plan.json).", "পোর্টফোলিও প্ল্যান পাওয়া যায়নি (docs/portfolio/plan.json)।")}</div>`; return; }
  const items = plan.items, done = items.filter((x) => x.status === "published").length, nx = pfNext(plan);
  const tab = S.pfTab;
  const list = items.filter((x) => tab === "all" || (tab === "pub" ? x.status === "published" : x.status !== "published"))
    .sort((a, b) => (tab === "pub" ? (b.published || "").localeCompare(a.published || "") : (a.date + a.time).localeCompare(b.date + b.time) || a.n - b.n));
  v.innerHTML = `
    <button class="back" data-goto="home">${t("back")}</button>
    <div class="card glow">
      <div class="row"><span class="pill acc">${numLoc(done)}/${numLoc(items.length)} ${L("live", "লাইভ")}</span><div class="sp"></div><span class="muted">${esc((plan.weekdays || []).map((d) => pfDay(`2026-12-${20 + PF_DAYS.indexOf(d)}`, { weekday: "short" })).join(" · "))} · ${pfTime(plan.default_time)}</span></div>
      <div class="muted" style="margin-top:14px">${L("Next up", "পরের প্রজেক্ট")}</div>
      <b style="display:block;font-size:17px;margin-top:2px">${nx ? esc(nx.title) : L("Everything is published 🎉", "সব প্রকাশিত 🎉")}</b>
      ${nx ? `<div class="muted">${pfDay(nx.date, { weekday: "long", day: "numeric", month: "long" })} · ${pfTime(nx.time)}</div>` : ""}
      <div class="bar"><i style="width:${Math.round((done / items.length) * 100)}%"></i></div>
      <p class="muted" style="margin:12px 0 0">${L("At the set time you get a Telegram message with the Behance draft link and ready-to-copy text. Publish it, then tap Published here: the LinkedIn and Facebook/Instagram posts follow on their own.",
        "নির্ধারিত সময়ে Telegram-এ Behance draft লিংক আর কপি-রেডি লেখা আসবে। Publish করে এখানে Published চাপুন: LinkedIn আর Facebook/Instagram পোস্ট নিজে নিজে যাবে।")}</p>
    </div>
    <div class="grid2 actions"><button class="btn sec" id="pfResched">📅 ${L("Reschedule", "রিশিডিউল")}</button><button class="btn sec" id="pfCheck">🔔 ${L("Check now", "এখন চেক করুন")}</button></div>
    <div class="seg small" id="pfSeg"><button data-k="up">${L("Upcoming", "আসছে")}</button><button data-k="pub">${L("Published", "প্রকাশিত")}</button><button data-k="all">${L("All", "সব")}</button></div>
    <div class="card list">${list.map((it) => `
      <button class="item" data-n="${it.n}" style="width:100%;background:none;border-left:0;border-right:0;border-bottom:0;text-align:left;cursor:pointer">
        <span class="emoji" style="flex-direction:column;line-height:1"><b style="font:700 15px Poppins,sans-serif">${pfDate(it.date).getDate()}</b><small style="font-size:10px;color:var(--muted)">${pfDay(it.date, { month: "short" })}</small></span>
        <div class="sp"><div class="clip"><b>${esc(it.title)}</b></div>
          <div class="muted" style="margin-top:4px">#${it.n} · ${pfDay(it.date, { weekday: "short" })} ${pfTime(it.time)} · ${pfWhere(it)}</div></div>
        ${pfStatus(it)}</button>`).join("") || `<div class="empty">${L("Nothing here", "এখানে কিছু নেই")}</div>`}
    </div>
    ${(plan.owner_only || []).map((o) => `<div class="card"><div class="row"><span class="emoji">🔒</span><div class="sp"><b>${esc(o.title)}</b><div class="muted">${L("Stays a draft. You publish this one yourself.", "ড্রাফটে থাকবে, এটা আপনি নিজে publish করবেন।")}</div></div><a class="btn sec small" target="_blank" rel="noopener" href="${pfDraftUrl(o.behance_draft)}">${L("Open", "খুলুন")}</a></div></div>`).join("")}`;
  v.querySelectorAll("#pfSeg button").forEach((b) => { b.classList.toggle("on", b.dataset.k === tab); b.onclick = () => { S.pfTab = b.dataset.k; loadPortfolio(); }; });
  v.querySelectorAll("[data-n]").forEach((b) => b.onclick = () => pfOpen(Number(b.dataset.n)));
  $("#pfResched").onclick = pfReschedSheet;
  $("#pfCheck").onclick = async (e) => { busy(e.currentTarget, true); if (await pfRunJob("manual")) toast(L("Started. Telegram will tell you in a minute.", "চালু হয়েছে। এক মিনিটে Telegram-এ জানাবে।")); busy(e.currentTarget, false); };
}

/* ---------- one project ---------- */
function pfCopyRow(label, text, mono) {
  if (!text) return "";
  return `<div class="pfcopy"><div class="row"><span class="muted sp">${esc(label)}</span><button class="link" data-copy="${esc(text)}">${L("Copy", "কপি")}</button></div><div class="${mono ? "pftext" : "pftext short"}">${esc(text)}</div></div>`;
}
function pfOpen(n) {
  const it = pfItem(S.pf, n); if (!it) return;
  const c = it.copy || {}, soc = it.social || {}, links = it.links || {}, web = (it.where || []).includes("dribbble");
  const liState = soc.linkedin === "posted" ? L(`posted ✅ ${soc.posted_on ? pfDay(soc.posted_on) : ""}`, `পোস্ট হয়েছে ✅ ${soc.posted_on ? pfDay(soc.posted_on) : ""}`)
    : it.status === "published" ? L("goes out at the next LinkedIn autopost slot, with its cover", "পরের LinkedIn autopost স্লটে cover সহ যাবে")
    : L("after you mark it published", "Published চাপার পর");
  openSheet(`#${it.n} · ${it.title.split("·")[0].trim()}`, `
    <div class="row" style="margin-bottom:10px">${pfStatus(it)}<div class="sp"></div>${pfWhere(it)}</div>
    <b style="display:block;margin-bottom:12px">${esc(it.title)}</b>

    ${it.status !== "published" ? `
    <div class="card" style="margin:0 0 12px">
      <h4 style="margin:0 0 4px">📅 ${L("Date and time (Dhaka)", "তারিখ আর সময় (ঢাকা)")}</h4>
      <div class="grid2"><input type="date" id="pfD" value="${it.date}"><input type="time" id="pfT" value="${it.time || "20:30"}"></div>
      <div class="chiprow" style="margin-top:10px"><label><input type="checkbox" id="pfShift">${L("Move later projects by the same days", "পরের প্রজেক্টগুলোও সমান দিন সরাও")}</label></div>
      <button class="btn pri" id="pfSaveDate" style="margin-top:10px">${L("Save new date", "নতুন তারিখ সেভ করুন")}</button>
    </div>` : ""}

    <div class="card" style="margin:0 0 12px">
      <div class="row"><h4 class="sp" style="margin:0">Behance</h4><a class="btn sec small" target="_blank" rel="noopener" href="${links.behance || pfDraftUrl(it.behance_draft)}">${links.behance ? L("View live", "লাইভ দেখুন") : L("Open draft", "ড্রাফট খুলুন")} ↗</a></div>
      ${pfCopyRow("Title", c.behance_title)}${pfCopyRow("Tags", c.behance_tags)}${pfCopyRow("Categories", c.categories)}${pfCopyRow("Tools", c.tools)}${pfCopyRow("Description", c.behance_description, true)}
    </div>
    ${web ? `<div class="card" style="margin:0 0 12px">
      <div class="row"><h4 class="sp" style="margin:0">Dribbble</h4><a class="btn sec small" target="_blank" rel="noopener" href="${links.dribbble || (it.dribbble_draft ? `https://dribbble.com/uploads/${it.dribbble_draft}/edit` : "https://dribbble.com/uploads/new")}">${links.dribbble ? L("View live", "লাইভ দেখুন") : it.dribbble_draft ? L("Open draft", "ড্রাফট খুলুন") : L("Upload", "আপলোড")} ↗</a></div>
      ${pfCopyRow("Title", c.dribbble_title)}${pfCopyRow("Tags", c.dribbble_tags)}
      <p class="muted" style="margin:6px 0 0">${L("Images", "ছবি")}: Figma · ${esc(it.figma || "")}</p></div>` : ""}

    ${it.status === "scheduled" || it.status === "held" ? `
    <div class="card glow" style="margin:0 0 12px">
      <h4 style="margin:0 0 4px">✅ ${L("Published it?", "Publish করেছেন?")}</h4>
      <label class="f" for="pfB">${L("Behance project link", "Behance প্রজেক্ট লিংক")}</label><input type="url" id="pfB" placeholder="https://www.behance.net/gallery/…" value="${esc(links.behance || "")}">
      ${web ? `<label class="f" for="pfDr">${L("Dribbble shot link (optional)", "Dribbble শট লিংক (ঐচ্ছিক)")}</label><input type="url" id="pfDr" placeholder="https://dribbble.com/shots/…" value="${esc(links.dribbble || "")}">` : ""}
      <label class="f" for="pfF">${L("Flickr album link (optional)", "Flickr অ্যালবাম লিংক (ঐচ্ছিক)")}</label><input type="url" id="pfF" placeholder="https://www.flickr.com/…" value="${esc(links.flickr || "")}">
      <button class="btn pri" id="pfPub" style="margin-top:12px">${L("Mark published", "Published করুন")}</button>
    </div>` : ""}

    <div class="card" style="margin:0 0 12px" id="pfImgs"><h4 style="margin:0 0 4px">🖼️ ${L("Images to post", "পোস্টের ছবি")}</h4><p class="muted" style="margin:0">${L("Loading…", "লোড হচ্ছে…")}</p></div>

    <div class="card" style="margin:0 0 12px">
      <h4 style="margin:0 0 8px">📣 ${L("Social posts", "সোশ্যাল পোস্ট")}</h4>
      <div class="muted" style="margin-bottom:8px">LinkedIn + Facebook/Instagram: ${esc(liState)}</div>
      <label class="f" for="pfLi" style="margin-top:0">${L("LinkedIn post (the Behance link is added automatically)", "LinkedIn পোস্ট (Behance লিংক নিজে যোগ হবে)")}</label>
      <textarea id="pfLi" rows="5" ${soc.linkedin === "posted" ? "disabled" : ""}>${esc(c.linkedin || "")}</textarea>
      ${soc.linkedin === "posted" ? "" : `<button class="btn sec small" id="pfLiSave" style="margin-top:8px">${L("Save text", "লেখা সেভ করুন")}</button>`}
      <p class="muted">${L("X and Pinterest go live here once those accounts are connected. Until then, copy:", "X আর Pinterest অ্যাকাউন্ট কানেক্ট হলে এখান থেকেই যাবে। ততদিন কপি করে দিন:")}</p>
      ${pfCopyRow("X", (c.x || "").replace("[Behance link]", links.behance || "[Behance link]"))}${pfCopyRow("Pinterest", c.pinterest)}${pfCopyRow("Instagram", c.instagram, true)}
    </div>

    ${it.status === "published" ? "" : `<button class="btn sec" id="pfHold">${it.status === "held" ? L("Resume this project", "আবার চালু করুন") : L("Put on hold (skip reminders)", "স্থগিত রাখুন (রিমাইন্ডার বন্ধ)")}</button>`}
    ${pfCanEdit() ? "" : `<p class="muted">${L("Read only: connect your GitHub token in Me → Connections to make changes.", "শুধু দেখা যাবে: পরিবর্তনের জন্য আমি → কানেকশন-এ GitHub token দিন।")}</p>`}`,
  (box) => {
    pfImages(n, box.querySelector("#pfImgs"));
    box.querySelectorAll("[data-copy]").forEach((b) => b.onclick = async () => {
      try { await navigator.clipboard.writeText(b.dataset.copy); toast(L("Copied", "কপি হয়েছে")); } catch (e) { toast(L("Copy failed, select and copy by hand.", "কপি হয়নি, হাতে সিলেক্ট করে কপি করুন।")); }
    });
    const sd = box.querySelector("#pfSaveDate");
    if (sd) sd.onclick = async () => {
      const d = $("#pfD").value, tm = $("#pfT").value || "20:30", shift = $("#pfShift").checked;
      if (!d) return;
      const delta = Math.round((pfDate(d) - pfDate(it.date)) / 864e5);
      busy(sd, true);
      const ok = await pfSave((p) => {
        const me = pfItem(p, n), old = me.date;
        me.date = d; me.time = tm; me.reminded = "";
        if (shift && delta) p.items.forEach((x) => { if (x.n !== n && x.status !== "published" && x.date >= old) { x.date = pfAddDays(x.date, delta); x.reminded = ""; } });
      }, `portfolio: move #${n} to ${d} ${tm}`);
      busy(sd, false);
      if (ok) { toast(L("Rescheduled", "রিশিডিউল হয়েছে")); closeSheet(); loadPortfolio(); }
    };
    const pub = box.querySelector("#pfPub");
    if (pub) pub.onclick = async () => {
      const b = $("#pfB").value.trim(), dr = $("#pfDr")?.value.trim() || "", fl = $("#pfF").value.trim();
      if (!/^https:\/\/(www\.)?behance\.net\/gallery\/\d+/.test(b)) { toast(L("Paste the Behance project link (behance.net/gallery/…)", "Behance প্রজেক্ট লিংক দিন (behance.net/gallery/…)")); return; }
      busy(pub, true);
      const li = $("#pfLi")?.value.trim();
      const ok = await pfSave((p) => {
        const me = pfItem(p, n);
        me.status = "published"; me.published = pfToday();
        me.links = { ...(me.links || {}), behance: b, ...(dr ? { dribbble: dr } : {}), ...(fl ? { flickr: fl } : {}) };
        if (li) me.copy.linkedin = li;
      }, `portfolio: #${n} published`);
      if (ok) { await pfRunJob("app"); toast(L("Saved. The LinkedIn post goes out at the next autopost slot.", "সেভ হয়েছে। পরের autopost স্লটে LinkedIn পোস্ট যাবে।")); closeSheet(); loadPortfolio(); }
      busy(pub, false);
    };
    const ls = box.querySelector("#pfLiSave");
    if (ls) ls.onclick = async () => { busy(ls, true); if (await pfSave((p) => { pfItem(p, n).copy.linkedin = $("#pfLi").value.trim(); }, `portfolio: edit post #${n}`)) toast(L("Saved", "সেভ হয়েছে")); busy(ls, false); };
    const hold = box.querySelector("#pfHold");
    if (hold) hold.onclick = async () => {
      busy(hold, true);
      if (await pfSave((p) => { const me = pfItem(p, n); me.status = me.status === "held" ? "scheduled" : "held"; me.reminded = ""; }, `portfolio: hold/resume #${n}`)) { closeSheet(); loadPortfolio(); }
      busy(hold, false);
    };
  });
}


/* ---------- ready-made images: LinkedIn cover, Instagram carousel, Pinterest pins ---------- */
async function pfImages(n, el) {
  if (!el) return;
  try {
    S.pfAssets = S.pfAssets || await fetch(`portfolio/assets.json?v=${Date.now() >> 16}`).then((r) => r.json());
    const a = S.pfAssets[String(n).padStart(2, "0")] || {};
    const strip = (label, list, cls) => list && list.length ? `<div class="muted" style="margin:10px 0 6px">${esc(label)} · ${list.length}</div>
      <div class="pfstrip">${list.map((p, i) => `<a href="portfolio/${p}" target="_blank" rel="noopener" download="${esc(`pf-${n}-${label.toLowerCase()}-${i + 1}.jpg`)}"><img loading="lazy" class="${cls}" src="portfolio/${p}" alt="${esc(label)} ${i + 1}"></a>`).join("")}</div>` : "";
    el.innerHTML = `<h4 style="margin:0 0 4px">🖼️ ${L("Images to post", "পোস্টের ছবি")}</h4>
      <p class="muted" style="margin:0">${L("Tap an image to open it full size, then save it.", "ছবিতে চাপ দিলে বড় করে খুলবে, সেখান থেকে সেভ করুন।")}</p>
      ${strip("LinkedIn", a.cover ? [a.cover] : [], "w")}${strip("Instagram", a.instagram, "p")}${strip("Pinterest", a.pins, "p")}`;
  } catch (e) { el.innerHTML = `<p class="muted">${L("Images could not load.", "ছবি লোড হয়নি।")}</p>`; }
}

/* ---------- reschedule everything that is not published ---------- */
function pfReschedSheet() {
  const plan = S.pf, wd = plan.weekdays || ["Sun", "Tue", "Thu"];
  const left = plan.items.filter((x) => x.status === "scheduled").length;
  openSheet(L("Reschedule the rest", "বাকিগুলো রিশিডিউল"), `
    <p class="muted" style="margin-top:0">${L(`Spreads the ${left} unpublished projects over the days you pick, one per day, in their current order. Projects on hold are left out.`, `প্রকাশ না হওয়া ${numLoc(left)}টা প্রজেক্ট আপনার বাছাই করা দিনে, দিনে একটা করে, এখনকার ক্রমে বসাবে। স্থগিতগুলো বাদ থাকবে।`)}</p>
    <label class="f" for="rsStart">${L("Start from", "শুরু")}</label><input type="date" id="rsStart" value="${pfAddDays(pfToday(), 1)}">
    <label class="f">${L("Days of the week", "সপ্তাহের দিন")}</label>
    <div class="chiprow">${PF_DAYS.map((d, i) => `<label><input type="checkbox" value="${d}" ${wd.includes(d) ? "checked" : ""}>${pfDay(`2026-12-${20 + i}`, { weekday: "short" })}</label>`).join("")}</div>
    <label class="f" for="rsTime">${L("Time (Dhaka)", "সময় (ঢাকা)")}</label><input type="time" id="rsTime" value="${plan.default_time || "20:30"}">
    <div class="list" id="rsPrev" style="margin-top:12px"></div>
    <button class="btn pri" id="rsSave" style="margin-top:12px">${L("Apply new schedule", "নতুন শিডিউল সেভ করুন")}</button>`,
  (box) => {
    const plan2 = () => {
      const days = [...box.querySelectorAll(".chiprow input:checked")].map((x) => x.value);
      const start = $("#rsStart").value, tm = $("#rsTime").value || "20:30";
      if (!days.length || !start) return null;
      const todo = S.pf.items.filter((x) => x.status === "scheduled").sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time) || a.n - b.n);
      const out = []; let d = start;
      for (const it of todo) { while (!days.includes(PF_DAYS[pfDate(d).getDay()])) d = pfAddDays(d, 1); out.push({ n: it.n, title: it.title, date: d }); d = pfAddDays(d, 1); }
      return { days, tm, out };
    };
    const prev = () => { const r = plan2(); $("#rsPrev").innerHTML = r ? r.out.slice(0, 6).map((x) => `<div class="item"><span class="muted" style="width:92px">${pfDay(x.date)}</span><span class="sp clip">${esc(x.title)}</span></div>`).join("") + (r.out.length > 6 ? `<div class="muted">+${numLoc(r.out.length - 6)} ${L("more, last on", "আরো, শেষটা")} ${pfDay(r.out[r.out.length - 1].date)}</div>` : "") : ""; };
    box.querySelectorAll("input").forEach((i) => i.addEventListener("change", prev)); prev();
    $("#rsSave").onclick = async (e) => {
      const r = plan2(); if (!r) return; busy(e.currentTarget, true);
      const ok = await pfSave((p) => {
        p.weekdays = r.days; p.default_time = r.tm;
        r.out.forEach((x) => { const me = pfItem(p, x.n); if (me && me.status === "scheduled") { me.date = x.date; me.time = r.tm; me.reminded = ""; } });
      }, "portfolio: reschedule");
      busy(e.currentTarget, false);
      if (ok) { toast(L("New schedule saved", "নতুন শিডিউল সেভ হয়েছে")); closeSheet(); loadPortfolio(); }
    };
  });
}
