// 滑动输入：整条轨迹和词库里每个词在当前键位上的标准轨迹比形状，加词频和学过的词。纯本机。
const N = 40, TOP1 = 600, TOP2 = 120, PHRASE_LF = Math.log(2000);
const W = { loc: 0.81, shape: 0.83, ends: 1.65, dtw: 11.08, key: 0.04, freq: 0.58, boost: 1 }; // 只用模拟轨迹定的
const D = new Float64Array(N * N);
function resample(p) {
  let L = 0, j = 0; const d = [0], o = new Float32Array(2 * N);
  for (let i = 1; i < p.length; i++) { L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); d.push(L); }
  for (let i = 0; i < N; i++) {
    const t = L * i / (N - 1); while (j < p.length - 2 && d[j + 1] < t) j++;
    const s = d[j + 1] - d[j] || 1, f = p.length < 2 ? 0 : Math.max(0, Math.min(1, (t - d[j]) / s)), q = p[Math.min(j + 1, p.length - 1)];
    o[2 * i] = p[j][0] + (q[0] - p[j][0]) * f; o[2 * i + 1] = p[j][1] + (q[1] - p[j][1]) * f;
  }
  return [o, L];
}
function center(o) { let x = 0, y = 0; for (let i = 0; i < N; i++) { x += o[2 * i]; y += o[2 * i + 1]; } return [x / N, y / N]; }
function dtw(a, b) {
  const B = 12;
  for (let i = 0; i < N; i++) for (let j = Math.max(0, i - B - 1); j <= Math.min(N - 1, i + B + 1); j++) {
    if (Math.abs(i - j) > B) { D[i * N + j] = 1e9; continue; }
    const c = (a[2 * i] - b[2 * j]) ** 2 + (a[2 * i + 1] - b[2 * j + 1]) ** 2; let p = i || j ? 1e9 : 0;
    if (i && j) p = D[(i - 1) * N + j - 1];
    if (i && j <= i - 1 + B) p = Math.min(p, D[(i - 1) * N + j]);
    if (j && i - j + 1 <= B) p = Math.min(p, D[i * N + j - 1]);
    D[i * N + j] = c + p;
  }
  return D[N * N - 1] / N;
}
function keyDist(o, pts) { // 每个字母按顺序离轨迹最近多远
  let prev = new Float64Array(N);
  for (let k = 0; k < pts.length; k++) {
    const cur = new Float64Array(N), [x, y] = pts[k]; let best = k ? 1e9 : 0;
    for (let i = 0; i < N; i++) { if (k) best = Math.min(best, prev[i]); else best = i ? 1e9 : 0; cur[i] = best + (o[2 * i] - x) ** 2 + (o[2 * i + 1] - y) ** 2; }
    prev = cur;
  }
  return prev[N - 1];
}
export class Swipe {
  constructor(engine) { this.eng = engine; this.root = null; this.byEnds = {}; this.K = {}; this.sig = ""; this.ver = 0; this.ph = null; }
  prepare(keys) {
    if (this.root !== this.eng.root || !this.size) this.index();
    this.phrases();
    const sig = keys.map(k => k.id + k.x.toFixed(1) + "," + k.y.toFixed(1)).join(";");
    if (sig !== this.sig) { // 键位变了，标准轨迹重算
      this.sig = sig; this.K = Object.fromEntries(keys.map(k => [k.id, [k.x, k.y]]));
      for (const list of Object.values(this.byEnds)) for (const e of list) e.t = null;
    }
  }
  // 点打时拼出来、选过的短语（如「晚上好」），词库里没有也能划
  phrases() {
    const src = this.eng.phrases, v = this.eng.phraseVer || 0;
    if (this.ph && this.ph.src === src && this.ph.v === v) return;
    for (const k in this.byEnds) this.byEnds[k] = this.byEnds[k].filter(e => !e.words);
    const syl = this.eng.syl, split = s => { // 最少音节的切法
      const best = [[]]; for (let i = 1; i <= s.length; i++) for (let n = 1; n <= 6 && n <= i; n++) { const p = best[i - n]; if (p && syl.has(s.slice(i - n, i)) && (!best[i] || best[i].length > p.length + 1)) best[i] = [...p, s.slice(i - n, i)]; }
      return best[s.length] ? best[s.length].join("'") : s;
    };
    for (const [s, w] of Object.entries(src)) {
      const l = [...s].filter((c, i) => c !== s[i - 1]); if (l.length < 2) continue;
      (this.byEnds[l[0] + l[l.length - 1]] ||= []).push({ s, sy: split(s), l, node: null, words: [[w, PHRASE_LF]], lf: PHRASE_LF, t: null, c: null, L: 0 });
    }
    this.ph = { src, v }; this.ver++;
  }
  index() {
    this.byEnds = {}; this.root = this.eng.root; this.size = 0; this.ph = null; this.ver++;
    const walk = (node, sy) => {
      if (node.w) {
        const s = sy.replaceAll("'", ""), l = [...s].filter((c, i) => c !== s[i - 1]);
        if (l.length > 1) {
          const f = typeof node.w === "string" ? Math.log(+node.w.split(" ", 2)[1] + 1) : node.w[0][1];
          (this.byEnds[l[0] + l[l.length - 1]] ||= []).push({ s, sy, l, node, lf: f, t: null, c: null, L: 0 }); this.size++;
        }
      }
      for (const k in node.m) walk(node.m[k], sy ? sy + "'" + k : k);
    };
    walk(this.root, "");
  }
  find(path, unit) { // → [{ w, py, sc }]，按好坏排
    const K = this.K, U2 = unit * unit, [o, L] = resample(path); if (L < unit * 0.6) return [];
    const c = center(o), A = [o[0], o[1]], B = [o[2 * N - 2], o[2 * N - 1]], near = p => Object.keys(K).filter(k => Math.hypot(K[k][0] - p[0], K[k][1] - p[1]) < 1.9 * unit);
    let out = [];
    for (const s of near(A)) for (const t of near(B)) for (const e of this.byEnds[s + t] || []) {
      if (!e.t) { const [m, len] = resample(e.l.map(x => K[x])); e.t = m; e.L = len; e.c = center(m); }
      const m = e.t; if (e.L > L * 1.9 + 60 || e.L < L * 0.5 - 40) continue;
      let loc = 0; for (let i = 0; i < N; i += 2) loc += (o[2 * i] - m[2 * i]) ** 2 + (o[2 * i + 1] - m[2 * i + 1]) ** 2;
      loc /= N / 2 * U2; if (loc <= 9) out.push({ e, loc, k: loc * 0.9 - e.lf * 0.18 });
    }
    out.sort((a, b) => a.k - b.k); out = out.slice(0, TOP1);
    for (const x of out) { x.key = keyDist(o, x.e.l.map(q => K[q])) / U2; x.k = x.key + x.loc * 0.5 - x.e.lf * 0.3; }
    out.sort((a, b) => a.k - b.k); out = out.slice(0, TOP2);
    const words = new Map();
    for (const { e, loc, key } of out) {
      const m = e.t; let sh = 0; for (let i = 0; i < N; i++) sh += (o[2 * i] - c[0] - m[2 * i] + e.c[0]) ** 2 + (o[2 * i + 1] - c[1] - m[2 * i + 1] + e.c[1]) ** 2;
      const ends = (A[0] - m[0]) ** 2 + (A[1] - m[1]) ** 2 + (B[0] - m[2 * N - 2]) ** 2 + (B[1] - m[2 * N - 1]) ** 2;
      const cost = W.loc * loc + W.shape * sh / (N * U2) + W.ends * ends / U2 + W.dtw * dtw(o, m) / U2 + W.key * key;
      for (const [w, lf] of (e.words || this.eng.words(e.node)).slice(0, 12)) {
        const sc = W.freq * lf + W.boost * this.eng.boost(w) - cost, had = words.get(w);
        if (!had || sc > had.sc) words.set(w, { w, py: e.s, show: e.sy.replaceAll("'", " "), sc });
      }
    }
    return [...words.values()].sort((a, b) => b.sc - a.sc).slice(0, 40);
  }
}
