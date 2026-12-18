// 用一般 script 而不是 module，直接點兩下 index.html 才能執行
(() => {
'use strict';

// 計分規則與資料整理（純函式，不碰畫面與儲存）

const DAILY_POINT = 1;
const STREAK_LENGTH = 5;
const STREAK_BONUS = 3;
const COLLECTIONS = ['entries', 'rewards', 'redemptions'];

const pad = (n) => String(n).padStart(2, '0');

/** 依裝置的當地時間取得 YYYY-MM-DD */
function toDateString(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function addDays(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

function isValidDate(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
    && !Number.isNaN(Date.parse(s)) && addDays(s, 0) === s;
}

/** 從紀錄算出點數與連續天數。漏記的日子會中斷連續；今天還沒記則不算中斷。 */
function computeStats(entries, redemptions, today) {
  const sorted = entries
    .filter((e) => !e.deleted && e.id <= today)
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  const byDate = new Map();
  let prev = null;
  let run = 0;
  let longest = 0;
  let dryDays = 0;
  let bonuses = 0;
  for (const e of sorted) {
    const follows = prev !== null && addDays(prev, 1) === e.id;
    run = e.status === 'dry' ? (follows ? run : 0) + 1 : 0;
    const bonus = run > 0 && run % STREAK_LENGTH === 0;
    if (run > 0) dryDays += 1;
    if (bonus) bonuses += 1;
    longest = Math.max(longest, run);
    byDate.set(e.id, { ...e, run, bonus });
    prev = e.id;
  }
  const last = byDate.get(today) ?? byDate.get(addDays(today, -1));
  const currentStreak = last ? last.run : 0;
  const earned = dryDays * DAILY_POINT + bonuses * STREAK_BONUS;
  const spent = redemptions.filter((r) => !r.deleted).reduce((sum, r) => sum + r.cost, 0);
  return {
    byDate, currentStreak, longest, dryDays, bonuses, earned, spent, balance: earned - spent,
  };
}

/** 這一輪亮了幾顆星。剛滿 5 天的當天顯示 5 顆，隔天重新開始。 */
function starsLit(currentStreak, recordedToday) {
  const rest = currentStreak % STREAK_LENGTH;
  return rest === 0 && currentStreak > 0 && recordedToday ? STREAK_LENGTH : rest;
}

/** 截至 endMonth 的最近 count 個月統計，舊的在前 */
function monthlyStats(entries, endMonth, count) {
  const months = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    months.push({ month: addMonths(endMonth, -i), dry: 0, wet: 0, rate: null });
  }
  const index = new Map(months.map((m) => [m.month, m]));
  for (const e of entries) {
    const m = !e.deleted && index.get(e.id.slice(0, 7));
    if (m) m[e.status] += 1;
  }
  for (const m of months) {
    if (m.dry + m.wet > 0) m.rate = Math.round((m.dry / (m.dry + m.wet)) * 100);
  }
  return months;
}

/** 檢查並整理外來資料（匯入檔、試算表）；不合格回傳 null */
function normalizeRecord(collection, raw) {
  if (!raw || typeof raw !== 'object') return null;
  const base = {
    id: String(raw.id ?? ''),
    updatedAt: Number(raw.updatedAt),
    deleted: raw.deleted === true,
  };
  if (!base.id || base.id.length > 64 || !Number.isFinite(base.updatedAt)) return null;
  const text = (v, max) => String(v ?? '').trim().slice(0, max);
  if (collection === 'entries') {
    if (!isValidDate(base.id) || !['dry', 'wet'].includes(raw.status)) return null;
    return { ...base, status: raw.status, note: text(raw.note, 500) };
  }
  const name = text(raw.name, 60);
  const cost = Number(raw.cost);
  if (!name || !Number.isInteger(cost) || cost < 1 || cost > 9999) return null;
  if (collection === 'rewards') return { ...base, name, cost };
  if (collection === 'redemptions' && isValidDate(raw.date)) {
    return { ...base, name, cost, date: raw.date };
  }
  return null;
}

window.DryLogic = {
  DAILY_POINT,
  STREAK_LENGTH,
  STREAK_BONUS,
  COLLECTIONS,
  toDateString,
  addDays,
  addMonths,
  isValidDate,
  computeStats,
  starsLit,
  monthlyStats,
  normalizeRecord,
};
})();
