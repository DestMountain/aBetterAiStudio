# Chrome Extension（Inspect/Annotate）

该扩展用于在任意页面中执行类似 Figma Make / Agentation 的「选中元素 + 标注」流程，并生成可复制的 Prompt。该 Prompt 可以粘贴到外部 AI 中，用于指导只修改选中区域。

## 功能概览

- **选中元素**：鼠标悬停高亮，单击选中元素并显示摘要信息。
- **标注矩形**：拖拽框选区域，自动取框中心的元素作为目标，记录矩形坐标。
- **Prompt 生成**：输出包含页面 URL、CSS Selector、文本预览、矩形坐标、来源线索的 Prompt。

## 安装方式（开发者模式）

1. 打开 `chrome://extensions/`
2. 打开右上角「开发者模式」
3. 点击「加载已解压的扩展程序」
4. 选择本仓库根目录（包含 `manifest.json`）

## 使用方式

1. 在浏览器中打开目标页面
2. 点击扩展图标，打开右下角的工具栏
3. 点击「选中元素」或「标注矩形」
4. 填写修改指令
5. 点击「生成 Prompt」并复制，粘贴给外部 AI

## 说明

- 如果页面包含 `data-source-file` / `data-file` / `data-component` / `data-node-id` 等属性，会优先作为「来源线索」输出。
- 对于纯静态页面，无法自动解析真实文件路径，会输出 `unknown`。如需文件路径，可在页面中补充上述属性。

## iframe 支持（例如 Google AI Studio 预览区）

### 问题现象

在 Google AI Studio 等产品中，“预览/代码渲染区”常位于跨域 `iframe` 内。旧实现只在顶层页面注入脚本，因此点击预览时 `event.target` 只能拿到 `iframe` 元素本身，导致无法选中 iframe 内的真实 DOM。

### 解决思路

1. **让脚本注入到所有 frame**：在 `manifest.json` 的 `content_scripts` 开启 `all_frames`，并配合 `match_about_blank` / `match_origin_as_fallback` 覆盖 `about:blank`、`blob:` 等常见预览 frame 场景。
2. **每个 frame 负责“真实选取”**：选中/标注的鼠标事件监听运行在当前 frame 内（包括预览 iframe），就能拿到真实元素。
3. **顶层 UI 聚合结果**：子 frame 通过 `postMessage` 把选中信息（frame URL、selector、文本预览、矩形等）回传给顶层 UI；顶层负责展示和生成 Prompt，并广播“当前模式”(select/annotate) 到各个 frame。

### 验证方式（手动）

1. `chrome://extensions/` → Reload 扩展 → 刷新目标页面
2. 点击扩展按钮打开面板 → 开启「选中元素」或「标注矩形」
3. 在 iframe 预览区直接点击/拖拽：应显示真实元素信息，并在 meta 中看到 `frame:` URL

## TODO

- 支持“箭头标注”（目前只有矩形）。
- 更强的“来源线索”采集：优先接入 React dev/源码映射信息，尽量拿到 `file + line`（目前主要依赖页面 `data-*` 线索）。
- 针对 AI Studio：可选支持“自动注入到提示词输入框”，减少复制粘贴步骤（需要稳定定位输入框、处理跨域限制）。
