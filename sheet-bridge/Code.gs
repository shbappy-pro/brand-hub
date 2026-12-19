/**
 * Sheet bridge for the SH Autopost / Brand Hub app.
 * Lets the app read every tab of THIS spreadsheet and add new rows to a tab.
 *
 * Setup (5 minutes, free):
 *  1. Open your sheet → Extensions → Apps Script. Delete what's there, paste this whole file.
 *  2. Change SECRET below to any long random text (like a password). Save (Ctrl/Cmd+S).
 *  3. Deploy → New deployment → type "Web app".
 *       Execute as: Me      Who has access: Anyone
 *     Click Deploy, allow access, and copy the "Web app URL".
 *  4. In the app: Settings → Task sheet → paste the URL and the SECRET.
 *
 * Only someone who knows BOTH the URL and the SECRET can read or write your sheet.
 */
const SECRET = "CHANGE-ME-to-a-long-random-password";
const MAX_ROWS = 3000;

function doGet(e) { return handle_(e.parameter || {}); }
function doPost(e) {
  let body = {};
  try { body = JSON.parse(e.postData.contents); } catch (err) {}
  return handle_(body);
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function handle_(p) {
  if (SECRET.indexOf("CHANGE-ME") === 0) return out_({ ok: false, error: "Set the SECRET in the Apps Script first." });
  if (p.key !== SECRET) return out_({ ok: false, error: "Wrong key." });
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  try {
    if (p.action === "tabs") {
      return out_({ ok: true, title: ss.getName(), tabs: ss.getSheets().map(function (s) {
        const t = table_(s, 3);
        return { name: s.getName(), rows: Math.max(0, s.getLastRow() - t.headerRow), header: t.header };
      }) });
    }
    const sh = ss.getSheetByName(p.tab);
    if (!sh) return out_({ ok: false, error: "Tab not found: " + p.tab });
    if (p.action === "read") {
      const t = table_(sh, MAX_ROWS);
      return out_({ ok: true, tab: sh.getName(), headerRow: t.headerRow, header: t.header, rows: t.rows,
                    formulaCols: formulaCols_(sh, t), options: options_(sh, t) });
    }
    if (p.action === "append") return out_(append_(sh, p.row || {}));
    return out_({ ok: false, error: "Unknown action." });
  } catch (err) {
    return out_({ ok: false, error: String(err) });
  }
}

/** Finds the header row (first of the top 15 rows with 3+ filled cells) and returns the data under it. */
function table_(sh, limit) {
  const lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
  if (lastRow < 1 || lastCol < 1) return { headerRow: 1, header: [], rows: [] };
  const top = sh.getRange(1, 1, Math.min(15, lastRow), lastCol).getDisplayValues();
  let h = 0;
  for (let i = 0; i < top.length; i++) {
    if (top[i].filter(function (c) { return String(c).trim() !== ""; }).length >= 3) { h = i; break; }
  }
  const header = top[h].map(function (c) { return String(c).trim(); });
  let width = header.length;
  while (width > 0 && header[width - 1] === "") width--;
  const first = h + 2, count = lastRow - first + 1;
  let rows = [];
  if (count > 0 && width > 0) {
    const start = Math.max(first, lastRow - limit + 1);
    rows = sh.getRange(start, 1, lastRow - start + 1, width).getDisplayValues()
      .filter(function (r) { return r.some(function (c) { return String(c).trim() !== ""; }); });
  }
  return { headerRow: h + 1, header: header.slice(0, width), rows: rows, width: width };
}

/** Columns whose last filled cell is a formula: the app hides them, this script copies the formula down. */
function formulaCols_(sh, t) {
  const last = lastDataRow_(sh, t);
  if (last <= t.headerRow || !t.width) return [];
  const f = sh.getRange(last, 1, 1, t.width).getFormulas()[0];
  return t.header.filter(function (_, i) { return f[i] !== ""; });
}

/** Dropdown values from data validation on the first data row (if the sheet uses dropdowns). */
function options_(sh, t) {
  const res = {};
  if (!t.width) return res;
  const row = t.headerRow + 1;
  for (let c = 1; c <= t.width; c++) {
    const rule = sh.getRange(row, c).getDataValidation();
    if (!rule) continue;
    const type = rule.getCriteriaType(), vals = rule.getCriteriaValues();
    if (type === SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST) res[t.header[c - 1]] = vals[0];
    else if (type === SpreadsheetApp.DataValidationCriteria.VALUE_IN_RANGE)
      res[t.header[c - 1]] = vals[0].getDisplayValues().map(function (r) { return r[0]; }).filter(String);
  }
  return res;
}

function lastDataRow_(sh, t) {
  const last = sh.getLastRow();
  if (last <= t.headerRow) return t.headerRow;
  const vals = sh.getRange(t.headerRow + 1, 1, last - t.headerRow, t.width).getValues();
  for (let i = vals.length - 1; i >= 0; i--) {
    if (vals[i].some(function (c) { return c !== "" && c !== null; })) return t.headerRow + 1 + i;
  }
  return t.headerRow;
}

/** Adds one row. Values are matched to columns by header name; formula columns are copied from the row above. */
function append_(sh, data) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = table_(sh, 1);
    const last = lastDataRow_(sh, t), target = last + 1;
    const prevF = last > t.headerRow ? sh.getRange(last, 1, 1, t.width).getFormulasR1C1()[0] : [];
    for (let c = 0; c < t.width; c++) {
      const name = t.header[c];
      const cell = sh.getRange(target, c + 1);
      const has = Object.prototype.hasOwnProperty.call(data, name) && String(data[name]).trim() !== "";
      if (has) {
        let v = data[name];
        if (/date|day|তারিখ/i.test(name) && /^\d{4}-\d{2}-\d{2}$/.test(String(v))) {
          const p = String(v).split("-");
          v = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
        } else if (/^-?\d+(\.\d+)?$/.test(String(v))) {
          v = Number(v);
        }
        cell.setValue(v);
      } else if (prevF[c]) {
        cell.setFormulaR1C1(prevF[c]);
      }
    }
    if (last > t.headerRow) {
      sh.getRange(last, 1, 1, t.width).copyTo(sh.getRange(target, 1, 1, t.width), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
    }
    return { ok: true, row: target };
  } finally {
    lock.releaseLock();
  }
}
