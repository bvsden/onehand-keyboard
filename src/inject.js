// 第一次挂元素时注入默认样式；setup({ injectStyle: false }) 可以关掉，自己引 style.css。
// Injects the default styles when the first element connects; turn off with setup({ injectStyle: false }).
import css from "./style.js";
let enabled = true;
export const styleOff = () => { enabled = false; };
export function ensureStyle() {
  if (!enabled || typeof document === "undefined" || document.getElementById("onehand-keyboard-style")) return;
  const el = document.createElement("style"); el.id = "onehand-keyboard-style"; el.textContent = css;
  document.head.prepend(el); // 放最前，宿主的样式可以盖过它 / first, so host styles win
}
