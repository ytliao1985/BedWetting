/**
 * 尿床記錄集點網頁的後端。貼到 Google 試算表的 Apps Script 裡使用。
 * 第一次使用：執行 setup()，從執行紀錄複製通關碼。
 */
var TABLES = {
  entries: { sheet: '每日紀錄', fields: ['id', 'status', 'note'], headers: ['日期', '狀態', '備註'] },
  rewards: { sheet: '獎品', fields: ['id', 'name', 'cost'], headers: ['編號', '獎品', '點數'] },
  redemptions: {
    sheet: '兌換紀錄',
    fields: ['id', 'name', 'cost', 'date'],
    headers: ['編號', '獎品', '點數', '兌換日期']
  }
};
var META_FIELDS = ['updatedAt', 'deleted'];
var META_HEADERS = ['更新時間（勿改）', '已刪除（勿改）'];

/** 建立工作表與通關碼。重複執行不會刪除資料，也不會更換通關碼。 */
function setup() {
  Object.keys(TABLES).forEach(getSheet_);
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('PASSCODE')) newPasscode_();
  Logger.log('通關碼：' + props.getProperty('PASSCODE'));
}

/** 通關碼外洩時執行，舊的會立刻失效。 */
function changePasscode() {
  newPasscode_();
  Logger.log('新的通關碼：' + PropertiesService.getScriptProperties().getProperty('PASSCODE'));
}

function newPasscode_() {
  var code = Utilities.getUuid().replace(/-/g, '').slice(0, 20);
  PropertiesService.getScriptProperties().setProperty('PASSCODE', code);
}

function doPost(e) {
  try {
    var request = JSON.parse(e.postData.contents);
    var passcode = PropertiesService.getScriptProperties().getProperty('PASSCODE');
    if (!passcode || request.passcode !== passcode) return json_({ ok: false, error: 'auth' });

    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      var data = {};
      Object.keys(TABLES).forEach(function (name) {
        data[name] = mergeTable_(name, (request.changes && request.changes[name]) || []);
      });
      SpreadsheetApp.flush();
      return json_({ ok: true, data: data });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: 'server' });
  }
}

/** 寫入較新的變更，回傳整張表 */
function mergeTable_(name, changes) {
  var sheet = getSheet_(name);
  var fields = TABLES[name].fields.concat(META_FIELDS);
  var lastRow = sheet.getLastRow();
  var rows = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, fields.length).getDisplayValues() : [];
  var records = rows.map(function (row) { return toRecord_(fields, row); });
  var position = {};
  records.forEach(function (r, i) { if (r.id) position[r.id] = i; });

  changes.forEach(function (change) {
    var id = String(change.id || '');
    if (!id || !isFinite(Number(change.updatedAt))) return;
    var i = position[id];
    if (i !== undefined && Number(change.updatedAt) <= records[i].updatedAt) return;
    if (i === undefined) {
      i = records.length;
      position[id] = i;
    }
    var row = toRow_(fields, change);
    var rowNumber = i + 2;
    if (rowNumber > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 100);
    // 先設成純文字，日期才不會被自動轉換
    sheet.getRange(rowNumber, 1, 1, fields.length).setNumberFormat('@').setValues([row]);
    records[i] = toRecord_(fields, row);
  });
  return records.filter(function (r) { return r.id; });
}

function toRow_(fields, record) {
  return fields.map(function (f) {
    if (f === 'deleted') return record.deleted === true ? '1' : '';
    var text = String(record[f] === undefined || record[f] === null ? '' : record[f]).slice(0, 500);
    // 開頭加空白，避免備註被試算表當成公式；讀取時會去掉
    return /^[=+\-@']/.test(text) ? ' ' + text : text;
  });
}

function toRecord_(fields, row) {
  var record = {};
  fields.forEach(function (f, i) {
    var text = String(row[i]).trim();
    if (f === 'deleted') record[f] = text === '1';
    else if (f === 'updatedAt' || f === 'cost') record[f] = Number(text);
    else record[f] = text;
  });
  return record;
}

function getSheet_(name) {
  var table = TABLES[name];
  var book = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = book.getSheetByName(table.sheet);
  if (!sheet) {
    sheet = book.insertSheet(table.sheet);
    var headers = table.headers.concat(META_HEADERS);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
