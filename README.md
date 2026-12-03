# onehand-keyboard

一个给手机网页用的**单手拼音键盘**：键排成拇指够得着的扇形，键盘外的空白处是**手势区**。在手势区点一下、往上下左右划、连续转弯，都会输入你预先写好的句子。键盘和完整的设置页都做成了 Web Component，React、Vue、Svelte 和纯 HTML 都能直接接上。

*Try it on your phone: https://bvsden.github.io/onehand-keyboard/ · A one-hand pinyin keyboard for mobile web pages: keys sit in a thumb-reachable fan, and the empty space around them is a gesture area that types phrases you prepared. The keyboard and its full settings page are framework-free Web Components. [English below](#english).*

<p>
<img src="docs/typed.png" width="240" alt="打字">
<img src="docs/recorder.png" width="240" alt="定向录制">
<img src="docs/settings.png" width="240" alt="设置页">
</p>

## 在线试一试

手机打开 **https://bvsden.github.io/onehand-keyboard/** ：一个记事本，点空白处弹出键盘，右上角有完整设置页，手势区已经放了几句示例。源码在 [`playground/index.html`](playground/index.html)。

> 仓库主人开启方法：仓库 Settings → Pages → Source 选 “Deploy from a branch”，分支 `main`，目录 `/ (root)`。根目录的 `index.html` 会跳到 `playground/`。

## 能做什么

- **扇形拼音键盘**：可以选左手或右手。键宽、排高、半径、转角和位置都能调，也能「量拇指」自动摆，或者直接拖动摆放。
- **拼音输入**：自带约 8.4 万词的词库，第一次打开时下载，之后存在本机。会记住你选过的词。模糊音可以选（z/zh、前后鼻音、n/l 等），按偏到隔壁键、漏打和打反也能认。
- **滑动输入**：可以在字母上一笔划过整个拼音，边划边显示候选。
- **手势短句**：圈内和圈外两个区，每个区有 6 个格子：点击、↑、↓、←、→、连续转弯。每格可以写多条，随机出、不连着重复。连续转弯时每转一个弯出一个字。
- **定向转弯**（设置 → 高级）：先打一句话，再画一套特定的转弯走向。以后在键盘上画出同样的走向，就会一字一字地打出这句话。
- **停顿输入**：停一下没打字，就自动补上「...」之类的内容，可以设间隔和最多次数。
- **深色模式**：外观可以选自动、浅色、深色。选自动时，由宿主告诉键盘背景深不深。
- **设置只存在本机**（localStorage + IndexedDB），可以导出、导入。

## 快速开始

### 一个 script 标签

```html
<script src="https://cdn.jsdelivr.net/gh/bvsden/onehand-keyboard@main/dist/onehand-keyboard.js"></script>

<textarea id="input"></textarea>
<button onclick="document.getElementById('kb').toggle()">单手键盘</button>
<onehand-keyboard id="kb" for="#input"></onehand-keyboard>
```

词库会按脚本自己的地址去找 `../dict/dict-v1.txt`。用 CDN 或者把整个包放到同一个目录下，都不用另外配置。

### npm / ES module

```bash
npm install github:bvsden/onehand-keyboard
```

```js
import "onehand-keyboard";             // 注册 <onehand-keyboard> 和 <onehand-settings>
// import { setup } from "onehand-keyboard";
// setup({ storageKey: "myapp_onehand", dictUrl: "/static/dict-v1.txt" });
```

用 Vite、webpack 5、Rollup 等打包器时，词库会通过 `new URL(..., import.meta.url)` 当成资源一起打包。

### 设置页

```html
<onehand-settings></onehand-settings>
```

放进你自己的设置页，或者放进一个 `<dialog>` 里弹出，都可以。设置页里点「量拇指」或「拖动摆放」时，它会发出 `onehand-request` 事件（冒泡）。你可以借这个事件关掉自己的弹窗，键盘会自己打开并进入对应模式。可以参考 [`demo/index.html`](demo/index.html)。

### React / Vue

本质上就是普通的 HTML 元素：

```jsx
// React
import "onehand-keyboard";
export function Composer() {
  const kb = useRef(null);
  return <>
    <textarea id="msg" />
    <button onClick={() => kb.current.toggle()}>单手</button>
    <onehand-keyboard ref={kb} for="#msg" />
  </>;
}
```

```vue
<!-- Vue：在 vite.config 里把 onehand- 开头的标签设成 isCustomElement -->
<textarea id="msg" />
<button @click="$refs.kb.toggle()">单手</button>
<onehand-keyboard ref="kb" for="#msg" />
```

受控输入框（React 的 `value` + `onChange`）也能用。键盘写字后会派发 `input` 事件，宿主用代码清空或改写输入框，键盘也会自己发现。

## API

### `<onehand-keyboard>`

| 属性 | 说明 |
|---|---|
| `for` | 要写字的 `<textarea>` 或文本 `<input>` 的选择器（如 `#input`）。也可以用 JS 设置 `el.target = 元素`。 |
| `open` | 有这个属性时键盘显示。 |
| `dark` | 告诉键盘宿主背景是深色。外观选「自动」时会用玻璃深色样式。 |

| 方法 | 说明 |
|---|---|
| `show()` / `hide()` / `toggle()` | 开关键盘。**请在点击事件里调用**，iPhone 才会收起系统键盘（iOS 只在聚焦那一刻读 `inputmode`）。 |
| `adjust()` | 进入「拖动摆放」。 |
| `measureThumb()` | 打开「量拇指」全屏引导。 |
| `sync()` | 用代码改了输入框内容后可以手动通知（一般不需要，键盘每 300ms 自己检查一次）。 |

| 事件 | 说明 |
|---|---|
| `onehand-toggle` | 开关时触发，`e.detail.open` 是 `true` 或 `false`。 |

打开时，键盘会把输入框的 `inputmode` 设成 `none`，关掉后恢复原值。

### `<onehand-settings>`

没有属性，设置改了就立刻生效并保存。会冒泡出 `onehand-request` 事件，`detail.action` 是 `"thumb"` 或 `"adjust"`。

### JS

```js
import { setup, settings, createOneHand } from "onehand-keyboard";

setup({
  storageKey: "onehand",  // 本机存储的键名前缀（localStorage 和 IndexedDB），默认 "onehand"
  dictUrl: "...",         // 词库地址，默认用包里的
  injectStyle: true,      // false：不注入默认样式，自己引 onehand-keyboard/style.css
});

settings.cfg;               // 当前设置对象（直接改了要调 settings.save()）
settings.subscribe(fn);     // fn("change" | "dict" | ...)
settings.exportCode();      // 导出成一段 JSON 文本
settings.importCode(text);  // 导入
```

`setup()` 要在第一个键盘挂上之前调用。

## 换颜色

在你的页面里覆盖 CSS 变量。四个选择器要一起写，因为录制面板（`.ohs-sheet`）和量拇指引导（`.oh-thumb`）是挂在 body 上的：

```css
onehand-keyboard, onehand-settings, .ohs-sheet, .oh-thumb {
  --ohs-bg: #fff;           /* 设置页、录制面板、量拇指引导的底色 */
  --ohs-card: #f4f4f4;      /* 分组卡片 */
  --ohs-ink: 30, 30, 30;    /* 文字颜色，写 RGB 三个数 */
  --ohs-accent: #d9822b;    /* 开关、滑块、量拇指的线、定向录制里点亮的字 */
  --ohs-control: #fff;      /* 输入框、按钮底色 */
  --ohs-on: #fff;           /* 分段按钮选中的底色 */
  --oh-accent: #ffd27a;     /* 拖动摆放的边框、「摆好了」按钮 */
  --oh-accent-ink: #3b332d; /* 「摆好了」按钮上的字 */
  --oh-hi: #f6dfcc;         /* 键盘上选中、按下的高亮（浅色键盘） */
  --oh-hi-dark: #8a6a4e;    /* 同上（深色键盘） */
  --oh-font: "PingFang SC", sans-serif;
}
```

深浅色切换时换掉这些变量的值就行，可以参考 [`playground/index.html`](playground/index.html)。

键盘本身的键色分浅色和深色两套，在 `src/core/core.js` 顶部的 `LIGHT` 和 `DARK` 里。

## 词库

`dict/dict-v1.txt` 由 [`tools/build_dict.py`](tools/build_dict.py) 生成：词和词频来自 [jieba](https://github.com/fxsjy/jieba)，读音来自 [pypinyin](https://github.com/mozillazg/python-pinyin)，两者都是 MIT 许可，另外补了一些口语词（[`tools/extra.txt`](tools/extra.txt)）。文件约 1.6 MB，gzip 后约 0.7 MB，只在第一次打开键盘时下载，之后从 IndexedDB 读。想自己重新生成：`pip install jieba==0.42.1 pypinyin==0.55.0`，在 `tools/` 里运行 `python build_dict.py`，再把生成的 `dict.txt` 放进 `dict/`。如果换了词库，请同时换文件名（例如 `dict-v2.txt`），不然旧的缓存会一直被使用。

## 开发

```bash
npm install
npm run serve      # http://localhost:5178/demo/
npm test           # Chromium 测试；node test/browser.mjs webkit、node test/playground.mjs webkit 测 WebKit
npm run build      # 生成 dist/onehand-keyboard.js（script 标签用）
```

改了 `src/style.css` 之后要运行 `npm run style`，重新生成 `src/style.js`（`npm run build` 会自动做这一步）。

## 许可证

本项目以 **[GNU AGPL-3.0-or-later](LICENSE)** 发布。简单说：可以免费使用、修改和再发布；但如果你把改过的版本放到网上给别人用，也要以同样的许可证公开你改过的源代码。

词库数据来自 jieba 和 pypinyin（MIT），它们的许可证原文在 [`licenses/`](licenses/)，详见 [NOTICE.md](NOTICE.md)。

---

## English

**onehand-keyboard** is a one-hand Chinese pinyin keyboard for mobile web apps, shipped as two framework-free custom elements:

- `<onehand-keyboard for="#input">`: the keyboard. It types into any `<textarea>` or text `<input>` and fires `input` events, so controlled inputs (React, Vue) keep working.
- `<onehand-settings>`: the full settings page (layout, size, candidates, swipe typing, fuzzy pinyin, auto-pause text, gesture phrases, directed turns, backup).

Features: thumb-reachable fan layout (left or right hand, thumb measuring, drag to place); about 84k-word dictionary with learning, fuzzy pinyin and typo tolerance; swipe typing with live candidates; a gesture area where tap, four swipes and zig-zag turns type your own phrases; **directed turns** that type a chosen sentence when you draw a recorded turn sequence; dark/glass look. Settings stay on the device (localStorage + IndexedDB) and can be exported.

```html
<script src="dist/onehand-keyboard.js"></script>
<textarea id="input"></textarea>
<button onclick="kb.toggle()">keyboard</button>
<onehand-keyboard id="kb" for="#input"></onehand-keyboard>
```

Call `show()` or `toggle()` from a click handler so iOS hides its own keyboard. See the API tables above (attributes `for` / `open` / `dark`; methods `show` / `hide` / `toggle` / `adjust` / `measureThumb` / `sync`; event `onehand-toggle`; `setup({ storageKey, dictUrl, injectStyle })`). The UI text is Chinese.

License: AGPL-3.0-or-later. Dictionary data derived from jieba and pypinyin (both MIT); see [NOTICE.md](NOTICE.md).
