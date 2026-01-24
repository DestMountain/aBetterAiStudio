# VS AI Studio（本地 Web 原型）

本仓库实现 `VS AI Studio 产品文档.pdf` 中的 Web 原型（优先完成 M0：R1/R3/R5，再逐步补齐 R4/R2/R6）。

## 运行

- `npm run dev`
- 打开：`http://127.0.0.1:3030`

可通过环境变量修改端口：

- `PORT=3030 npm run dev`

## 对应 PRD 的实现进度

- R1：左侧指令 + 右侧 `iframe` 预览 + 底部 build 日志（每次操作触发 build）。
- R3：Inspect 模式（点选元素 → 显示路径/属性/文件行号 → 定点修改，支持 Undo）。
- R5：历史记录 + Checkpoint（build 成功自动生成）+ 回退 + 本地分享预览 URL（`/share/<checkpointId>/`）。
- R4：provider 切换（按 `chat/edit/apply/autocomplete` 角色保存），以及 Project/Intent/Chat 的上下文结构（用于后续接真模型）。
- R2：导入图片（启发式检测区域框生成可编辑结构）+ 标注矩形 → 映射节点 → 生成局部 patch。

## 快速上手

- 生成原型示例：
  - “做一个落地页，带 CTA”
  - “做一个登录页”
  - “标题改成 XXX”
  - “把按钮改成绿色”
  - “添加一个按钮 立即购买”
- Inspect：
  - 点 `Inspect: ON`，在预览里点元素 → 左侧出现节点信息与来源行号 → 填写 Text/Color/Background → “应用修改”
- 标注：
  - 点 `Annotate: ON`，在预览上拖拽矩形 → 输入指令 → 自动命中一个节点并修改
- 部署（本地分享 URL）：
  - 点 `预览 URL` 生成/复制当前 checkpoint 的 `/share/.../` 链接
  - 历史记录里每条成功操作都有 checkpoint，可直接打开或回退

## Chrome Extension（Inspect/Annotate）

仓库新增了一个 Chrome Extension，用于在任意页面中实现「选中元素 + 标注矩形 + 生成 Prompt」的流程，类似 Figma Make / Agentation 的交互体验。详情见：`docs/chrome-extension.md`。

## 已知限制

- `issues/20260115-sandbox-no-listen.md`：在当前 Codex 沙箱里无法监听端口（`EPERM`），因此无法在本回合内端到端运行验证；在本机终端运行不受影响。
- `issues/20260115-r2-vision-model.md`：R2A 当前为启发式解析，未接入真实视觉模型。
