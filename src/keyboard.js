// <onehand-keyboard for="#输入框">：把单手键盘挂到页面上的某个 textarea / input。
// <onehand-keyboard for="#input">: attaches the one-hand keyboard to a textarea or input on the page.
import { createOneHand } from "./core/core.js";
import * as store from "./core/store.js";
import { ensureStyle } from "./inject.js";

export class OneHandKeyboard extends HTMLElement {
  static get observedAttributes() { return ["for", "open", "dark"]; }
  #core = null; #ta = null; #mode = null; #saved = false; #poll = 0; #off = null; #pending = "";

  /** 键盘写字的目标 / the element the keyboard types into */
  get target() { return this.#ta; }
  set target(el) { this.#attach(el); }
  /** 底层实例（高级用法、调试）/ the underlying instance (advanced use, debugging) */
  get core() { return this.#core; }
  get open() { return this.hasAttribute("open"); }
  set open(v) { if (v) this.show(); else this.hide(); }

  connectedCallback() {
    ensureStyle();
    if (!this.#off) this.#off = store.subscribe(type => { if (type === "adjust" || type === "thumb") this.#request(type); });
    if (!this.#ta && this.getAttribute("for")) this.#attach(this.#lookup());
  }
  disconnectedCallback() { this.#detach(); this.#off?.(); this.#off = null; }
  attributeChangedCallback(name, old, value) {
    if (name === "for" && this.isConnected && value !== old) this.#attach(this.#lookup());
    if (name === "dark") this.#core?.setDark(value !== null);
    if (name === "open") this.#apply();
  }

  /** 打开键盘。在点击事件里调用，iPhone 才会收起系统键盘。
   *  Open the keyboard. Call it from a click handler so iOS hides the system keyboard. */
  show() { if (!this.open) this.setAttribute("open", ""); else this.#apply(); }
  hide() { this.removeAttribute("open"); }
  toggle() { if (this.open) this.hide(); else this.show(); return this.open; }
  /** 进入「拖动摆放」/ enter drag-to-place mode */
  adjust() { this.#request("adjust"); }
  /** 量拇指 / start the thumb-measuring overlay */
  measureThumb() { this.#request("thumb"); }
  /** 宿主用代码改了输入框内容后调用（一般不用，键盘自己会发现）。
   *  Call after the host changed the field's value in code (usually not needed; it is detected). */
  sync() { if (this.#core && this.#ta) this.#core.external(this.#ta.value); }

  #lookup() { const sel = this.getAttribute("for"); return sel ? (this.getRootNode().querySelector?.(sel.startsWith("#") || /[.[\s>]/.test(sel) ? sel : "#" + sel) || document.querySelector(sel)) : null; }
  #attach(el) {
    if (el === this.#ta) return;
    this.#detach();
    if (!el) return;
    if (!("setRangeText" in el)) throw new TypeError("onehand-keyboard: target must be a <textarea> or text <input>");
    this.#ta = el;
    this.#core = createOneHand({ root: this, ta: el });
    if (this.hasAttribute("dark")) this.#core.setDark(true);
    this.#apply(true);
  }
  #detach() {
    clearInterval(this.#poll); this.#poll = 0;
    this.#restoreMode();
    this.#core?.destroy(); this.#core = null; this.#ta = null;
  }
  #apply(force = false) {
    const core = this.#core, ta = this.#ta; if (!core || !ta) return;
    const on = this.open;
    if (on) {
      if (!this.#saved) { this.#mode = ta.getAttribute("inputmode"); this.#saved = true; ta.inputMode = "none"; }
      // iOS 只在聚焦那一刻读 inputmode：重新聚焦一次 / iOS reads inputmode only on focus, so refocus
      if (document.activeElement === ta) ta.blur();
      ta.focus({ preventScroll: true });
      core.setVisible(true);
      if (!this.#poll) this.#poll = setInterval(() => this.sync(), 300);
      if (this.#pending) { const a = this.#pending; this.#pending = ""; if (a === "adjust") core.setMove(true); else core.startThumb(); }
    } else if (!force || this.#saved) {
      core.setVisible(false); clearInterval(this.#poll); this.#poll = 0;
      this.#restoreMode();
    }
    this.dispatchEvent(new CustomEvent("onehand-toggle", { detail: { open: on } }));
  }
  #restoreMode() {
    const ta = this.#ta; if (!ta || !this.#saved) return;
    if (this.#mode == null) ta.removeAttribute("inputmode"); else ta.setAttribute("inputmode", this.#mode);
    this.#mode = null; this.#saved = false;
  }
  #request(type) {
    if (!this.#core) return;
    if (this.open && this.offsetHeight) { if (type === "adjust") this.#core.setMove(true); else this.#core.startThumb(); return; }
    this.#pending = type; this.show();
  }
}
