# VS AI Studio Inspect（Chrome Extension）

该扩展用于在任意页面中执行类似 Figma Make / Agentation 的「选中元素 + 标注」流程，并生成可复制的 Prompt。该 Prompt 可以粘贴到外部 AI 中，用于指导只修改选中区域。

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

更多细节（含 iframe 支持说明）见：`docs/chrome-extension.md`。

## 开发

- 语法检查：`npm test`
