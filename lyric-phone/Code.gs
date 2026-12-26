/**
 * 聽歌寫詞：手機用的歌詞副本。正本在 OneDrive「歌詞」，這裡只收 Mac 傳來的、給手機讀。
 * @OnlyCurrentDoc
 */
// 只放通關碼的 SHA-256，部署時填入；W 可寫（Mac）、R 只能讀（手機）
const HASH = { W: '__HASH_W__', R: '__HASH_R__' };

function doPost(e) {
  let out;
  try { out = run_(JSON.parse(e.postData.contents)); } catch (x) { out = { error: String(x && x.message || x) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
function role_(k) {
  const h = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(k || '')).map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
  return h === HASH.W ? 'W' : h === HASH.R ? 'R' : '';
}
function sheet_() {
  const s = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  if (s.getLastRow() === 0) s.appendRow(['id', 'title', 'artist', 'lrc', 'at', 'del', 'fp']);
  return s;
}
function run_(q) {
  const role = role_(q.k);
  if (!role) return { error: 'denied' };
  const s = sheet_(), rows = s.getLastRow() > 1 ? s.getRange(2, 1, s.getLastRow() - 1, 7).getValues() : [];
  if (q.op === 'list') {
    const since = Number(q.since) || 0, got = rows.filter(r => r[4] > since);
    return { at: rows.reduce((m, r) => Math.max(m, r[4]), 0), songs: got.map(r => ({ id: String(r[0]), title: String(r[1]), artist: String(r[2]), lrc: r[5] ? '' : String(r[3]), del: !!r[5], fp: r[5] || !q.fp ? undefined : String(r[6]) })) };
  }
  if ((q.op !== 'put' && q.op !== 'fp') || role !== 'W') return { error: 'denied' };
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const now = Date.now(), at = {};
    (s.getLastRow() > 1 ? s.getRange(2, 1, s.getLastRow() - 1, 1).getValues() : []).forEach((r, i) => { at[r[0]] = i + 2; });
    if (q.op === 'fp') { // 聲音指紋：只補在已有歌詞的那一列
      const have = q.items.filter(x => at[x.id]);
      have.forEach(x => { s.getRange(at[x.id], 7).setNumberFormat('@').setValue(x.fp); s.getRange(at[x.id], 5).setNumberFormat('0').setValue(now); });
      return { ok: have.length, have: have.map(x => x.id) };
    }
    let next = s.getLastRow() + 1;
    q.items.slice(0, 200).forEach(x => {
      const row = at[x.id] || next++; at[x.id] = row;
      // 開頭若是 = + - @ 會被當成公式，一律存成純文字
      s.getRange(row, 1, 1, 6).setNumberFormat('@').setValues([[x.id, x.title, x.artist || '', x.lrc || '', '', x.del ? '1' : '']]);
      s.getRange(row, 5).setNumberFormat('0').setValue(now);
    });
    return { ok: q.items.length };
  } finally { lock.releaseLock(); }
}
