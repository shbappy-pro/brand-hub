/**
 * Brand Hub — shared AI for everyone who uses your app (free, no setup for them).
 *
 * The app sends a question here; this script asks Gemini with YOUR key and sends the answer back.
 * The key is stored in Script Properties, never in the app's code, so nobody can copy it.
 * Daily limits protect your free quota from being used up by one person.
 *
 * SETUP (once, about 5 minutes):
 *  1. script.google.com → New project → name it "Brand Hub AI". Delete everything, paste this file, Save.
 *  2. Get a free key at aistudio.google.com/apikey. Use a project WITHOUT billing, so you can never be charged.
 *  3. Project Settings (⚙ left) → Script properties → Add script property:
 *        GEMINI_API_KEY = your key
 *     Optional: DAILY_LIMIT (all users together, default 300), DEVICE_LIMIT (per device, default 30), MODEL (default: picked automatically)
 *  4. Deploy → New deployment → ⚙ → Web app. Execute as: Me. Who has access: Anyone. Deploy → allow → copy the Web app URL.
 *  5. In Brand Hub: Me → AI Assistant → "Shared AI for everyone" → paste the URL → Save.
 */

function doGet() { return json_({ ok: true, app: "brand-hub-ai" }); }

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    var props = PropertiesService.getScriptProperties();
    var key = props.getProperty("GEMINI_API_KEY");
    if (!key) return json_({ ok: false, error: "The app owner hasn't added GEMINI_API_KEY yet." });

    var msgs = (body.messages || []).slice(-12);
    var system = String(body.system || "").slice(0, 6000);
    var size = system.length + msgs.reduce(function (s, m) { return s + String(m.text || "").length; }, 0);
    if (!msgs.length) return json_({ ok: false, error: "Empty question." });
    if (size > 16000) return json_({ ok: false, error: "Message too long." });

    // daily limits (reset every day, Bangladesh time)
    var day = Utilities.formatDate(new Date(), "Asia/Dhaka", "yyyyMMdd");
    var device = String(body.device || "anon").replace(/[^a-z0-9]/gi, "").slice(0, 24) || "anon";
    var all = Number(props.getProperty("DAILY_LIMIT") || 300), per = Number(props.getProperty("DEVICE_LIMIT") || 30);
    var lock = LockService.getScriptLock(); lock.waitLock(10000);
    var cache = CacheService.getScriptCache();
    var used = Number(props.getProperty("used_" + day) || 0), mine = Number(cache.get("d_" + day + "_" + device) || 0);
    if (used >= all) { lock.releaseLock(); return json_({ ok: false, limit: "all", error: "Today's shared AI limit is used up. Try again tomorrow, or connect your own free Gemini key." }); }
    if (mine >= per) { lock.releaseLock(); return json_({ ok: false, limit: "device", error: "You've used today's free questions. Connect your own free Gemini key for more." }); }
    props.setProperty("used_" + day, String(used + 1)); cache.put("d_" + day + "_" + device, String(mine + 1), 21600 * 4);
    lock.releaseLock();
    cleanup_(props, day);

    var model = props.getProperty("MODEL") || pickModel_(key, props);
    var payload = {
      systemInstruction: { parts: [{ text: system }] },
      contents: msgs.map(function (m) { return { role: m.role === "user" ? "user" : "model", parts: [{ text: String(m.text || "") }] }; }),
      generationConfig: { maxOutputTokens: 1200 }
    };
    var r = UrlFetchApp.fetch("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent?key=" + encodeURIComponent(key), {
      method: "post", contentType: "application/json", payload: JSON.stringify(payload), muteHttpExceptions: true
    });
    var d = JSON.parse(r.getContentText() || "{}");
    if (r.getResponseCode() >= 300) {
      if (r.getResponseCode() === 404) props.deleteProperty("AUTO_MODEL");
      return json_({ ok: false, error: (d.error && d.error.message) || ("Gemini error " + r.getResponseCode()) });
    }
    var parts = (d.candidates && d.candidates[0] && d.candidates[0].content && d.candidates[0].content.parts) || [];
    var text = parts.map(function (p) { return p.text || ""; }).join("");
    return json_({ ok: true, text: text || "…", model: model, left: Math.max(0, per - mine - 1) });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

/* newest "flash" model this key can use; remembered until Gemini says it is gone */
function pickModel_(key, props) {
  var saved = props.getProperty("AUTO_MODEL");
  if (saved) return saved;
  var r = UrlFetchApp.fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=" + encodeURIComponent(key), { muteHttpExceptions: true });
  var list = (JSON.parse(r.getContentText() || "{}").models || [])
    .filter(function (m) { return (m.supportedGenerationMethods || []).indexOf("generateContent") >= 0 && /flash/.test(m.name) && !/image|tts|audio|live|exp|lite|preview/.test(m.name); })
    .map(function (m) { return m.name.replace("models/", ""); })
    .sort(function (a, b) { return b.localeCompare(a, undefined, { numeric: true }); });
  var model = list[0] || "gemini-2.0-flash";
  props.setProperty("AUTO_MODEL", model);
  return model;
}
function cleanup_(props, today) {
  var keys = props.getKeys();
  for (var i = 0; i < keys.length; i++) if (/^used_\d{8}$/.test(keys[i]) && keys[i] !== "used_" + today) props.deleteProperty(keys[i]);
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
