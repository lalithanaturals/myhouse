/**
 * Household Accounts – automatic Google Sheet backup (Lalitha home, Firebase).
 *
 * Every 5 minutes this script checks the app's Firebase database. When anything has changed –
 * an entry by an admin or a family member, a tick, a new bill – it rewrites the tabs of this
 * Google Sheet with the latest data. Once a day it also keeps a dated copy on the "Daily copies"
 * tab, so a mistake in the app can be undone even after the sheet has been updated.
 * Google Sheets also keeps its own version history (File → Version history).
 *
 * SET UP (about 3 minutes, once):
 *  1. Sign in to Google with the account that owns the Firebase project "myhouse-45326"
 *     (the one you used to create Firebase). Open https://sheets.new to make a new sheet,
 *     and name it "Household Accounts – Automatic backup".
 *  2. Extensions → Apps Script. Delete what is there and paste this whole file.
 *  3. Project Settings (gear icon) → tick "Show appsscript.json manifest file in editor".
 *     Back in the Editor, open appsscript.json and replace it with the text in
 *     scripts/backup-sheet.appsscript.json from the same GitHub folder.
 *  4. Save (Ctrl/Cmd + S). Choose the function "setup" at the top and press Run.
 *     Google asks for permission: Review permissions → choose your account → Advanced →
 *     Go to the project → Allow.
 *  5. Done. The first backup appears straight away; after that it runs by itself every 5 minutes.
 *
 * Nothing is sent anywhere else: the script reads your Firebase database and writes this sheet.
 */
const PROJECT = 'myhouse-45326';
const BASE = 'https://firestore.googleapis.com/v1/projects/' + PROJECT + '/databases/(default)/documents';
const KEEP_DAYS = 90;

function setup() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('backup').timeBased().everyMinutes(5).create();
  backup(true);
  SpreadsheetApp.getActive().toast('Automatic backup is on. It checks for changes every 5 minutes.', 'Household Accounts', 8);
}

function api_(path, opt) {
  const r = UrlFetchApp.fetch(BASE + path, Object.assign({
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'x-goog-user-project': PROJECT },
    muteHttpExceptions: true, contentType: 'application/json'
  }, opt || {}));
  const c = r.getResponseCode();
  if (c === 404) return null;
  if (c !== 200) throw new Error('Firebase said ' + c + ': ' + r.getContentText().slice(0, 300) +
    (c === 403 ? '\nThis Google account needs to be an Owner or Editor of the Firebase project ' + PROJECT + '.' : ''));
  return JSON.parse(r.getContentText());
}
function list_(col) {
  let out = [], tok = '';
  do {
    const j = api_('/' + col + '?pageSize=300' + (tok ? '&pageToken=' + encodeURIComponent(tok) : ''));
    if (!j) break;
    out = out.concat(j.documents || []);
    tok = j.nextPageToken || '';
  } while (tok);
  return out;
}
function val_(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('mapValue' in v) { const o = {}, f = v.mapValue.fields || {}; for (const k in f) o[k] = val_(f[k]); return o; }
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(val_);
  return null;
}
// The app stores lists inside lists as {__a:[...]}; turn them back into lists.
function dec_(x) {
  if (Array.isArray(x)) return x.map(v => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 1 && Array.isArray(v.__a) ? dec_(v.__a) : dec_(v));
  if (x && typeof x === 'object') { const o = {}; for (const k in x) o[k] = dec_(x[k]); return o; }
  return x;
}
function doc_(d) { const o = {}, f = d.fields || {}; for (const k in f) o[k] = val_(f[k]); return dec_(o); }
const id_ = d => d.name.split('/').pop();

function backup(force) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const main = api_('/books/main');
    if (!main) { Logger.log('The books are empty.'); return; }
    const tx = list_('books/main/txns'), shared = list_('shared').filter(d => id_(d) !== 'backupinfo'),
      inbox = list_('inbox'), ticks = list_('ticks');
    const stamp = [main].concat(tx, shared, inbox, ticks).map(d => d.updateTime).sort().pop();
    const P = PropertiesService.getScriptProperties();
    if (!force && P.getProperty('stamp') === stamp) return;          // nothing changed

    const S = doc_(main);
    S.txns = [].concat.apply([], tx.map(d => doc_(d).list || []));
    const access = shared.filter(d => id_(d) === 'access').map(doc_)[0] || null;
    const inboxes = {}; inbox.forEach(d => inboxes[id_(d)] = doc_(d));
    const ss = SpreadsheetApp.getActive();
    const isIn = t => t.type === 'in', isOut = t => t.type === 'out';
    const txs = S.txns.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const bal = txs.reduce((n, t) => n + (isIn(t) ? +t.amt || 0 : isOut(t) ? -(+t.amt || 0) : 0), 0);
    const now = new Date();

    put_(ss, 'Summary', [['Household Accounts – automatic backup'], ['Last updated', now],
      ['Ledger entries', txs.length], ['Balance (all receipts − payments)', bal],
      ['Family members', (S.members || []).length], [],
      ['Updated by itself every 5 minutes when anything changes. Older copies: “Daily copies” tab and File → Version history.']]);
    put_(ss, 'Ledger', [['Date', 'Type', 'Category', 'Particulars', 'Money in', 'Money out', 'Mode', 'Handled by', 'Money from / into', 'Account', 'Reference', 'Platform']]
      .concat(txs.map(t => [t.date, isIn(t) ? 'Receipt' : isOut(t) ? 'Payment' : 'Transfer', t.cat || '', t.note || '',
        isIn(t) ? +t.amt : '', isOut(t) ? +t.amt : '', t.mode || '', t.by || '',
        t.from === 'hand' ? 'Hand cash' : 'House locker', t.acct || '', t.utr || '', t.plat || ''])));
    const T = [['Bills & Dues', 'recur', ['name', 'dir', 'cat', 'freq', 'day', 'amt', 'who']], ['Chits & Loans', 'loans', ['name', 'kind', 'org', 'value', 'inst', 'months']],
      ['Payroll', 'staff', ['name', 'role', 'amt']], ['Family members', 'members', ['name', 'rel', 'phone', 'email']], ['Groceries', 'groceries', ['item', 'qty', 'sec', 'done']],
      ['Tasks', 'work', ['task', 'who', 'due', 'status']], ['Reminders', 'reminders', ['name', 'type', 'due', 'repeat', 'amt']], ['Maintenance', 'repairs', ['item', 'asset', 'date', 'status']],
      ['Housekeeping', 'cleaning', ['task', 'who', 'time']]];
    T.forEach(([name, key, pref]) => put_(ss, name, table_(S[key] || [], pref)));
    const entries = [];
    Object.keys(inboxes).forEach(em => (inboxes[em].entries || []).forEach(e => entries.push(Object.assign({ from: inboxes[em].name || em }, e))));
    put_(ss, 'Family entries', table_(entries, ['from', 'kind', 'status', 'amt', 'cat', 'note', 'date']));

    const full = JSON.stringify({ app: 'Household Accounts', saved: now.toISOString(), books: S, access: access, inbox: inboxes });
    const parts = chunks_(full);
    put_(ss, 'Full backup', [['Part', 'Data (do not edit)']].concat(parts.map((p, i) => [i + 1, p])));

    // one dated copy per day
    const day = Utilities.formatDate(now, 'Asia/Kolkata', 'yyyy-MM-dd');
    let dc = ss.getSheetByName('Daily copies') || ss.insertSheet('Daily copies');
    const last = dc.getLastRow(), seen = last ? dc.getRange(1, 1, last, 1).getValues().map(r => String(r[0])) : [];
    if (!last) dc.appendRow(['Date', 'Data (do not edit) – one day per row, continued across columns']);
    const row = [day].concat(parts);
    const at = seen.indexOf(day);
    if (at > 0) { dc.getRange(at + 1, 1, 1, dc.getMaxColumns()).clearContent(); ensureCols_(dc, row.length); dc.getRange(at + 1, 1, 1, row.length).setValues([row]); }
    else { ensureCols_(dc, row.length); dc.appendRow(row); }
    if (dc.getLastRow() > KEEP_DAYS + 1) dc.deleteRows(2, dc.getLastRow() - KEEP_DAYS - 1);

    P.setProperty('stamp', stamp);
    // let the app show when the last automatic backup ran
    api_('/shared/backupinfo', { method: 'patch', payload: JSON.stringify({ fields: {
      at: { stringValue: now.toISOString() }, url: { stringValue: ss.getUrl() }, entries: { integerValue: String(txs.length) } } }) });
  } finally { lock.releaseLock(); }
}

function table_(rows, pref) {
  const keys = []; (pref || []).forEach(k => keys.push(k));
  rows.forEach(r => Object.keys(r || {}).forEach(k => { if (keys.indexOf(k) < 0) keys.push(k); }));
  return [keys].concat(rows.map(r => keys.map(k => { const v = r ? r[k] : ''; return v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : v; })));
}
function chunks_(s) { const out = []; for (let i = 0; i < s.length; i += 45000) out.push(s.slice(i, i + 45000)); return out; }
function ensureCols_(sh, n) { if (sh.getMaxColumns() < n) sh.insertColumnsAfter(sh.getMaxColumns(), n - sh.getMaxColumns()); }
function put_(ss, name, rows) {
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clearContents();
  if (!rows.length) return;
  const w = Math.max.apply(null, rows.map(r => r.length || 1));
  const data = rows.map(r => { const x = r.slice(); while (x.length < w) x.push(''); return x; });
  ensureCols_(sh, w);
  if (sh.getMaxRows() < data.length) sh.insertRowsAfter(sh.getMaxRows(), data.length - sh.getMaxRows());
  sh.getRange(1, 1, data.length, w).setValues(data);
  sh.getRange(1, 1, 1, w).setFontWeight('bold');
  if (name !== 'Summary') sh.setFrozenRows(1);
}
