// 单手输入法的设置与词库：只存在这台设备（localStorage + 独立 IndexedDB）。
// Settings and the dictionary live only on this device (localStorage + a separate IndexedDB).
import { Pinyin } from "./engine.js";

// 存储键前缀和词库地址可以在第一次挂键盘前用 configure() 改。
// Call configure() before the first keyboard mounts to change the storage prefix or dictionary URL.
const opts = { storageKey: "onehand", dictUrl: "" };
let KEY = "onehand_v1", USER_KEY = "onehand_user_v1", loaded = false;
export function configure({ storageKey, dictUrl } = {}) {
  if (storageKey && !loaded) { opts.storageKey = String(storageKey); KEY = opts.storageKey + "_v1"; USER_KEY = opts.storageKey + "_user_v1"; }
  if (dictUrl) opts.dictUrl = String(dictUrl);
  return { ...opts };
}
export const storageKey = () => opts.storageKey;

export const SLOTS = [["tap", "点击"], ["up", "往上划"], ["down", "往下划"], ["left", "往左划"], ["right", "往右划"], ["zig", "连续转弯（逐字）"]];
const blank = () => Object.fromEntries(SLOTS.map(([k]) => [k, ""]));
export const DEFAULTS = {
  enabled: false, hand: "right", look: "auto",
  fan: { keyW: 28, rowH: 40, rIn: 186, mid: 225, px: 0, py: 14, cand: "ring", order: "right", tilt: 50, cfont: 19, font: 16.5 },
  pause: { on: true, text: "...", sec: 1, max: 3 },
  swipe: false, swipeLive: true,
  fz: { touch: true, typo: true, zcs: true, ng: true, nl: false, fh: false, rl: false },
  g: { turn: 6, ang: 60 },
  presets: { 1: blank(), 2: blank() },
  rec: { 1: "", 2: "" }, // 录好的转弯走向：一行「走向<Tab>句子」
};
// 数值范围：设置滑块和导入都用这一份
export const RANGES = {
  "fan.keyW": [22, 44, 1], "fan.rowH": [30, 60, 1], "fan.font": [12, 24, 0.5], "fan.rIn": [90, 300, 1], "fan.mid": [195, 255, 1], "fan.px": [-120, 160, 1], "fan.py": [-80, 200, 1], "fan.tilt": [0, 75, 1], "fan.cfont": [15, 26, 1],
  "pause.sec": [0.3, 5, 0.1], "pause.max": [1, 30, 1],
  "g.turn": [3, 20, 1], "g.ang": [40, 120, 5],
};
const ENUMS = { hand: ["right", "left"], look: ["auto", "light", "dark"], "fan.cand": ["ring", "arc", "inner", "row"], "fan.order": ["right", "left"] };
export const clone = value => JSON.parse(JSON.stringify(value));

// 只收认识的键、同类型、在范围内的值
export function sanitize(input, base = DEFAULTS, path = "") {
  const out = clone(base);
  if (!input || typeof input !== "object") return out;
  for (const key of Object.keys(base)) {
    const value = input[key], def = base[key], at = path ? `${path}.${key}` : key;
    if (def && typeof def === "object") { out[key] = sanitize(value, def, at); continue; }
    if (typeof value !== typeof def) continue;
    if (typeof def === "number") {
      if (!Number.isFinite(value)) continue;
      const range = RANGES[at]; out[key] = range ? Math.min(range[1], Math.max(range[0], value)) : value;
    } else if (typeof def === "string") {
      if (ENUMS[at] && !ENUMS[at].includes(value)) continue;
      out[key] = value.slice(0, at === "pause.text" ? 40 : 20000);
    } else out[key] = value;
  }
  return out;
}
export function sanitizeUser(input) {
  const user = {}, phrases = {};
  let count = 0;
  for (const [word, n] of Object.entries(input?.user || {})) {
    if (count++ >= 8000) break;
    if (/^[一-鿿]{1,12}$/.test(word) && Number.isFinite(n) && n > 0) user[word] = Math.min(60, Math.round(n));
  }
  count = 0;
  for (const [letters, word] of Object.entries(input?.phrases || {})) {
    if (count++ >= 8000) break;
    if (/^[a-z]{1,40}$/.test(letters) && typeof word === "string" && /^[一-鿿]{1,20}$/.test(word)) phrases[letters] = word;
  }
  return { user, phrases };
}

const read = key => { try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 存不了就只在本次有效 */ } };

export const engine = new Pinyin();
export const cfg = sanitize(null);
function applyFuzzy() { const z = cfg.fz; engine.touch = z.touch; engine.typo = z.typo; engine.fuzzy = { zcs: z.zcs, ng: z.ng, nl: z.nl, fh: z.fh, rl: z.rl }; }
// 第一次用到时才读本机存储（这样 configure() 来得及改键名）
// Read local storage on first use, so configure() can still change the key.
export function load() {
  if (loaded) return cfg;
  loaded = true;
  const next = sanitize(read(KEY));
  for (const key of Object.keys(next)) cfg[key] = next[key];
  const words = sanitizeUser(read(USER_KEY));
  engine.user = words.user; engine.phrases = words.phrases;
  applyFuzzy();
  return cfg;
}
applyFuzzy();

const listeners = new Set();
export const subscribe = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = type => { for (const fn of [...listeners]) fn(type); };
export function save() { load(); applyFuzzy(); write(KEY, cfg); emit("change"); }
export function saveUser() { load(); write(USER_KEY, { user: engine.user, phrases: engine.phrases }); }
export const request = action => emit(action); // "adjust" | "thumb"
export function resetLayout() { cfg.fan = clone(DEFAULTS.fan); save(); }
export function forgetWords() { engine.user = {}; engine.phrases = {}; saveUser(); emit("change"); }

export function exportCode() {
  load(); return JSON.stringify({ onehandKeyboard: 1, cfg, words: { user: engine.user, phrases: engine.phrases } });
}
export function importCode(text) {
  let data;
  try { data = JSON.parse(String(text || "").trim()); } catch { throw new Error("不是完整的设置内容，请重新复制"); }
  if (!data || data.onehandKeyboard !== 1 || !data.cfg || typeof data.cfg !== "object") throw new Error("不是单手输入法的设置");
  const next = sanitize(data.cfg); next.enabled = cfg.enabled;
  for (const key of Object.keys(next)) cfg[key] = next[key];
  const words = sanitizeUser(data.words); engine.user = words.user; engine.phrases = words.phrases;
  saveUser(); save();
  return { texts: [1, 2].reduce((n, zone) => n + Object.values(cfg.presets[zone]).reduce((m, v) => m + v.split("\n").filter(Boolean).length, 0), 0), words: Object.keys(words.user).length };
}

/* 词库：第一次打开才下载（约 0.7 MB gzip），存独立 IndexedDB，之后不再下载 */
/* Dictionary: downloaded on first open (~0.7 MB gzipped), cached in IndexedDB. */
function dictStore(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(opts.storageKey + "-dict", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("files");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result, tx = db.transaction("files", mode), req = run(tx.objectStore("files"));
      tx.oncomplete = () => { resolve(req.result); db.close(); };
      tx.onerror = tx.onabort = () => { reject(tx.error); db.close(); };
    };
  });
}
const dictUrl = () => opts.dictUrl || "dict/dict-v1.txt"; // 入口 index.js 会填成包里的词库地址 / index.js sets this to the bundled file
let loading = null;
export const dict = { ready: false, error: "" };
export function ensureDict() {
  if (dict.ready || loading) return loading || Promise.resolve();
  dict.error = "";
  loading = (async () => {
    let text = await dictStore("readonly", s => s.get(dictUrl())).catch(() => null);
    if (!text) {
      const response = await fetch(dictUrl());
      if (!response.ok) throw new Error("HTTP " + response.status);
      text = await response.text();
      if (text.length < 500000 || !text.includes("\t")) throw new Error("词库不完整");
      await dictStore("readwrite", s => s.put(text, dictUrl())).catch(() => {});
    }
    engine.load(text); dict.ready = true;
  })().catch(error => { dict.error = String(error?.message || error); }).finally(() => { loading = null; emit("dict"); });
  return loading;
}
