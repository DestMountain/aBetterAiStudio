# Chrome Extension（Inspect）

该扩展用于在任意页面中执行类似 Figma Make / Agentation 的「选中元素 → 输入修改 → 一键复制 Prompt」流程。Prompt 可粘贴到外部 AI 中，用于指导只修改选中范围。

## 功能概览

- **Popup（设置）**：启用/停用、Prompt 模板（精简/完整）、字段开关、默认作用范围、注入状态提示。
- **页面右下角浮层（操作）**：开始/停止选取、清除高亮（支持 `ESC`）、输入修改指令、选择作用范围、一键复制 Prompt。

## 安装方式（开发者模式）

1. 打开 `chrome://extensions/`
2. 打开右上角「开发者模式」
3. 点击「加载已解压的扩展程序」
4. 选择本仓库根目录（包含 `manifest.json`）

## 使用方式

1. 在浏览器中打开目标页面
2. 点击扩展图标打开 Popup → 打开「启用」
3. 页面右下角出现浮层：
   - 点击「开始选取」后，在页面中点击元素完成选中（不会自动退出选取模式）
   - 输入「修改指令」，选择「作用范围」
   - 点击「复制」：直接写入剪贴板并提示“已复制”
4. 如需查看/微调 Prompt：展开浮层 → 「查看/编辑 Prompt（调试）」。

## 说明

- 如果页面包含 `data-source-file` / `data-file` / `data-component` / `data-node-id` 等属性，会优先作为「来源线索」输出。
- 对于纯静态页面，无法自动解析真实文件路径，会输出 `unknown`。如需文件路径，可在页面中补充上述属性。
- 默认 Prompt 不包含站点 URL；精简模板强制包含 `selector / 文本(含 aria-label 等) / outerHTML(截断)`。

## iframe 支持（例如 Google AI Studio 预览区）

### 问题现象

在 Google AI Studio 等产品中，“预览/代码渲染区”常位于跨域 `iframe` 内。若只在顶层页面注入脚本，点击预览时往往只能拿到 `iframe` 元素本身，导致无法选中 iframe 内的真实 DOM。

### 解决思路

1. **让脚本注入到所有 frame**：在 `manifest.json` 的 `content_scripts` 开启 `all_frames`，并配合 `match_about_blank` / `match_origin_as_fallback` 覆盖 `about:blank`、`blob:` 等常见预览 frame 场景。
2. **每个 frame 负责“真实选取”**：鼠标事件监听运行在当前 frame 内（包括预览 iframe），就能拿到真实元素。
3. **顶层浮层聚合结果**：子 frame 通过 `postMessage` 把选中信息回传给顶层浮层；顶层负责展示摘要与生成 Prompt，并把“选取模式”(ON/OFF) 同步给各个 frame。

### 验证方式（手动）

1. `chrome://extensions/` → Reload 扩展 → 刷新目标页面
2. 点击扩展图标打开 Popup → 启用扩展
3. 点击「开始选取」，在 iframe 预览区直接点击：应选中真实元素并出现紫色边框高亮

## TODO

- 更强的“来源线索”采集：优先接入 React dev/源码映射信息，尽量拿到 `file + line`（目前主要依赖页面 `data-*` 线索）。
- 支持站点级开关（仅在需要的站点显示浮层，避免全局打扰）。
