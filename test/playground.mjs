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
    assert.equal(await page.locator("#hide").isVisible(), true, "出现收起");
    assert.equal(await page.locator("#note").getAttribute("inputmode"), "none");
    assert.equal(await page.evaluate(() => document.getElementById("kb").hasAttribute("dark")), scheme === "dark");
    await page.evaluate(() => { document.getElementById("kb").core.debug.cfg.pause.on = false; });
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
    await page.locator("#clear").click();
    assert.equal(await page.locator("#note").inputValue(), "", "清空");
    await context.close();
  }
  assert.deepEqual(errors, []);
  console.log(`playground-${engine.name()}-ok`);
} finally { await browser.close(); server.close(); }
