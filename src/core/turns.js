// 不松手的转折：轨迹按 1pt 重采样，在三种尺度上比较转折点前后两段的方向。
// 键盘和设置里的「录转弯」共用这一份，g 是 cfg.g（turn 灵敏度、ang 角度）。
export const CODE = { up: "u", down: "d", left: "l", right: "r" };
export const DIR = { u: "up", d: "down", l: "left", r: "right" };
export const ARROWS = { u: "↑", d: "↓", l: "←", r: "→" };
export const arrowsOf = seq => [...seq].map(c => ARROWS[c] || "").join("");

export function feed(o, x, y, g, onCorner) {
  const s = o.s; const L = s[s.length - 1]; const d = Math.hypot(x - L[0], y - L[1]);
  if (d < 1) return;
  const n = Math.floor(d), x0 = L[0], y0 = L[1];
  for (let i = 1; i <= n; i++) { const f = i / d; s.push([x0 + (x - x0) * f, y0 + (y - y0) * f]); turn(o, g, onCorner); }
}
export const long = (o, g) => o.s.length - 1 - o.a >= Math.max(4, g.turn * 0.8); // 最后一段够不够一次转折的长度
export function heading(o, n = o.s.length - 1) { // 这一段从起点到 n 朝哪边，四个方向各 90°
  const dx = o.s[n][0] - o.s[o.a][0], dy = o.s[n][1] - o.s[o.a][1];
  return Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? "left" : "right") : dy < 0 ? "up" : "down";
}
function turn(o, g, onCorner) {
  const s = o.s, n = s.length - 1, K = g.turn, A = g.ang;
  for (const [m, th] of [[1, A], [2, A + 15], [3.5, A + 40]]) {
    const k = Math.round(K * m), q = n - k, p = q - k;
    if (p < o.a) break;
    const ux = s[q][0] - s[p][0], uy = s[q][1] - s[p][1], vx = s[n][0] - s[q][0], vy = s[n][1] - s[q][1];
    const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy), pk = o.pk && o.pk.m === m ? o.pk : null;
    let a = 0;
    if (lu >= 0.6 * k && lv >= 0.6 * k) a = Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / lu / lv))) * 180 / Math.PI;
    if (a >= th && (!pk || a > pk.g) && (!o.pk || o.pk.m >= m)) o.pk = { m, q, g: a, k };
    const c = o.pk && o.pk.m === m ? o.pk : null;
    if (c && (c.g >= 150 || a < c.g - 15 || n - (c.q + c.k) >= c.k * 0.7)) {
      const dir = heading(o, c.q);
      o.a = c.q; o.pk = null; o.type = "line"; o.segs++; (o.corners ||= []).push([s[c.q][0], s[c.q][1]]);
      onCorner(o, dir); return;
    }
  }
}
// 一整条轨迹走过的方向，如 "rdr"；最后一段太短不算
export function seqOf(points, g) {
  if (!points.length) return "";
  const o = { s: [points[0]], a: 0, segs: 0 }, out = [];
  for (const [x, y] of points.slice(1)) feed(o, x, y, g, (_, dir) => out.push(CODE[dir]));
  if (long(o, g)) out.push(CODE[heading(o)]);
  return out.join("");
}
// 录好的走向：每区一段文字，一行「走向<Tab>句子」
export function parseRecs(raw) {
  const out = [];
  for (const line of String(raw || "").split("\n")) {
    const t = line.indexOf("\t"); if (t < 2) continue;
    const seq = line.slice(0, t), text = line.slice(t + 1);
    if (/^[udlr]{2,40}$/.test(seq) && text) out.push({ seq, text });
  }
  return out;
}
export const joinRecs = list => list.filter(r => r.seq && r.text).map(r => `${r.seq}\t${r.text.replace(/[\t\n]/g, " ")}`).join("\n");
// 笔迹渐隐：起点淡、手指处实，单方向一划也看得出朝哪边。返回 <mask> 里的内容：
// 整条线分成约 6pt 一段，越新越白（越不透明），后画的盖住先画的，接头和交叉处不会叠深
export function fadeMask(pts, min = 0.12, w = 11) {
  if (pts.length < 2) return "";
  const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const tot = L[L.length - 1] || 1, f = q => q[0].toFixed(1) + "," + q[1].toFixed(1);
  let out = "", i0 = 0;
  for (let i = 1; i < pts.length; i++) {
    if (L[i] - L[i0] < 6 && i < pts.length - 1) continue;
    const v = Math.round(255 * (min + (1 - min) * L[i] / tot));
    out += `<polyline points="${pts.slice(i0, i + 1).map(f).join(" ")}" stroke="rgb(${v},${v},${v})"/>`; i0 = i;
  }
  return `<g fill="none" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${out}</g>`;
}
