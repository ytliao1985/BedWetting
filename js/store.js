// 用一般 script 而不是 module，直接點兩下 index.html 才能執行
(() => {
'use strict';

const { COLLECTIONS, normalizeRecord } = window.DryLogic;

// 本機副本 + 待傳清單 + 與 Google 試算表同步

const KEY = 'dry-nights-v1';
const emptyData = () => ({ entries: {}, rewards: {}, redemptions: {} });

class SyncError extends Error {
  constructor(code) {
    super(code);
    this.code = code; // auth | network | response
  }
}

function isValidEndpoint(url) {
  return /^https:\/\/script\.google\.com\/\S+\/exec$/.test(url);
}

/** 連接連結：資料放在 # 後面，瀏覽器不會把這一段傳給網站伺服器 */
function makeConnectLink(pageUrl, { url, passcode }) {
  return `${pageUrl.split('#')[0]}#connect?${new URLSearchParams({ u: url, p: passcode })}`;
}

/** 從連結取出連線設定；不是有效的連接連結就回傳 null */
function parseConnectLink(text) {
  const at = text.indexOf('#connect?');
  if (at < 0) return null;
  const params = new URLSearchParams(text.slice(at + '#connect?'.length).trim());
  const url = params.get('u') ?? '';
  const passcode = params.get('p') ?? '';
  return isValidEndpoint(url) && passcode ? { url, passcode } : null;
}

function createStore({
  storage = window.localStorage,
  fetchFn = (...args) => window.fetch(...args),
  now = Date.now,
} = {}) {
  let state = load();
  let running = null;
  let rerun = false;
  let lastError = null;
  const listeners = new Set();

  function load() {
    const fresh = { data: emptyData(), dirty: {}, config: { url: '', passcode: '' }, lastSync: 0 };
    const text = storage.getItem(KEY);
    if (!text) return fresh;
    try {
      const saved = JSON.parse(text);
      return { ...fresh, ...saved, data: { ...fresh.data, ...saved.data } };
    } catch {
      storage.setItem(`${KEY}-damaged`, text); // 留下原始內容，避免直接被覆蓋
      return fresh;
    }
  }

  const save = () => storage.setItem(KEY, JSON.stringify(state));
  const emit = (reason) => listeners.forEach((fn) => fn(reason));
  const connected = () => Boolean(state.config.url && state.config.passcode);

  function write(collection, record) {
    const old = state.data[collection][record.id];
    // 即使另一台裝置的時鐘較快，後來的修改仍要比舊資料新
    const updatedAt = Math.max(now(), (old?.updatedAt ?? 0) + 1);
    const clean = normalizeRecord(collection, { ...record, updatedAt });
    if (!clean) throw new Error('資料格式不正確');
    state.data[collection][clean.id] = clean;
    state.dirty[`${collection}/${clean.id}`] = updatedAt;
    save();
    emit('change');
  }

  function markAllDirty() {
    for (const c of COLLECTIONS) {
      for (const r of Object.values(state.data[c])) state.dirty[`${c}/${r.id}`] = r.updatedAt;
    }
  }

  async function syncOnce() {
    const config = { ...state.config };
    const sent = { ...state.dirty };
    const changes = { entries: [], rewards: [], redemptions: [] };
    for (const key of Object.keys(sent)) {
      const [c, id] = key.split('/');
      changes[c].push(state.data[c][id]);
    }
    let response;
    try {
      // text/plain 可避開 Apps Script 不支援的 CORS 預檢
      response = await fetchFn(config.url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ passcode: config.passcode, changes }),
      });
    } catch {
      throw new SyncError('network');
    }
    let body;
    try {
      body = await response.json();
    } catch {
      throw new SyncError('response');
    }
    if (!body.ok) throw new SyncError(body.error === 'auth' ? 'auth' : 'response');
    // 等待期間若換了連線設定，這份回應就不再適用
    if (config.url !== state.config.url || config.passcode !== state.config.passcode) return;

    for (const [key, updatedAt] of Object.entries(sent)) {
      if (state.dirty[key] === updatedAt) delete state.dirty[key];
    }
    for (const c of COLLECTIONS) {
      for (const raw of body.data?.[c] ?? []) {
        const remote = normalizeRecord(c, raw);
        if (!remote) continue;
        const local = state.data[c][remote.id];
        if (!local || remote.updatedAt >= local.updatedAt) state.data[c][remote.id] = remote;
      }
    }
    state.lastSync = now();
    save();
  }

  return {
    subscribe(fn) { listeners.add(fn); },
    reload() { state = load(); emit('sync'); }, // 不用 change，否則兩個分頁會互相觸發同步
    list: (c) => Object.values(state.data[c]).filter((r) => !r.deleted),
    get(c, id) {
      const r = state.data[c][id];
      return r && !r.deleted ? r : undefined;
    },
    put: (c, record) => write(c, { ...record, deleted: false }),
    remove(c, id) {
      if (state.data[c][id]) write(c, { ...state.data[c][id], deleted: true });
    },

    config: () => ({ ...state.config }),
    configure(url, passcode) {
      state.config = { url: url.trim(), passcode: passcode.trim() };
      state.lastSync = 0;
      lastError = null;
      markAllDirty(); // 新連上的試算表可能是空的，整份上傳再合併
      save();
      emit('change');
    },
    status: () => ({
      connected: connected(),
      syncing: running !== null,
      pending: Object.keys(state.dirty).length,
      lastSync: state.lastSync,
      error: lastError,
    }),

    sync() {
      if (!connected()) return Promise.resolve();
      if (running) {
        rerun = true;
        return running;
      }
      running = (async () => {
        try {
          do {
            rerun = false;
            await syncOnce();
          } while (rerun);
          lastError = null;
        } catch (err) {
          lastError = err instanceof SyncError ? err.code : 'response';
        } finally {
          running = null;
          emit('sync');
        }
      })();
      emit('status');
      return running;
    },

    exportJson: () => JSON.stringify({
      app: KEY, exportedAt: new Date(now()).toISOString(), data: state.data,
    }, null, 2),

    /** 與現有資料合併，較新的為準；回傳實際更新的筆數 */
    importJson(text) {
      const parsed = JSON.parse(text);
      if (parsed?.app !== KEY || !parsed.data) throw new Error('這不是本網頁匯出的備份檔');
      let count = 0;
      for (const c of COLLECTIONS) {
        for (const raw of Object.values(parsed.data[c] ?? {})) {
          const r = normalizeRecord(c, raw);
          const local = r && state.data[c][r.id];
          if (!r || (local && local.updatedAt >= r.updatedAt)) continue;
          state.data[c][r.id] = r;
          state.dirty[`${c}/${r.id}`] = r.updatedAt;
          count += 1;
        }
      }
      save();
      emit('change');
      return count;
    },
  };
}

window.DryStore = {
  SyncError,
  isValidEndpoint,
  makeConnectLink,
  parseConnectLink,
  createStore,
};
})();
