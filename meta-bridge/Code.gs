/**
 * Brand Hub — Facebook Pages + Instagram bridge (free, runs in your Google account).
 *
 * What it does:
 *  - Keeps your Page tokens here, never on your phone or in GitHub.
 *  - The app asks it to: post to your Pages/Instagram, list new comments, reply, show follower counts.
 *  - Every hour it checks your linkedin-autopost repo. When today's LinkedIn post is out, it shares the
 *    same post (and card) to the Pages / Instagram accounts you switched on. It only READS that repo.
 *
 * SETUP (once, ~10 minutes). Full steps with pictures are in the README.
 *  1. script.google.com → New project → name "Brand Hub Meta". Paste this file. Save.
 *  2. Project Settings ⚙ → Script properties → add:
 *        SECRET          = a long password you make up (the app needs it too)
 *        META_APP_ID     = your Meta app's App ID
 *        META_APP_SECRET = your Meta app's App secret
 *        AUTOPOST_REPO   = shbappy-pro/linkedin-autopost   (optional, for the daily share)
 *  3. Deploy → New deployment → ⚙ Web app. Execute as: Me. Who has access: Anyone. Deploy, allow, copy the URL.
 *  4. In Brand Hub: Me → Connections → Facebook & Instagram → paste URL + SECRET → Connect with Facebook.
 */
var GRAPH = "https://graph.facebook.com/";
var IG_JPEG = "https://images.weserv.nl/?output=jpg&q=90&url=";   // Instagram only accepts JPEG; this free proxy converts PNG cards

function doGet() { return out_({ ok: true, app: "brand-hub-meta" }); }

function doPost(e) {
  try {
    var b = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    var props = PropertiesService.getScriptProperties();
    var secret = props.getProperty("SECRET");
    if (!secret) return out_({ ok: false, error: "Add the SECRET script property first." });
    if (b.key !== secret) return out_({ ok: false, error: "Wrong secret key." });
    switch (b.action) {
      case "status": return out_(status_(props, b.stats));
      case "connect": return out_(connect_(props, b.userToken));
      case "settings": return out_(settings_(props, b));
      case "post": return out_(post_(props, b));
      case "comments": return out_(comments_(props));
      case "reply": return out_(reply_(props, b));
      case "shareNow": return out_(shareToday_(true));
      case "disconnect": props.deleteProperty("PAGES"); return out_({ ok: true });
      default: return out_({ ok: false, error: "Unknown action" });
    }
  } catch (err) { return out_({ ok: false, error: String(err && err.message || err) }); }
}

/* ---------- connect: short user token → long-lived → page tokens that don't expire ---------- */
function connect_(props, userToken) {
  if (!userToken) return { ok: false, error: "No Facebook token." };
  var id = props.getProperty("META_APP_ID"), sec = props.getProperty("META_APP_SECRET");
  if (!id || !sec) return { ok: false, error: "Add META_APP_ID and META_APP_SECRET script properties." };
  var long = g_("oauth/access_token", { grant_type: "fb_exchange_token", client_id: id, client_secret: sec, fb_exchange_token: userToken }).access_token;
  var acc = g_("me/accounts", { fields: "id,name,access_token,instagram_business_account{id,username}", limit: 50, access_token: long });
  var old = pages_(props), keep = {};
  old.forEach(function (p) { keep[p.id] = p; });
  var pages = (acc.data || []).map(function (p) {
    var o = keep[p.id] || {};
    return { id: p.id, name: p.name, token: p.access_token, ig: p.instagram_business_account || null,
      fbAuto: o.fbAuto !== undefined ? o.fbAuto : true, igAuto: o.igAuto !== undefined ? o.igAuto : !!p.instagram_business_account };
  });
  if (!pages.length) return { ok: false, error: "No Pages found. Did you allow access to your Pages?" };
  props.setProperty("PAGES", JSON.stringify(pages));
  ensureTrigger_();
  return status_(props, true);
}
function settings_(props, b) {
  var pages = pages_(props), by = {};
  (b.pages || []).forEach(function (x) { by[x.id] = x; });
  pages.forEach(function (p) { if (by[p.id]) { p.fbAuto = !!by[p.id].fbAuto; p.igAuto = !!by[p.id].igAuto && !!p.ig; } });
  props.setProperty("PAGES", JSON.stringify(pages));
  if (b.autopostRepo !== undefined) props.setProperty("AUTOPOST_REPO", String(b.autopostRepo || "").trim());
  return status_(props, false);
}
function status_(props, withStats) {
  var pages = pages_(props);
  return { ok: true, connected: pages.length > 0, autopostRepo: props.getProperty("AUTOPOST_REPO") || "", lastShared: props.getProperty("LAST_SHARED") || "",
    lastLog: JSON.parse(props.getProperty("LAST_LOG") || "[]"),
    pages: pages.map(function (p) {
      var o = { id: p.id, name: p.name, ig: p.ig ? { id: p.ig.id, username: p.ig.username } : null, fbAuto: p.fbAuto, igAuto: p.igAuto };
      if (withStats) {
        try { var f = g_(p.id, { fields: "followers_count,fan_count", access_token: p.token }); o.fbFollowers = f.followers_count || f.fan_count || 0; } catch (e) { o.fbError = String(e.message || e); }
        if (p.ig) try { var i = g_(p.ig.id, { fields: "followers_count,media_count", access_token: p.token }); o.igFollowers = i.followers_count || 0; o.igPosts = i.media_count || 0; } catch (e) { o.igError = String(e.message || e); }
      }
      return o;
    }) };
}

/* ---------- posting ---------- */
function post_(props, b) {
  var pages = pages_(props), results = [];
  var text = String(b.text || "").trim(), image = String(b.imageUrl || "").trim();
  if (!text && !image) return { ok: false, error: "Nothing to post." };
  (b.targets || []).forEach(function (t) {
    var p = pages.filter(function (x) { return x.id === t.page; })[0]; if (!p) return;
    if (t.fb) results.push(postFb_(p, text, image));
    if (t.ig) results.push(postIg_(p, text, image));
  });
  return { ok: results.length > 0 && results.every(function (r) { return r.ok; }), results: results };
}
function postFb_(p, text, image) {
  try {
    var r = image ? gp_(p.id + "/photos", { url: image, caption: text, access_token: p.token }) : gp_(p.id + "/feed", { message: text, access_token: p.token });
    return { ok: true, where: p.name, platform: "facebook", id: r.post_id || r.id };
  } catch (e) { return { ok: false, where: p.name, platform: "facebook", error: String(e.message || e) }; }
}
function postIg_(p, text, image) {
  var where = p.ig ? "@" + p.ig.username : p.name;
  if (!p.ig) return { ok: false, where: where, platform: "instagram", error: "This Page has no Instagram business account linked." };
  if (!image) return { ok: false, where: where, platform: "instagram", error: "Instagram needs an image." };
  try {
    var c = gp_(p.ig.id + "/media", { image_url: IG_JPEG + encodeURIComponent(image.replace(/^https?:\/\//, "")), caption: igCaption_(text), access_token: p.token });
    for (var i = 0; i < 10; i++) {   // wait until Instagram has fetched the image
      var s = g_(c.id, { fields: "status_code", access_token: p.token });
      if (s.status_code === "FINISHED") break;
      if (s.status_code === "ERROR") throw new Error("Instagram couldn't use the image.");
      Utilities.sleep(3000);
    }
    var r = gp_(p.ig.id + "/media_publish", { creation_id: c.id, access_token: p.token });
    return { ok: true, where: where, platform: "instagram", id: r.id };
  } catch (e) { return { ok: false, where: where, platform: "instagram", error: String(e.message || e) }; }
}
function igCaption_(text) {
  var tags = 0;   // Instagram allows at most 30 hashtags and 2,200 characters
  return text.replace(/#[\w\u0980-\u09FF]+/g, function (m) { tags++; return tags > 30 ? "" : m; }).slice(0, 2200);
}

/* ---------- comments inbox ---------- */
function comments_(props) {
  var list = [];
  pages_(props).forEach(function (p) {
    try {
      var feed = g_(p.id + "/posts", { fields: "id,message,permalink_url,comments.limit(10).order(reverse_chronological){id,from,message,created_time,comment_count}", limit: 8, access_token: p.token });
      (feed.data || []).forEach(function (post) {
        ((post.comments && post.comments.data) || []).forEach(function (c) {
          if (c.from && c.from.id === p.id) return;   // skip the Page's own replies
          list.push({ platform: "facebook", page: p.id, where: p.name, id: c.id, who: (c.from && c.from.name) || "Facebook user", text: c.message || "", time: c.created_time, replies: c.comment_count || 0, post: (post.message || "").slice(0, 80), link: post.permalink_url });
        });
      });
    } catch (e) { list.push({ platform: "facebook", page: p.id, where: p.name, error: String(e.message || e) }); }
    if (!p.ig) return;
    try {
      var media = g_(p.ig.id + "/media", { fields: "id,caption,permalink,comments.limit(10){id,username,text,timestamp,replies{id}}", limit: 8, access_token: p.token });
      (media.data || []).forEach(function (m) {
        ((m.comments && m.comments.data) || []).forEach(function (c) {
          if (c.username === p.ig.username) return;
          list.push({ platform: "instagram", page: p.id, where: "@" + p.ig.username, id: c.id, who: "@" + c.username, text: c.text || "", time: c.timestamp, replies: (c.replies && c.replies.data && c.replies.data.length) || 0, post: (m.caption || "").slice(0, 80), link: m.permalink });
        });
      });
    } catch (e) { list.push({ platform: "instagram", page: p.id, where: "@" + p.ig.username, error: String(e.message || e) }); }
  });
  list.sort(function (a, b) { return String(b.time || "").localeCompare(String(a.time || "")); });
  return { ok: true, comments: list.slice(0, 60) };
}
function reply_(props, b) {
  var p = pages_(props).filter(function (x) { return x.id === b.page; })[0];
  if (!p) return { ok: false, error: "Page not connected." };
  var text = String(b.text || "").trim(); if (!text) return { ok: false, error: "Empty reply." };
  var r = b.platform === "instagram" ? gp_(b.commentId + "/replies", { message: text, access_token: p.token }) : gp_(b.commentId + "/comments", { message: text, access_token: p.token });
  return { ok: true, id: r.id };
}

/* ---------- daily auto-share of the LinkedIn post (hourly check, shares once per day) ---------- */
function hourly() { shareToday_(false); }
function shareToday_(force) {
  var props = PropertiesService.getScriptProperties(), repo = props.getProperty("AUTOPOST_REPO");
  if (!repo) return { ok: false, error: "Set AUTOPOST_REPO first." };
  var today = Utilities.formatDate(new Date(), "Asia/Dhaka", "yyyy-MM-dd");
  var hist = JSON.parse(UrlFetchApp.fetch("https://raw.githubusercontent.com/" + repo + "/main/data/history.json?t=" + Date.now()).getContentText() || "[]");
  var last = hist[hist.length - 1];
  if (!last || last.date !== today) return { ok: true, skipped: "No LinkedIn post today yet." };
  if (!force && props.getProperty("LAST_SHARED") === last.date) return { ok: true, skipped: "Already shared today." };
  var md = UrlFetchApp.fetch("https://raw.githubusercontent.com/" + repo + "/main/data/posts/" + last.date + ".md", { muteHttpExceptions: true });
  var text = md.getResponseCode() === 200 ? md.getContentText().replace(/^# .*\n+/, "").trim() : (last.hook || last.topic || "");
  var image = last.image ? "https://raw.githubusercontent.com/" + repo + "/main/data/cards/" + last.date + ".png" : "";
  var results = [];
  pages_(props).forEach(function (p) {
    if (p.fbAuto) results.push(postFb_(p, text, image));
    if (p.igAuto && p.ig && image) results.push(postIg_(p, text, image));
  });
  props.setProperty("LAST_SHARED", last.date);
  props.setProperty("LAST_LOG", JSON.stringify(results.map(function (r) { return { ok: r.ok, where: r.where, platform: r.platform, error: r.error || "" }; })));
  return { ok: true, shared: last.date, results: results };
}
function ensureTrigger_() {
  var has = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === "hourly"; });
  if (!has) ScriptApp.newTrigger("hourly").timeBased().everyHours(1).create();
}

/* ---------- helpers ---------- */
function pages_(props) { return JSON.parse(props.getProperty("PAGES") || "[]"); }
function q_(o) { return Object.keys(o).map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(o[k]); }).join("&"); }
function g_(path, params) { return check_(UrlFetchApp.fetch(GRAPH + path + "?" + q_(params), { muteHttpExceptions: true })); }
function gp_(path, params) { return check_(UrlFetchApp.fetch(GRAPH + path, { method: "post", payload: params, muteHttpExceptions: true })); }
function check_(r) {
  var d = JSON.parse(r.getContentText() || "{}");
  if (r.getResponseCode() >= 300 || d.error) throw new Error((d.error && d.error.message) || ("Facebook error " + r.getResponseCode()));
  return d;
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
