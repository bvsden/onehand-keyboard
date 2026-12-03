// 本地拼音引擎：音节 trie + 一元词频 + 三层模糊（按偏、模糊音、漏打/打反）。全部在浏览器里跑，不联网。
const FUZZY = { zcs: 2, nl: 2.5, ng: 2, fh: 2.5, rl: 2.5 };
function variants(s) { // 同一个音节允许的其它拼法：[拼法, 组合所需的开关]
  const out = new Map([[s, []]]);
  const add = (f, flag) => { for (const [t, fl] of [...out]) { const r = f(t); if (r && r !== t && !out.has(r)) out.set(r, [...fl, flag]); } };
  add(t => /^[zcs]h/.test(t) ? t[0] + t.slice(2) : /^[zcs]/.test(t) ? t[0] + "h" + t.slice(1) : null, "zcs");
  add(t => /^n/.test(t) ? "l" + t.slice(1) : /^l/.test(t) ? "n" + t.slice(1) : null, "nl");
  add(t => /[aei]ng$/.test(t) ? t.slice(0, -1) : /[aei]n$/.test(t) ? t + "g" : null, "ng");
  add(t => /^f/.test(t) ? "h" + t.slice(1) : /^h/.test(t) ? "f" + t.slice(1) : null, "fh");
  add(t => /^r/.test(t) ? "l" + t.slice(1) : /^l/.test(t) ? "r" + t.slice(1) : null, "rl");
  return [...out];
}
export class Pinyin {
  constructor() {
    this.root = this.node(); this.user = {}; this.phrases = {}; this.total = 6e7;
    this.fuzzy = { zcs: true, nl: false, ng: true, fh: false, rl: false }; this.touch = true; this.typo = true;
    this.syl = new Map();
  }
  node() { return { k: Object.create(null), m: Object.create(null), w: null }; }
  load(text) {
    let start = 0;
    while (start < text.length) {
      let end = text.indexOf("\n", start); if (end < 0) end = text.length;
      const line = text.slice(start, end), tab = line.indexOf("\t"); start = end + 1;
      if (tab < 1) continue;
      let n = this.root;
      for (const s of line.slice(0, tab).split("'")) {
        let c = n.m[s];
        if (!c) {
          c = n.m[s] = this.node();
          let v = this.syl.get(s); if (!v) this.syl.set(s, v = variants(s));
          for (const [t, fl] of v) (n.k[t[0]] ||= []).push([t, c, fl]);
        }
        n = c;
      }
      n.w = line.slice(tab + 1);
    }
  }
  words(n) {
    if (typeof n.w === "string") {
      const p = n.w.split(" "), out = [];
      for (let i = 0; i + 1 < p.length; i += 2) out.push([p[i], Math.log(+p[i + 1] + 1)]);
      n.w = out;
    }
    return n.w;
  }
  boost(w) { const c = this.user[w]; return c ? 1.1 * Math.log2(1 + c) : 0; }
  learn(w, letters) {
    this.user[w] = Math.min(60, (this.user[w] || 0) + 1);
    if (letters) { this.phrases[letters] = w; this.phraseVer = (this.phraseVer || 0) + 1; }
  }
  known(w, letters) { // 词库里这串拼音下有没有这个词
    const go = (node, i) => {
      if (i === letters.length) return typeof node.w === "string" ? node.w.split(" ").includes(w) : !!node.w && node.w.some(x => x[0] === w);
      for (let n = 1; n <= 6 && i + n <= letters.length; n++) { const c = node.m[letters.slice(i, i + n)]; if (c && go(c, i + n)) return true; }
      return false;
    };
    return go(this.root, 0);
  }
  flagCost(fl) { let c = 0; for (const f of fl) { if (!this.fuzzy[f]) return -1; c += FUZZY[f]; } return c; }
  parse(q) { // 原样能不能切成完整音节
    const ok = Array(q.length + 1).fill(false); ok[0] = true;
    for (let i = 0; i < q.length; i++) {
      if (!ok[i]) continue;
      if (q[i] === "'") { ok[i + 1] = true; continue; }
      for (let n = 1; n <= 6 && i + n <= q.length; n++) if (this.syl.has(q.slice(i, i + n))) ok[i + n] = true;
    }
    return ok[q.length];
  }
  // 从 pos 起，走一步音节。回调 (子节点, 新位置, 代价)
  step(q, alts, node, pos, lim, abbr, extra, cb) {
    const len = q.length, firsts = [[q[pos], 0]];
    if (this.touch && alts && alts[pos]) for (const l in alts[pos]) if (alts[pos][l] <= lim) firsts.push([l, alts[pos][l]]);
    if (this.typo && pos + 1 < len && q[pos + 1] !== q[pos] && 5 <= lim) firsts.push([q[pos + 1], -1]);
    for (const [ch, c0] of firsts) {
      const list = node.k[ch]; if (!list) continue;
      for (const [s, child, fl] of list) {
        const base = fl.length ? this.flagCost(fl) : 0;
        if (base < 0 || base > lim) continue;
        if (c0 === -1) { // 头两个字母打反
          if (s.length >= 2 && s[1] === q[pos] && q.startsWith(s.slice(2), pos + 2)) cb(child, pos + s.length, base + 5);
          continue;
        }
        let cost = base + c0, i = 1, swapped = false;
        for (; i < s.length && pos + i < len; i++) {
          const x = q[pos + i];
          if (x === s[i]) continue;
          const a = this.touch && alts && alts[pos + i] ? alts[pos + i][s[i]] : undefined;
          if (a !== undefined) { cost += a; if (cost > lim) break; continue; }
          if (this.typo && !swapped && i + 1 < s.length && x === s[i + 1] && q[pos + i + 1] === s[i]) { cost += 5; swapped = true; i++; if (cost > lim) break; continue; }
          break;
        }
        if (cost > lim) continue;
        if (i >= s.length) { cb(child, pos + s.length, cost); continue; }
        if (pos + i >= len) { cb(child, len, cost + 2.5 + extra); continue; }
        if (abbr && !fl.length && !c0) {
          const ini = /^[zcs]h/.test(s) ? 2 : 1;
          if (s.length > ini && pos + ini < len && q.startsWith(s.slice(0, ini), pos)) cb(child, pos + ini, 4 + extra);
          else if (ini === 2 && pos + 1 < len) cb(child, pos + 1, 4.5 + extra);
        }
        if (this.typo && s.length > 2 && !fl.length && !c0 && i >= 1) { // 漏打中间一个字母
          const r = s.slice(i + 1); if (r && q.startsWith(r, pos + i)) cb(child, pos + s.length - 1, cost + 5.5);
        }
      }
    }
  }
  query(q, alts = null, limit = 60) {
    const len = q.length, found = new Map();
    if (!len) return [];
    const lt = Math.log(this.total), extra = this.parse(q) ? 6 : 0, LIM = 9;
    const put = (w, n, score, pen = 0) => { const o = found.get(w); if (!o || o.score < score) found.set(w, { w, n, score, pen }); };
    let budget = 60000;
    const dfs = (node, pos, depth, pen) => {
      if (node.w && depth) for (const [w, f] of this.words(node)) {
        const s = f + this.boost(w) - pen;
        put(w, pos, pos >= len ? 1000 + s - lt : pos * 20 + s - (pen > 3 ? 30 : 0), pen);
      }
      if (pos >= len || depth >= 5 || budget-- < 0) return;
      if (q[pos] === "'") { if (depth) dfs({ k: node.k, w: null }, pos + 1, depth, pen); return; }
      this.step(q, alts, node, pos, Math.min(LIM, 16 - pen), true, extra, (c, p, cost) => { if (pen + cost <= 18) dfs(c, p, depth + 1, pen + cost); });
    };
    dfs(this.root, 0, 0, 0);
    const sent = this.sentence(q, alts, lt, extra);
    if (sent) put(sent.t, len, 1000 + sent.s);
    const ph = this.phrases[q.replaceAll("'", "")];
    if (ph) put(ph, len, 1015);
    const all = [...found.values()]; let top = 0;
    for (const c of all) if (c.n === len && c.score > top) top = c.score;
    for (const c of all) if (c.n === len && c.pen > 0 && c.score < top - 6) c.score -= 1000; // 比首选差太多的模糊结果排到最后
    return all.sort((a, b) => b.score - a.score).slice(0, limit);
  }
  sentence(q, alts, lt, extra) {
    const len = q.length, best = Array(len + 1).fill(null), used = this.hasUser;
    best[0] = { s: 0, t: "", n: 0 };
    let budget = 30000;
    for (let i = 0; i < len; i++) {
      if (!best[i]) continue;
      if (q[i] === "'") { if (!best[i + 1] || best[i + 1].s < best[i].s) best[i + 1] = best[i]; continue; }
      const walk = (node, pos, depth, pen) => {
        if (node.w && depth) {
          let top = null;
          for (const [w, f] of this.words(node)) { const v = f + this.boost(w); if (!top || v > top[1]) top = [w, v]; if (!used) break; }
          const s = best[i].s + top[1] - lt - pen;
          if (!best[pos] || best[pos].s < s) best[pos] = { s, t: best[i].t + top[0], n: best[i].n + 1 };
        }
        if (pos >= len || depth >= 4 || budget-- < 0) return;
        if (q[pos] === "'") return;
        this.step(q, alts, node, pos, Math.min(6, 9 - pen), false, extra, (c, p, cost) => { if (pen + cost <= 10) walk(c, p, depth + 1, pen + cost); });
      };
      walk(this.root, i, 0, 0);
    }
    return best[len] && best[len].n > 1 ? best[len] : null;
  }
  get hasUser() { for (const _ in this.user) return true; return false; }
}
