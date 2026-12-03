// onehand-keyboard 入口：注册 <onehand-keyboard> 和 <onehand-settings>。
// Entry point: registers <onehand-keyboard> and <onehand-settings>.
// SPDX-License-Identifier: AGPL-3.0-or-later
import * as store from "./core/store.js";
import { OneHandKeyboard } from "./keyboard.js";
import { OneHandSettings } from "./settings.js";
import { styleOff } from "./inject.js";

// 词库默认放在包里的 dict/ 下（入口在 src/ 或 dist/，都往上一层找）
// The dictionary ships in the package's dict/ folder (the entry is in src/ or dist/, one level down).
store.configure({ dictUrl: new URL("../dict/dict-v1.txt", import.meta.url).href });

/**
 * 可选：在第一个键盘挂上之前调用。 / Optional: call before the first keyboard is attached.
 * @param {object} [options]
 * @param {string} [options.storageKey]  本机存储的键名前缀，默认 "onehand" / prefix for localStorage & IndexedDB keys
 * @param {string} [options.dictUrl]     词库地址（放 CDN 或自己服务器时用）/ where to fetch the dictionary
 * @param {boolean} [options.injectStyle] false：不注入默认样式，自己引 style.css / false: ship style.css yourself
 */
export function setup(options = {}) {
  store.configure(options);
  if (options.injectStyle === false) styleOff();
}

if (typeof customElements !== "undefined") {
  if (!customElements.get("onehand-keyboard")) customElements.define("onehand-keyboard", OneHandKeyboard);
  if (!customElements.get("onehand-settings")) customElements.define("onehand-settings", OneHandSettings);
}

export { OneHandKeyboard, OneHandSettings };
export { createOneHand } from "./core/core.js";
/** 设置对象和常用操作 / the settings object and helpers */
export const settings = {
  get cfg() { return store.load(); },
  save: store.save,
  subscribe: store.subscribe,
  exportCode: store.exportCode,
  importCode: store.importCode,
  resetLayout: store.resetLayout,
  forgetWords: store.forgetWords,
  defaults: store.DEFAULTS,
};
