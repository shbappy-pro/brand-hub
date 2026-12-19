/* ================= DEMO DATA (open with ?demo) ================= */
function demoGh(method, path) {
  const now = Date.now(), iso = (m) => new Date(now - m * 60000).toISOString();
  const R = (o) => Promise.resolve(JSON.parse(JSON.stringify(o)));
  const enc = (o) => ({ content: b64enc(typeof o === "string" ? o : JSON.stringify(o)), sha: "x", path: "", name: "", html_url: "#", size: 300 });
  const repos = [
    { name: "linkedin-autopost", full_name: "demo-user/linkedin-autopost", description: "Daily LinkedIn + Facebook auto-posting", language: "Python", pushed_at: iso(20), private: false, homepage: "", html_url: "#", default_branch: "main" },
    { name: "portfolio-site", full_name: "demo-user/portfolio-site", description: "Personal portfolio (Vercel)", language: "TypeScript", pushed_at: iso(60 * 30), private: true, homepage: "https://example.com", html_url: "#", default_branch: "main" },
    { name: "social-kit", full_name: "demo-user/social-kit", description: "Templates and automation for social posts", language: "JavaScript", pushed_at: iso(60 * 24 * 4), private: true, homepage: "", html_url: "#", default_branch: "main" },
  ];
  if (method !== "GET") { if (path.includes("dispatches")) S.demoRun = now; return R({ content: { sha: "y" } }); }
  if (path === "/user") return R({ login: "demo-user" });
  if (path.startsWith("/user/repos")) return R(repos);
  const m = path.match(/^\/repos\/([^/]+\/[^/]+)(.*)$/); if (!m) return Promise.reject(new ApiError(404, "demo"));
  const [, full, rest] = m, repo = repos.find((r) => r.full_name === full) || repos[0];
  const seed = full.length;
  if (rest === "") return R(repo);
  if (/^\/actions\/runs\?per_page=100/.test(rest)) {
    const runs = []; for (let d = 0; d < 14; d++) for (let k = 0; k < ((d * 7 + seed) % 4) + (full.includes("autopost") ? 2 : 0); k++) {
      const fail = (d + k + seed) % 9 === 0;
      runs.push({ id: d * 10 + k, name: full.includes("autopost") ? (k % 2 ? "Notify updates" : "Daily LinkedIn post") : full.includes("portfolio") ? "Deploy preview" : "Build templates", status: "completed", conclusion: fail ? "failure" : "success", created_at: iso(d * 1440 + k * 90 + 30), updated_at: iso(d * 1440 + k * 90 + 28), html_url: "#" });
    }
    return R({ workflow_runs: runs });
  }
  if (rest.startsWith("/actions/runs")) return R({ workflow_runs: [{ status: "completed", conclusion: full.includes("kit") ? "failure" : "success", created_at: iso(90), html_url: "#" }] });
  if (rest === `/actions/workflows/${WF}`) return full.includes("autopost") ? R({ state: "active" }) : Promise.reject(new ApiError(404, "x"));
  if (rest.startsWith(`/actions/workflows/${WF}/runs`)) return R({ workflow_runs: [
    { status: S.demoRun && now - S.demoRun < 2500 ? "in_progress" : "completed", conclusion: "success", event: "workflow_dispatch", created_at: S.demoRun ? new Date(S.demoRun).toISOString() : iso(3), html_url: "#" },
    { status: "completed", conclusion: "success", event: "schedule", created_at: iso(60 * 7), html_url: "#" }, { status: "completed", conclusion: "failure", event: "workflow_dispatch", created_at: iso(60 * 26), html_url: "#" }] });
  if (rest === "/actions/workflows") return R({ workflows: full.includes("autopost") ? [{ id: 1, name: "Daily LinkedIn post", path: ".github/workflows/daily-post.yml", state: "active" }, { id: 2, name: "Notify updates", path: ".github/workflows/notify.yml", state: "active" }] : full.includes("portfolio") ? [] : [{ id: 3, name: "Build templates", path: ".github/workflows/build.yml", state: "disabled_manually" }] });
  if (/workflows\/\d+\/runs/.test(rest)) return R({ workflow_runs: [{ status: "completed", conclusion: "success", created_at: iso(200), html_url: "#" }] });
  if (rest.startsWith("/commits")) return R([{ html_url: "#", commit: { message: "Update hero section copy", author: { name: "Demo", date: iso(60 * 30) } } }]);
  if (rest.startsWith("/issues")) return R(full.includes("autopost") ? [{ number: 1, title: "LinkedIn token expires in 6 days — renew it", body: "Run python scripts/get_linkedin_token.py on your computer.", created_at: iso(120) }] : []);
  if (rest === "/pages") return Promise.reject(new ApiError(404, "x"));
  if (rest.startsWith("/deployments/")) return R([{ state: "success" }]);
  if (rest.startsWith("/deployments")) return full.includes("portfolio") ? R([{ id: 9, environment: "Production", created_at: iso(60 * 30) }]) : R([]);
  if (rest.startsWith("/contents/.github/workflows")) return R(enc('on:\n  schedule:\n    - cron: "20 3 * * *"\n'));
  if (rest.startsWith("/contents/data/history.json")) return R(enc([...Array(9)].map((_, i) => ({ date: new Date(now - (i * 3 + 1) * 86400000).toISOString().slice(0, 10), topic: ["Linear easing makes reels look cheap", "Two typefaces are enough", "Turn one-off tasks into retainers"][i % 3], keyword: "motion design", image: false, id: "urn:li:share:" + i })).reverse()));
  if (rest.startsWith("/contents/data/preview/info.json")) return R(enc({ created: iso(3), topic: "Why your brand needs two typefaces, not five", keyword: "brand identity", has_card: false, linkedin: "Most brand identity problems start with one thing: too many fonts.\n\nMy rule:\n1. One headline face\n2. One body face\n3. Weight and size for hierarchy\n\n#BrandIdentity #Typography", facebook: "বেশিরভাগ brand identity সমস্যার শুরু একটাই জায়গা থেকে: অনেক বেশি font।\n\n#BrandIdentity" }));
  if (rest.startsWith("/contents/queue/")) return R(enc("Eid Mubarak! Wishing everyone peace and happiness.\n\n#EidMubarak"));
  if (rest.startsWith("/contents/queue")) return R([{ name: "202612190900-app.txt", sha: "a" }]);
  if (rest.startsWith("/contents/config.yaml")) return R(enc("author:\n  name: \"Demo User\"\npillars:\n  - \"Motion design principles\"\n"));
  if (rest.startsWith("/contents/src/data/site.json")) return R({ ...enc('{\n  "headline": "Motion & Graphics Designer"\n}\n'), path: "src/data/site.json", name: "site.json" });
  if (rest.startsWith("/contents/src/data")) return R([{ name: "site.json", path: "src/data/site.json", type: "file", size: 300 }]);
  if (rest.startsWith("/contents/src")) return R([{ name: "data", path: "src/data", type: "dir" }, { name: "App.tsx", path: "src/App.tsx", type: "file", size: 4200 }]);
  if (rest.startsWith("/contents/")) return R([{ name: "src", path: "src", type: "dir" }, { name: "README.md", path: "README.md", type: "file", size: 1800 }, { name: "package.json", path: "package.json", type: "file", size: 900 }]);
  return Promise.reject(new ApiError(404, "demo"));
}
function demoSheet(p) {
  const cats = ["Social Media Design - Statics", "Campaign Creatives", "Video Editing", "UI / UX Design", "Web Graphics", "Revision / Feedback", "Meeting"];
  const who = ["Team lead", "Manager", "Myself"], proj = ["Facebook Creatives", "Website and Mobile View", "Internal / Admin"];
  const header = ["Date", "Task", "Category", "Project", "Assigned by", "Status", "Month"];
  if (p.action === "tabs") return Promise.resolve({ ok: true, title: "Work log (demo)", tabs: [{ name: "Dashboard", rows: 7, header: ["", "Month", "Tasks"] }, { name: "Task Log", rows: 160, header }] });
  if (p.action === "append") return Promise.resolve({ ok: true, row: 200 });
  const rows = []; const now = new Date();
  for (let i = 0; i < 160; i++) { const d = new Date(now); d.setDate(d.getDate() - Math.floor(i * 1.1)); rows.push([d.toISOString().slice(0, 10), ["Eid offer banner", "Product reel edit", "Landing page hero", "Story set", "Logo revision"][i % 5], cats[(i * 3) % 7], proj[i % 3], who[i % 3], i % 6 ? "Done" : "In progress", ""]); }
  return Promise.resolve({ ok: true, tab: p.tab, header, rows: rows.reverse(), formulaCols: ["Month"], options: {} });
}

function demoMoney() {
  const d = EMPTY_MONEY(), now = new Date();
  const notes = { food: ["Lunch", "Groceries", "Tea & snacks"], transport: ["Uber", "Bus", "CNG"], shopping: ["T-shirt", "Headphones"], fun: ["Movie"], health: ["Pharmacy"], mobile: ["Internet pack"], family: ["Sent home"] };
  let seed = 7; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  for (let back = 0; back < 170; back++) {
    const day = new Date(now); day.setDate(now.getDate() - back); const date = todayISO(day);
    const n = 1 + Math.floor(rnd() * 3);
    for (let k = 0; k < n; k++) { const cats = Object.keys(notes), c = cats[Math.floor(rnd() * cats.length)];
      d.tx.push({ id: uid() + back + k, type: "expense", amount: Math.round((c === "family" ? 3000 : c === "shopping" ? 1500 : 80 + rnd() * 400) / 10) * 10, cat: c, note: notes[c][Math.floor(rnd() * notes[c].length)], date, at: "12:00:00", u: 1 }); }
    if (day.getDate() === 1) { d.tx.push({ id: uid() + "s" + back, type: "income", amount: 55000, cat: "salary", note: "Salary", date, at: "10:00:00", u: 1 }); d.tx.push({ id: uid() + "r" + back, type: "expense", amount: 12000, cat: "rent", note: "House rent", date, at: "11:00:00", u: 1 }); }
    if (day.getDate() === 15) d.tx.push({ id: uid() + "f" + back, type: "income", amount: 8000 + Math.round(rnd() * 6000), cat: "freelance", note: "Client project", date, at: "18:00:00", u: 1 });
  }
  d.budget = { total: 50000, cats: { food: 9000, transport: 3000, shopping: 8000, fun: 3000 } };
  const dd = now.getDate();
  d.bills = [{ id: "b1", name: "Electricity", amount: 1400, day: Math.min(28, dd + 2), cat: "utilities", paid: {}, u: 1 }, { id: "b2", name: "Internet (WiFi)", amount: 1000, day: 5, cat: "mobile", paid: { [monthKey(now)]: "x" }, u: 1 }, { id: "b3", name: "House rent", amount: 12000, day: 1, cat: "rent", paid: { [monthKey(now)]: "x" }, u: 1 }];
  d.goals = [{ id: "g1", name: "New laptop", target: 120000, saved: 46000, emoji: "💻", u: 1 }, { id: "g2", name: "Emergency fund", target: 100000, saved: 72000, emoji: "🛟", u: 1 }];
  return d;
}
