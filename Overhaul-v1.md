# 优化方向概述
当前使用了自己重构的 ai studio 页面进行访问。但与其重新造轮子，不如在基于 Google Ai Studio 上实现我的最核心需求：
“能够指定 DOM 或者 容器 进行修改，采用鼠标指针选中后选择容器的方式”

此需求可以以最小实现的方式解决最核心的问题。

# 需求背景
- 我已按照 /VS AI Studio 产品文档 产出了一个原型，但原型的用户体验无法令人满意
- 最核心需求为方便我们在 Ai Studio 上能够限制 AI 进行修改：
    - 可以只修改某一个元素而不动其它的元素
    - 以 Chrome Broswer Inspect 类似的方式，选择特定容器/元素/属性，以提示词进行修改
- 能够通过提示词的方式来进行修改，在 Ai Studio 的输入框中输入指定的提示词并限制修改边界

# 需求细节
我将我能想到的最简单方案记录于此：
## 定位容器文件路径
Google AI Studio 通过 Node + Vite 等形式来生成代码后，实时在前端渲染出页面，以供用户查看。
因此如果希望找到指定的元素，可以通过前端页面的inspect方式找到对应的代码，以此获得指定元素的代码定位。

## 提示词限制
最小程度的接入 Google AI Studio 的方式是，在获得文件路径和代码line以后，在提示词中注入。
为了确保修改的可靠性，需要通过提示词限制后续修改，例如：
```
~/src/page.tsx line:238
Only modify this element, and following the instruction with:
{fill up your instrction}
```
但这个提示词可能不是最好的，可以继续修改

## 注入
我能思考的方式是通过 Chrome Extension 的形式：
- 读取用户当前 Google Ai studio 的代码目录
- 获取当前页面的提示词输入框
- 选择指定dom 或者元素后找到对应代码文件和line
- 在提示词输入框进行注入

# 实现备注
我们采用最小实现方式，先出一版本。可以采用 API Key 的方式（如果有需要用到AI的话）。