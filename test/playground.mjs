// 试玩页测试：node test/playground.mjs [chromium|webkit] [截图目录]
// Playground test: node test/playground.mjs [chromium|webkit] [screenshot dir]
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { serve } from "../tools/serve.mjs";

const engine = process.argv[2] === "webkit" ? webkit : chromium, shots = process.argv[3] || "";
const server = await serve(0), base = `http://127.0.0.1:${server.address().port}`;
const browser = await engine.launch();
const errors = [];
try {
  for (const scheme of ["light", "dark"]) {
    const context = await browser.newContext({ viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: engine === chromium, deviceScaleFactor: 2, colorScheme: scheme });
    const page = await context.newPage();
    page.on("pageerror", e => errors.push(String(e?.stack || e))); page.on("dialog", d => d.accept());
    const shot = async n => { if (shots) await page.screenshot({ path: `${shots}/play-${scheme}-${n}.png` }); };
    await page.goto(base + "/");
    await page.waitForURL(/playground/);
    await page.waitForFunction(() => customElements.get("onehand-keyboard"));
    await shot("start");
    assert.equal(await page.locator("onehand-keyboard").isVisible(), false);
    await page.locator("#note").click();
    await page.waitForFunction(() => document.querySelector("#kb .oh-svg text[data-t='空格']") && !document.querySelector("#kb .oh-svg text[data-t='加载词库…']"), null, { timeout: 20_000 });
    assert.equal(await page.locator("#theme").innerText(), scheme === "dark" ? "浅色模式" : "深色模式", "深浅色按钮跟系统");
    assert.equal(await page.locator("#note").getAttribute("inputmode"), "none");
    assert.equal(await page.evaluate(() => document.getElementById("kb").hasAttribute("dark")), scheme === "dark");
    await page.evaluate(() => { document.getElementById("kb").core.debug.cfg.pause.on = false; });
    assert.equal(await page.evaluate(() => document.getElementById("kb").core.debug.cfg.swipe), true, "试用页默认开滑动输入");
    // 一笔划过 n-i-h-a-o / one stroke through n-i-h-a-o
    const pts = await page.evaluate(() => { const kb = document.getElementById("kb"), r = kb.querySelector(".oh-panel").getBoundingClientRect();
      return [..."nihao"].map(id => { const k = kb.core.debug.keys.find(x => x.id === id); return [r.left + k.x, r.top + k.y]; }); });
    await page.mouse.move(...pts[0]); await page.mouse.down();
    for (const p of pts.slice(1)) await page.mouse.move(...p, { steps: 12 });
    await page.mouse.up(); await page.waitForTimeout(150);
    // i→h 很短，nihao 和 niao 路线几乎重合，两者分数接近，只要求排在前两个 / nihao and niao paths nearly overlap; top two is enough
    assert.ok((await page.evaluate(() => document.getElementById("kb").core.debug.comp.cands.slice(0, 2).map(c => c.w))).includes("你好"), "滑着打出你好");
    await page.locator("#note").fill(""); await page.evaluate(() => document.getElementById("kb").sync());
    const zone = await page.evaluate(() => { const r = document.querySelector("#kb .oh-panel").getBoundingClientRect(); return [r.right - 30, r.bottom - 40]; });
    await page.mouse.move(...zone); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(80);
    assert.match(await page.locator("#note").inputValue(), /^(在吗|你好呀)$/, "示例手势句子");
    await shot("typing");
    await page.reload();
    assert.match(await page.locator("#note").inputValue(), /^(在吗|你好呀)$/, "刷新后记事本还在");
    await page.locator("#openSettings").click();
    await page.locator("onehand-settings .ohs-head", { hasText: "圈内" }).click();
    assert.equal(await page.getByRole("group", { name: "圈内 ↑" }).locator("input").first().inputValue(), "好的", "示例写进了设置");
    await shot("settings");
    await page.locator("#done").click();
    // 点文字上：键盘不收；点文字下面的空白：收起 / tap on the text keeps it open; tap the blank below closes it
    await page.locator("#note").click({ position: { x: 40, y: 30 } });
    assert.equal(await page.locator("onehand-keyboard").isVisible(), true, "点文字不收键盘");
    await page.locator("#note").click({ position: { x: 200, y: 260 } });
    assert.equal(await page.locator("onehand-keyboard").isVisible(), false, "点空白收起键盘");
    // 切换深浅色并记住 / toggle the theme and remember it
    await page.locator("#theme").click();
    const flipped = scheme === "dark" ? "light" : "dark";
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), flipped);
    assert.equal(await page.evaluate(() => document.getElementById("kb").hasAttribute("dark")), flipped === "dark", "键盘跟着换深浅");
    await shot("flipped");
    await page.reload();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), flipped, "刷新后记住");
    await context.close();
  }
  assert.deepEqual(errors, []);
  console.log(`playground-${engine.name()}-ok`);
} finally { await browser.close(); server.close(); }
