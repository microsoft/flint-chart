# 交互设计

读者点击、悬停、拖动或按键时，Flint 图表如何响应；以及一种图表类型如何决定自己能够支持其中的哪些行为。

> 本文解释模型本身。写法指南见[使用交互](interaction-spec.md)，API 见 [API 参考](api-reference.md)。

## 目录

- [§1 概览](#1-概览)
- [§2 交互模型](#2-交互模型)
- [§3 规范](#3-规范)
- [§4 图表语义](#4-图表语义)
- [§5 能力与准入](#5-能力与准入)
- [§6 重置](#6-重置)
- [§7 流水线](#7-流水线)
- [§8 宿主与发现](#8-宿主与发现)
- [§9 扩展模型](#9-扩展模型)
- [附录：声明表](#附录声明表)

---

# §1 概览

一张 Flint 图表由一个 `ChartAssemblyInput` 中的三份文档组成：

| 文档 | 说明 | 读取方 |
|---|---|---|
| `chart_spec` | 图表表达什么：类型、编码、属性 | 所有装配器 |
| `theme_spec` | 图表长什么样 | Vega-Lite 装配器 |
| `interaction_spec` | 图表如何响应 | Vega-Lite 交互层 |

装配器从不读取 `interaction_spec`，静态渲染不受它影响。只有 `mountChart()` 在图表装配完成后读取它。

行为来自**预设（preset）**：Flint 内置的、有名字的交互，如 `click-highlight` 或 `navigate`。代码通过工厂函数使用预设，`clickHighlight({ dimOpacity: 0.2 })`；spec 通过名字使用同一预设，`{ "type": "click-highlight", "options": { "dimOpacity": 0.2 } }`。注册表把名字映射到工厂函数，因此两者是同一定义的两种写法。下文的一切同时适用于两者。

图表能支持什么，由两个事实决定，分别在两个地方回答：

- **图表类型**在模板中声明它提供的属性。这是静态的，在任何数据到来之前就已知。
- **数据**在装配时确认依赖数据的属性：图例需要绑定离散的图例通道，导航需要连续坐标轴。

准入（admission）把预设所需与这张图表（类型加数据）所提供的进行比较。图表无法支持的 spec 条目会带警告被丢弃，图表仍然渲染；无法支持的代码定义会抛出异常，因为开发者能看到异常。

# §2 交互模型

## §2.1 定义

预设工厂返回一个 `CanvasInteractionDef`：

| 字段 | 作用 |
|---|---|
| `id` | 在更新和 `flint-interaction` 事件中标识该交互；默认为预设名 |
| `preset` | 生成它的预设；准入据此从核心表读取需求 |
| `eventSource` | 触发器：元素点击或悬停、拖动区域、导航手势 |
| `reset` | 使其回到中性状态的手势（§6） |
| `affordances` | 它响应的命中类型（`mark`、`legend-item`、`axis-label`、`plot`），每种带光标与悬停反馈；运行时只把命中派发给声明了该类型的交互 |
| `handle(event, context)` | 把已解析的语义事件变成 `ChartUpdate`，或返回 `null` |
| `origin` | 由解析器生成时为 `'spec'`；代码定义没有该字段 |

`ExternalInteractionDef` 没有手势。宿主通过 `surface.dispatch(id, payload)` 驱动它，其 `handle` 把载荷变成更新。联动仪表盘和叙事页面使用它。

## §2.2 事件源

三个家族，准入按其推理：

- **element**：对标记、图例项或坐标轴标签的点击、悬停、长按、双击或检视。需要能解析为数据的标记。
- **region**：拖出矩形、沿一条轴的区间、套索或角度扇区，并解析其中的标记。需要具备相应区域类型的绘图区。
- **navigation**：拖动平移、滚轮或双指缩放连续坐标轴，或地图上投影的范围。需要可导航的坐标轴。

## §2.3 更新语言

`handle` 从不触碰 DOM。它返回 `ChartUpdate`，即 `{ id, ops }`，由运行时施加：

| 操作 | 效果 |
|---|---|
| `set-style` | 强调或淡化目标，隐藏系列 |
| `set-annotation` | 在目标上固定或清除注释 |
| `set-viewport` | 移动连续域或投影 |
| `set-order` | 重排离散域 |
| `set-overlay`、`set-freeform-overlay` | 绘制引导线或自由路径 |
| `set-data` | 替换某一层显示的行 |

目标可以是对已解析元素的引用 `{ visual, elements }`；按行键的选择器 `{ select: { key } }`；或者（仅限 `set-style`）按条件选取一组标记 `{ select: { where } }`，每个字段写成过滤器的形式：`in` 一个列表，或落在 `range` 之内。键与 where 编译为同一个谓词，按同一规则匹配。宿主通过 `surface.applyUpdate()` 和 `surface.setUpdates()` 从外部施加同一语言，因此叙事步骤与点击产生同类变化。

## §2.4 交互层

`mountChart(container, input, options)` 返回 `InteractiveChartSurface`：`ready`、`warnings`、`layout`、`applyUpdate`、`setUpdates`、`clearUpdate`、`dispatch`、`getState`、`onChange`、`refresh`、`destroy`。容器为每个语义事件派发 `flint-interaction` DOM 事件，携带交互 id 和已解析目标，宿主无需了解预设即可监听。

图表同时拥有自己的状态，宿主直接读取它，而不是回放手势。`getState()` 返回 `ChartState`：被强调的标记（`selected`，含预览；`entries` 按更新 id 区分各自的份额）、被隐藏的图例值、当前视口和分类滚动窗口。每个标记的 `value` 以字段表达它的含义：柱的类别与度量、图例项的通道与值、直方图柱的字段与区间。`onChange(callback)` 在每次渲染后触发，携带 `ChartChange`：阶段（手势进行中为 `preview`，已提交的变更或宿主调用为 `commit`，手势无提交而结束为 `cancel`）、手势自身的命中与几何，以及变更后的状态。DOM 事件是原始手势记录，在图表响应之前触发；`onChange` 是图表所显示的内容，在之后触发。数据行留在宿主一侧：宿主根据值和几何查询自己的数据，图表不交出数据副本。

## §2.5 动效

已提交的更新会从图表当前所画的样子缓动到更新所描述的样子；预览则立即显示。决定因素是阶段而非来源：点击、图例切换、刷选松开、重置，以及宿主的 `applyUpdate`、`setUpdates`、`clearUpdate`、`dispatch` 都是提交并产生动效；悬停、平移、滚轮缩放、进行中的刷选，以及带 `phase: 'preview'` 的宿主调用则跟随指针。宿主若持续推送拖动，就发送预览，并在松手处提交；`phase: 'cancel'` 丢弃该 id 的预览。

`transition` 是唯一的旋钮。取第一个被指定的值：调用的 `transition`、交互的 `transition`（每个预设都接受）、图表的（`interaction_spec.transition` 或 `mountChart({ transition })`），否则为 300 ms。`{ duration: 0 }` 或 `false` 直接跳转，`prefers-reduced-motion` 会关闭所有动效。同一个 transition 也指定缓动：默认为 `ease-in-out`，或 `linear`；图表自己的 transition 还接受 `reveal`，为首次绘制加上动效。动效是交互状态，而不是样式：`theme_spec` 不携带它，组装器从不读取它，静态渲染也没有它。

### 一个模型

每一段动效都是从一个已绘制的场景到另一个场景的变化。已提交的更新把屏幕上的图表变成应用了该更新的它自己；换一种图表类型把它变成下一张图表；首次绘制把一张空图表变成这张图表。在每一种变化中，一个图元要么离开、要么留下、要么到来，并按含义匹配：元素按其身份，比例尺按名称，坐标轴标签按其值，图例条目按其值，注释按其目标。一份计划说明什么标识一个图元、一次变化的各阶段如何计时。两个绘制器读取它，并各自为所绘制的图元配对：一个让图表原地移动，把每个标记与它原先的位置配对；另一个在两张图表交接时用一个图层绘制两者，为它们的轮廓配对。计划说明到来的图元是淡入还是被构建；新增一种效果就是在这里多一个名字，由绘制它的绘制器读取。

### 什么移动，什么淡入淡出

动效的范围取决于它为何存在：让读者跟上发生了什么变化。由此得出三条规则。

标记与读它所依据的坐标轴经由同一个比例尺移动；被动画的是映射本身。

默认情况下，移动表示一个值变了，淡入淡出表示一个东西来了或走了。因此只有变化前后都存在的东西才移动。没有对应物的东西在原处淡入或淡出：变的是它是否存在，而不是它的值；一根缩到基线的柱会让人以为它的值降到了零。没有有意义中间态的文字（如标题）不做动画。

首次绘制让每个标记从它自己的零开始构建。此前没有任何东西会被它说错，因此柱可以生长，折线可以画出。

### 身份

元素的身份是它“关于什么”，而不是它“说了什么”：柱的类别与系列，折线顶点的 x 与系列，雷达图顶点的维度与系列，甘特图条的任务。它的值（柱高、顶点沿辐条的位置、任务的起止日期）才是会变化的部分。身份由图表类型声明：默认取它用作键的字段，去掉任何通道画作数量的字段；角色不同的类型（甘特图的日期是值，折线的日期是索引，凹凸图的名次是值，密度图的曲线由分组命名）自行声明。数据自身的类型也会补充身份：类型为事物名称的字段（ID、地点、人或产品，按类型注册表中的类型族判断）无论是否被绘制，只要能在每个标记中区分所绘制的各行，就加入身份，因此按区域着色的国家散点图会追踪每个国家。该检查在所绘制的行上进行，一次变更的前后两帧都按旧数据行绘制时的身份作键。若某个标记的各项仅凭一个身份字段即可区分（例如每个系列末端的标签），就按该字段匹配（新的各项若重复该字段，则按完整身份匹配）；按规则派生的标记（例如主题为每个系列绘制的首尾点）会声明各项是什么，因此两者都随所属系列移动。图表的字段无法区分的行（同一国家两个年份数值相同，而图表不画年份）仍是各自独立的标记：第一行之后的每一行以它在这些行中的位置命名，因此每个绘出的标记都可以单独被选中、列入状态并参与匹配。

所有需要跨越变化追踪元素的部分都读同一个身份。保留的选择、隐藏的系列与注释会在新数据中重新找到它们的元素：`where` 或 `key` 作为谓词重新运行，读者点选的元素按身份重新找到，因此值的变化不会让它成为另一个元素；缺席的元素会让其余部分变暗，直到它回来。动画也按身份匹配标记，因此值会移动而不是淡出再淡入。没有身份的图表（匿名的点，或多个点共享同一颜色）中，每一行就是它自己的元素，数据变化时重新开始；没有键命名的路径只有在它是所属标记唯一的路径时（例如回归线）才跟随变化。

### 已提交的变更

已提交的变更会把坐标轴所读的每个连续比例尺从当前定义域移动到新定义域（线性，对数比例尺则按几何方式），坐标轴、刻度与网格线随之移动。标记以数据单位移动：每一帧把数据行的值向新值混合，再经由该帧的比例尺定位，因此柱在中途也落在网格线上。比例尺解释不了的变化以屏幕单位移动：新的顺序（离散坐标轴的标签与刻度随之滑动，落在后端放置它们的位置）、堆叠的重新组合、大小、角度与颜色。图表的尺寸若随数据而定（每个类别一根柱），会随变化过渡到新尺寸；过渡期间折线裁剪在绘图区内：失去的一段随刻度从边缘滑出，新增的一段从边缘滑入。图例条目在显示、变暗与隐藏之间淡入淡出。只有数字不同的文字会从一个数字计数到另一个（“72”到“88”，“90% of 80”到“104% of 85”），无论原地更新还是交接。分箱的颜色图例（quantize 或 threshold 比例尺）以同样方式移动其分箱，因此标签会计数。由聚合后的数据行绘制的标记按这些行保留下来的身份字段匹配；把圆角柱堆叠裁剪到端点的分组随柱一起移动。

连续坐标轴在已提交的变更中延续它的刻度：经由移动中的比例尺同时绘制前后两侧的值，两侧都有的值移动，只在一侧的值随移动淡出或淡入，每个标签保持它静止时显示的文字。刻度只在比例尺的值域之内绘制，因此位于值域端点的刻度会随值域移动从绘图区边缘离开或进入。布局计划根据数据行决定的坐标轴端点（标尺取整后的定义域与刻度、点图坐标轴加上留白后的定义域）会针对图表收到的新数据行重新计划，比例尺移动到新的端点，而不是保留挂载时数据行的端点。新数据行没有计划出的端点交给后端决定；空间改变时，会针对屏幕上的数据行重新计划端点。

图表标题、每个坐标轴为刻度和标签留出的空间（它决定坐标轴标题的位置），以及绘图区周围的空间，从一个静止布局移动到下一个，起点是上一个静止布局，而不是屏幕上的预览；分面或拼接图表自行布局其周围空间，在变更静止后按新布局重新适配。图例内部的条目，以及分面与拼接面板的边框，直接到达新位置。

混合由每个标记编码之后的一个变换完成，起点是渲染前捕获的一帧，因此每帧不重跑数据变换，SVG 与 canvas 一样运动，途中到来的变更从屏幕上的当前帧开始。动效进行中本应直接跳转的变更（例如排序动画途中的缩放）会被带到该动效原本的终点，用它剩余的时间完成。静止时该变换原样放行标记，因此不在运动的图表与没有动效时的开销相同。`set-viewport` 通过自己的定义域路径移动同样的比例尺。`getState()` 报告更新的终点而不是中间帧，宿主的调用在动效结束时才 resolve。

图表无法原地接收的数据行（因为它们改变了图表的构成，例如每行一张 KPI 卡片）会让图表用这些行重新绘制，新旧两张图表像换入新输入时那样交接：指向相同元素的标记变形过渡，其余的淡入淡出。绘制的图元超过 2,000 个时，已提交的变更直接跳转。图表顶层作用域中的比例尺会移动；分面或拼接图表各自的比例尺暂不移动，其标记以屏幕单位移动。分面单元中的折线在静止时也裁剪到自己的面板，因为裁剪会改变面板布局所依据的边界。

### 阶段与时间

一次更新的各阶段按顺序进行：离开的行在原处淡出，留下的移动，到来的行淡入；更新新增的注释或叠加层会等标记落定后再出现。每个阶段有自己的时间。`duration` 指的是移动的时长；淡入或淡出阶段占它的一半；无事可做的阶段不占时间。因此只改变数值的变更用时为该时长，而去掉一些行又加入另一些行的筛选用时是它的两倍（150、300、150 ms）。没有留下的元素、也没有比例尺或尺寸移动时，旧行淡出、新行淡入，各占时长的一半，绘图区不会空等。

`linear` 以恒定速度移动，并让淡出、移动、淡入三个阶段在恰好一个时长内同时进行，使按固定间隔流入的数据在每次更新之间不停顿地滑动。

计划为每个图元给出它自己的阶段，因此同一阶段中的图元可以一个接一个地开始（见下文的到来顺序），并仍在该阶段内结束。

### 首次绘制

设置 `reveal` 后，首次绘制就是从空图表开始的变化。框架（标题、坐标轴、图例）从第一帧起就位于计划好的位置，标记随后到来；既然没有东西离开或留下，到来占用整个时长。不设置 `reveal` 时，图表直接出现。

每个标记从它自己的零开始构建，依据的是标记画出的东西而不是图表类型，因此新的图表类型不需要自己的规则。标记按它所具有的下列各项中的第一项来构建：

| 标记具有 | 构建方式 | 例如 |
|---|---|---|
| 它所沿的索引 | 沿该坐标轴逐步显现 | 折线、面积 |
| 比例尺上的一段范围 | 从底端生长，比例尺包含零时朝向零 | 柱、作为整体生长的堆叠、展开的扇区 |
| 大小 | 在原处长大 | 点 |
| 以上皆无 | 淡入 | 标签、区域、热力图单元格 |

图元按数据自身的顺序到来。若位置轴上的字段给出了顺序（日期、名次、分箱，按其类型判断），图元沿该轴依次到来，这一波分布在整个时长内，因此十个图元和一千个图元都按时结束：折线沿轴画出，点一个接一个出现。若没有字段给出顺序（按两个度量绘制的国家），它们一起到来，因为凭空造出的顺序会暗示数据中并不存在的先后。`reveal: { by: field }` 表达作者自己的顺序：取值相同的图元一起到来，取值按该字段自身的顺序排列。

### 播放

随时间播放数据不是一种动效，而是变更的一种来源：计时器，正如点击也是一种来源。一次只显示一个取值的筛选字段（`all: false`）可以设置 `play: true`。它的控件会多出播放与暂停按钮，计时器按该字段取值自身的顺序逐个前进，每一步都像读者自己的选择一样提交。播放期间，每一步在间隔（一秒）内线性移动，因此图表在两个取值之间不会停顿；读者一碰控件就暂停，到最后一个取值时停止。

### 由什么决定

| 决定者 | 决定什么 |
|---|---|
| 数据的语义类型 | 哪些字段为元素命名；某个字段是否给出到来顺序（日期、名次、分箱） |
| 标记画出的东西 | 首次绘制如何构建它（索引、范围、大小） |
| 图表类型 | 身份字段；标记沿哪个通道画出它的值；极坐标中心 |
| 规范 | `transition`（是否有动效、多长、哪种缓动）；`reveal` 与 `reveal.by`；筛选字段上的 `play` |

类型未知的字段取稳妥的做法：它的图元一起到来。

### 不在范围内

按同样的规则不在范围内的有：预览，它跟随指针（联动图表把另一图表的悬停也显示为预览，悬停结束时取消）；宿主给图表的空间发生的尺寸调整，它改变的是空间而非含义；主题，它改变的是样式而非含义，至多交叉淡入淡出。

### 换一种图表类型

换一种图表类型不是更新：它改变的是 `chart_spec`，即图表的含义，因此通过 `surface.setInput(input)` 到达图表；`FlintChart` 的 `spec` 改变时也调用它。新图表挂载在当前图表旁，接过宿主的更新层与筛选条件，两者以同一个 `transition`、按同样的规则交接。交接期间两张图表都不绘制，由一个图层用后端自己的渲染器逐部件绘制两者。两者共有的部件从一处移动并缩放到另一处：轴标签按文本，刻度与网格线按取值，轴线按所属的轴，标题按文本，图例条目按取值，分组的框按位置。

两张图表中按共有的标识指向同一元素的标记相互变形：某个键在两侧各只由一个图元持有时，这两个图元配对；某个键在一侧由一个图元、在另一侧由多个图元持有时，那一个图元与多个图元逐一配对，于是分段合并为总量、总量拆分为分段，其中一份副本保留到最后；某个键在两侧都由多个图元持有时，它不指向任何元素。面积图为每一行保留一个点，因此每一行取得其点周围的一片面积。每个图元按角色描出轮廓，横跨其条带、沿着其数值，数值所沿的通道取自各自图表的编码，因此条形的长度变为扇区的扫角，条形的底边变为扇区的起始边。同一坐标系内，轮廓逐点移动；同一圆心的两张极坐标图之间，轮廓按角度与半径移动。

需要分阶段的变化让每个阶段各占一个时长。直角坐标图与极坐标图之间有两个阶段：图元先聚拢到极坐标图展开成的直条上，直条沿扮演角度角色的那条直角坐标轴放置（饼图的扫角沿条形的数值，玫瑰图或雷达图的扫角沿条形的条带，其半径再按条形的长度缩放），并在与直条上第一个图元配对的扇区之前断开；随后直条绕环上朝向与它一致的那一点卷曲，直到合拢成环；分面中每个面板各有一个饼图时，每个环各用一条直条。反向时两个阶段倒序进行。自行以某个中心按极坐标排布点的模板（雷达图）会声明该中心（`polarOrigin`），因此其点按角度与半径读取。并列的条形与堆叠的同一组条形之间也是两个阶段，每个条形一次只沿一条轴移动，因此不会扫过彼此：将要共享一个条带的条形先升到各自位置，再并拢；不再共享条带的条形先分开，再落到各自位置。竖条与横条之间有三个阶段：图表先压扁到其基线上，移到新的基线，再沿新的轴展开。

没有对应者的部件在变化的前四分之一淡出、在最后四分之一淡入。否则标记同样没有对应者，所有没有对应者的部件在整个变化期间交叉淡入淡出，绘图区不会出现空白。图表的外框也随之从当前尺寸过渡到新图表的尺寸。读者自己的选择、隐藏的系列与缩放会重新开始；新的 `interaction_spec` 需要重新挂载。任一侧的图元或部件超过 1,000 个时，两张图表交叉淡入淡出。

# §3 规范

```json
{
  "interaction_spec": {
    "interactions": [
      { "type": "click-highlight" },
      { "type": "legend-toggle" },
      { "type": "navigate", "id": "pan", "options": { "axes": "y", "pan": false, "reset": ["double-click", "escape"] } }
    ],
    "assistedTargeting": true,
    "keyboardTargeting": false
  }
}
```

有意保持一种简单形状：

- 每个条目是带 `type` 的对象，没有字符串简写。
- 选项嵌套在 `options` 下。与 `type` 并列的选项会被拒绝并给出提示，工厂调用的习惯不会悄悄消失。
- `id` 位于条目上，绝不在 `options` 内。默认为 `type`，因此同一类型的两个条目需要显式 id。
- 两个交互层策略 `assistedTargeting` 与 `keyboardTargeting` 与列表并列。它们描述交互层，而非某个交互。
- 保留状态不属于 spec，由宿主通过交互层施加。

解析器 `resolveInteractionSpec()` 把 spec 变成定义并为每个打上 `origin: 'spec'`。它对图表一无所知。它拒绝格式错误：未知的 `type`、多余的键、非对象的 `options`、位于 `options` 内的 `id`、缺少 `groupBy` 等必需选项、未知或不支持的 `reset` 手势、重复 id、不属于这三个的顶层键（对曾经存在的 `dismiss` 与 `updates` 给出提示）。每条消息按索引和类型指出条目。

`composeInteractiveOptions()` 把 spec 与代码传给 `mountChart()` 的内容合并：spec 条目在前，代码在后；与 spec 条目同 id 的代码定义以 `info` 警告取代它；格式错误的 spec 或重复的代码 id 会抛出异常；交互层策略由代码设置时取代码，否则取 spec；不运行交互的后端以一条 `info` 警告忽略 spec。

# §4 图表语义

预设用数据说话：“亚洲的那些柱子”。渲染器用像素说话。每种图表类型在其 `ChartTemplateDef` 的 `semanticInteractions` 中拥有这份翻译。装配器对每张图表用解析后的编码调用它一次，运行时读取结果。

它返回一份三部分的字典：

- **角色。**`fields`、`categoryField`、`seriesField`、`legendFields`、`selectableMarks`：哪些字段扮演哪种角色，哪个图例属于哪个字段，点击能命中哪些标记名。`click-group-focus` 等预设读取它们。
- **两个函数。**`resolve(event, context)` 接收指针下的物理命中，返回 `SemanticTarget`：数据元素加上视觉类型与角色，如 `bar` 或 `legend-item`。`presentUpdate(update, context)` 接收通用更新，返回图表专用版本，例如注释可以落在柱子的哪个位置。
- **呈现。**`renderHoverStyles`、`renderSelectionStyles`、`annotationMarkType`，以及模板自选重排轴时的 `reorderAxes`。

这份字典说明**如何读**一张图表，并不说明**图表类型支持什么**。36 个 Vega-Lite 模板每个都有它，因此它的存在不携带任何关于支持的信息。这一区分正是下一节存在的原因。

# §5 能力与准入

## §5.1 八种能力

能力是至少有一个预设在运行时读取的图表事实。共有八种，即核心中的 `INTERACTION_CAPABILITIES`：

| 能力 | 图表类型声明 | 数据确认 |
|---|---|---|
| `elements` | `elements: true`：标记可解析为数据行 | 无 |
| `cartesian-region` | `region: ['cartesian']`：矩形、区间或套索拖动可解析标记 | 无 |
| `angular-region` | `region: ['angular']`：扇区拖动可解析标记 | 无 |
| `navigation` | `navigation: { axes?, geo? }` | x 或 y 上有连续字段且未分面；或为投影 |
| `reorder` | `reorder: { axes?, includeConnectiveMarks?, markTypes? }` | x 或 y 上有离散字段且未分面 |
| `legend` | `legend: true` | 图例通道上有离散字段 |
| `discrete-axis` | `discreteAxis: true` | x 或 y 上有离散字段 |
| `index` | `index: true`：一个 x 位置读取所有系列 | x 上有字段 |

三种区域与元素能力是几何事实，模板是唯一来源。其余五种针对编码确认。`navigation` 与 `index` 同时也是有意筛选的：不是每张有连续轴的图表都应当平移，而 `index` 描述的是只有部分图形具备的阅读模型。

极坐标图表声明两种区域：矩形或套索按像素范围解析其弧段，其上的区间刷选则被当作扇区。

## §5.2 类型声明什么

每个模板携带一个 `interactionSupport` 块，即 `ChartInteractionSupport`：

```ts
interactionSupport: {
    elements: true,
    region: ['cartesian'],
    navigation: {},
    reorder: {},
    legend: true,
    discreteAxis: true,
},
```

缺少的键意味着永不。存在的键意味着类型可以拥有它，其余由数据决定。这个块是闸门：模板漏掉某个键，数据无法把它打开。附录列出全部 36 个块。

## §5.3 数据确认什么

装配时，Vega-Lite 装配器把块与解析后的编码求交，并把结果写入编译后的 spec，与字典并列：

```ts
_interactionSemantics: {
    ...templateSemantics,
    chartType: 'Bar Chart',
    capabilities: ['elements', 'cartesian-region', 'navigation', 'reorder', 'discrete-axis'],
    navigationAxes: ['y'],
    reorderAxes: [{ axis: 'x', field: 'country' }],
    ...
}
```

上面是一张没有颜色字段的柱状图：`legend` 已声明但未确认，所以不在列表中。`capabilities` 是准入读取的唯一权威，不存在对计划的第二种读法。装配器为每张 Vega-Lite 图表写入 `_interactionSemantics`，因此装配过的 spec 上该字段从不缺席。

## §5.4 预设需要什么

核心中的一张表 `INTERACTION_PRESET_REQUIREMENTS` 给出每个预设的最小能力集合，缺少任何一项它都无法工作：

| 预设 | 需要 |
|---|---|
| `click-highlight`、`click-group-focus`、`hover-group-focus`、`click-annotate`、`context-activate`、`long-press`、`double-activate`、`inspect`、`accessible-navigation` | `elements` |
| `select`、`lasso-select`、`brush-x`、`brush-y`、`linked-brush` | `elements`、`cartesian-region` |
| `brush-angle` | `elements`、`angular-region` |
| `navigate`、`brush-zoom` | `navigation` |
| `legend-toggle` | `legend` |
| `axis-highlight` | `discrete-axis` |
| `drag-reorder` | `reorder` |
| `inspect-index` | `index` |

定义通过工厂打在其上的 `preset` 名字找到自己的行。手写的定义没有预设，不需要任何能力；其作者自行负责。

## §5.5 匹配

`admitInteractions(plan, interactions)` 在挂载时、在编译步骤中运行，使用装配器写下的计划：

1. 对每个交互，其所需的每项能力必须在 `plan.capabilities` 中。第一个缺失的能力决定消息：`Interaction "legend-toggle" requires a discrete legend; Bar Chart has none.`
2. 请求图表不能导航的轴的 `navigate` 按轴拒绝，因为仅凭能力无法判断 `axes: 'x'` 对一张只能导航 y 的图表。
3. 一个触发器，一个所有者。`triggersOf(definition)` 从事件源、affordance 键、状态组和重置列表读出一个定义占用的触发器：导航、区域拖动和元素拖动槽位，绘图区拖动，双击，以及图例、坐标轴和带保留焦点的标记点击。对每个被两个定义共用的触发器，能放弃它并保留其余部分的一方通过 `withoutAffordances` 放弃并附带 `info` 警告；否则后面的条目整体让步，spec 条目总是让步给代码定义，两个代码定义则抛出异常。

来源决定后果。spec 条目以 `ChartWarning` 丢弃，代码为 `unsupported_interaction` 或 `conflicting_interactions`，消息以 “The interaction was dropped.” 结尾。代码定义以同一句子抛出异常。警告到达 `surface.warnings`、控制台（一次）、`validateChart()` 以及 MCP 的 `validate_chart`。

## §5.6 为什么是两层而不是一层

仅从装配后的图表推断，是这一模型之前的做法，它让每种图表类型接纳所有预设：每个模板都有字典，所以“具备元素语义”永远为真。数据无法在类型必须说不的地方说不：热力图绑定的颜色图例是连续的；玫瑰图绑定的名义 x 的标签是扇区；KPI 卡片有矩形标记和行，却没有可拖动的绘图区。而且有三类读者在数据存在之前就需要答案：调用 `list_chart_types` 的智能体、生成的参考文档、覆盖视图。

# §6 重置

每个保留状态的预设都带有 `reset`，即使其回到中性状态的手势列表：

| 手势 | 含义 |
|---|---|
| `click-none` | 没有命中任何图表元素的点击：空白绘图区、边距、背景 |
| `double-click` | 图表任意位置的双击 |
| `escape` | 图表拥有焦点时按下 Escape |

每个预设在注册表中有默认列表和支持列表；解析器拒绝不支持的手势，以及为不保留状态的预设设置的任何 `reset`。每张图表一个分派器运行这些手势。一个手势只重置列表中包含它的交互，各按自己的 id：清除保留的更新，有状态刷选通过其控制器清除，`navigate` 与 `brush-zoom` 经导航控制器飞回，带闭包状态的预设通过 `onReset()` 丢弃状态。飞回与刷选放大按该交互的 `transition` 动画完成，默认 300 ms；`transition: { duration: 0 }` 则直接跳转。平移与滚轮缩放跟随指针，从不做动画。

带 `escape` 重置的图表可获得焦点，并在指针按下时获取焦点，因此 Escape 只到达读者最后触碰的图表。通过交互层施加的宿主更新从不被手势重置，宿主用 `clearUpdate()` 清除它们。

# §7 流水线

```
chart_spec + data ──► assembleVegaLite ──► spec + _interactionSemantics
                                             │   字典、chartType、capabilities、
                                             │   navigationAxes、reorderAxes……
interaction_spec ──► resolveInteractionSpec ─┤
options.interactions ──► compose ────────────┤
                                             ▼
                                   addVegaLiteInteractions
                                     准入 ─► 计划（已接纳的定义、警告）
                                     为标记、比例尺、信号加装
                                             ▼
                                   mountVegaInteractions
                                     手势、分派器、叠加层、事件
```

哪个事实在哪里决定：

| 事实 | 决定于 |
|---|---|
| 类型提供什么 | 模板块 |
| 这张图确认什么 | 装配器 |
| 预设需要什么 | 核心表 |
| 接纳什么、有哪些警告 | 编译步骤，通过准入 |
| 命中如何变成行 | 字典，运行时 |
| 哪个手势重置什么 | 分派器，来自各定义的列表 |
| 图表此刻显示什么 | 运行时的状态，经由交互层读取 |

# §8 宿主与发现

- **`mountChart()`** 从输入读取 `interaction_spec` 并与代码定义合并。`<FlintChart>` 经由它挂载，宿主只需传入 spec：未声明交互的图表以静态渲染，不挂载运行时。MCP 的 `show` 卡片、站点编辑器与图库都这样挂载。
- **`getState()` 与 `onChange()`** 把图表作为上下文交给宿主。MCP 视图在每次已提交的变更后把状态发给模型；应用面板通过预览实时跟随悬停或刷选。
- **`validateChart()`** 对装配后的语义运行解析器与准入，在任何渲染之前返回与挂载相同的警告。格式错误的 spec 是 `invalid_interaction_spec` 错误。MCP 的 `validate_chart` 返回同一列表。传入 `options.updates` 时，它会在同一次校验中对照图表检查每个更新 op（键所匹配的行、叠加层编码、视口或排序所需的预设），让 Agent 在图表绘制之前就知道哪些不会生效。
- **`supportedInteractionPresets(def.interactionSupport)`** 列出图表类型按声明支持的预设。`list_chart_types` 按图表类型返回它，Vega-Lite 参考文档打印它。数据仍可能在挂载时移除某一项，指南对此有说明。
- **交互实验室的覆盖页签**为每种图表类型装配一个代表性用例，展示每种图表类型对每个预设的情况：对该数据生效、类型支持但该数据未确认、或从不提供。

# §9 扩展模型

**新增预设。**把名字加入核心的 `INTERACTION_PRESET_TYPES`，把需求加入 `INTERACTION_PRESET_REQUIREMENTS`。把选项类型加入 `InteractionPresetOptions`，添加带标签、手势家族、支持与默认重置列表的注册表条目，以及打上 `preset` 并附加重置列表的工厂包装。映射类型使缺失的条目成为编译错误。重新生成参考文档。

**新增能力。**把名字加入 `INTERACTION_CAPABILITIES`，把措辞加入 `INTERACTION_CAPABILITY_DESCRIPTIONS`。为 `ChartInteractionSupport` 添加键，为 `declaredInteractionCapabilities` 添加一行。若需数据确认，把事实加入装配器的 `confirmed` 映射。在提供它的模板上声明。

**新增模板。**写出它的 `interactionSupport` 块：有解析器时声明 `elements`；几何允许的区域类型；连续轴应当平移时声明 `navigation`；几何允许之处声明 `reorder`、`legend`、`discreteAxis`；只有一个 x 位置能跨系列读取时才声明 `index`。一个测试断言每个 Vega-Lite 模板都携带该块。

# 附录：声明表

由 `npm run gen:reference` 从模板生成。请勿手工编辑此表。

<!-- interaction-support:start -->
| 图表类型 | elements | region | navigation | reorder | legend | discrete axis | index |
|---|---|---|---|---|---|---|---|
| Area Chart | ✓ | cartesian | x, y | ✓ | ✓ | ✓ | ✓ |
| Bar Chart | ✓ | cartesian | x, y | ✓ | ✓ | ✓ |  |
| Bar Table | ✓ | cartesian |  | ✓ | ✓ | ✓ |  |
| Boxplot | ✓ | cartesian | x, y | ✓ | ✓ | ✓ |  |
| Bullet Chart | ✓ | cartesian |  | ✓ | ✓ | ✓ |  |
| Bump Chart | ✓ | cartesian | x, y | ✓ | ✓ | ✓ | ✓ |
| Calendar Heatmap | ✓ | cartesian |  | ✓ | ✓ | ✓ |  |
| Candlestick Chart | ✓ | cartesian | x | ✓ |  | ✓ | ✓ |
| Choropleth | ✓ | cartesian | geo |  | ✓ |  |  |
| Connected Scatter Plot | ✓ | cartesian | x, y | ✓ | ✓ | ✓ |  |
| Density Plot | ✓ | cartesian | x | ✓ | ✓ | ✓ | ✓ |
| Donut Chart | ✓ | cartesian, angular |  |  | ✓ |  |  |
| ECDF Plot | ✓ | cartesian | x | ✓ | ✓ | ✓ | ✓ |
| Gantt Chart | ✓ | cartesian | x | ✓ | ✓ | ✓ |  |
| Grouped Bar Chart | ✓ | cartesian | x, y | ✓ | ✓ | ✓ |  |
| Heatmap | ✓ | cartesian | x, y | ✓ | ✓ | ✓ |  |
| Histogram | ✓ | cartesian | x, y | ✓ | ✓ | ✓ |  |
| KPI Card | ✓ |  |  |  |  |  |  |
| Line Chart | ✓ | cartesian | x, y | ✓ | ✓ | ✓ | ✓ |
| Lollipop Chart | ✓ | cartesian | x, y | ✓ | ✓ | ✓ |  |
| Map | ✓ | cartesian | geo |  | ✓ |  |  |
| Marginal Plot | ✓ |  |  |  | ✓ |  |  |
| Pie Chart | ✓ | cartesian, angular |  |  | ✓ |  |  |
| Pyramid Chart | ✓ | cartesian |  | ✓ | ✓ | ✓ |  |
| Radar Chart | ✓ | cartesian, angular |  |  | ✓ |  |  |
| Range Area Chart | ✓ | cartesian | x, y |  | ✓ | ✓ | ✓ |
| Ranged Dot Plot | ✓ | cartesian | x, y | 含连接标记 | ✓ | ✓ |  |
| Regression | ✓ | cartesian | x, y | ✓ | ✓ | ✓ | ✓ |
| Ridgeline Plot | ✓ | cartesian | x |  |  |  | ✓ |
| Rose Chart | ✓ | cartesian, angular |  |  | ✓ |  |  |
| Scatter Plot | ✓ | cartesian | x, y | ✓ | ✓ | ✓ | ✓ |
| Slope Chart | ✓ | cartesian | x, y | ✓ | ✓ | ✓ | ✓ |
| Sparkline | ✓ | cartesian | x | ✓ |  | ✓ | ✓ |
| Stacked Bar Chart | ✓ | cartesian | x, y | ✓ | ✓ | ✓ |  |
| Streamgraph | ✓ | cartesian | x, y | ✓ | ✓ | ✓ | ✓ |
| Strip Plot | ✓ | cartesian | x, y | ✓ | ✓ | ✓ |  |
| Table |  |  |  |  |  |  |  |
| Violin Plot | ✓ | cartesian |  |  | ✓ | ✓ |  |
| Waterfall Chart | ✓ | cartesian | x, y | rect 标记 | ✓ | ✓ |  |
<!-- interaction-support:end -->

各行背后的判断：

- **KPI 卡片的 `elements`。**模板带有解析器和注释呈现器，因此 `click-highlight` 与 `click-annotate` 在卡片上可用。
- **小提琴图与范围面积图没有 `reorder`。**两者在块存在之前就拒绝重排；范围面积图的类别轴是路径，有测试守护。
- **柱状表、子弹图、迷你图、日历热力图、地图、分级统计图的 `region: cartesian`。**区域控制器按像素范围解析标记，因此覆盖行、单元格或气泡的矩形可以选中它们。只有 KPI 卡片没有拖动区域。
- **极坐标图表与投影图没有 `discreteAxis`。**它们的标签是扇区或地名，不是可点击的类别。
- **`index`** 出现在 x 为跨系列共享索引的图表上：折线族、面积族、碰撞图、斜率图、密度图、ECDF、K 线图、迷你图，以及散点族（实验室中精选的索引检视用例依赖它）。
