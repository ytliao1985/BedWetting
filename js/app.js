// 用一般 script 而不是 module，直接點兩下 index.html 才能執行
(() => {
'use strict';

const {
  STREAK_BONUS, STREAK_LENGTH, addDays, addMonths, computeStats, monthlyStats, starsLit, toDateString,
} = window.DryLogic;
const {
  createStore, isValidEndpoint, makeConnectLink, parseConnectLink,
} = window.DryStore;

const store = createStore();
const $ = (id) => document.getElementById(id);
const view = $('view');
const dialog = $('dialog');

const STAR = '<path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z"/>';
const CLOUD = '<path d="M7 19a5 5 0 0 1-.6-9.96A6 6 0 0 1 18 10.1 4.5 4.5 0 0 1 17.5 19z"/>';
const DORAYAKI = '<path fill="#f0b35a" d="M2.5 11.6C2.5 6.6 7 4.2 12 4.2s9.5 2.4 9.5 7.4z"/><path fill="#f0b35a" d="M3 13.8h18c0 4-4 6-9 6s-9-2-9-6z"/><rect fill="#6b3222" x="2" y="11.2" width="20" height="3" rx="1.5"/>';
const BELL = '<circle cx="12" cy="12" r="10" fill="#ffcf4a" stroke="#7a5200" stroke-width="1.2"/><path d="M2.4 9.4h19.2M2.4 11.8h19.2" stroke="#7a5200" stroke-width="1.2"/><circle cx="12" cy="15.4" r="1.7" fill="#7a5200"/><path d="M12 16v5.6" stroke="#7a5200" stroke-width="1.4"/>';
const PLANET = '<circle cx="12" cy="12" r="6.6" fill="#f2a65a"/><path d="M5.8 9.8h12.4M5.5 13h13" stroke="#d9813a" stroke-width="1.5"/><path d="M5.9 14.3c-3 1.8-4.4 3.3-3.9 4.1.8 1.3 6-.7 11.6-4.2S23 6.800 22.200 5.500c-.5-.8-2.600-.4-5.500.8" fill="none" stroke="#ffe3a8" stroke-width="1.5" stroke-linecap="round"/>';
const MOON = '<path fill="#ffe9a6" d="M15.500 3a9.300 9.300 0 1 0 5.700 13.300A8 8 0 0 1 15.500 3z"/>';
const ROCKET = '<g transform="rotate(40 12 12)"><path fill="#ffcf4a" d="M9.800 18.500h4.400L12 23.500z"/><path fill="#e5484d" d="M8 12.500 4.800 17v2.200l3.700-1.600zM16 12.500l3.200 4.500v2.200l-3.700-1.600z"/><path fill="#fff" d="M12 1.200c3 2.600 4.300 6 4.300 9.800 0 2.800-.6 5.300-1.500 7.500H9.200C8.300 16.300 7.700 13.800 7.700 11c0-3.800 1.300-7.200 4.300-9.800z"/><path fill="#e5484d" d="M12 1.200c1.500 1.300 2.600 2.900 3.300 4.700H8.700c.7-1.800 1.800-3.400 3.300-4.700z"/><circle cx="12" cy="10.300" r="2" fill="#2b9fe0" stroke="#12304a" stroke-width=".8"/></g>';
const POCKET = '<g transform="translate(5 -.5) scale(.58) rotate(-12 12 12)">' + DORAYAKI + '</g><path d="M2 10h20a10 10 0 0 1-20 0z" fill="#fff" stroke="#0068ad" stroke-width="1.2" stroke-linejoin="round"/>';
const NOTE_HINT = '例如：睡前喝了水、半夜有起來上廁所';

// ── 小工具 ──────────────────────────────

/** 建立元素；文字一律當純文字加入，使用者輸入不會變成 HTML */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

function s(tag, attrs = {}, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...children);
  return el;
}

function icon(path) {
  const el = s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
  el.innerHTML = path; // 只用於上方的固定圖形
  return el;
}

let toastTimer;
function toast(message) {
  $('toast').textContent = message;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 3500);
}

function attempt(fn) {
  try {
    fn();
    return true;
  } catch (err) {
    toast(`沒有存成功：${err.message}`);
    return false;
  }
}

const newId = () => Array.from(
  crypto.getRandomValues(new Uint8Array(8)),
  (b) => b.toString(16).padStart(2, '0'),
).join('');

function longDate(date) {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat('zh-TW', { month: 'long', day: 'numeric', weekday: 'long' })
    .format(new Date(y, m - 1, d));
}
const monthLabel = (month) => `${Number(month.slice(0, 4))} 年 ${Number(month.slice(5))} 月`;
const currentStats = () => computeStats(store.list('entries'), store.list('redemptions'), toDateString());

function celebrate() {
  const box = $('stars');
  box.replaceChildren(...Array.from({ length: 24 }, (_, i) => {
    const star = icon([DORAYAKI, STAR, ROCKET, STAR, PLANET, STAR][i % 6]);
    star.style.left = `${(i * 37) % 100}%`;
    star.style.animationDelay = `${(i % 8) * 0.12}s`;
    return star;
  }));
  setTimeout(() => box.replaceChildren(), 4000);
}

function saveEntry(date, status, note) {
  const before = store.get('entries', date);
  if (!attempt(() => store.put('entries', { id: date, status, note }))) return false;
  const day = currentStats().byDate.get(date);
  if (before?.status === status) {
    toast('存好了');
  } else if (day?.bonus) {
    celebrate();
    toast(`連續 ${day.run} 天！多得 ${STREAK_BONUS} 點`);
  } else {
    toast(status === 'dry' ? '記好了，加 1 點' : '記好了。沒關係，今晚再試一次');
  }
  return true;
}

function choiceButtons(selected, onPick) {
  const button = (status, text, path) => h('button', {
    type: 'button',
    class: `choice ${status}`,
    'aria-pressed': String(selected === status),
    onclick: () => onPick(status),
  }, icon(path), text);
  return h('div', { class: 'choices' }, button('dry', '乾爽', STAR), button('wet', '尿床了', CLOUD));
}

/** onSave 回傳 true 才關閉 */
function openDialog(title, body, buttons, onSave) {
  dialog.replaceChildren(h(
    'form',
    {
      class: 'stack',
      onsubmit: (e) => {
        e.preventDefault();
        if (onSave()) dialog.close();
      },
    },
    h('h2', { id: 'dialog-title' }, title),
    body,
    h('div', { class: 'actions' }, buttons, h('button', {
      class: 'btn', type: 'button', onclick: () => dialog.close(),
    }, '取消')),
  ));
  dialog.setAttribute('aria-labelledby', 'dialog-title');
  dialog.showModal();
}

// ── 今天 ────────────────────────────────

const draft = { date: '', note: '' };

function todayView() {
  const today = toDateString();
  const stats = currentStats();
  const entry = store.get('entries', today);
  if (draft.date !== today) Object.assign(draft, { date: today, note: '' });

  const lit = starsLit(stats.currentStreak, Boolean(entry));
  const left = STREAK_LENGTH - lit;
  let message = `再連續 ${left} 天，就能拿到銅鑼燒，多得 ${STREAK_BONUS} 點`;
  if (left === 0) message = `集滿了！吃到銅鑼燒，多得 ${STREAK_BONUS} 點`;
  else if (entry?.status === 'wet') message = '沒關係，點數都還在，今晚重新開始';

  const note = h('textarea', {
    maxLength: 500,
    placeholder: NOTE_HINT,
    oninput: () => { if (!store.get('entries', today)) draft.note = note.value; },
    onchange: () => {
      const saved = store.get('entries', today);
      if (saved && attempt(() => store.put('entries', { ...saved, note: note.value }))) toast('備註存好了');
    },
  });
  note.value = entry ? entry.note : draft.note;

  const stars = Array.from({ length: STREAK_LENGTH }, (_, i) => {
    const goal = i === STREAK_LENGTH - 1;
    return h(
      'li',
      { class: `${i < lit ? 'lit' : ''} ${goal ? 'goal' : ''}` },
      icon(goal ? DORAYAKI : STAR),
      goal && h('span', {}, `+${STREAK_BONUS}`),
    );
  });

  return [
    h(
      'section',
      { class: 'sky' },
      h('div', { class: 'space', 'aria-hidden': 'true' }, icon(MOON), icon(ROCKET), icon(PLANET)),
      h('p', { class: 'sub' }, '目前有'),
      h('p', { class: 'points' }, String(stats.balance), h('span', { class: 'unit' }, '點')),
      h('ol', { class: 'night-stars', role: 'img', 'aria-label': `這一輪集了 ${lit} 格，共 5 格` }, stars),
      h('p', {}, message),
      stats.currentStreak > STREAK_LENGTH
        && h('p', { class: 'sub small' }, `已經連續 ${stats.currentStreak} 天`),
      h('div', { class: 'collar', 'aria-hidden': 'true' }, icon(BELL)),
    ),
    h(
      'section',
      { class: 'card stack' },
      h('div', {}, h('h2', {}, '今天早上起床時'), h('p', { class: 'muted small' }, longDate(today))),
      choiceButtons(entry?.status, (status) => {
        if (store.get('entries', today)?.status === status) return;
        const text = note.value;
        if (saveEntry(today, status, text)) draft.note = '';
      }),
      h('label', {}, '備註（可不填）', note),
    ),
  ];
}

// ── 月曆 ────────────────────────────────

let shownMonth = toDateString().slice(0, 7);

function dayButton(date, day, today) {
  const label = [
    longDate(date),
    { dry: '乾爽', wet: '尿床' }[day?.status] ?? '沒有紀錄',
    day?.bonus && `多得 ${STREAK_BONUS} 點`,
    day?.note && '有備註',
  ].filter(Boolean).join('，');
  return h(
    'button',
    {
      type: 'button',
      class: `day ${day?.status ?? ''} ${date === today ? 'today' : ''}`,
      disabled: date > today,
      'aria-label': label,
      onclick: () => openDay(date),
    },
    String(Number(date.slice(8))),
    day && icon(day.status === 'dry' ? STAR : CLOUD),
    day?.bonus && h('span', { class: 'plus' }, `+${STREAK_BONUS}`),
    day?.note && h('span', { class: 'has-note' }),
  );
}

function calendarView() {
  const today = toDateString();
  const { byDate } = currentStats();
  const first = `${shownMonth}-01`;
  const cells = [];
  for (let date = first; date.startsWith(shownMonth); date = addDays(date, 1)) {
    cells.push(dayButton(date, byDate.get(date), today));
  }
  cells[0].style.gridColumnStart = String(new Date(`${first}T00:00:00Z`).getUTCDay() + 1);
  const move = (n) => () => {
    shownMonth = addMonths(shownMonth, n);
    render();
  };

  return [
    h('h1', {}, '月曆'),
    h(
      'section',
      { class: 'card stack' },
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'btn', onclick: move(-1) }, '上個月'),
        h('h2', {}, monthLabel(shownMonth)),
        h('button', { class: 'btn', onclick: move(1), disabled: shownMonth >= today.slice(0, 7) }, '下個月'),
      ),
      h('div', { class: 'cal' }, [...'日一二三四五六'].map((d) => h('div', { class: 'dow' }, d)), cells),
      h('p', { class: 'muted small' }, '點日期可以補記或修改。圓點表示有備註。'),
    ),
  ];
}

function openDay(date) {
  const entry = store.get('entries', date);
  let status = entry?.status;
  const note = h('textarea', { maxLength: 500, placeholder: NOTE_HINT });
  note.value = entry?.note ?? '';
  const save = h('button', { class: 'btn primary', type: 'submit', disabled: !status }, '儲存');
  const choices = choiceButtons(status, (picked) => {
    status = picked;
    save.disabled = false;
    for (const b of choices.children) b.setAttribute('aria-pressed', String(b.classList.contains(picked)));
  });
  const remove = entry && h('button', {
    class: 'btn danger',
    type: 'button',
    onclick: () => {
      if (window.confirm('要刪除這一天的紀錄嗎？點數會重新計算。')
        && attempt(() => store.remove('entries', date))) dialog.close();
    },
  }, '刪除紀錄');
  openDialog(
    longDate(date),
    [choices, h('label', {}, '備註（可不填）', note)],
    [save, remove],
    () => saveEntry(date, status, note.value),
  );
}

// ── 獎品 ────────────────────────────────

function rewardsView() {
  const { balance } = currentStats();
  const rewards = store.list('rewards').sort((a, b) => a.cost - b.cost);
  const history = store.list('redemptions')
    .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt);

  const rewardItem = (r) => h(
    'li',
    {},
    h(
      'div',
      { class: 'grow' },
      h('strong', {}, r.name),
      h('div', { class: 'muted small' }, `${r.cost} 點${balance < r.cost ? `，還差 ${r.cost - balance} 點` : ''}`),
    ),
    h('button', { class: 'btn', 'aria-label': `編輯${r.name}`, onclick: () => openReward(r) }, '編輯'),
    h('button', {
      class: 'btn primary', 'aria-label': `兌換${r.name}`, disabled: balance < r.cost, onclick: () => redeem(r),
    }, '兌換'),
  );
  const historyItem = (r) => h(
    'li',
    {},
    h(
      'div',
      { class: 'grow' },
      h('strong', {}, r.name),
      h('div', { class: 'muted small' }, `${r.date.replaceAll('-', '/')}，用了 ${r.cost} 點`),
    ),
    h('button', {
      class: 'btn',
      'aria-label': `取消兌換${r.name}`,
      onclick: () => {
        if (window.confirm(`要取消兌換「${r.name}」嗎？會退回 ${r.cost} 點。`)
          && attempt(() => store.remove('redemptions', r.id))) toast(`已退回 ${r.cost} 點`);
      },
    }, '取消兌換'),
  );

  return [
    h('h1', { class: 'pocket' }, icon(POCKET), '獎品百寶袋'),
    h(
      'section',
      { class: 'card stack' },
      h(
        'div',
        { class: 'row' },
        h('h2', {}, `目前有 ${balance} 點`),
        h('button', { class: 'btn primary', onclick: () => openReward() }, '新增獎品'),
      ),
      rewards.length === 0
        ? h('p', { class: 'muted' }, '還沒有獎品。和孩子一起想想，想用點數換什麼？')
        : h('ul', { class: 'list' }, rewards.map(rewardItem)),
    ),
    h(
      'section',
      { class: 'card stack' },
      h('h2', {}, '兌換紀錄'),
      history.length === 0
        ? h('p', { class: 'muted' }, '換過的獎品會列在這裡。')
        : h('ul', { class: 'list' }, history.map(historyItem)),
    ),
  ];
}

function redeem(reward) {
  if (!window.confirm(`要用 ${reward.cost} 點換「${reward.name}」嗎？`)) return;
  const done = attempt(() => store.put('redemptions', {
    id: newId(), name: reward.name, cost: reward.cost, date: toDateString(),
  }));
  if (done) toast(`換到「${reward.name}」了！`);
}

function openReward(reward) {
  const name = h('input', { required: true, maxLength: 60, placeholder: '例如：選一本故事書' });
  const cost = h('input', {
    type: 'number', required: true, min: '1', max: '9999', step: '1', inputmode: 'numeric',
  });
  name.value = reward?.name ?? '';
  cost.value = reward?.cost ?? 10;
  const remove = reward && h('button', {
    class: 'btn danger',
    type: 'button',
    onclick: () => {
      if (window.confirm(`要刪除「${reward.name}」嗎？之前的兌換紀錄會保留。`)
        && attempt(() => store.remove('rewards', reward.id))) dialog.close();
    },
  }, '刪除獎品');
  openDialog(
    reward ? '編輯獎品' : '新增獎品',
    [h('label', {}, '獎品名稱', name), h('label', {}, '需要幾點', cost)],
    [h('button', { class: 'btn primary', type: 'submit' }, '儲存'), remove],
    () => attempt(() => store.put('rewards', {
      id: reward?.id ?? newId(), name: name.value, cost: Number(cost.value),
    })),
  );
}

// ── 統計 ────────────────────────────────

function statsView() {
  const stats = currentStats();
  const months = monthlyStats(store.list('entries'), toDateString().slice(0, 7), 6);
  const { rate } = months.at(-1);
  const tile = (label, value) => h(
    'div',
    { class: 'card' },
    h('span', { class: 'muted small' }, label),
    h('strong', {}, value),
  );
  const chart = () => [
    h(
      'div',
      { class: 'legend' },
      h('span', {}, h('i', { class: 'k-dry' }), '乾爽'),
      h('span', {}, h('i', { class: 'k-wet' }), '尿床'),
    ),
    monthChart(months),
    h(
      'table',
      {},
      h('thead', {}, h('tr', {}, ['月份', '乾爽', '尿床', '乾爽比例'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, [...months].reverse().map((m) => h(
        'tr',
        {},
        [monthLabel(m.month), m.dry, m.wet, m.rate === null ? '–' : `${m.rate}%`]
          .map((v) => h('td', {}, String(v))),
      ))),
    ),
    h('p', { class: 'muted small' }, '比例只計算有記錄的日子。'),
  ];

  return [
    h('h1', {}, '統計'),
    h(
      'div',
      { class: 'tiles' },
      tile('目前連續', `${stats.currentStreak} 天`),
      tile('最長連續', `${stats.longest} 天`),
      tile('累積乾爽', `${stats.dryDays} 天`),
      tile('本月乾爽比例', rate === null ? '尚無紀錄' : `${rate}%`),
    ),
    h(
      'section',
      { class: 'card stack' },
      h('h2', {}, '最近 6 個月的天數'),
      stats.byDate.size === 0
        ? h('p', { class: 'muted' }, '開始記錄後，這裡會出現每個月的變化。')
        : chart(),
    ),
  ];
}

function monthChart(months) {
  const WIDTH = 480;
  const TOP = 10;
  const BASE = 190;
  const LEFT = 30;
  const BAR = 24;
  const band = (WIDTH - LEFT) / months.length;
  const y = (days) => BASE - (days / 31) * (BASE - TOP);
  const svg = s('svg', {
    viewBox: `0 0 ${WIDTH} 216`, role: 'group', 'aria-label': '每月乾爽與尿床天數長條圖',
  });
  for (const tick of [0, 10, 20, 30]) {
    svg.append(
      s('line', { class: 'grid', x1: LEFT, x2: WIDTH, y1: y(tick), y2: y(tick) }),
      s('text', { x: LEFT - 8, y: y(tick) + 5, 'text-anchor': 'end' }, String(tick)),
    );
  }
  const tip = h('div', { class: 'tip', hidden: true });

  months.forEach((m, i) => {
    const center = LEFT + band * (i + 0.5);
    const x = center - BAR / 2;
    const headline = m.rate === null ? '沒有紀錄' : `乾爽 ${m.rate}%`;
    const detail = m.rate === null ? '' : `乾爽 ${m.dry} 天、尿床 ${m.wet} 天`;
    const g = s(
      'g',
      { class: 'month', tabindex: '0', role: 'img', 'aria-label': `${monthLabel(m.month)}：${headline} ${detail}` },
      s('rect', { class: 'hit', x: center - band / 2, y: 0, width: band, height: BASE }),
    );
    const segment = (cls, from, to, rounded) => {
      const bottom = y(from) - (from > 0 ? 2 : 0); // 兩段之間留 2px 空隙
      const top = y(to);
      const r = rounded ? Math.min(4, bottom - top) : 0;
      g.append(s('path', {
        class: cls,
        d: `M${x} ${bottom}V${top + r}q0 ${-r} ${r} ${-r}H${x + BAR - r}q${r} 0 ${r} ${r}V${bottom}z`,
      }));
    };
    if (m.dry) segment('s-dry', 0, m.dry, m.wet === 0);
    if (m.wet) segment('s-wet', m.dry, m.dry + m.wet, true);
    g.append(s('text', { x: center, y: BASE + 20, 'text-anchor': 'middle' }, `${Number(m.month.slice(5))}月`));

    const show = () => {
      tip.replaceChildren(h('strong', {}, headline), h('div', {}, detail));
      tip.style.left = `${Math.min(75, Math.max(25, (center / WIDTH) * 100))}%`;
      tip.hidden = false;
    };
    const hide = () => { tip.hidden = true; };
    g.addEventListener('pointerenter', show);
    g.addEventListener('pointerleave', hide);
    g.addEventListener('focus', show);
    g.addEventListener('blur', hide);
    svg.append(g);
  });
  return h('div', { class: 'chart' }, svg, tip);
}

// ── 設定 ────────────────────────────────

const SYNC_ERRORS = {
  auth: '通關碼不正確。請重新執行 setup() 查看通關碼。',
  network: '連不上 Google。請檢查網路，並確認部署時的存取權選「任何人」。',
  response: 'Google 的回應不正確。請確認網址，並重新部署最新版的 Code.gs。',
};

function syncText() {
  const st = store.status();
  if (!st.connected) return '尚未連接。紀錄目前只存在這台裝置的瀏覽器裡。';
  if (st.syncing) return '同步中…';
  const pending = st.pending ? `有 ${st.pending} 筆還沒上傳，連上後會自動補傳。` : '';
  if (st.error) return `${SYNC_ERRORS[st.error]}${pending}`;
  if (!st.lastSync) return '準備同步…';
  const time = new Date(st.lastSync).toLocaleString('zh-TW', { dateStyle: 'short', timeStyle: 'short' });
  return `上次同步：${time}。${pending}`;
}

const connectLink = () => makeConnectLink(window.location.href, store.config());

async function copyText(text, message) {
  try {
    await navigator.clipboard.writeText(text);
    toast(message);
  } catch {
    window.prompt('瀏覽器不允許自動複製，請手動複製這個連結：', text);
  }
}

function showQr() {
  const code = window.qrcode(0, 'M');
  code.addData(connectLink(), 'Byte');
  code.make();
  const n = code.getModuleCount();
  const MARGIN = 4;
  const size = n + MARGIN * 2;
  let path = '';
  for (let row = 0; row < n; row += 1) {
    for (let col = 0; col < n; col += 1) {
      if (code.isDark(row, col)) path += `M${col + MARGIN} ${row + MARGIN}h1v1h-1z`;
    }
  }
  openDialog('用另一支手機掃描', [
    s(
      'svg',
      { class: 'qr', viewBox: `0 0 ${size} ${size}`, role: 'img', 'aria-label': '連接用 QR code', 'shape-rendering': 'crispEdges' },
      s('rect', { width: size, height: size, fill: '#fff' }),
      s('path', { d: path, fill: '#000' }),
    ),
    h('p', {}, '打開手機相機對準 QR code，再點出現的連結。'),
    h('p', { class: 'muted small' }, 'QR code 裡有通關碼，只給家人掃描，不要截圖公開。'),
  ], [], () => true);
}

/** 先詢問再連接，避免點到別人的連結就把紀錄傳出去 */
function askConnect(config) {
  const current = store.config();
  if (current.url === config.url && current.passcode === config.passcode) {
    toast('這台裝置已經連接好了');
    store.sync();
    return;
  }
  const iosBrowser = navigator.standalone === false;
  openDialog('連接家人的紀錄？', [
    h('p', {}, '連接後，這台裝置的紀錄會和家人的試算表合併，之後自動同步。只連接家人給你的連結。'),
    store.status().connected && h('p', {}, '這台裝置已連接另一份試算表，繼續會改連新的這一份。'),
    iosBrowser && h('div', {}, h('strong', {}, 'iPhone 建議用主畫面版：'), h(
      'ol',
      { class: 'steps' },
      h('li', {}, '按下面的「複製連結」'),
      h('li', {}, '按 Safari 的分享，選「加入主畫面」'),
      h('li', {}, '從主畫面打開，到「設定」按「貼上連接連結」'),
    )),
  ].filter(Boolean), [
    iosBrowser && h('button', {
      class: 'btn primary',
      type: 'button',
      onclick: () => copyText(makeConnectLink(window.location.href, config), '複製好了，接著加入主畫面'),
    }, '複製連結'),
    h('button', { class: iosBrowser ? 'btn' : 'btn primary', type: 'submit' }, iosBrowser ? '直接在 Safari 連接' : '連接'),
  ], () => {
    if (!attempt(() => store.configure(config.url, config.passcode))) return false;
    store.sync().then(() => {
      const { error } = store.status();
      toast(error ? SYNC_ERRORS[error] : '連接好了，紀錄會自動同步');
    });
    return true;
  });
}

async function pasteLink() {
  let text;
  try {
    text = await navigator.clipboard.readText();
  } catch {
    text = window.prompt('請貼上連接連結：') ?? '';
    if (!text) return;
  }
  const config = parseConnectLink(text);
  if (config) askConnect(config);
  else toast('剪貼簿裡不是連接連結，請先複製一次');
}

/** 從 QR code 或連結打開時，先清掉網址裡的通關碼再詢問 */
function handleConnectHash() {
  if (!window.location.hash.startsWith('#connect')) return;
  const config = parseConnectLink(window.location.hash);
  window.history.replaceState(null, '', '#settings');
  if (config) askConnect(config);
  else toast('這個連接連結不完整，請重新掃描或複製');
}

function shareSection() {
  const body = window.location.protocol === 'file:'
    ? [h('p', { class: 'muted' }, '請改從 GitHub Pages 網址打開本頁並連接，才能產生手機可用的 QR code。')]
    : [
      h('p', { class: 'muted' }, '不用再輸入網址和通關碼，掃描後就能連接。'),
      h(
        'div',
        { class: 'actions' },
        h('button', { class: 'btn primary', onclick: showQr }, '顯示 QR code'),
        h('button', {
          class: 'btn', onclick: () => copyText(connectLink(), '複製好了。連結裡有通關碼，只傳給家人'),
        }, '複製連接連結'),
      ),
    ];
  return h('section', { class: 'card stack' }, h('h2', {}, '連接其他手機'), body);
}

function settingsView() {
  const config = store.config();
  const { connected } = store.status();
  const url = h('input', {
    type: 'url', required: true, autocomplete: 'off', placeholder: 'https://script.google.com/macros/s/…/exec',
  });
  const passcode = h('input', { type: 'password', required: true, autocomplete: 'off' });
  url.value = config.url;
  passcode.value = config.passcode;
  const file = h('input', {
    type: 'file', accept: '.json,application/json', hidden: true, onchange: importFile,
  });
  const connect = (e) => {
    e.preventDefault();
    if (!isValidEndpoint(url.value.trim())) {
      toast('網址要以 https://script.google.com/ 開頭、/exec 結尾');
      return;
    }
    if (attempt(() => store.configure(url.value, passcode.value))) store.sync();
  };
  const disconnect = () => {
    if (window.confirm('要中斷這台裝置的同步嗎？這台裝置和試算表裡的紀錄都會保留。')) {
      attempt(() => store.configure('', ''));
    }
  };

  return [
    h('h1', {}, '設定'),
    h(
      'section',
      { class: 'card stack' },
      h('h2', {}, 'Google 雲端硬碟同步'),
      h('p', { id: 'sync-status', role: 'status' }, syncText()),
      !connected && h('p', { class: 'muted' }, '家裡已有裝置連接好了嗎？在那台的「設定」按「顯示 QR code」，再用這支手機的相機掃描。'),
      !connected && h('div', {}, h('button', { class: 'btn primary', onclick: pasteLink }, '貼上連接連結')),
      !connected && h('p', { class: 'muted' }, '第一次設定，請填入下面兩項：'),
      h(
        'form',
        { class: 'stack', onsubmit: connect },
        h('label', {}, 'Apps Script 網址', url),
        h('label', {}, '通關碼', passcode),
        h(
          'div',
          { class: 'actions' },
          h('button', { class: 'btn primary', type: 'submit' }, connected ? '儲存並同步' : '連接'),
          connected && h('button', { class: 'btn danger', type: 'button', onclick: disconnect }, '中斷連接'),
        ),
      ),
      h('p', { class: 'muted small' }, '設定步驟寫在專案的 README。網址和通關碼只存在這台裝置，請不要公開。'),
    ),
    connected && shareSection(),
    h(
      'section',
      { class: 'card stack' },
      h('h2', {}, '備份檔'),
      h('p', { class: 'muted' }, '匯入時會和現有紀錄合併，同一筆以較新的為準。'),
      h(
        'div',
        { class: 'actions' },
        h('button', { class: 'btn', onclick: exportFile }, '匯出備份'),
        h('button', { class: 'btn', onclick: () => file.click() }, '匯入備份'),
        file,
      ),
    ),
  ];
}

function exportFile() {
  const href = URL.createObjectURL(new Blob([store.exportJson()], { type: 'application/json' }));
  h('a', { href, download: `乾爽星星備份-${toDateString()}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(href), 10000);
}

async function importFile(event) {
  const [file] = event.target.files;
  if (!file) return;
  try {
    const count = store.importJson(await file.text());
    toast(count ? `匯入了 ${count} 筆` : '備份裡沒有比現在更新的資料');
  } catch (err) {
    toast(err instanceof SyntaxError ? '讀不懂這個檔案，請選匯出的 .json 備份檔' : err.message);
  }
}

// ── 切換頁面與自動同步 ──────────────────

const VIEWS = {
  today: todayView, calendar: calendarView, rewards: rewardsView, stats: statsView, settings: settingsView,
};

function render() {
  const hash = window.location.hash.slice(1);
  const tab = Object.hasOwn(VIEWS, hash) ? hash : 'today';
  document.querySelectorAll('#tabs a').forEach((a) => {
    if (a.hash === `#${tab}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  view.replaceChildren(...VIEWS[tab]().filter(Boolean));
}

let stale = false;
const isTyping = () => view.contains(document.activeElement)
  && document.activeElement.matches('input, textarea');

function showSyncStatus() {
  if ($('sync-status')) $('sync-status').textContent = syncText();
}

/** 正在打字時先不重畫，以免蓋掉輸入內容 */
function refresh() {
  showSyncStatus();
  stale = isTyping();
  if (!stale) render();
}
view.addEventListener('focusout', () => setTimeout(() => {
  if (stale && !isTyping()) {
    stale = false;
    render();
  }
}, 300));

let syncTimer;
store.subscribe((reason) => {
  if (reason === 'status') {
    showSyncStatus();
    return;
  }
  refresh();
  if (reason === 'change') {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => store.sync(), 800);
  }
});

window.addEventListener('hashchange', () => {
  const fromLink = window.location.hash.startsWith('#connect');
  stale = false;
  handleConnectHash();
  render();
  window.scrollTo(0, 0);
  if (!fromLink) view.focus({ preventScroll: true });
});
window.addEventListener('storage', () => store.reload());
window.addEventListener('online', () => store.sync());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  refresh(); // 可能已經跨日
  store.sync();
});

handleConnectHash();
render();
store.sync();
navigator.storage?.persist?.(); // 請瀏覽器盡量不要自動清掉本機副本
})();
