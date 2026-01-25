# VS AI Studio Inspect（Chrome Extension）

该扩展用于在任意页面中执行类似 Figma Make / Agentation 的「选中元素 → 输入修改 → 一键复制 Prompt」流程。Prompt 可粘贴到外部 AI 中，用于指导只修改选中范围。

## 安装方式（开发者模式）

1. 打开 `chrome://extensions/`
2. 打开右上角「开发者模式」
3. 点击「加载已解压的扩展程序」
4. 选择本仓库根目录（包含 `manifest.json`）

## 使用方式

1. 在浏览器中打开目标页面
2. 点击扩展图标打开 Popup → 打开「启用」
3. 页面右下角浮层：
   - 点击「开始选取」后，在页面中点击元素完成选中（不会自动退出）
   - 输入修改指令，选择作用范围
   - 点击「复制」：生成 Prompt 并写入剪贴板

更多细节（含 iframe 支持说明）见：`docs/chrome-extension.md`。

## 开发

- 语法检查：`npm test`
