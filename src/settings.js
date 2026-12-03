// <onehand-settings>：单手键盘的完整设置页，可以放进宿主自己的设置界面，也可以单独弹出。
// <onehand-settings>: the full settings page; embed it in the host's own settings or show it on its own.
import * as store from "./core/store.js";
import { feed as feedTurn, CODE, parseRecs, joinRecs, arrowsOf, fadeMask } from "./core/turns.js";
import { units } from "./core/units.js";
import { ensureStyle } from "./inject.js";

const { cfg, RANGES, SLOTS } = store;
const get = path => path.split(".").reduce((o, k) => o[k], cfg);
const LABEL = { tap: "点击", up: "↑", down: "↓", left: "←", right: "→", zig: "连续转弯" };
const ZONES = [[1, "圈内"], [2, "圈外"]];
const LINE = "#5d8fb0", DOT = "#fff";

// 小工具：h("div", { class: "x", onclick }, ...children)
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k === "value") el.value = v;
    else if (k in el && k !== "list" && typeof v !== "string") el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
  return el;
}

export class OneHandSettings extends HTMLElement {
  #off = null; #self = false; #notice = ""; #code = ""; #rows = {}; #sheet = null;

  connectedCallback() {
    ensureStyle(); store.load();
    this.#off = store.subscribe(type => { if (type === "change" && !this.#self) this.render(); });
    this.render();
  }
  disconnectedCallback() { this.#off?.(); this.#off = null; this.#sheet?.close(); }

  // 改一项设置；自己改的不整页重画，免得拖滑块时被打断
  // Change one setting; self-made changes skip the full re-render so sliders keep dragging.
  #set(path, value, redraw = true) {
    const keys = path.split("."), last = keys.pop();
    keys.reduce((o, k) => o[k], cfg)[last] = value;
    this.#self = true; try { store.save(); } finally { this.#self = false; }
    if (redraw) this.render();
  }
  #say(text) { this.#notice = text; this.render(); }

  render() {
    // 重画时保住正在打字的框和光标 / keep focus and caret across re-renders
    const a = this.contains(document.activeElement) ? document.activeElement : null;
    const key = a?.dataset.k, sel = a && "selectionStart" in a ? [a.selectionStart, a.selectionEnd] : null;
    const prefix = store.storageKey();
    const group = (id, title, summary, open, ...body) => {
      const k = `${prefix}_settings_group_${id}`;
      let on; try { const v = localStorage.getItem(k); on = v == null ? open : v === "1"; } catch { on = open; }
      const box = h("section", { class: "ohs-group" + (on ? " open" : "") });
      const bodyEl = h("div", { class: "ohs-body", hidden: !on }, ...body);
      const head = h("button", { type: "button", class: "ohs-head", "aria-expanded": String(on), onclick: () => {
        on = !on; box.classList.toggle("open", on); bodyEl.hidden = !on; head.setAttribute("aria-expanded", String(on));
        try { localStorage.setItem(k, on ? "1" : "0"); } catch { /* 记不住就算了 */ }
      } }, h("span", { class: "t", text: title }), summary ? h("span", { class: "s", text: summary }) : null, h("span", { class: "c", "aria-hidden": "true", text: "›" }));
      box.append(head, bodyEl); return box;
    };
    const row = (label, ...ctl) => h("div", { class: "ohs-row", role: "group", "aria-label": label }, h("span", { class: "l", text: label }), h("div", { class: "c" }, ...ctl));
    const seg = (label, path, options) => row(label, h("div", { class: "ohs-seg" }, options.map(([v, t]) =>
      h("button", { type: "button", class: get(path) === v ? "on" : "", "aria-pressed": String(get(path) === v), onclick: () => this.#set(path, v), text: t }))));
    const range = (label, path) => {
      const [min, max, step] = RANGES[path], out = h("i", { text: String(Number(get(path).toFixed(2))) });
      return row(label, h("div", { class: "ohs-range" }, h("input", { type: "range", min: String(min), max: String(max), step: String(step), value: String(get(path)), "aria-label": label, "data-k": path,
        oninput: e => { const v = Number(e.target.value); out.textContent = String(Number(v.toFixed(2))); this.#set(path, v, false); } }), out));
    };
    const toggle = (label, path, disabled = false) => h("button", { type: "button", class: "ohs-switch", disabled, "aria-pressed": String(Boolean(get(path))), "aria-label": label,
      onclick: () => this.#set(path, !get(path)) }, h("span", { class: "t", text: label }), h("span", { class: "k" }));
    const btn = (text, onclick, cls = "") => h("button", { type: "button", class: "ohs-btn" + (cls ? " " + cls : ""), onclick, text });
    const count = zone => SLOTS.reduce((n, [s]) => n + cfg.presets[zone][s].split("\n").filter(Boolean).length, 0);
    const go = action => { this.dispatchEvent(new CustomEvent("onehand-request", { detail: { action }, bubbles: true })); setTimeout(() => store.request(action), 320); };

    const page = h("div", { class: "ohs" },
      this.#notice ? h("p", { class: "ohs-notice", role: "status", text: this.#notice }) : null,
      group("place", "摆放", cfg.hand === "left" ? "左手" : "右手", true,
        seg("手", "hand", [["right", "右手"], ["left", "左手"]]),
        seg("外观", "look", [["auto", "自动"], ["light", "浅色"], ["dark", "深色"]]),
        h("div", { class: "ohs-actions" }, btn("量拇指", () => go("thumb")), btn("拖动摆放", () => go("adjust")),
          btn("恢复默认", () => { if (confirm("恢复默认的大小和位置？手势文字不变。")) store.resetLayout(); }))),
      group("size", "大小", "", false, ...[["键宽", "fan.keyW"], ["排高", "fan.rowH"], ["字号", "fan.font"], ["内半径", "fan.rIn"], ["转动", "fan.mid"], ["左移", "fan.px"], ["上移", "fan.py"]].map(([l, p]) => range(l, p))),
      group("cand", "选词", "", false,
        row("位置", h("select", { class: "ohs-input", "aria-label": "选词位置", "data-k": "fan.cand", onchange: e => this.#set("fan.cand", e.target.value) },
          [["ring", "外圈，跟着转"], ["arc", "外圈，正的"], ["inner", "扇形内侧"], ["row", "最里一排"]].map(([v, t]) => h("option", { value: v, selected: cfg.fan.cand === v, text: t })))),
        seg("起点", "fan.order", [["right", "右上"], ["left", "左下"]]), range("倾斜", "fan.tilt"), range("字号", "fan.cfont")),
      group("swipe", "滑动输入", cfg.swipe ? "开" : "关", false, toggle("滑动输入", "swipe"), toggle("边划边显示", "swipeLive", !cfg.swipe)),
      group("fuzzy", "模糊音", "", false, ...[["touch", "按偏到隔壁键"], ["typo", "漏打、打反"], ["zcs", "z c s / zh ch sh"], ["ng", "前后鼻音"], ["nl", "n / l"], ["fh", "f / h"], ["rl", "r / l"]].map(([k, t]) => toggle(t, "fz." + k))),
      group("pause", "停顿", cfg.pause.on ? cfg.pause.text : "关", false, toggle("停顿输入", "pause.on"),
        row("内容", h("input", { class: "ohs-input", type: "text", maxLength: 40, value: cfg.pause.text, "aria-label": "停顿输入的内容", "data-k": "pause.text", oninput: e => this.#set("pause.text", e.target.value, false) })),
        range("间隔", "pause.sec"), range("最多", "pause.max")),
      group("turn", "转弯", "", false, range("灵敏度", "g.turn"), range("角度", "g.ang")),
      ...ZONES.map(([zone, name]) => group("zone" + zone, name, String(count(zone)), false, ...SLOTS.map(([slot]) => this.#texts(zone, name, slot)))),
      group("adv", "高级", String(parseRecs(cfg.rec[1]).length + parseRecs(cfg.rec[2]).length || ""), false, this.#recs(1, "圈内定向"), this.#recs(2, "圈外定向")),
      group("backup", "备份", "", false,
        h("div", { class: "ohs-actions" }, btn("复制全部设置", () => this.#export()),
          btn("忘掉学过的词", () => { if (confirm("忘掉学过的词？不影响设置和手势文字。")) { store.forgetWords(); this.#say("已忘掉学过的词。"); } }, "danger")),
        h("textarea", { class: "ohs-input", rows: 3, placeholder: "粘贴设置", "aria-label": "粘贴设置", "data-k": "code", value: this.#code,
          oninput: e => { this.#code = e.target.value; imp.disabled = !this.#code.trim(); } })));
    const imp = btn("导入", () => this.#import()); imp.disabled = !this.#code.trim();
    page.lastChild.querySelector(".ohs-body").append(imp);
    this.replaceChildren(page);
    if (key) { const el = this.querySelector(`[data-k="${CSS.escape(key)}"]`); if (el) { el.focus({ preventScroll: true }); if (sel && "setSelectionRange" in el) try { el.setSelectionRange(...sel); } catch { /* range 没有光标 */ } } }
  }

  // 一格多条：每条一个框，最后一个「添加」加一条；存成换行分隔
  // One slot, many texts: one box per line, stored newline-separated.
  #texts(zone, zoneName, slot) {
    const id = zone + slot, split = v => v.split("\n").filter(Boolean);
    const stored = cfg.presets[zone][slot];
    let rows = this.#rows[id];
    if (!rows || rows.filter(Boolean).join("\n") !== stored) rows = this.#rows[id] = split(stored);
    const label = LABEL[slot];
    const write = (next, redraw) => { this.#rows[id] = next; this.#set(`presets.${zone}.${slot}`, next.filter(Boolean).join("\n"), redraw); };
    const add = at => { this.#rows[id] = [...rows.slice(0, at), "", ...rows.slice(at)]; this.render(); this.querySelector(`[data-k="t${id}-${at}"]`)?.focus(); };
    const list = h("div", { class: "c" });
    const box = h("div", { class: "ohs-row list", role: "group", "aria-label": `${zoneName} ${label}` }, h("span", { class: "l" + (label.length === 1 ? " arrow" : ""), text: label }), list);
    rows.forEach((value, i) => list.append(h("div", { class: "ohs-item" },
      h("input", { class: "ohs-input", type: "text", value, "aria-label": `${zoneName} ${label} 第 ${i + 1} 条`, "data-k": `t${id}-${i}`,
        oninput: e => { const next = [...rows]; next[i] = e.target.value; rows = next; write(next, false); },
        onblur: e => { if (!box.contains(e.relatedTarget) && rows.some(v => !v)) write(rows.filter(Boolean), true); },
        onkeydown: e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); if (rows[i]) add(i + 1); } },
        onpaste: e => {
          const lines = (e.clipboardData?.getData("text") || "").split(/\r?\n/).filter(Boolean);
          if (lines.length < 2) return;
          e.preventDefault(); write([...rows.slice(0, i), (rows[i] || "") + lines[0], ...lines.slice(1), ...rows.slice(i + 1)], true);
        } }),
      h("button", { type: "button", class: "ohs-x", "aria-label": "删除这条", text: "×", onclick: () => write(rows.filter((_, n) => n !== i), true) }))));
    if (!rows.some(v => !v)) list.append(h("button", { type: "button", class: "ohs-add", "aria-label": "加一条", text: "添加", onclick: () => add(rows.length) }));
    return box;
  }

  #recs(zone, label) {
    const list = parseRecs(cfg.rec[zone]), zoneName = label.slice(0, 2);
    const keep = next => this.#set(`rec.${zone}`, joinRecs(next));
    const open = init => { this.#sheet?.close(); this.#sheet = recSheet({ host: this.closest("dialog[open]") || document.body, zoneName, init, onClose: () => { this.#sheet = null; },
      onSave: (seq, text) => keep([...parseRecs(cfg.rec[zone]).filter(r => r.seq !== seq && r.seq !== init.seq), { seq, text }]) }); };
    return h("div", { class: "ohs-row list", role: "group", "aria-label": label }, h("span", { class: "l", text: label }), h("div", { class: "c" },
      list.map((r, i) => h("div", { class: "ohs-item" },
        h("button", { type: "button", class: "ohs-rec", "aria-label": `${label} ${r.text}`, onclick: () => open(r) }, h("span", { class: "t", text: r.text }), h("span", { class: "a", text: arrowsOf(r.seq) })),
        h("button", { type: "button", class: "ohs-x", "aria-label": "删除这条", text: "×", onclick: () => keep(list.filter((_, n) => n !== i)) }))),
      h("button", { type: "button", class: "ohs-add", "aria-label": `${label} 录一套`, text: "录一套", onclick: () => open({}) })));
  }

  async #export() {
    const text = store.exportCode();
    try { await navigator.clipboard.writeText(text); this.#say("已复制全部设置。"); }
    catch { this.#code = text; this.#say("没法自动复制，请在下面的框里全选复制。"); }
  }
  #import() {
    if (!confirm("用粘贴的内容替换这台设备上的单手输入法设置、手势文字和学过的词？")) return;
    try { const r = store.importCode(this.#code); this.#code = ""; this.#rows = {}; this.#say(`已导入：手势文字 ${r.texts} 条，学过的词 ${r.words} 个。`); }
    catch (error) { this.#say("没有导入：" + (error?.message || error)); }
  }
}

// 定向：先打一句，再在大画板上画；第 2 个弯起每个弯点亮一个字，点满了才能存
// Directed turns: type a sentence, then draw; from the 2nd turn each turn lights one character.
// host：设置页在模态 <dialog> 里时要挂进同一个 dialog，不然被挡住点不到
// host: when the settings sit in a modal <dialog>, mount inside it or the page behind is inert.
function recSheet({ host, zoneName, init, onSave, onClose }) {
  const NS = "http://www.w3.org/2000/svg";
  let text = init?.text || "", editing = !text, pts = [], corners = [], track = null;
  const scrim = h("div", { class: "ohs-scrim" });
  const sheet = h("div", { class: "ohs-sheet", role: "dialog", "aria-label": `${zoneName} 录转弯` });
  const acts = h("div", { class: "ohs-sheet-acts" });
  const pad = h("div", { class: "ohs-pad", "aria-label": "在这里画转弯" });
  const svg = document.createElementNS(NS, "svg");
  svg.innerHTML = `<radialGradient id="ohs-dot"><stop offset="0" stop-color="${DOT}" stop-opacity=".7"/><stop offset="1" stop-color="${DOT}" stop-opacity="0"/></radialGradient><mask id="ohs-trm" maskUnits="userSpaceOnUse" x="-500" y="-500" width="3000" height="3000"></mask><polyline mask="url(#ohs-trm)" stroke="${LINE}"/><g class="dots"></g>`;
  const arrows = h("b");
  pad.append(svg, arrows);
  const saveBtn = h("button", { type: "button", class: "ohs-btn", text: "存下", onclick: () => { if (ok()) { onSave(seq(), text.trim()); close(); } } });
  sheet.append(h("div", { class: "ohs-sheet-head" }, h("span", { text: `${zoneName} · 定向` }), h("button", { type: "button", class: "ohs-close", "aria-label": "关闭", text: "✕", onclick: () => close() })), acts, pad);
  scrim.addEventListener("click", () => close());
  const need = () => units(text.trim()).length + 1;
  const seq = () => corners.slice(0, need()).map(c => c[2]).join("");
  const ok = () => units(text.trim()).length > 0 && corners.length >= need();
  let input = null;
  function drawActs(focus) {
    const u = units(text.trim()), lit = Math.max(0, Math.min(u.length, corners.length - 1));
    if (editing) {
      input = h("input", { class: "ohs-input", type: "text", value: text, placeholder: "先打一句，再在下面画", "aria-label": `${zoneName} 定向句子`,
        oninput: e => { text = e.target.value; saveBtn.disabled = !ok(); },
        onblur: () => { if (text.trim()) { editing = false; drawActs(); } },
        onkeydown: e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); if (text.trim()) { editing = false; drawActs(); } } } });
      acts.replaceChildren(input, saveBtn);
      if (focus) input.focus({ preventScroll: true }); // 刚弹出时不抢焦点（iPhone 会把整页推走）/ no autofocus on open (iOS shoves the page)
    } else {
      input = null;
      acts.replaceChildren(h("button", { type: "button", class: "ohs-input ohs-sent", "aria-label": `${zoneName} 定向句子 ${text}`, onclick: () => { editing = true; drawActs(true); } },
        h("span", { class: "on", text: u.slice(0, lit).join("") }), u.slice(lit).join("")), saveBtn);
    }
    saveBtn.disabled = !ok();
  }
  function drawPad() {
    const line = svg.querySelector(":scope > polyline"), s = seq();
    svg.querySelector("mask").innerHTML = pts.length > 1 ? fadeMask(pts) : "";
    line.setAttribute("points", pts.length > 1 ? pts.map(q => q.join(",")).join(" ") : "");
    svg.querySelector(".dots").innerHTML = corners.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="10" fill="url(#ohs-dot)"/><circle cx="${x}" cy="${y}" r="3" fill="${DOT}"/>`).join("");
    arrows.textContent = s ? arrowsOf(s) : ""; arrows.className = /^(rl|lr|ud|du)/.test(s) ? "warn" : "";
  }
  // iPhone 打字时会把页面往上推，键盘收起后不回来：键盘一收就推回去
  // iOS scrolls the page up while typing and leaves it there; put it back once the keyboard closes.
  const vv = window.visualViewport;
  const unpush = () => { if (window.scrollY) window.scrollTo(0, 0); };
  const settle = () => { if (!(vv && window.innerHeight - vv.height > 120)) unpush(); };
  const late = () => setTimeout(settle, 60);
  vv?.addEventListener("resize", late); vv?.addEventListener("scroll", late); window.addEventListener("focusout", late);
  const at = e => { const b = pad.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  pad.addEventListener("pointerdown", e => {
    e.preventDefault(); try { pad.setPointerCapture(e.pointerId); } catch { /* 合成事件 */ }
    if (input && document.activeElement === input) input.blur();
    unpush(); // 落笔前先推回原位再量位置 / settle before measuring, or a jump adds a fake turn
    if (text.trim() && editing) { editing = false; drawActs(); }
    const p = at(e); track = { s: [p], a: 0, segs: 0 }; pts = [p]; corners = []; drawPad(); drawActs();
  });
  pad.addEventListener("pointermove", e => {
    if (!track) return; const [x, y] = at(e), n = need(); pts.push([x, y]);
    feedTurn(track, x, y, store.cfg.g, (o, dir) => { const q = o.s[o.a]; if (corners.length < n) corners.push([q[0], q[1], CODE[dir]]); });
    drawPad(); drawActs();
  });
  const up = () => { track = null; };
  pad.addEventListener("pointerup", up); pad.addEventListener("pointercancel", up);
  function close() {
    vv?.removeEventListener("resize", late); vv?.removeEventListener("scroll", late); window.removeEventListener("focusout", late);
    scrim.remove(); sheet.remove(); setTimeout(settle, 60); onClose?.();
  }
  drawActs(); drawPad();
  host.append(scrim, sheet);
  return { close };
}
