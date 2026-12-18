// 模擬 Code.gs 用到的 Google 服務，讓後端程式可以在瀏覽器裡測試
/* eslint-disable no-unused-vars */
var fakeGoogle = { sheets: {}, props: {}, log: [] };

function FakeSheet() {
  this.cells = [];
  this.formats = {};
  this.maxRows = 3; // 故意很小，測試自動加列
}
FakeSheet.prototype = {
  getLastRow: function () { return this.cells.length; },
  getMaxRows: function () { return this.maxRows; },
  insertRowsAfter: function (after, n) { this.maxRows += n; },
  setFrozenRows: function () {},
  getRange: function (row, col, rows, cols) {
    var sheet = this;
    if (row + rows - 1 > sheet.maxRows) throw new Error('超出工作表範圍');
    return {
      setFontWeight: function () { return this; },
      setNumberFormat: function (f) { sheet.formats[row] = f; return this; },
      setValues: function (values) {
        values.forEach(function (v, i) {
          v.forEach(function (text) {
            if (/^=/.test(text)) throw new Error('被當成公式：' + text);
          });
          if (row > 1 && sheet.formats[row + i] !== '@') throw new Error('不是純文字格式');
          sheet.cells[row - 1 + i] = v.map(String);
        });
        return this;
      },
      getDisplayValues: function () {
        return sheet.cells.slice(row - 1, row - 1 + rows).map(function (r) { return r.slice(0, cols); });
      }
    };
  }
};
var SpreadsheetApp = {
  flush: function () {},
  getActiveSpreadsheet: function () {
    return {
      getSheetByName: function (n) { return fakeGoogle.sheets[n] || null; },
      insertSheet: function (n) { return (fakeGoogle.sheets[n] = new FakeSheet()); }
    };
  }
};
var PropertiesService = {
  getScriptProperties: function () {
    return {
      getProperty: function (k) { return fakeGoogle.props[k] || null; },
      setProperty: function (k, v) { fakeGoogle.props[k] = v; }
    };
  }
};
var LockService = { getScriptLock: function () { return { waitLock: function () {}, releaseLock: function () {} }; } };
var Utilities = { getUuid: function () { return crypto.randomUUID(); } };
var Logger = { log: function (t) { fakeGoogle.log.push(t); } };
var ContentService = {
  MimeType: { JSON: 'json' },
  createTextOutput: function (t) { return { text: t, setMimeType: function () { return this; } }; }
};
