# 使用交互

`interaction_spec` 与 `chart_spec`、`theme_spec` 并列位于 `ChartAssemblyInput` 中。chart spec 说明图表**表达什么**，theme spec 说明图表**长什么样**，interaction spec 说明读者点击、悬停、拖动或按键时图表**如何响应**。

每种行为都来自一个**预设（preset）**：Flint 内置的、有名字的交互，例如 `click-highlight` 或 `navigate`。你列出想要的预设和各自的选项，Flint 挂载图表能够支持的那些，并告诉你哪些无法支持。

> 面向 agent：[interaction-author skill](https://github.com/microsoft/flint-chart/blob/main/agent-skills/flint-interaction-author/SKILL.md) 覆盖图表上的行为：以预设构成一个有效的 `interaction_spec`，应用或 agent 施加到已挂载图表上的 `ChartUpdate`，读取图表状态，联动多个图表，以及自定义交互。MCP 服务器以 `flint://interaction-skill` 提供它。

> `interaction_spec` 只影响 Vega-Lite 交互层。装配器和静态后端不会读取它；对这些后端，`validateChart` 会报告该字段被忽略。

## 结构

```json
{
  "chart_spec": { "chartType": "Bar Chart", "encodings": { "x": "country", "y": "gdp", "color": "region" } },
  "interaction_spec": {
    "interactions": [
      { "type": "click-highlight" },
      { "type": "legend-toggle" },
      { "type": "navigate", "options": { "axes": "y", "pan": false, "reset": ["double-click", "escape"] } }
    ]
  }
}
```

| 键 | 含义 |
|---|---|
| `interactions` | 每个交互一项，按挂载顺序排列。 |
| `interactions[].type` | 生成该交互的预设，同时也是交互的默认 `id`。 |
| `interactions[].id` | 可选。同一图表两次使用同一预设时用来区分，也是 `flint-interaction` 事件中的名字。 |
| `interactions[].options` | 预设自己的选项，始终嵌套在 `options` 下，不要与 `type` 并列。 |
| `assistedTargeting` | 可选。指针吸附到附近的标记；`false` 要求精确命中，对象可设置 `maxDistance`、`indicator`、`details`。 |
| `keyboardTargeting` | 可选。允许读者用键盘在标记间移动。若需完整的语义遍历，请改用 `accessible-navigation` 预设；该预设存在时 `keyboardTargeting` 会被忽略。 |

条目没有字符串简写：单独的 `"click-highlight"` 会被拒绝，`{ "type": "click-highlight" }` 是最小形式。

状态不属于 spec。图表当前显示的内容（强调、注释、视口、顺序）以 `ChartUpdate` 的形式通过交互层（`applyUpdate`、`setUpdates`）或 `mountChart()` 的 `updates` 选项施加。MCP 工具以输入旁边的 `updates` 参数接收同样的列表。

## 预设一览

| 类型 | 读者的操作 | 需要图表提供 | 默认重置 |
|---|---|---|---|
| `click-highlight` | 点击标记、图例项或坐标轴标签以强调它并淡化其余。 | 元素 | click-none, escape |
| `click-group-focus` | 点击标记以强调同组的所有标记（`groupBy`）。 | 元素 | click-none, escape |
| `hover-group-focus` | 悬停标记以突出其组（必须提供 `groupBy`）。`emphasis`：`"auto"`（默认）对折线加粗，对点、柱、扇区淡化其余部分；`"highlight"` 从不淡化；`"spotlight"` 总是淡化。 | 元素 | 无 |
| `click-annotate` | 点击标记以固定一个带数值的注释。 | 元素 | click-none, escape |
| `context-activate` | 右键或长按，把上下文目标交给宿主。 | 元素 | 无 |
| `context-menu` | 读者用一种 `gesture` 选取标记（默认 `rectangle`，另有 `lasso`、`brush-x`、`brush-y`、`click`、`right-click`、`long-press`），并在其旁打开宿主操作菜单；选中某项会发出 `menu-select`，`item` 为该项 id，目标为选取的标记。矩形与刷选在屏幕上保留，可移动或调整（`items` 必填，另有 `gesture`、`dimOpacity`、`reset`、`render`）。 | 元素、笛卡尔区域 | click-none、escape |
| `long-press` | 长按标记以激活。 | 元素 | click-none, escape |
| `double-activate` | 双击标记以激活。 | 元素 | click-none, escape |
| `inspect` | 在绘图区移动，读取最近标记的值。 | 元素 | 无 |
| `inspect-index` | 在绘图区移动，读取同一 x 位置上所有系列的值（`seriesBy` 指定单个系列）。 | 索引轴 | escape |
| `select` | 拖出矩形以强调其中的标记。 | 元素、直角坐标区域 | click-none, escape |
| `lasso-select` | 自由绘制区域以强调其中的标记。 | 元素、直角坐标区域 | click-none, escape |
| `brush-x`、`brush-y` | 沿一条轴拖出区间；在极坐标图上，x 刷选是一个角度扇区。 | 元素、直角坐标区域 | click-none, escape |
| `brush-angle` | 在饼图、环图、玫瑰图或雷达图上拖出角度扇区。 | 元素、角度区域 | click-none, escape |
| `linked-brush` | 刷选标记，在其他视图中高亮相同的组（必须提供 `groupBy`）。 | 元素、直角坐标区域 | click-none, escape |
| `brush-zoom` | 拖出矩形并放大到该范围（`axes`）。 | 导航 | double-click, escape |
| `navigate` | 拖动平移、滚轮或双指缩放连续坐标轴（`axes`、`pan`、`domainGuard`）。 | 导航 | double-click |
| `legend-toggle` | 点击图例项以隐藏或恢复其系列。 | 离散图例 | 无 |
| `axis-highlight` | 点击离散坐标轴标签以强调该类别。 | 离散坐标轴 | click-none, escape |
| `drag-reorder` | 拖动离散坐标轴标签以改变类别顺序。 | 可重排坐标轴 | 无 |
| `accessible-navigation` | 用 Tab 进入图表，再用键盘依次浏览标题、坐标轴及其标签、图例及其条目、分面标题、系列与标记。每一步都会说明元素是什么、代表什么，并强调其对应的数据（`emphasis`、`caption`、`sections`、`maxFields`）。 | 元素 | 无 |

选项名与 `flint-chart/interactive` 中对应工厂函数接受的选项一致；TypeScript 调用方可用该入口的 `InteractionPresetSpec` 获得逐类型的精确形状。

手势提交的视口变化与重置默认以 300 ms 动画完成。每个预设都接受 `"transition": { "duration": ms }`，作用于它提交的变化（包括重置）；`interaction_spec.transition` 设定整张图表的默认值；`{ "duration": 0 }` 则直接跳转。平移与滚轮缩放跟随指针，从不做动画。 `false` 同样直接跳转。时长指留下的元素移动所用的时间；淡出或淡入的行各再加一半。图表自己的 transition 还接受 `"reveal": true`，为首次绘制加上动效（每个标记从它自己的零开始构建，按数据自身的顺序），或 `"reveal": { "by": 字段 }`，让该字段的取值一组接一组到来。随时间播放的数据由 `chart_spec` 中的版本字段负责，而不是 transition 的一个键：`"encodings": { …, "version": "Year" }` 让图表一次只画该字段的一个取值，挂载后的图表在 `filter-controls` 中自带它的一行：始终持有一个取值，播放与暂停按钮按计时器逐个前进，取值有顺序时还有一个滑块可手动步进。在 `filter-controls` 中列出该字段可设置这一行（`play: { interval, loop }`、`label`），`"defaults": { "version": false }` 则去掉它；最先画出的版本（`initial`）与坐标轴是否保持（`axes`）写在版本编码上。数据中没有该字段或它只有一个取值、更早的控件已持有该字段、或该字段是折线图或面积图的 x 时，这一项会被丢弃并给出警告；在不运行交互的后端上，警告会说明图表此时一次画出所有取值。

## 重置手势

每个保留状态的预设都接受 `reset`，即让它回到中性状态的手势列表：

| 手势 | 含义 |
|---|---|
| `click-none` | 一次没有命中任何图表元素的点击：空白绘图区、边距、背景。 |
| `double-click` | 图表任意位置的双击。 |
| `escape` | 图表获得焦点时按下 Escape。带 `escape` 重置的图表在读者按下时获取焦点，因此 Escape 只作用于最后触碰的图表。 |

一个手势只重置列表中包含它的交互，各自按 id 处理。通过 surface 施加的宿主更新不会被手势重置。不保留状态的预设（`hover-group-focus`、`inspect`、`context-activate`）没有 `reset`，解析器会拒绝为其设置。

## 图表类型支持什么

每种图表类型声明它提供的属性：可解析为数据的标记、拖动区域、可导航的坐标轴、可重排的坐标轴、离散图例、离散坐标轴标签、索引轴。每个预设声明它需要的属性。图表类型提供了预设所需的全部属性时，该预设即受支持。

两个地方可以查看结果：

- MCP 工具 `list_chart_types` 为每种图表类型返回 `interactions`。
- 交互实验室的 **Coverage** 页签展示每种图表类型对每个预设的支持情况。

数据仍可能在挂载时移除某个预设。柱状图支持 `legend-toggle`，但没有颜色字段的柱状图没有可切换的图例；`navigate` 需要连续且未分面的坐标轴；`drag-reorder` 需要绑定编码中有离散坐标轴。

## 警告

图表无法支持的条目会**带警告被丢弃**，图表仍然渲染。消息中会写明交互名、所需属性和图表类型：

```
Interaction "legend-toggle" requires a discrete legend; Bar Chart has none. The interaction was dropped.
```

### 两个交互共用一个触发器时

触发器（trigger）是一种手势落在一种命中上：点击图例项、在绘图区拖动、双击。两个条目可能请求同一个触发器：

| 触发器 | 谁请求它 |
|---|---|
| 导航槽位 | 每个 `navigate` |
| 区域拖动槽位 | `select`、`lasso-select`、各种 brush、`linked-brush`、`brush-zoom` |
| 元素拖动槽位 | `drag-reorder` |
| 绘图区拖动 | 每个区域拖动、`drag-reorder`，以及开启平移的 `navigate` |
| 双击 | `double-activate`，以及任何 `reset` 含 `double-click` 的条目 |
| 图例点击 | `legend-toggle`、`click-highlight`、带系列切换的 `inspect-index` |
| 轴标签点击 | `axis-highlight`、`click-highlight` |
| 带保留焦点的标记点击 | `click-highlight`、`click-group-focus` |

一个触发器只有一个所有者。当两者中恰好一个能放弃该触发器并保留其余部分时，它就放弃，并以一条 `info` 警告说明。今天只有 `click-highlight` 能这样做，一次放弃一个目标：

```
Interaction "click-highlight" yields legend clicks to "legend-toggle".
```

否则后面的条目整体让步并被丢弃，附带警告；spec 条目总是让步给代码定义。两个共用触发器的代码定义会抛出异常。

两个选项可以提前避免冲突。`click-highlight` 接受 `targets`，所以 `{ "type": "click-highlight", "options": { "targets": ["mark"] } }` 永不请求图例或坐标轴。`navigate` 接受 `reset`，所以 `reset: ["escape"]` 把双击留给 `double-activate`。

在哪里读取警告：

- `validateChart(input, 'vegalite')` 在渲染前返回它们，格式错误的 spec 以 `invalid_interaction_spec` 错误报告。
- `mountChart(container, input)` 通过 `surface.warnings` 暴露它们，并在控制台记录一次。
- MCP 工具 `validate_chart` 返回同一列表。

格式错误的条目是错误而不是丢弃：未知的 `type`、放在 `options` 外的选项、放在 `options` 内的 `id`、缺少 `groupBy` 等必需选项、未知或不支持的 `reset` 手势、重复的 `id`。挂载以同一消息失败。

## 代码与 spec，同一定义

spec 条目和工厂调用是同一交互的两种写法：

```ts
import { mountChart, clickHighlight } from 'flint-chart/interactive';

// 来自 spec
mountChart(container, { ...input, interaction_spec: { interactions: [{ type: 'click-highlight', options: { dimOpacity: 0.2 } }] } });

// 来自代码
mountChart(container, input, { interactions: [clickHighlight({ dimOpacity: 0.2 })] });
```

两者可以同时出现在一张图表上；spec 条目先挂载。代码定义与 spec 条目同 `id` 时取代该条目，附带 `info` 警告。图表无法支持的代码定义会抛出异常，因为开发者能看到异常；spec 条目则被丢弃，因为智能体读取的是警告。

## 在哪里生效

`mountChart()` 从输入中读取 `interaction_spec`。MCP 的 `show` 卡片挂载同一交互层，因此智能体可以在请求图表的同一份 JSON 中请求行为。站点的编辑器和图库同样从 spec 挂载。
