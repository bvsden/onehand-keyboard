// 单手输入法核心：打字、选词、手势、停顿自动输入。界面无关，挂在一个容器里，往传入的 textarea 写字。
import * as store from "./store.js";
import { units } from "./units.js";
import * as T from "./turns.js";
import { Swipe } from "./swipe.js";
import { SwipeLive } from "./swipe-live.js";

const LIGHT = { base: "#d1d4db", fn: "#abb0ba", key: "#ffffff", ink: "#000000", shade: "#898c93", first: "#f8f9fb", on: "#f6dfcc", deep: "#c5c9d1", chip: "rgba(255,255,255,.62)", "chip-ink": "rgba(40,42,48,.88)", "chip-dot": "rgba(40,42,48,.18)" };
const DARK = { base: "#2c2c2e", fn: "#464649", key: "#6b6b6f", ink: "#ffffff", shade: "#161617", first: "#57575b", on: "#8a6a4e", deep: "#1e1e20", chip: "rgba(255,255,255,.12)", "chip-ink": "rgba(255,255,255,.92)", "chip-dot": "rgba(255,255,255,.22)" };
// 深色时像 iOS 一样隐约透出壁纸：键和底都叠半透明白，玻璃底在 .oh-panel.oh-glass
const GLASS_ALPHA = { base: 0.045, fn: 0.19, key: 0.35, first: 0.24, shade: 0.35 };

export function createOneHand({ root, ta }) {
store.load();
const { cfg, engine: eng } = store;
const swiper = new Swipe(eng), liver = new SwipeLive();
const offs = [];
const on = (target, type, fn, opt) => { target.addEventListener(type, fn, opt); offs.push(() => target.removeEventListener(type, fn, opt)); };
root.innerHTML = '<div class="oh-panel"><svg class="oh-svg"></svg><svg class="oh-trace"></svg><div class="oh-tip" aria-hidden="true"></div><div class="oh-pop"></div><div class="oh-grid"><div class="l"></div><button type="button" class="x">收起</button></div><button type="button" class="oh-done">摆好了</button></div>';
const tip = root.querySelector(".oh-tip"), panel = root.querySelector(".oh-panel"), svg = root.querySelector(".oh-svg"), traceSvg = root.querySelector(".oh-trace"), pop = root.querySelector(".oh-pop"), gridEl = root.querySelector(".oh-grid"), doneBtn = root.querySelector(".oh-done");
const thumb = document.createElement("div");
thumb.className = "oh-thumb"; thumb.innerHTML = '<svg></svg><p></p><button type="button">取消</button>';
document.body.append(thumb);
const [tSvg, tText, tClose] = thumb.children;
const penCanvas = document.createElement("canvas"); penCanvas.width = penCanvas.height = 200;
const pen = penCanvas.getContext("2d", { willReadFrequently: true });
let glass = null, G, BASE, FIRST, KEY, INK, SHADE, ON, DEEP;
let visible = false, self = false, lastValue = ta.value, timer = null;
let auto = false, shown = null; // auto=壁纸判的深浅；cfg.look 可以盖过它
function setDark(value) { auto = Boolean(value); applyLook(); }
function applyLook() {
  const dark = cfg.look === "dark" || (cfg.look !== "light" && auto);
  if (dark === shown) return;
  shown = dark;
  const c = dark ? DARK : LIGHT;
  glass = dark ? new Map(Object.entries(GLASS_ALPHA).map(([k, a]) => [c[k], [k === "shade" ? "#000000" : "#ffffff", a]])) : null;
  panel.classList.toggle("oh-glass", Boolean(dark));
  // 选中、按下的高亮色可以由宿主用 --oh-hi / --oh-hi-dark 换掉 / hosts can recolour the highlight with --oh-hi / --oh-hi-dark
  const hi = getComputedStyle(root).getPropertyValue(dark ? "--oh-hi-dark" : "--oh-hi").trim();
  G = c.fn; BASE = c.base; FIRST = c.first; KEY = c.key; INK = c.ink; SHADE = c.shade; ON = hi || c.on; DEEP = c.deep;
  for (const [k, v] of Object.entries({ ...c, on: ON })) root.style.setProperty("--oh-" + k, v);
  render();
}
// 手势区 2 空着的那个顶角：右手在左上，左手在右上
function showTip(html, kind = "") {
  tip.className = "oh-tip on" + (kind ? " " + kind : "") + (cfg.hand === "left" ? " r" : "");
  if (tip.innerHTML !== html) tip.innerHTML = html;
}
const hideTip = () => { tip.className = "oh-tip"; };
// 面板里的触摸不往外冒，免得宿主页面的抽屉、列表跟着滑 / keep touches from bubbling to the host page
for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel", "touchstart", "touchmove", "touchend", "touchcancel"]) on(root, type, e => e.stopPropagation());

/* ---------- 输入框 ---------- */
let comp = { raw: "", alts: [], done: "", used: "", start: 0, len: 0, cands: [] };
let page = "abc", english = false, shift = false;
const composing = () => !!(comp.raw || comp.done);
function replace(a, b, text) {
  ta.setRangeText(text, a, b, "end");
  lastValue = ta.value; self = true; // React 会在派发时同步刷新，先记下这是自己写的
  try { ta.dispatchEvent(new Event("input", { bubbles: true })); } finally { self = false; }
  if (ta.selectionEnd === ta.value.length) ta.scrollTop = ta.scrollHeight;
}
function insert(text) { replace(ta.selectionStart, ta.selectionEnd, text); }
function showComp() {
  const text = comp.done + comp.raw; off = 0;
  replace(comp.start, comp.start + comp.len, text); comp.len = text.length;
  if (comp.raw) {
    comp.cands = eng.query(comp.raw, comp.alts);
  } else comp.cands = [];
}
function reset() { comp = { raw: "", alts: [], done: "", used: "", start: 0, len: 0, cands: [] }; closeGrid(); }
function finish() { // 组词结束，已写进输入框
  if (comp.done.length > 1 && comp.used) eng.learn(comp.done, comp.used);
  store.saveUser(); reset(); render();
}
function pick(i) {
  const c = comp.cands[i]; if (!c) return;
  if (comp.swipe) { // 划出来的候选可能各是各的拼音，整段换掉
    replace(comp.start, comp.start + comp.len, c.w); eng.learn(c.w); store.saveUser(); reset(); render(); touch(); return;
  }
  const letters = comp.raw.slice(0, c.n).replaceAll("'", "");
  const first = !comp.done;
  comp.done += c.w; comp.used += letters;
  // 一次选中整串、词库里又没有的多字词（如「晚上好」），连拼音一起记，滑动输入才认得
  if (first && c.n >= comp.raw.length && [...c.w].length > 1 && /^[a-z]+$/.test(letters) && !eng.known(c.w, letters)) eng.learn(c.w, letters); else eng.learn(c.w);
  comp.raw = comp.raw.slice(c.n); comp.alts = comp.alts.slice(c.n);
  showComp();
  if (!comp.raw) { if (first) comp.used = ""; finish(); } else { closeGrid(); render(); }
  touch();
}
function commitAll() { // 用首选上屏；没候选就留字母
  if (comp.live) { dropLive(); return; }
  let guard = 0;
  while (comp.raw && comp.cands.length && guard++ < 20) pick(0);
  if (composing()) { showComp(); finish(); }
}
function letter(ch, at) {
  if (comp.swipe) commitAll();
  if (english || page !== "abc") { insert(shift ? ch.toUpperCase() : ch); if (shift) { shift = false; } return; }
  if (shift) { commitAll(); insert(ch.toUpperCase()); shift = false; return; }
  if (!composing()) {
    if (ta.selectionStart !== ta.selectionEnd) insert("");
    comp.start = ta.selectionStart; comp.len = 0;
  }
  if (comp.raw.length < 40) { comp.raw += ch; comp.alts.push(nearby(ch, at)); }
  showComp();
}
// 落点离隔壁键越近，隔壁字母的代价越低（以键距为单位的高斯）
function nearby(ch, at) {
  if (!at || page !== "abc") return null;
  const unit = [cfg.fan.keyW, cfg.fan.rowH];
  const dist = k => {
    let dx = at[0] - k.x, dy = at[1] - k.y;
    { const a = Math.atan2(k.y - geo.cy, k.x - geo.cx), c = Math.cos(a), s = Math.sin(a); [dx, dy] = [-dx * s + dy * c, dx * c + dy * s]; }
    return (dx / unit[0]) ** 2 + (dy / unit[1]) ** 2;
  };
  const me = keys.find(k => k.id === ch); if (!me) return null;
  const d0 = dist(me), out = {}; let any = false;
  for (const k of keys) if (k.id !== ch && /^[a-z]$/.test(k.id)) {
    const c = 1 + (dist(k) - d0) / 0.29;
    if (c < 6.5) { out[k.id] = Math.max(0.7, c); any = true; }
  }
  return any ? out : null;
}
function backspace() {
  if (comp.live) dropLive();
  if (comp.swipe) { replace(comp.start, comp.start + comp.len, ""); reset(); return; } // 划的词整个删
  if (composing()) {
    if (comp.raw) { comp.raw = comp.raw.slice(0, -1); comp.alts.pop(); }
    showComp();
    if (!comp.raw) { if (comp.done) finish(); else reset(); }
    return;
  }
  const a = ta.selectionStart, b = ta.selectionEnd, t = cfg.pause.text;
  if (a !== b) { replace(a, b, ""); return; }
  if (!a) return;
  const before = ta.value.slice(0, a);
  const gt = gesLog[gesLog.length - 1];
  if (gt && before.endsWith(gt)) { gesLog.pop(); replace(a - gt.length, a, ""); return; }
  const n = t && before.endsWith(t) ? t.length : [...before].pop().length;
  replace(a - n, a, "");
}
on(ta, "input", () => { if (!self) { lastValue = ta.value; if (composing()) { reset(); render(); } touch(); } }); // 别处改了字，没选完的拼音马上作废
on(document, "selectionchange", () => {
  if (document.activeElement === ta && composing() && ta.selectionStart !== comp.start + comp.len) { reset(); render(); }
});

/* ---------- 停顿自动输入 ---------- */
let started = false, last = 0, added = 0, down = 0;
function touch() { started = true; last = performance.now(); added = 0; }
timer = setInterval(() => {
  if (!visible) return;
  const p = cfg.pause;
  if (!p.on || !p.text || !started || composing() || (down && !stuttering()) || document.hidden || !ta.value || added >= p.max || busyUi()) { if (composing() || (down && !stuttering())) last = performance.now(); return; }
  const now = performance.now();
  if (now - last >= p.sec * 1000) {
    last = now;
    if (ta.value.slice(0, ta.selectionStart).endsWith(p.text.repeat(p.max))) return; // 光标前已连着够数，删改后也不超
    added++; insert(p.text);
  }
}, 50);
// 逐字途中手指停住也算停顿；滑出面板不算
const stuttering = () => { const o = ptr.size === 1 ? [...ptr.values()][0] : null; return !!(o && o.zig && o.zig.i < o.zig.u.length && !gone(o)); }; // 一句出完就不再加
const covered = () => { const r = panel.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !hit || !root.contains(hit); };
const busyUi = () => thumb.style.display === "block" || move || ta.disabled || covered();
on(document, "visibilitychange", () => { if (document.hidden) started = false; });

/* ---------- 按键布局 ---------- */
let off = 0; // 候选条拖动量（角度）
let pw = 0, ph = 0, keys = [], cands = [], geo = null, move = false;
function rows() {
  const L = t => [...t].map(c => ({ id: c, t: c }));
  const cap = shift ? s => s.toUpperCase() : s => s;
  const space = { id: "space", t: !store.dict.ready ? (store.dict.error ? "词库没下到" : "加载词库…") : composing() ? "选定" : english ? "English" : "空格", w: 1.7, s: 0.76 }, enter = { id: "enter", t: composing() ? "确认" : "换行", w: 1.25, f: G, s: 0.7 };
  const bk = { id: "back", t: "⌫", f: G };
  if (page === "num") return [L("1234567890"), L("-/:;()¥@~"), [...L("、？！…“”'"), bk],
    [space, { id: "abc", t: "拼音", f: G, s: 0.7 }, { id: "lang", t: english ? "中" : "英", f: G, s: 0.8 }, { id: "shift", t: "⇧", f: G, on: shift }, enter]];
  const r4 = inRow() ? candRow() : [space, { id: "num", t: "123", f: G, s: 0.7 }, { id: "，", t: "，" }, { id: "。", t: "。" }, enter];
  return [L("qwertyuiop"), L("asdfghjkl"), [...L("zxcvbnm"), bk], r4].map(r => r.map(k => /^[a-z]$/.test(k.id) ? { ...k, t: cap(k.t) } : k));
}
const inRow = () => comp.cands.length && cfg.fan.cand === "row";
function candRow() {
  const r = [{ id: "more", t: "更多", f: G, s: 0.7, w: 1.1 }];
  comp.cands.slice(0, 4).forEach((c, i) => r.splice(1, 0, { id: "c" + i, t: c.w, w: Math.max(1, Math.min(2, 0.55 + c.w.length * 0.45)), f: i ? KEY : ON, s: c.w.length > 3 ? 0.7 : 0.95 }));
  return r;
}
// 填充和描边用同一个整体透明度，免得重叠处变深
const paint = (f, c = 0) => { const [col, a] = glass?.get(f) || [f, 1]; return `fill="${col}"${c ? ` stroke="${col}" stroke-width="${2 * c}" stroke-linejoin="round"` : ""}${a < 1 ? ` opacity="${a}"` : ""}`; };
const rad = d => d * Math.PI / 180;
const P = (r, d) => [geo.cx + r * Math.cos(rad(d)), geo.cy + r * Math.sin(rad(d))];
function rsec(r0, r1, a0, a1, f, g, c, extra = "") {
  const k = (g + c) * 180 / Math.PI, A = r0 + g + c, B = r1 - g - c;
  const p = (r, d) => P(r, d).map(v => v.toFixed(2)).join(" ");
  const d = `M${p(B, a0 + k / B)}A${B} ${B} 0 0 1 ${p(B, a1 - k / B)}L${p(A, a1 - k / A)}A${A} ${A} 0 0 0 ${p(A, a0 + k / A)}Z`;
  return `<path d="${d}" ${paint(f, c)} ${extra}/>`;
}
// 退格是 L 形：自己那格，加上 p、l 右边一直到外圈的一条
const BACK_W = 36;
function backShape(k, g, c, f, extra = "") {
  const A = k.r0 + g + c, M = k.r1 - g - c, B = k.ext.r1 - g - c, deg = r => (g + c) * 180 / Math.PI / r, q = 5;
  const p = (r, d) => P(r, d).map(v => v.toFixed(2)).join(" "), e1 = k.ext.b1, m = k.ext.b0;
  const d = `M${p(B, m + deg(B))}A${B} ${B} 0 0 1 ${p(B, e1 - deg(B))}L${p(A, e1 - deg(A))}A${A} ${A} 0 0 0 ${p(A, k.b0 + deg(A))}L${p(M, k.b0 + deg(M))}A${M} ${M} 0 0 1 ${p(M, m + deg(M) - q * 180 / Math.PI / M)}Q${p(M, m + deg(M))} ${p(M + q, m + deg(M + q))}Z`;
  return `<path d="${d}" ${paint(f, c)} ${extra}/>`;
}
const esc = s => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
// 按字形墨迹居中：标点在自己的方框里是偏的，只按方框居中会歪到一边
const CJK = '"PingFang SC","Microsoft YaHei",sans-serif', LAT = 'system-ui,-apple-system,"Segoe UI",sans-serif';
const inkCache = new Map();
function ink(t, w) {
  const key = w + t; let m = inkCache.get(key); if (m) return m;
  const latin = /^[\x21-\x7e]+$/.test(t), family = latin ? LAT : CJK;
  m = { family, dx: 0, dy: 0.35 };
  // Safari 的 measureText 只给字框不给墨迹，所以直接画出来逐像素找墨迹
  const box = s => {
    pen.clearRect(0, 0, 200, 200); pen.font = `${w} 100px ${family}`; pen.textAlign = "center"; pen.textBaseline = "alphabetic"; pen.fillStyle = "#000"; pen.fillText(s, 100, 140);
    const d = pen.getImageData(0, 0, 200, 200).data; let x0 = 200, x1 = -1, y0 = 200, y1 = -1;
    for (let y = 0; y < 200; y++) for (let x = 0; x < 200; x++) if (d[(y * 200 + x) * 4 + 3] > 96) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return x1 < 0 ? null : [x0, x1 + 1, y0, y1 + 1];
  };
  try {
    const b = pen && box(t), v = /^[a-z]$/.test(t) ? box("x") : b; // 字母共用 x 的上下中线
    if (b) m.dx = ((b[0] + b[1]) / 2 - 100) / 100;
    if (v) m.dy = (140 - (v[2] + v[3]) / 2) / 100;
  } catch { /* 画布读不了就按字框居中 */ }
  inkCache.set(key, m); return m;
}
const icon = (x, y, s, d) => `<path data-ink="1" d="${d}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(s / 18).toFixed(3)})" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;
const text = (x, y, t, s, w = 400) => {
  if (t === "⌫") return icon(x, y, s * 0.78, "M-5 -7H8.5Q10 -7 10 -5.5V5.5Q10 7 8.5 7H-5L-10.5 0ZM-1.5 -3L4.5 3M4.5 -3L-1.5 3");
  if (t === "⇧") return icon(x, y, s * 1.2, "M0 -8L8 0.5H4V7H-4V0.5H-8Z");
  const m = ink(t, w);
  return `<text data-t="${esc(t)}" x="${(x - m.dx * s).toFixed(2)}" y="${(y + m.dy * s).toFixed(2)}" font-family='${m.family}' font-size="${s}" font-weight="${w}" fill="${INK}" text-anchor="middle">${esc(t)}</text>`;
};

function layout() {
  if (!visible) return;
  pw = panel.clientWidth || window.innerWidth;
  const f = cfg.fan, rOut = f.rIn + 4 * f.rowH, r1 = f.rIn + 3.5 * f.rowH;
  const span = Math.min(84, 10 * f.keyW / r1 * 180 / Math.PI);
  const mid = cfg.hand === "right" ? f.mid : 540 - f.mid;
  const a0 = mid - span / 2, a1 = mid + span / 2;
  const top = rOut * Math.max(-Math.sin(rad(a0)), -Math.sin(rad(a1)), (a0 < 270 && a1 > 270) ? 1 : 0);
  ph = Math.round(Math.min(window.innerHeight * 0.62, top + f.py + (f.cand === "arc" || f.cand === "ring" ? 56 : 24)));
  geo = { cx: cfg.hand === "right" ? pw - f.px : f.px, cy: ph - f.py, a0, a1, span, rOut };
  panel.style.height = ph + "px";
  render();
}
function pill(i, x, y, w, h, label) {
  cands.push({ id: i < 0 ? "more" : "c" + i, x, y, w, h });
  return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w}" height="${h}" rx="11" ${paint(i === 0 ? ON : i < 0 ? G : KEY)}/>` + text(x + w / 2, y + h / 2, label, i < 0 ? 12 : 17, i === 0 ? 600 : 400);
}
const pillW = c => Math.max(38, 16 + [...c.w].length * 17.5);
function render() {
  if (!visible || !geo) return;
  keys = []; cands = [];
  const s = drawFan();
  svg.setAttribute("viewBox", `0 0 ${pw} ${ph}`); traceSvg.setAttribute("viewBox", `0 0 ${pw} ${ph}`); svg.innerHTML = s;
}
function drawFan() {
  const f = cfg.fan, { a0, a1, span, rOut, cx, cy } = geo;
  // 外圈以外是手势区 2，用更深的底色和手势区 1 区分（和 zoneAt 同一条边界）
  // 1 区、键盘底、候选底是同一片，深色时合成一组再透明，叠处不变亮
  const flat = glass ? "#ffffff" : BASE, plate = (r0, r1, b1, cls = "") => { const keep = glass; glass = null; const p = rsec(r0, r1, a0 - 1.3, b1, flat, 0, 8, cls); glass = keep; return p; };
  let s = `<rect class="z2" x="0" y="0" width="${pw}" height="${ph}" fill="${glass ? "none" : DEEP}"/><g${glass ? ` opacity="${GLASS_ALPHA.base}"` : ""}><circle class="z1" cx="${cx}" cy="${cy}" r="${rOut + 5}" fill="${flat}"/>`;
  s += plate(f.rIn - 5, rOut + 5, a1 + 1.3 + BACK_W / rOut * 180 / Math.PI);
  if (comp.cands.length && f.cand === "ring") s += plate(rOut - 8, rOut + 41, a1 + 1.3, 'class="cbase"'); // 压在更深的 2 区上
  s += "</g>";
  if (comp.cands.length && f.cand === "ring") s += drawRing();
  rows().forEach((r, ri) => {
    const r0 = f.rIn + (3 - ri) * f.rowH, tot = r.reduce((n, k) => n + (k.w || 1), 0); let a = a0;
    r.forEach(k => {
      const d = span * (k.w || 1) / tot + (k.id === "enter" ? BACK_W / rOut * 180 / Math.PI : 0), [x, y] = P(r0 + f.rowH / 2, a + d / 2); // 换行伸到和退格那条右边对齐
      const key = { ...k, r0, r1: r0 + f.rowH, b0: a, b1: a + d, x, y, row: ri }; keys.push(key);
      const fill = k.on ? ON : k.f || KEY, low = 'transform="translate(0 1.2)"', tag = `data-k="${esc(k.id)}"`;
      if (k.id === "back") {
        key.ext = { r0, r1: rOut, b0: a1, b1: a1 + BACK_W / rOut * 180 / Math.PI };
        [key.x, key.y] = P(r0 + f.rowH / 2, (a + key.ext.b1) / 2); // 图标在整个底边的正中
        s += backShape(key, 1.7, 5, SHADE, low) + backShape(key, 1.7, 5, fill, tag);
      } else s += rsec(r0, r0 + f.rowH, a, a + d, SHADE, 1.7, 5, low) + rsec(r0, r0 + f.rowH, a, a + d, fill, 1.7, 5, tag);
      s += text(key.x, key.y, k.t, f.font * (k.s || 1));
      a += d;
    });
  });
  if (comp.cands.length && f.cand === "arc") {
    const R = rOut + 9, H = 34, all = comp.cands; let a = a0 + 1, prev = null, i = 0;
    const place = (w, ang) => { // 让胶囊离圆心最近的点正好在外圈上
      let d = R;
      for (let n = 0; n < 60; n++) {
        const [x, y] = P(d, ang), l = x - w / 2, t = y - H / 2;
        const nx = Math.max(l, Math.min(cx, l + w)), ny = Math.max(t, Math.min(cy, t + H));
        if (Math.hypot(nx - cx, ny - cy) >= R) return [Math.max(3, Math.min(pw - w - 3, l)), Math.max(3, t)];
        d += 2;
      }
      const [x, y] = P(d, ang); return [x - w / 2, y - H / 2];
    };
    const hit = (p, q) => p && !(q[0] >= p[0] + p[2] + 4 || q[0] + q[2] + 4 <= p[0] || q[1] >= p[1] + H + 4 || q[1] + H + 4 <= p[1]);
    const spots = [], rev = f.order === "right";
    if (rev) a = a1 - 1;
    const next = w => { for (; rev ? a > a0 - 4 : a < a1 + 4; a += rev ? -0.5 : 0.5) { const [x, y] = place(w, a), q = [x, y, w]; if (!hit(prev, q)) return q; } return null; };
    while (i < all.length) {
      const q = next(pillW(all[i])); if (!q) break;
      spots.push(q); prev = q; i++;
    }
    const more = all.length > spots.length && spots.length > 1;
    spots.forEach((q, n) => { s += more && n === spots.length - 1 ? pill(-1, q[0], q[1], Math.max(q[2], 44), H, "更多") : pill(n, q[0], q[1], q[2], H, all[n].w); });
  }
  if (comp.cands.length && f.cand === "inner") { // 扇形内侧两圈，离拇指最近
    const H = 36, all = comp.cands, spots = []; let R = f.rIn - 8;
    for (let ring = 0; ring < 2 && spots.length < all.length; ring++, R -= 44) {
      let prev = null;
      for (let a = f.order === "right" ? a1 + 6 : a0 - 4; (f.order === "right" ? a > a0 - 6 : a < a1 + 8) && spots.length < all.length; a += f.order === "right" ? -1 : 1) {
        const w = pillW(all[spots.length]); let d = R;
        for (let n = 0; n < 60; n++, d -= 2) { const [x, y] = P(d, a), far = Math.max(...[[-w, -H], [w, -H], [-w, H], [w, H]].map(([p, q]) => Math.hypot(x + p / 2 - cx, y + q / 2 - cy))); if (far <= R) break; }
        if (d < 24) continue;
        const [x, y] = P(d, a), q = [x - w / 2, y - H / 2, w];
        if (q[0] < 3 || q[0] + w > pw - 3 || q[1] + H > ph - SAFE) continue;
        if (spots.some(o => !(q[0] >= o[0] + o[2] + 4 || q[0] + w + 4 <= o[0] || q[1] >= o[1] + H + 4 || q[1] + H + 4 <= o[1]))) continue;
        spots.push(q); prev = q;
      }
    }
    const more = all.length > spots.length && spots.length > 1;
    spots.forEach((q, n) => { s += more && n === spots.length - 1 ? pill(-1, q[0], q[1], q[2], H, "更多") : pill(n, q[0], q[1], q[2], H, all[n].w); });
  }
  return s;
}
// 底色上直接放字，绕圆心转；越靠下越收住倾斜，不会竖过来
function tiltAt(a) {
  let t = a + 90 - 360; while (t > 180) t -= 360; while (t < -180) t += 360;
  const m = cfg.fan.tilt, k = Math.min(30, m * 0.6), v = Math.abs(t);
  const w = v <= k ? v : k + (m - k) * (1 - Math.exp(-(v - k) / (m - k)));
  return Math.sign(t) * w;
}
function drawRing() {
  const f = cfg.fan, { a0, a1, rOut } = geo, R0 = rOut + 1, R1 = rOut + 41, R = rOut + 22, fs = f.cfont;
  const deg = px => px / R * 180 / Math.PI, more = deg(34), rev = f.order === "right";
  const lo = rev ? a0 + more : a0, hi = rev ? a1 : a1 - more;
  let s = "";
  const ws = comp.cands.map(c => deg([...c.w].length * fs + 17)), total = ws.reduce((n, w) => n + w, 0);
  const room = hi - lo, max = Math.max(0, total - room);
  off = rev ? Math.min(max, Math.max(0, off)) : Math.max(-max, Math.min(0, off));
  let a = rev ? hi + off : lo + off;
  cands.push({ id: "strip", band: 1, b0: a0 - 1.3, b1: a1 + 1.3, r0: R0 + 2, r1: R1 + 6 });
  const list = [];
  comp.cands.forEach((c, i) => {
    const w = ws[i], s0 = rev ? a - w : a; a += rev ? -w : w;
    if (s0 + w <= lo + 0.2 || s0 >= hi - 0.2) return;
    const chars = [...c.w], st = deg(fs), mid = s0 + w / 2, [mx, my] = P(R, mid);
    const b0 = Math.max(lo, s0), b1 = Math.min(hi, s0 + w), [hx, hy] = P(R, (b0 + b1) / 2);
    list.push({ id: "c" + i, b0, b1, r0: R0 + 2, r1: R1 + 6, x: hx, y: hy, w: 0, h: 0 });
    if (!i && b1 - b0 > deg(16)) s += rsec(R0 + 4, R1 - 3, b0 + deg(1.5), b1 - deg(1.5), FIRST, 0, 7, 'class="first"');
    chars.forEach((ch, n) => {
      const ca = mid + (n - (chars.length - 1) / 2) * st;
      if (ca - st * 0.35 < lo || ca + st * 0.35 > hi) return;
      const [x, y] = P(R, ca), t = tiltAt(ca);
      s += `<text class="cd" data-t="${t.toFixed(1)}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" transform="rotate(${t.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})" font-size="${fs}" font-weight="400" fill="${INK}" text-anchor="middle" dy=".35em" font-family='${CJK}'>${esc(ch)}</text>`;
    });
  });
  cands.unshift(...list);
  const ma = rev ? a0 + more / 2 : a1 - more / 2, [cx2, cy2] = P(R, ma), mt = tiltAt(ma);
  cands.unshift({ id: "more", b0: rev ? a0 - 1.3 : hi, b1: rev ? lo : a1 + 1.3, r0: R0 + 2, r1: R1 + 6, x: cx2, y: cy2, w: 0, h: 0 });
  const edge = rev ? lo : hi, [e1, e2] = P(R0 + 8, edge), [e3, e4] = P(R1 - 7, edge);
  s += `<path d="M${e1} ${e2}L${e3} ${e4}" fill="none" stroke="${INK}" stroke-opacity=".2"/><path d="M-6 -3l6 6 6-6" transform="translate(${cx2} ${cy2}) rotate(${mt})" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;
  return s;
}
function hitKey(x, y) {
  let pr = Math.hypot(x - geo.cx, y - geo.cy), pa = Math.atan2(y - geo.cy, x - geo.cx) * 180 / Math.PI; if (pa < 0) pa += 360;
  for (const c of cands) if (c.b0 !== undefined) { if (pr >= c.r0 && pr <= c.r1 && pa >= c.b0 && pa < c.b1) return c; } else if (x >= c.x - 3 && x <= c.x + c.w + 3 && y >= c.y - 3 && y <= c.y + c.h + 3) return c;
  const within = b => pr >= b.r0 && pr < b.r1 && ((pa >= b.b0 && pa < b.b1) || (pa + 360 >= b.b0 && pa + 360 < b.b1)); // 左手时退格那条会过 360°
  return keys.find(k => within(k) || (k.ext && within(k.ext))) || null;
}
// 退格右边到屏幕边、和退格一样高的一片：落指不算手势，免得点退格点偏
function dead(x, y) {
  const b = keys.find(k => k.id === "back")?.ext; if (!b) return false;
  const pr = Math.hypot(x - geo.cx, y - geo.cy), da = ((Math.atan2(y - geo.cy, x - geo.cx) * 180 / Math.PI - b.b1) % 360 + 360) % 360;
  return pr >= b.r0 && pr <= geo.rOut + 5 && da < 90;
}
function zoneAt(x, y) {
  return Math.hypot(x - geo.cx, y - geo.cy) > geo.rOut + 5 ? 2 : 1;
}

/* ---------- 触摸 ---------- */
const ptr = new Map();
const SAFE = 26; // 底边留给回主屏横条
const EDGE = 18; // 左、右、上边一圈：落指不算手势，防手掌、指根误触
function pos(e) { const b = panel.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; }
function press(id) { svg.querySelectorAll("[data-k].p").forEach(n => { n.classList.remove("p"); n.style.filter = ""; }); if (id) { const n = svg.querySelector(`[data-k="${CSS.escape(id)}"]`); if (n) { n.classList.add("p"); n.style.filter = "brightness(.86)"; } } }
function showPop(k, x, y) {
  if (!k || !/^[a-z]$/.test(k.id)) { pop.style.display = "none"; return; }
  pop.textContent = k.t; pop.style.display = "grid"; pop.style.left = Math.max(28, Math.min(pw - 28, k.x)) + "px"; pop.style.top = Math.max(84, k.y) + "px";
}
on(panel, "touchstart", e => { if (!gridEl.contains(e.target)) e.preventDefault(); }, { passive: false });
on(panel, "pointerdown", e => {
  if (gridEl.contains(e.target)) return;
  e.preventDefault(); const [x, y] = pos(e);
  try { panel.setPointerCapture(e.pointerId); } catch { /* 合成事件 */ }
  if (move) { ptr.set(e.pointerId, { kind: "move", x: e.clientX, y: e.clientY }); return; }
  const k = hitKey(x, y), t = performance.now();
  if (!k && (y > ph - SAFE || x < EDGE || x > pw - EDGE || y < EDGE || dead(x, y))) return;
  dropLive(); // 另一根手指落下，没划完的那个作废
  down++;
  const o = { kind: k ? "key" : "ges", k, x0: x, y0: y, x, y, t };
  ptr.set(e.pointerId, o);
  if (k) {
    press(k.id); showPop(k);
    if (cfg.swipe && page === "abc" && !english && !shift && /^[a-z]$/.test(k.id)) o.path = [[x, y]];
    if (cands.some(c => c.band) && (k.id === "strip" || /^c\d+$/.test(k.id))) { o.strip = true; o.off0 = off; }
    if (k.id === "back") o.timer = setTimeout(() => { o.rep = setInterval(() => { backspace(); render(); }, 85); o.fired = true; }, 420);
    if (k.id === "space" && comp.cands.length) { o.slide = true; o.sel = 0; }
    else if (k.id === "space") o.timer = setTimeout(() => { o.fired = true; english = !english; if (composing()) commitAll(); render(); }, 600);
  } else { o.zone = zoneAt(x, y); o.path = [[x, y]]; o.t = t; o.s = [[x, y]]; o.a = 0; o.segs = 0; o.seq = []; o.still = [x, y]; o.tick = setInterval(() => gesture(o), 40); gesture(o); }
});
on(panel, "pointermove", e => {
  const o = ptr.get(e.pointerId); if (!o) return;
  if (o.kind === "move") {
    const dx = e.clientX - o.x, dy = e.clientY - o.y; o.x = e.clientX; o.y = e.clientY;
    const sx = cfg.hand === "right" ? -dx : dx;
    cfg.fan.px = Math.max(-120, Math.min(160, cfg.fan.px + sx)); cfg.fan.py = Math.max(-80, Math.min(200, cfg.fan.py - dy));
    layout(); return;
  }
  [o.x, o.y] = pos(e);
  if (o.kind === "key") {
    if (o.fired) return;
    if (o.path) { // 滑动输入：离起点约一个键以上才算划词，之前仍是点击
      const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [], lq = list[list.length - 1];
      const had = o.path.length;
      for (const q of lq && Math.hypot(lq.clientX - e.clientX, lq.clientY - e.clientY) < 2 ? list : [e]) o.path.push(pos(q));
      if (!o.swiping && Math.hypot(o.x - o.x0, o.y - o.y0) >= cfg.fan.keyW * 0.9) { o.swiping = true; press(null); pop.style.display = "none"; clearTail(); addTail(o.path, 0); startLive(o); return; }
      if (o.swiping) { addTail(o.path, had); if (liveOwner === o) queueLive(); return; }
    }
    if (o.slide) {
      const d = Math.hypot(o.x - o.x0, o.y - o.y0);
      if (!o.sliding && d < 14) return;
      o.sliding = true; o.sel = Math.max(0, Math.min(comp.cands.length - 1, 19, Math.floor((d - 14) / 20)));
      if (o.y < -30) o.sel = -1;
      slideTip(o.sel); return;
    }
    if (o.strip) {
      if (!o.scrolling && Math.hypot(o.x - o.x0, o.y - o.y0) < 9) return;
      o.scrolling = true;
      const g = (x, y) => Math.atan2(y - geo.cy, x - geo.cx) * 180 / Math.PI; let da = g(o.x, o.y) - g(o.x0, o.y0);
      if (da > 180) da -= 360; if (da < -180) da += 360;
      off = o.off0 + da;
      render(); return;
    }
    const k = hitKey(o.x, o.y);
    if ((k && k.id) !== (o.k && o.k.id)) { clearTimeout(o.timer); o.k = k; press(k && k.id); showPop(k); }
  } else {
    const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    const lq = list[list.length - 1], use = lq && Math.hypot(lq.clientX - e.clientX, lq.clientY - e.clientY) < 2 ? list : [e]; // 合并事件坐标对不上就不用
    for (const q of use) { const [x, y] = pos(q); o.path.push([x, y]); feed(o, x, y); }
    if (Math.hypot(o.x - o.still[0], o.y - o.still[1]) > 6) { o.still = [o.x, o.y]; if (o.zig) last = performance.now(); } // 停住时手指的微抖不算动
    if (!o.type && Math.hypot(o.x - o.x0, o.y - o.y0) >= 10) o.type = "line";
    gesture(o);
  }
});
function end(e, cancel) {
  const o = ptr.get(e.pointerId); if (!o) return; ptr.delete(e.pointerId);
  if (o.kind === "move") { store.save(); return; }
  down = Math.max(0, down - 1); clearTimeout(o.timer); clearInterval(o.rep); clearInterval(o.tick);
  if (document.activeElement !== ta) ta.focus({ preventScroll: true });
  if (o.kind === "key") {
    press(null); pop.style.display = "none";
    if (o.swiping) { if (o.dead || (liveOwner === o && !comp.live)) { stopLive(); /* 被另一根手指打断 */ } else if (!cancel && o.y >= -24 && o.x >= -24 && o.x <= pw + 24) swipeEnd(o.path); else dropLive(); }
    else if (o.sliding) { hideTip(); if (!cancel && o.sel >= 0) { pick(o.sel); } }
    else if (!cancel && !o.fired && !o.scrolling && o.k) fire(o.k.id, [o.x, o.y]);
    if (o.fired) touch();
  } else {
    hideTip(); const line = svg.querySelector("#trace"); if (line) line.remove(); svg.querySelectorAll(".cn").forEach(c => c.remove());
    if (!cancel && !gone(o)) {
      if (o.rec) { // 松手时还没分出来：走向正好录完的那套优先，否则列表里第一套
        const c = recMatch(o), s = o.seq.length, r = s >= 2 && (c.find(r => r.seq.length === s) || c[0]);
        if (r) directed(o, r); else replay(o);
      }
      {
        // 没转弯：点击或一个方向；转过弯：松手结算最后一段。逐字开始后松手不出字
        if (!o.segs) emit(o, o.type ? heading(o) : "tap");
        else if (!o.zig && long(o)) emit(o, heading(o));
      }
    } else if (o.rec) clearArrows(o);
    touch();
  }
 
}
on(panel, "pointerup", e => end(e, false));
on(panel, "pointercancel", e => end(e, true));
// 划词的痕迹：只留手指后面一小段，越旧越细直到消失；整组一个透明度，自己交叉处不叠深
const TAIL_MS = 340, TAIL_W = 7, TAIL_ALPHA = 0.38;
let tail = [], tailRaf = 0;
function drawTail() {
  tailRaf = 0; const now = performance.now();
  while (tail.length && now - tail[0][2] > TAIL_MS) tail.shift();
  let out = "";
  for (let i = 1; i < tail.length; i++) {
    const [x0, y0] = tail[i - 1], [x1, y1, t] = tail[i], w = TAIL_W * Math.max(0.08, 1 - (now - t) / TAIL_MS);
    if (Math.abs(x1 - x0) + Math.abs(y1 - y0) < 0.2) continue;
    out += `<line x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}" stroke-width="${w.toFixed(2)}"/>`;
  }
  traceSvg.innerHTML = out ? `<g opacity="${TAIL_ALPHA}" stroke="${glass ? "#a9cbe2" : LINE}" stroke-linecap="round">${out}</g>` : "";
  if (tail.length) tailRaf = requestAnimationFrame(drawTail);
}
function addTail(path, from) { // path 里 from 之后的新点
  const now = performance.now(); for (let i = from; i < path.length; i++) tail.push([path[i][0], path[i][1], now]);
  if (!tailRaf) tailRaf = requestAnimationFrame(drawTail);
}
function clearTail() { tail = []; cancelAnimationFrame(tailRaf); tailRaf = 0; traceSvg.innerHTML = ""; }
/* 划的过程中把猜到的拼音挂在输入框，只显示，不学 */
let liveOwner = null, liveTimer = null;
function startLive(o) {
  if (!cfg.swipeLive || !store.dict.ready) return;
  swiper.prepare(keys.filter(k => /^[a-z]$/.test(k.id))); liver.build(swiper.byEnds, swiper.ver);
  if (composing()) commitAll(); // 上一个还没选的先上屏
  if (ta.selectionStart !== ta.selectionEnd) insert("");
  comp = { raw: "", alts: [], done: "", used: "", start: ta.selectionStart, len: 0, cands: [], swipe: true, live: true };
  liveOwner = o; liver.start(); render(); queueLive();
}
function queueLive() { if (!liveTimer) liveTimer = setTimeout(runLive, 110); }
function runLive() {
  liveTimer = null; if (!liveOwner) return;
  if (!comp.live) { liveOwner.dead = true; liveOwner = null; return; } // 输入框被别处改过
  const show = liver.update(liveOwner.path, swiper.K, cfg.fan.keyW);
  if (!show || show === comp.show) return;
  comp.show = show; comp.raw = show.replaceAll(" ", "");
  replace(comp.start, comp.start + comp.len, show); comp.len = show.length;
}
function stopLive() { clearTimeout(liveTimer); liveTimer = null; liveOwner = null; }
function dropLive() {
  const o = liveOwner; stopLive(); if (o) o.dead = true;
  if (!comp.live) return;
  const { start, len } = comp; comp.live = false; reset(); if (len) replace(start, start + len, ""); render();
}
let flashTimer = null;
function flash(text) { showTip(`<span>${text}</span>`, "off"); clearTimeout(flashTimer); flashTimer = setTimeout(hideTip, 900); }
function swipeEnd(path) {
  if (!store.dict.ready) { flash("词库还在加载"); return; }
  swiper.prepare(keys.filter(k => /^[a-z]$/.test(k.id)));
  let list = swiper.find(path, cfg.fan.keyW);
  if (!list.length) { dropLive(); flash("没认出来"); touch(); return; }
  const live = comp.live && { start: comp.start, len: comp.len }; stopLive();
  if (!live && composing()) { commitAll(); list = swiper.find(path, cfg.fan.keyW); } // 上一个还没选的先上屏；上屏会学词，按最新次序重排
  if (ta.selectionStart !== ta.selectionEnd) insert("");
  comp = { raw: list[0].py, alts: [], done: "", used: "", start: live ? live.start : ta.selectionStart, len: live ? live.len : 0, cands: list, swipe: true }; off = 0;
  replace(comp.start, comp.start + comp.len, list[0].show); comp.len = list[0].show.length;
  render(); touch();
}
/* 不松手的转折：算法在 turns.js，设置里录转弯也用它 */
const feed = (o, x, y) => T.feed(o, x, y, cfg.g, corner);
const long = o => T.long(o, cfg.g);
const heading = T.heading;
// 录好的走向：画的开头还对得上某一套，就先在输入框放箭头；松手完全对上换成那句，中途对不上照常逐字
let recCache = { raw: null, list: [] };
const recs = zone => { const raw = cfg.rec[zone] || ""; if (recCache.raw !== raw || recCache.zone !== zone) recCache = { raw, zone, list: T.parseRecs(raw) }; return recCache.list; };
const recMatch = o => { const s = o.seq.join(""); return recs(o.zone).filter(r => r.seq.startsWith(s)); };
// 认出是哪一句：之后像连续转弯一样一弯一个字，第 k 个弯该出到第 k-1 个字，一次补齐
function directed(o, r) {
  clearArrows(o); o.rec = false;
  o.zig = { u: units(r.text.replaceAll("\\n", "\n")), i: 0 };
  const n = Math.min(o.segs - 1, o.zig.u.length);
  while (o.zig.i < n) put(o.zig.u[o.zig.i++]);
}
function arrows(o) {
  const text = T.arrowsOf(o.seq.join("")), a = ta.selectionStart;
  if (o.recLen && a === ta.selectionEnd && a >= o.recLen) replace(a - o.recLen, a, text);
  else { commitAll(); insert(text); }
  o.recLen = text.length;
}
function clearArrows(o) {
  const a = ta.selectionStart;
  if (o.recLen && a === ta.selectionEnd && a >= o.recLen) replace(a - o.recLen, a, "");
  o.recLen = 0;
}
function replay(o) { // 对不上任何一套：补出照常会出的字
  clearArrows(o); o.rec = false;
  const n = o.segs;
  o.seq.forEach((c, k) => { o.segs = k + 1; step(o, T.DIR[c]); });
  o.segs = n;
}
// 第 1 个弯出方向的那句；第 2 个弯把它换成「连续转弯」的第一个字，之后一弯一个字，一句出完就停。没设连续转弯就一弯一句
function corner(o, dir) {
  touch(); // 转弯重新计停顿
  o.seq.push(T.CODE[dir]);
  if (o.rec !== false) {
    const c = recMatch(o);
    if (!c.length) { if (o.rec) replay(o); else { o.rec = false; step(o, dir); } return; }
    o.rec = true;
    if (o.segs >= 2 && new Set(c.map(r => r.text)).size === 1) { directed(o, c[0]); return; } // 只剩一句（或几套是同一句）
    arrows(o); return; // 还分不出是哪句：先放箭头
  }
  step(o, dir);
}
function step(o, dir) {
  if (o.segs === 1) { o.first = emit(o, dir); return; }
  if (!o.zig) {
    const line = nextText(o.zone, "zig", true);
    if (!line) { emit(o, dir); return; }
    o.zig = { u: units(line), i: 0 };
    const old = o.first, a = ta.selectionStart;
    if (old && a === ta.selectionEnd && ta.value.slice(0, a).endsWith(old)) { // 一次替换，不闪
      if (gesLog[gesLog.length - 1] === old) gesLog.pop();
      put(o.zig.u[o.zig.i++], old.length); return;
    }
  } else if (o.zig.i >= o.zig.u.length) return; // 一句出完就停，松手再来
  const piece = o.zig.u[o.zig.i++]; if (piece) put(piece);
}
const bags = {}; // 每格一个洗牌袋：一轮里每条都出一次，换轮也不连着重复
function nextText(zone, slot, take) {
  const raw = cfg.presets[zone][slot] || "", id = zone + slot; let g = bags[id];
  if (!g || g.raw !== raw) g = bags[id] = { raw, q: [], last: null };
  if (!g.q.length) {
    g.q = raw.split("\n").filter(Boolean);
    for (let i = g.q.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [g.q[i], g.q[j]] = [g.q[j], g.q[i]]; }
    if (g.q.length > 1 && g.q[0] === g.last) { const j = g.q.findIndex(v => v !== g.last); if (j > 0) [g.q[0], g.q[j]] = [g.q[j], g.q[0]]; }
  }
  if (!g.q.length) return "";
  const v = g.q[0]; if (take) { g.q.shift(); g.last = v; }
  return v.replaceAll("\\n", "\n");
}
let gesLog = []; // 手势插入的文字，退格时整段删
function put(text, over = 0) {
  commitAll(); const a = ta.selectionStart;
  if (over) replace(a - over, a, text); else insert(text);
  gesLog.push(text); if (gesLog.length > 200) gesLog.shift();
}
function emit(o, slot) {
  const text = nextText(o.zone, slot, true); if (text) put(text);
  return text;
}
function gone(o) { // 抬手点离开所在手势区（留 24pt 余量）才算取消
  if (o.y < -24 || o.x < -24 || o.x > pw + 24) return true;
  if (o.type === "line") return false; // 画线锁定落指的区，划过键盘不算取消
  const r = Math.hypot(o.x - geo.cx, o.y - geo.cy); let a = Math.atan2(o.y - geo.cy, o.x - geo.cx) * 180 / Math.PI; if (a < 0) a += 360;
  const inside = a > geo.a0 + 2 && a < geo.a1 - 2 && r > cfg.fan.rIn + 24 && r < geo.rOut - 24;
  return inside || (o.zone === 1 && r > geo.rOut + 29) || (o.zone === 2 && r < geo.rOut - 19);
}
const ARROW = { up: "↑", down: "↓", left: "←", right: "→" }, LINE = "#5d8fb0";
function gesture(o) {
  const off = gone(o);
  if (!o.type) hideTip(); // 只点一下不闪胶囊
  else if (off) showTip("<span>松手取消</span>", "off");
  else if (o.rec) showTip(`<b>${T.arrowsOf(o.seq.join(""))}</b><span class="t">${esc(recMatch(o).map(r => r.text.replace(/\\n/g, " ")).join(" · "))}</span>`);
  else if (o.zig) { // 已出的字亮，没出的淡；长句只留刚出的几个字
    const { u, i } = o.zig, from = Math.max(0, i - 7);
    showTip(`<span class="z">${from ? "…" : ""}${esc(u.slice(from, i).join("").replace(/\n/g, " "))}<i>${esc(u.slice(i).join("").replace(/\n/g, " "))}</i></span>`);
  } else if (!o.segs || long(o)) { const dir = heading(o); showTip(`<b>${ARROW[dir]}</b><span class="t">${esc(nextText(o.zone, dir, false).replace(/\n/g, " ") || "（没设文字）")}</span>`); }
  let g = svg.querySelector("#trace"); // 笔迹：一种颜色，从起点到手指由淡到实；转点另用橙点标
  if (!g) { g = document.createElementNS("http://www.w3.org/2000/svg", "g"); g.id = "trace"; g.innerHTML = `<radialGradient id="oh-dot"><stop offset="0" stop-color="#fff" stop-opacity=".7"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient><mask id="oh-trm" maskUnits="userSpaceOnUse" x="-500" y="-500" width="3000" height="3000"></mask><polyline mask="url(#oh-trm)" fill="none" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" opacity=".8"/>`; svg.append(g); }
  const t = g.lastChild, pts = o.path.concat([[o.x + 0.1, o.y]]);
  g.querySelector("mask").innerHTML = T.fadeMask(pts);
  svg.querySelectorAll(".cn").forEach(c => c.remove());
  for (const [x, y] of o.corners || []) for (const [r, f] of [[10, "url(#oh-dot)"], [3, "#fff"]]) { // 转点：一圈淡光晕 + 实心小白芯
    const c = document.createElementNS("http://www.w3.org/2000/svg", "circle"); c.setAttribute("class", "cn"); c.setAttribute("cx", x); c.setAttribute("cy", y); c.setAttribute("r", r); c.setAttribute("fill", f); svg.append(c);
  }
  t.setAttribute("stroke", off ? "#9a928b" : LINE); t.setAttribute("points", pts.map(p => p.join(",")).join(" "));
}
function slideTip(i) {
  if (i < 0) { showTip("<span>松手取消</span>", "off"); return; }
  const near = k => comp.cands[k] ? `<span class="n">${esc(comp.cands[k].w)}</span>` : "";
  showTip(near(i - 1) + `<b class="w">${esc(comp.cands[i].w)}</b>` + near(i + 1), "pick");
}
function fire(id, at) {
  if (id === "strip") return;
  if (/^c\d+$/.test(id)) { pick(+id.slice(1)); return; }
  touch();
  if (id === "more") openGrid();
  else if (id === "back") backspace();
  else if (id === "space") { if (composing()) { if (comp.cands.length) pick(0); else commitAll(); } else insert(" "); }
  else if (id === "enter") { if (composing()) { showComp(); reset(); } else insert("\n"); }
  else if (id === "num") { commitAll(); page = "num"; }
  else if (id === "abc") page = "abc";
  else if (id === "lang") { english = !english; page = "abc"; }
  else if (id === "shift") shift = !shift;
  else if (/^[a-z]$/.test(id)) letter(id, at);
  else { commitAll(); insert(id); }
  render();
}
function openGrid() {
  const l = gridEl.firstElementChild; l.innerHTML = "";
  comp.cands.forEach((c, i) => { const b = document.createElement("button"); b.textContent = c.w; if (!i) b.className = "first"; b.onclick = () => pick(i); l.append(b); });
  l.scrollTop = 0; gridEl.style.display = "flex";
}
function closeGrid() { gridEl.style.display = "none"; }
gridEl.lastElementChild.onclick = closeGrid;
on(gridEl, "pointerdown", () => { last = performance.now(); });

/* ---------- 量拇指 ---------- */
let tm = null;
const STEP = ["1/2　正常单手握好，拇指沿着<b>最远还舒服</b>的地方，慢慢划一道弧线。", "2/2　再沿着<b>最近还舒服</b>的地方，划一道弧线。"];
function startThumb() { commitAll(); tm = { step: 0, arcs: [] }; tSvg.innerHTML = ""; tClose.textContent = "取消"; tText.innerHTML = STEP[0]; thumb.style.display = "block"; }
tClose.onclick = () => { thumb.style.display = "none"; tm = null; last = performance.now(); };
on(thumb, "touchstart", e => { if (e.target !== tClose) e.preventDefault(); }, { passive: false });
on(thumb, "pointerdown", e => { if (!tm || e.target === tClose) return; tm.cur = [[e.clientX, e.clientY]]; });
on(thumb, "pointermove", e => {
  if (!tm || !tm.cur) return; tm.cur.push([e.clientX, e.clientY]);
  let l = tSvg.querySelector("#a" + tm.step);
  if (!l) { l = document.createElementNS("http://www.w3.org/2000/svg", "polyline"); l.id = "a" + tm.step; l.setAttribute("fill", "none"); l.setAttribute("stroke-width", "8"); l.setAttribute("stroke-linecap", "round"); tSvg.append(l); }
  l.setAttribute("points", tm.cur.map(p => p.join(",")).join(" "));
});
on(thumb, "pointerup", () => {
  if (!tm || !tm.cur) return;
  const a = tm.cur; tm.cur = null;
  const len = a.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - a[i][0], p[1] - a[i][1]), 0);
  if (len < 60) { tText.innerHTML = "太短了，再划长一点。<br>" + STEP[tm.step]; return; }
  tm.arcs.push(a); tm.step++;
  if (tm.step < 2) tText.innerHTML = STEP[1]; else applyThumb();
});
function circle(pts) { // 最小二乘拟合圆
  const n = pts.length, mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n;
  let suu = 0, svv = 0, suv = 0, a = 0, b = 0;
  for (const p of pts) { const x = p[0] - mx, y = p[1] - my, q = x * x + y * y; suu += x * x; svv += y * y; suv += x * y; a += x * q; b += y * q; }
  const d = 2 * (suu * svv - suv * suv); if (Math.abs(d) < 1e-6) return null;
  return [mx + (a * svv - b * suv) / d, my + (b * suu - a * suv) / d];
}
function applyThumb() {
  const W = window.innerWidth, H = window.innerHeight, right = cfg.hand === "right", [far, near] = tm.arcs;
  let c = circle(far); const ok = c && (right ? c[0] > W * 0.6 && c[0] < W + 120 : c[0] < W * 0.4 && c[0] > -120) && c[1] > H * 0.72 && c[1] < H + 80;
  if (!ok) c = [right ? W : 0, H - 14];
  const avg = a => a.reduce((s, p) => s + Math.hypot(p[0] - c[0], p[1] - c[1]), 0) / a.length;
  let R = avg(far), r = avg(near); if (r > R) [R, r] = [r, R];
  const ang = far.map(p => { let d = Math.atan2(p[1] - c[1], p[0] - c[0]) * 180 / Math.PI; if (d < 0) d += 360; return d; }).sort((x, y) => x - y);
  let mid = (ang[Math.floor(ang.length * 0.05)] + ang[Math.floor(ang.length * 0.95)]) / 2; if (!right) mid = 540 - mid;
  const f = cfg.fan;
  f.px = Math.round(right ? W - c[0] : c[0]); f.py = Math.round(H - c[1]);
  f.rIn = Math.round(Math.max(90, Math.min(300, (R + r) / 2 - 2 * f.rowH))); f.mid = Math.round(Math.max(195, Math.min(255, mid)));
  store.save(); layout();
  tText.innerHTML = `最远约 ${Math.round(R)}pt，最近约 ${Math.round(r)}pt。${ok ? "" : "弧线拟合不出合理的圆心，圆心先用右/左下角。"}<br>扇形已经摆过去了，点右上角关掉。`;
  tClose.textContent = "完成"; tm = { step: 9 };
}


function setMove(value) { move = value; panel.classList.toggle("adjust", value); doneBtn.style.display = value ? "block" : "none"; }
on(doneBtn, "pointerdown", e => { e.stopPropagation(); });
on(doneBtn, "touchstart", e => { e.stopPropagation(); });
on(doneBtn, "click", () => { setMove(false); last = performance.now(); });
function setVisible(value) {
  if (visible === value) return;
  clearTimeout(flashTimer);
  if (!value) { commitAll(); setMove(false); started = false; for (const o of ptr.values()) { clearTimeout(o.timer); clearInterval(o.rep); clearInterval(o.tick); } ptr.clear(); down = 0; stopLive(); clearTail(); hideTip(); pop.style.display = "none"; closeGrid(); }
  visible = value;
  if (value) { store.ensureDict(); layout(); warmUp(); }
}
// 外部改了输入框（发送、编辑消息、撤销）：组词状态作废
function external(value) {
  if (value === lastValue) return;
  lastValue = value; reset();
  if (!value) { gesLog = []; started = false; added = 0; }
  render();
}
let warm = null;
const warmUp = () => { if (!cfg.swipe || !store.dict.ready || warm) return; warm = setTimeout(() => { warm = null; if (cfg.swipe && page === "abc" && keys.length) { swiper.prepare(keys.filter(k => /^[a-z]$/.test(k.id))); if (cfg.swipeLive) liver.build(swiper.byEnds, swiper.ver); } }, 300); };
const unsubscribe = store.subscribe(type => { if (type === "change" || type === "dict") { applyLook(); layout(); warmUp(); } });
const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => { if (visible && panel.clientWidth && panel.clientWidth !== pw) layout(); }) : null;
ro?.observe(root);
on(window, "resize", () => layout());
setDark(false);
return {
  layout, commitAll, setVisible, setDark, external, setMove, startThumb,
  destroy() { clearInterval(timer); clearTimeout(warm); clearTimeout(flashTimer); stopLive(); cancelAnimationFrame(tailRaf); offs.forEach(fn => fn()); unsubscribe(); ro?.disconnect(); for (const o of ptr.values()) { clearTimeout(o.timer); clearInterval(o.rep); clearInterval(o.tick); } thumb.remove(); root.innerHTML = ""; },
  get debug() { return { keys, cands, comp, geo, cfg, pw, ph }; },
};
}
