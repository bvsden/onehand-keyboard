// 浏览器冒烟测试：node test/browser.mjs [chromium|webkit] [截图目录]
// Browser smoke test: node test/browser.mjs [chromium|webkit] [screenshot dir]
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { serve } from "../tools/serve.mjs";

const engine = process.argv[2] === "webkit" ? webkit : chromium;
const shots = process.argv[3] || "";
const server = await serve(0);
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await engine.launch();
const context = await browser.newContext({ viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: engine === chromium, deviceScaleFactor: 2 });
const page = await context.newPage();
const errors = [];
page.on("pageerror", e => errors.push(String(e?.stack || e)));
const step = name => console.log("  ·", name);
const val = () => page.locator("#input").inputValue();
const dbg = fn => page.evaluate(fn);
const shot = async name => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };
const at = id => page.evaluate(id => {
  const kb = document.getElementById("kb"), k = kb.core.debug.keys.find(x => x.id === id); if (!k) return null;
  const r = kb.querySelector(".oh-panel").getBoundingClientRect(); return [r.left + k.x, r.top + k.y];
}, id);
const tap = async p => { assert.ok(p, "target exists"); await page.mouse.move(...p); await page.mouse.down(); await page.mouse.up(); };
const key = async id => tap(await at(id));
const type = async s => { for (const c of s) await key(c); };

try {
  await page.goto(base + "/demo/");
  await page.waitForFunction(() => customElements.get("onehand-keyboard"));
  assert.equal(await page.locator("onehand-keyboard").isVisible(), false, "默认关着");
  assert.ok(await dbg(() => document.getElementById("onehand-keyboard-style")), "注入了样式");
  step("加载");

  await page.locator("#toggle").click();
  await page.waitForFunction(() => document.querySelector("#kb .oh-svg text[data-t='空格']") && !document.querySelector("#kb .oh-svg text[data-t='加载词库…']"), null, { timeout: 20_000 });
  assert.equal(await page.locator("#input").getAttribute("inputmode"), "none", "系统键盘不弹");
  assert.equal(await dbg(() => document.activeElement?.id), "input");
  assert.equal(await page.locator("#toggle").getAttribute("aria-pressed"), "true", "onehand-toggle 事件");
  await dbg(() => { document.getElementById("kb").core.debug.cfg.pause.on = false; });
  step("打开键盘、词库就绪");

  await type("nihao");
  assert.equal(await val(), "nihao");
  const first = await dbg(() => document.getElementById("kb").core.debug.comp.cands[0]?.w);
  assert.equal(first, "你好", "候选第一个是你好");
  await key("space");
  assert.equal(await val(), "你好", "空格上屏");
  await shot("typed");
  step("拼音打字");

  await page.locator("#send").click();
  assert.equal(await val(), "");
  await page.waitForTimeout(400);
  await type("wo"); await key("space");
  assert.equal(await val(), "我", "宿主清空输入框后从头组词");
  await page.locator("#input").fill("");
  step("宿主清空输入框");

  // 设置页：加一条「点击」文字，再到手势区点一下 / settings: add a tap text, then tap the gesture area
  await page.locator("#openSettings").click();
  const set = page.locator("onehand-settings");
  await set.locator(".ohs-head", { hasText: "圈内" }).click();
  const tapRow = set.getByRole("group", { name: "圈内 点击" });
  await tapRow.getByRole("button", { name: "加一条" }).click();
  await tapRow.locator("input").first().fill("在吗");
  assert.equal(await tapRow.locator("input").first().evaluate(el => el === document.activeElement), true, "打字时焦点不丢");
  assert.ok(await set.locator("input:not([type=range]):not([type=checkbox])").evaluateAll(els => els.every(el => parseFloat(getComputedStyle(el).fontSize) >= 16)), "输入框不小于 16px，iPhone 聚焦时不放大");
  assert.equal(await dbg(() => JSON.parse(localStorage.getItem("onehand_v1")).presets[1].tap), "在吗", "存进本机");
  const range = set.getByRole("group", { name: "键宽" }).locator("input[type=range]");
  await set.locator(".ohs-head", { hasText: "大小" }).click();
  await range.fill("34");
  assert.equal(await dbg(() => document.getElementById("kb").core.debug.cfg.fan.keyW), 34, "滑块改到键盘");
  await shot("settings");
  await page.locator("dialog .head button").click();
  step("设置页改文字和大小");

  const zone = await dbg(() => { const kb = document.getElementById("kb"), r = kb.querySelector(".oh-panel").getBoundingClientRect(), d = kb.core.debug; return [r.right - 30, r.bottom - 40]; });
  await tap(zone); await page.waitForTimeout(80);
  assert.equal(await val(), "在吗", "手势区点一下输入设置好的句子");
  await page.locator("#input").fill("");
  step("手势区点击");

  // 定向录制面板 / directed-turn recorder
  await page.locator("#openSettings").click();
  await set.locator(".ohs-head", { hasText: "高级" }).click();
  await set.getByRole("button", { name: "圈内定向 录一套" }).click();
  await page.waitForTimeout(350);
  const sheet = page.getByRole("dialog", { name: "圈内 录转弯" });
  await sheet.getByLabel("圈内 定向句子").fill("晚安啦");
  const b = await sheet.getByLabel("在这里画转弯").boundingBox();
  let x = b.x + 30, y = b.y + 40; await page.mouse.move(x, y); await page.mouse.down();
  for (const [dx, dy] of [[70, 0], [0, 70], [70, 0], [0, 70], [70, 0]]) { x += dx; y += dy; await page.mouse.move(x, y, { steps: 14 }); }
  await page.mouse.up();
  assert.equal(await sheet.locator(".ohs-sent .on").innerText(), "晚安啦", "每个弯点亮一个字");
  assert.equal(await sheet.locator("circle[r='3']").count(), 4, "转点");
  assert.ok((await sheet.locator(".ohs-pad svg > polyline").getAttribute("points")).split(" ").length > 50, "笔迹整条画出来");
  await shot("recorder");
  await sheet.getByRole("button", { name: "存下" }).click();
  assert.equal(await page.getByRole("dialog", { name: "圈内 录转弯" }).count(), 0, "存下就关");
  assert.equal(await dbg(() => JSON.parse(localStorage.getItem("onehand_v1")).rec[1]), "rdrd\t晚安啦");
  step("定向录制");

  const code = await dbg(async () => (await import("/src/index.js")).settings.exportCode());
  assert.equal(JSON.parse(code).onehandKeyboard, 1, "导出");
  await page.locator("dialog .head button").click();
  await page.locator("#toggle").click();
  assert.equal(await page.locator("onehand-keyboard").isVisible(), false);
  assert.equal(await page.locator("#input").getAttribute("inputmode"), null, "关掉后恢复系统键盘");
  step("导出、关闭");

  // script 标签单文件版本 / the single-file <script> build
  await page.goto(base + "/demo/script-tag.html");
  await page.getByRole("button", { name: "单手键盘" }).click();
  await page.waitForFunction(() => document.querySelector("#kb .oh-svg text[data-t='空格']") && !document.querySelector("#kb .oh-svg text[data-t='加载词库…']"), null, { timeout: 20_000 });
  await dbg(() => { document.getElementById("kb").core.debug.cfg.pause.on = false; });
  await type("nihao"); await key("space");
  assert.equal(await val(), "你好", "dist 单文件也能打字（词库按脚本地址找到）");
  step("script 标签版本");

  assert.deepEqual(errors, []);
  console.log(`onehand-keyboard-${engine.name()}-ok`);
} finally {
  await browser.close(); server.close();
}
