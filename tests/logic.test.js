const {
  addDays, computeStats, isValidDate, monthlyStats, normalizeRecord, starsLit,
} = window.DryLogic;
const { createStore, makeConnectLink, parseConnectLink } = window.DryStore;

const { setup, doPost, changePasscode, fakeGoogle } = window;
const results = [];
async function test(name, fn) {
  try {
    await fn();
    results.push(`ok   ${name}`);
  } catch (err) {
    results.push(`FAIL ${name}\n     ${err.message}`);
  }
}
function eq(actual, expected) {
  const [a, b] = [JSON.stringify(actual), JSON.stringify(expected)];
  if (a !== b) throw new Error(`得到 ${a}，預期 ${b}`);
}

/** 'DDWD.' 從 start 起：D 乾爽、W 尿床、. 沒記 */
const days = (start, pattern) => [...pattern].flatMap((c, i) => (c === '.' ? [] : [{
  id: addDays(start, i), status: c === 'D' ? 'dry' : 'wet', note: '', updatedAt: 1, deleted: false,
}]));
const run = (pattern, { start = '2026-03-01', today, spent = [] } = {}) => computeStats(
  days(start, pattern),
  spent.map((cost) => ({ cost })),
  today ?? addDays(start, pattern.length - 1),
);

await test('連續 4、5、9、10 天的點數', () => {
  eq([4, 5, 9, 10].map((n) => run('D'.repeat(n)).balance), [4, 8, 12, 16]);
});
await test('尿床不扣點，連續重算', () => {
  const r = run('DDDDWDDDDD');
  eq([r.balance, r.currentStreak, r.longest], [12, 5, 5]);
  eq(run('DDDDDW').balance, 8);
  eq(run('DDDDDW').currentStreak, 0);
});
await test('漏記會中斷，補記後接回', () => {
  eq([run('DD.DD').balance, run('DD.DD').currentStreak], [4, 2]);
  eq(run('DDDDD').balance, 8);
});
await test('今天還沒記不中斷，漏了昨天才中斷', () => {
  eq(run('DDD', { today: '2026-03-04' }).currentStreak, 3);
  eq(run('DDD', { today: '2026-03-05' }).currentStreak, 0);
});
await test('跨月、跨年、閏日', () => {
  eq(run('DDDDD', { start: '2026-12-29' }).balance, 8);
  eq(run('DDDDD', { start: '2028-02-27' }).balance, 8);
  eq([isValidDate('2028-02-29'), isValidDate('2026-02-29'), isValidDate('2026-2-1')], [true, false, false]);
});
await test('兌換後餘額、未來日期不計分', () => {
  eq(run('DDDDD', { spent: [5] }).balance, 3);
  eq(run('DDDDD', { today: '2026-03-03' }).balance, 3);
});
await test('集章顯示', () => {
  eq([starsLit(0, true), starsLit(3, true), starsLit(5, true), starsLit(5, false), starsLit(6, true)], [0, 3, 5, 0, 1]);
});
await test('每月統計', () => {
  eq(monthlyStats(days('2026-01-30', 'DDWD'), '2026-02', 3), [
    { month: '2025-12', dry: 0, wet: 0, rate: null },
    { month: '2026-01', dry: 2, wet: 0, rate: 100 },
    { month: '2026-02', dry: 1, wet: 1, rate: 50 },
  ]);
});
await test('不合格的資料會被擋下', () => {
  eq(normalizeRecord('entries', { id: '2026-13-01', status: 'dry', updatedAt: 1 }), null);
  eq(normalizeRecord('entries', { id: '2026-01-01', status: 'x', updatedAt: 1 }), null);
  eq(normalizeRecord('rewards', { id: 'a', name: 'x', cost: -5, updatedAt: 1 }), null);
});

// ── 同步：使用真正的 Code.gs ──
setup();
const net = { online: true };
const server = async (url, { body }) => {
  if (!net.online) throw new TypeError('offline');
  const out = doPost({ postData: { contents: body } });
  return { json: async () => JSON.parse(out.text) };
};
function device(clock = () => Date.now()) {
  const memory = {};
  const storage = { getItem: (k) => memory[k] ?? null, setItem: (k, v) => { memory[k] = v; } };
  const make = () => createStore({ storage, fetchFn: server, now: clock });
  return { store: make(), make };
}
const D = '2026-03-01';
const passcode = fakeGoogle.props.PASSCODE;
const a = device();
const b = device();

await test('setup 重複執行不更換通關碼', () => {
  setup();
  eq(fakeGoogle.props.PASSCODE, passcode);
  eq(passcode.length, 20);
});
await test('兩台裝置同步，備註像公式或有換行也安全', async () => {
  a.store.put('entries', { id: D, status: 'dry', note: '=1+1\n半夜<b>起床</b>' });
  a.store.configure('u', passcode);
  b.store.configure('u', passcode);
  await a.store.sync();
  await b.store.sync();
  eq(b.store.get('entries', D).note, '=1+1\n半夜<b>起床</b>');
  eq(a.store.status().pending, 0);
});
await test('重新整理後資料仍在', () => eq(a.make().get('entries', D).status, 'dry'));
await test('超過工作表列數會自動加列', async () => {
  for (let i = 1; i <= 10; i += 1) a.store.put('entries', { id: addDays(D, i), status: 'dry', note: '' });
  await a.store.sync();
  await b.store.sync();
  eq([a.store.status().error, b.store.list('entries').length], [null, 11]);
});
await test('斷線時保留，恢復後補傳', async () => {
  net.online = false;
  a.store.put('rewards', { id: 'r1', name: '故事書', cost: 8 });
  await a.store.sync();
  eq([a.store.status().error, a.store.status().pending], ['network', 1]);
  net.online = true;
  await a.store.sync();
  await b.store.sync();
  eq(b.store.get('rewards', 'r1').cost, 8);
});
await test('同時修改同一天，較新的為準且兩邊一致', async () => {
  a.store.put('entries', { id: D, status: 'dry', note: '舊' });
  await new Promise((r) => { setTimeout(r, 5); });
  b.store.put('entries', { id: D, status: 'wet', note: '新' });
  await b.store.sync();
  await a.store.sync();
  await b.store.sync();
  eq([a.store.get('entries', D).note, b.store.get('entries', D).note], ['新', '新']);
});
await test('時鐘較慢的裝置也能修改剛同步來的資料', async () => {
  const slow = device(() => 1000);
  slow.store.configure('u', passcode);
  await slow.store.sync();
  slow.store.put('entries', { id: D, status: 'dry', note: '慢' });
  await slow.store.sync();
  await a.store.sync();
  eq(a.store.get('entries', D).note, '慢');
});
await test('刪除會同步', async () => {
  b.store.put('redemptions', { id: 'x', name: '故事書', cost: 8, date: D });
  await b.store.sync();
  await a.store.sync();
  eq(a.store.list('redemptions').length, 1);
  a.store.remove('redemptions', 'x');
  await a.store.sync();
  await b.store.sync();
  eq(b.store.list('redemptions').length, 0);
});
await test('傳送途中的修改不會遺失', async () => {
  const pending = a.store.sync();
  a.store.put('entries', { id: D, status: 'wet', note: '途中' });
  await pending;
  await a.store.sync();
  await b.store.sync();
  eq([b.store.get('entries', D).note, a.store.status().pending], ['途中', 0]);
});
await test('通關碼錯誤不會讀寫資料', async () => {
  const c = device();
  c.store.put('entries', { id: '2026-05-05', status: 'dry', note: '' });
  c.store.configure('u', 'wrong');
  await c.store.sync();
  eq([c.store.status().error, c.store.list('entries').length, c.store.status().pending], ['auth', 1, 1]);
  changePasscode();
  await a.store.sync();
  eq(a.store.status().error, 'auth');
});
await test('連接連結可以還原，無效的會被擋下', () => {
  const config = { url: 'https://script.google.com/macros/s/AKfy_c-1/exec', passcode: 'a+b &#1' };
  eq(parseConnectLink(makeConnectLink('https://x.github.io/app/#settings', config)), config);
  eq(parseConnectLink('https://x.github.io/app/#settings'), null);
  eq(parseConnectLink(makeConnectLink('https://x/', { url: 'https://evil.com/exec', passcode: 'p' })), null);
});
await test('匯出再匯入，備份不含通關碼', () => {
  const text = a.store.exportJson();
  eq(text.includes(passcode), false);
  const c = device();
  c.store.importJson(text);
  eq(c.store.list('entries').length, a.store.list('entries').length);
  eq(c.store.importJson(text), 0);
});

const failed = results.filter((r) => r.startsWith('FAIL')).length;
document.getElementById('out').textContent = `${results.join('\n')}\n\n${results.length} 項測試，${failed} 項失敗`;
