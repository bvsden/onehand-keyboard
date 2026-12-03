// 划的过程中猜「划到这里像哪串拼音的开头」：字母树上逐字母对齐轨迹，字母之间比直线，最后没划完的一段留空。
// 只用来显示；松手后的结果仍由 swipe.js 定。
const TOP = 16000, BEAM = 100, STEP = 9, KEEP = 1.2;
export const LIVE_W = [0.494, 0.256, 0.2, 0.569, 4.654, 1.099]; // 字母、线段、尾段、词频、起点、束内词频；只用模拟轨迹定
function even(p) {
  const o = [p[0]]; let L = 0, next = STEP;
  for (let i = 1; i < p.length; i++) {
    const d = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (!d) continue;
    while (L + d >= next) { const f = (next - L) / d; o.push([p[i - 1][0] + (p[i][0] - p[i - 1][0]) * f, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * f]); next += STEP; }
    L += d;
  }
  const z = p[p.length - 1], l = o[o.length - 1]; if (Math.hypot(z[0] - l[0], z[1] - l[1]) > 2) o.push([z[0], z[1]]);
  return o;
}
function offLine(p, a, b, U2) {
  const dx = b[0] - a[0], dy = b[1] - a[1], q = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / q));
  return ((p[0] - a[0] - t * dx) ** 2 + (p[1] - a[1] - t * dy) ** 2) / U2;
}
export class SwipeLive {
  constructor() { this.tree = null; this.src = null; this.nodes = 0; }
  // entries: swipe.js 的 byEnds；sy 是带 ' 的拼音
  build(byEnds, ver = 0) {
    if (this.src === byEnds && this.ver === ver) return;
    this.src = byEnds; this.ver = ver; this.nodes = 1;
    const all = Object.values(byEnds).flat().sort((a, b) => b.lf - a.lf).slice(0, TOP), root = { c: {}, f: 0, show: "", ch: "", lp: 0 };
    for (const e of all) { // 高频在前，节点第一次建时的拼法就是最常用的
      const f = Math.exp(e.lf); let n = root; n.f += f; let k = -1, prev = "";
      for (let i = 0; i < e.sy.length; i++) {
        const ch = e.sy[i]; if (ch === "'") continue;
        if (ch === prev) continue; // 相邻重复字母是同一个键
        prev = ch; k = i; let m = n.c[ch];
        if (!m) { m = n.c[ch] = { c: {}, f: 0, show: e.sy.slice(0, k + 1).replaceAll("'", " "), ch, lp: 0 }; this.nodes++; }
        m.f += f; n = m;
      }
    }
    const lp = n => { n.lp = Math.log(n.f + 1); for (const k in n.c) lp(n.c[k]); }; lp(root);
    this.tree = root;
  }
  decode(path, K, unit, W = LIVE_W) { // → [{ show, t }]，t 小的好
    const U2 = unit * unit, pts = even(path), n = pts.length, dl = {}, ds = {}, tl = {}, end = pts[n - 1], T = this.tree;
    const D = c => dl[c] ||= Float64Array.from(pts, p => ((p[0] - K[c][0]) ** 2 + (p[1] - K[c][1]) ** 2) / U2 * W[0]);
    const S = (a, b) => ds[a + b] ||= (() => { const o = new Float64Array(n + 1); for (let i = 0; i < n; i++) o[i + 1] = o[i] + offLine(pts[i], K[a], K[b], U2) * W[1]; return o; })();
    const Z = c => tl[c] ||= (() => { const o = new Float64Array(n + 1); for (let i = n - 1; i >= 0; i--) o[i] = o[i + 1] + offLine(pts[i], K[c], end, U2) * W[2]; return o; })();
    let beam = []; const best = [];
    for (const ch in T.c) {
      if (!K[ch]) continue; const d = D(ch)[0] * W[4]; if (d > W[4] * W[0] * 5) continue;
      const c = new Float64Array(n).fill(1e9); c[0] = d; beam.push({ n: T.c[ch], c, m: d });
    }
    for (let depth = 0; beam.length && depth < 20; depth++) {
      const next = [];
      for (const b of beam) {
        const z = Z(b.n.ch); let m = 1e9; for (let i = 0; i < n; i++) m = Math.min(m, b.c[i] + z[i]);
        best.push({ show: b.n.show, t: m - W[3] * (b.n.lp - T.lp) });
        for (const ch in b.n.c) {
          if (!K[ch]) continue; const s = S(b.n.ch, ch), d = D(ch), c = new Float64Array(n); let mn = 1e9, low = 1e9; c[0] = 1e9;
          for (let j = 1; j < n; j++) { const v = b.c[j - 1] - s[j]; if (v < mn) mn = v; c[j] = mn + s[j + 1] + d[j]; if (c[j] < low) low = c[j]; }
          next.push({ n: b.n.c[ch], c, m: low - W[5] * (b.n.c[ch].lp - T.lp) });
        }
      }
      next.sort((x, y) => x.m - y.m); beam = next.slice(0, BEAM);
    }
    return best.sort((x, y) => x.t - y.t);
  }
  start() { this.last = ""; this.pend = ""; }
  update(path, K, unit) { // 防抖：换成不相干的开头要连着两次，或明显更好
    if (!this.tree) return "";
    const plain = s => s.replaceAll(" ", ""), list = this.decode(path, K, unit); if (!list.length) return this.last;
    let s = list[0].show; const was = plain(this.last);
    if (was && plain(s) !== was && !plain(s).startsWith(was)) {
      const go = list.find(b => plain(b.show).startsWith(was));
      if (go && go.t < list[0].t + KEEP) s = go.show;
      else if (this.pend !== plain(s).slice(0, 2)) { this.pend = plain(s).slice(0, 2); s = this.last; }
    }
    return (this.last = s);
  }
}
