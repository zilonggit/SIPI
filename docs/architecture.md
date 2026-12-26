# 共享架构与数据接入

**SIPI v3.3 · 数据格式 schema 1**　[离线演示](../examples/DDR-demo.html) · [最小输入](../templates/report.json) · [完整数据生成示例](../examples/make_demo.py)

新项目只需编写从求解器导出文件到 `report.json` 的转换程序。网页统一使用本仓库的模板和生成器。这样更换板卡、层数、通道数和速率时，不必复制一份网页再逐处改数字。

```mermaid
flowchart LR
 A[受控仿真或测量结果] --> B[项目转换程序]
 B --> C[report.json]
 C --> D[sipi.py link]
 P[coverage.json 应测清单] --> D
 E[web 共享源码] -->|publish| U[dist/sipi.js]
 E -->|build.py| D
 D --> L[index.html 项目入口]
 D --> Q[review.html 审核入口]
 Q -->|定位审核页| L
 U -->|本地加载| L
 D --> F[offline.html 交付快照]
 D --> O[open.csv]
 L --> G[01 选择记录]
 F --> G
 G --> H[02 眼图或通用曲线]
 G --> I[03 三维]
 G --> J[04 TDR]
 G --> K[05 S21]
 J -->|板级游标位置| I
 G --> R[06 证据与复核]
 L --> V[DDR 仿真审核]
 F --> V
 V -->|定向回看| G
```

**审核与仿真共用输入。** `web/evaluate.js` 从原始值计算 14 项结果，再由 `reviewFocus` 合并优先事项并给出验证建议。原始结果和签核状态保持独立。`web/inspection.js` 管理筛选、回看和导出，`web/inspection.css` 复用报告配色。06 和顶部状态引用同一次核算。详见[数据字段与规则](review-method.md)。独立应测清单经 `audit.py` 核对后才由 `sipi.py link` 绑定。保留 schema 1 兼容性，缺少扩展数据时说明缺口。

## 1. 接入步骤

1. 从明确指定的仿真批次读取已有结果。给物理路径、工况、记录、眼图各自分配稳定 ID。一个板版一份报告。保留原始精度。项目转换程序负责单位、采样参考和方向转换，保存输入文件校验值。
2. 用 `cases.csv` 登记工况，用 `results.csv` 保存逐项依据。两张表是可审计的明细，不能单独提供完整波形和几何。按下表生成 JSON。没有的字段按规则省略，缺口写入复核项。生成器不扫描其他工程，不读取外部图片，不连接求解器。
3. 在仓库根目录执行以下命令。示例使用 Python 3.10 及以上版本，只依赖标准库。

```sh
python build.py private/report.json --check
python sipi.py link private
python audit.py private/report.json --plan private/coverage.json --html private/index.html
python audit.py private/report.json --plan private/coverage.json --html private/offline.html
```

4. 对照[验收清单](acceptance.md)复查。交付 HTML、摘要、CSV 和允许交付的证据。网页包含嵌入数据，按原始结果相同的权限管理。仅可公开共享模板与合成演示。

### 一处维护、多项目加载

[sipi.py](../sipi.py) 管理本机已登记目录。修改数据只需对目标项目执行 `link`。修改界面只需在仓库中维护 `web/` 并执行一次 `python sipi.py publish`，刷新引用该仓库的 `index.html`。共享文件仅含界面，采用临时文件写完后替换。每个入口内嵌本项目的数据副本，按相对路径引用框架，跨盘时使用 file URI。日常查看不读取项目目录中的其他文件、不启服务、不发网络请求。目录相对位置变化时重新 `link`。

| 命令 | 职责 |
|---|---|
| `python sipi.py init DIR` | 新建含合成数据的接入样例，拒绝覆盖非空目录 |
| `python sipi.py link DIR` | 读取该目录的输入，校验后生成共享入口、自包含快照、缺口 CSV，并登记路径 |
| `python sipi.py publish` | 用同一套 HTML、CSS 和 JS 打包不含项目数据的公共界面到 `dist/sipi.js`，所有入口刷新生效 |
| `python sipi.py list`、`python sipi.py unlink DIR` | 列出目录或取消批量重建登记。移除登记后现有共享入口仍会加载框架 |
| `python sipi.py refresh` | 从已登记目录的最新 JSON 重新生成入口和交付快照。已发送的副本或压缩包无需改动 |
| `python build.py INPUT -o OUT.html` | 保留原来的单文件打包接口，适合历史数据和临时预览。单独执行不会建立共享引用 |

登记表 `private/projects.json` 仅留本机。共享代码和演示可提交 Git，真实输入、登记表、快照、截图一律留在受控位置。历史页面必须先转换数据并接入。发布完成后分发仓库新版本，其他电脑更新本地仓库才能看到改版。需要冻结版时保存 `offline.html` 及校验值。旧快照以对应发布版本复核。

## 2. JSON 字段速查

使用 UTF-8。ID 是区分大小写的非空字符串。数值使用有限十进制数，枚举按表中拼写。文本使用纯文本，标签不能包含控制字符、尖括号、单双引号或 &，比较符可用 ≥、≤。JSON 键名不得重复。下表中带 ? 的字段可以省略。

| 根字段 | 结构与含义 |
|---|---|
| `schema` | 整数 1 |
| `meta` | title、revision、tool、profile、mode、notice、rateMTs、limitations?。DDR 报告 profile 取 DDR，必须填实际速率。limitations 是字符串数组。mode 取 demo、screen 或 review。 |
| `meta.screen?` | ui、mv、source，分别为 DQ 窗口占比下限、单边 mV 下限和建议依据。省略时仅用同类统计对照，不标偏低。 |
| `meta.configuration?` | project、revision、confirmation。只有指定并确认对应关系后才填写，缺少时拒绝行级 pinCheck。生成器无法替代版本确认。 |
| `stack?` | depthMm 为从顶层到末层严格递增的铜层中心深度。planes? 为参考面层号数组。z0Ohm? 按层号字符串索引截面 Ω。targetOhm? 为制板上下限数组，提供时必填 targetSource。 |
| `cases` | 工况 ID 到工况的映射。direction、settings、evidence 必填，另可给 reverse、rise20to80Ps 和 edgeSource。方向 Read 从 B 到 A，Write 从 A 到 B，其他方向默认 A 到 B，可用 reverse 指定。提供边沿时须给来源。 |
| `paths` | 物理路径 ID 到路径的映射。同一网到不同颗粒、不同差分腿各有自己的 ID。 |
| `rows` | 记录数组。每项必填 id、path、case。每对 path 和 case 至多一行。另可给 eye、pair、windowPs、marginMv、tdr、s21、series、metrics、pinCheck、note。无数据时至少用 note 说明缺口。 |
| `eyes?` | 眼图 ID 到对齐波形或 PNG 的映射。每张图应有引用。 |
| `groups?` | DQ 组数组。每项包含唯一 id、成员记录 ID 数组 members、左右限制记录 ID 数组 left 和 right、电压限制记录 ID weak、windowPs、marginMv、eye 或 note。 |
| `review` | 复核项数组。每项写 item、status、source。正式 PASS 或 FAIL 要有 limit 和 evidence。FAIL、OPEN、NA 写 action。状态由评审方提供，页面只负责汇总。 |

`case` 对应工况 ID。CSV 的 READ、WRITE 分别映射为 Read 和 Write。固定用 A 端保存控制器球位，B 端保存器件球位，不要随读写倒置几何。不同 Rank、方向、ODT、样本、工艺角或仪器参考条件要分工况 ID。类型优先使用 DQ、DM、DBI、DQS、ADDR、CMD、CK、AUX、ECC。未激励功能不生成假眼图。

### DDR 逐线工况

`cases` 中每个工况保留方向、设置、依据和边沿。新接入项目另填 `drive`。同一对照的 `conditions` 使用相同非空条件编号，记录对应的模型、PVT、端接、码型、参考和时基。独立与多线采用可区分的求解证据。以下仅为两个工况的片段。

```json
{
  "W": {"direction":"Write","drive":"multi","conditions":"W-TYP-01","settings":"同字节及 DQS","evidence":"batch-w"},
  "WS": {"direction":"Write","drive":"solo","soloOf":"W","conditions":"W-TYP-01","settings":"目标及必要参考","evidence":"batch-ws"}
}
```

- `multi` 为同步基线，`solo` 为独立激励。同一物理路径的 `soloOf` 回指基线工况。由路径、接收端、基线、功能及极性确定唯一配对。不同独立批次可覆盖同一基线的不同通路。组叠加只来自同时激励的一批。
- `variant` 单列其他专项工况。纯无源工况用 `passive`，行上填写 `passive: true` 与 `note`，禁填功能眼图。仅对已确认不适用的 AUX 行填有依据的 `naReason`，其余保留 OPEN。
- DM、DBI 共用几何时设置每行 `role`。同步单端线每条记录使用自己的 `eye`、`windowPs` 和 `marginMv`。差分记录用 `leg` 指定 P 或 N，用 `legEye` 指向该腿单端波形，`pair` 和 `eye` 指向同对及同端的 P−N 结果。三图的时基、相位和轨迹顺序一致。差分过零、脉宽和共模等放入 `metrics`。
- 复核计划见 [coverage.json](../examples/coverage.json)。`routes` 用路径 ID 索引 `signal, side, group, a, b, cases`，其中 `cases` 映射工况 ID 到功能。另用 `drives` 将工况映射到 `multi`、`solo:W`、`variant` 或 `passive` 等实际值。清单由设计输入独立生成。若未求解，仍按应测清单保留通路、行和原因。
- 旧版 schema 1 可用单文件接口预览。缺少逐线清单或功能证据的旧版报告须补齐后才可按完整交付验收。其他仿真按专项 profile 接入，保留共享入口和公共联动逻辑。

### 路径与几何

| 字段 | 约定 |
|---|---|
| kind、signal、side、group | 信号类别、信号名、侧别和组号。group 在侧别内区分 Rank 和字节。 |
| a、b | 按“器件.球位”填写，或填写通用起点、测点。 |
| points? | 按 A 到 B 顺序给出 [X毫米, Y毫米, 层号, 进入此点的线宽mil]。首点和垂直孔段宽度填 0。层从 1 开始。换层时相邻两点 XY 相同。 |
| vias? | 按换层顺序一孔一条。drillMil? 表示钻径，span? 为孔实际起止层号，gnd? 最多标出两个邻孔 [X毫米, Y毫米, 是否端口参考地]。跨度缺失时不推断残桩。 |
| delayPs?、packagePs? | PCB 单程群延时及 [A端, B端] 两端封装单程延时。提供封装延时必须有板级延时。板厚倍率不参与换算。 |

### 眼图与曲线

v3.3 兼容 schema 1。接入 DDR 工程时先核对这些字段，再跑[验收](acceptance.md)。

| 字段 | 使用约定 |
|---|---|
| `rows[].role` | 可选，物理 kind 为 DM 或 DBI 的复用线可按工况指定 DM 或 DBI。DM 只用于 Write。保留原始网络名与引脚，功能列、搜索和复核按工况区分。 |
| `rows[].passive` | 仅无源记录设为 true。注明 note，省略 eye、windowPs 和 marginMv。仍可提供 tdr、s21、series。即使所属工况有上升沿也不画阴影。 |
| `eyes[id].decisionMv` | 可选，严格双门限 [VIL, VIH]，须夹住 vrefMv，另填 decisionSource。此口径下 marginMv 是相对两侧门限的最差单边裕量，要求大于零。仅有中心 Vref 时省略该字段。 |
| `eyes[id].tracesMv` | 统计 UI 数记在 intervals，轨迹数取数组长度。尽量保留所有 UI。若导入 PNG，直接在图上标出抽样方式、门限与轨迹数。 |
| `rows[].s21.linkLabel` | 提供 linkDb 时可指定曲线名以区分带载电压传递与重归一化功率波 S 参数。端接和参考面记录在 ports、工况及原始证据中。 |
| `rows[].series` | DDR 的反射等附加曲线放在 04 折叠区。非 DDR 通用项目的主曲线仍放在 02。 |

设置 DQ 初筛依据后才开放参考值调整。四个量需分别接入，即 `tdr.boardOhm`、`tdr.linkOhm`、`s21.db`、`s21.linkDb`。有原始 50 Ω 扫频数据时保留原件。只有参考面、时间及负载条件可对比时才传入同图曲线。缺项用复核记录说明。不要用 0、复制曲线或换标签补齐。

- **单线**　每条启用的同步单端线每方向、每接收端和工况独立绑定 eye。windowPs 和 marginMv 成对提供。组窗口由转换程序按同一参考求交集，不能复制最窄单线。组左右界和最差电压可来自不同位。组切换单线仅更新当前定位，不改变组指标。
- **差分**　同对 P/N 两行各有不同 legEye，标相同 pair 和差分 eye，保持同工况、同接收器、同一组。差分 P−N 取 0 mV 参考，三维几何分别提供。
- **眼图数据**　ref、uiPs、minMv、maxMv、phasePs、vrefMv、intervals 依次记录采样参考、周期、纵轴两端、采样相位、门限和有效 UI 数。tracesMv 为已对齐的多条电压数组，每条等间距覆盖 −0.75 到 +0.75 UI。也可提供 png 字段，内容为不含前缀的 Base64 PNG，880×386 像素，画图区左上 (74.5,32.5)，右下 (849.5,331.5)，图中包含原参考虚线。仅用一种方式。其他图片需先校准坐标，禁止直接拉伸套用。
- **tdr**　timePs 严格递增且包含入射前后范围，boardOhm 和 linkOhm 至少一条，均与时间等长。refOhm 是探头阻抗，stepPs 是等效阶跃 10%–90% 时间。只有板级曲线、几何和延时齐全才给出定位。两探测面各自以入射为零点。可加 `load` 文本描述接收负载或端接网络，`multiDrop` 布尔值表示多接收点共用发送端反射。按选中分支记录几何和延时。
- **tdr.method**　可选文本。在 04 的折叠说明中给出频率范围、阶跃处理、采样步长、封装计算和模型边界。CSV 保留探头、负载、参考面和阶跃时间。
- **视图状态**　表格放大、固定模式和 04 全屏只调整布局，不改变记录或数值。缩放后按实际画布重新投影游标。板级距离按时间和未放大的三维中心线计算。
- **s21**　ghz 严格递增，db 是 PCB 正向传输 dB。可选 linkDb 为带载传输，数组都与频率等长。ports 明示参考阻抗及其他端口条件。可选 markerGhz 覆盖频率标线基频。数据类默认取 rateMTs / 2000 GHz。
- **通用指标**　metrics 是由 label、value、unit、reference、source 组成的数组。第一个指标可用于通用表排序，排序时保证同类同量纲。series 可给出 title、xUnit、yUnit、x、y，X 严格递增。相同标题和单位共用 Y 范围。见[两测点示例](../examples/series.json)。

### 差分过零样本

差分眼图可增填 `eyes[id].crossing`。建立固定的时间基准，记录对齐前的每次差分过零。单对与多线采用同一接收端、同一方向和同一参考时刻。禁止从已逐沿对齐的眼图反推偏差或根据峰峰值补造样本。没有原始采样时隐藏该图。

| 字段 | 内容 |
|---|---|
| `ref`、`edges` | 零时刻说明及采样沿，取 `rise`、`fall` 或 `both` |
| `offsetPs[i]` | 第 i 次边沿相对同一基准的有符号过零时差 |
| `startPs[i]`、`stepPs` | 本次局部轨迹首点相对基准的时间和统一正步长，单位 ps |
| `mv[i][j]` | 第 i 条 P−N 局部轨迹第 j 个采样的电压，单位 mV。三个外层数组长度均等于 intervals |

[过零组件](../web/crossing.js) 逐次绘制原始差分轨迹和偏差散点。校验器对相邻采样点线性插值，检查给定时刻的零点残差小于 0.001 mV。请保留足够精度。多线、单对并排时共用坐标范围。

## 3. 维护共享组件

| 文件 | 维护边界 |
|---|---|
| [build.py](../build.py) | 检查引用、单位字段、数组形状、分组和眼图复用，按固定顺序嵌入 CSS、JS、JSON。 |
| [audit.py](../audit.py) | 比对独立数量计划、交付 JSON 和模板重建页面，列出 DQ 对照缺口及轨迹抽样提示。 |
| [shell.html](../web/shell.html)、[style.css](../web/style.css)、[filters.css](../web/filters.css)、[bus.css](../web/bus.css)、[shared.css](../web/shared.css)、[sizing.css](../web/sizing.css) | 单一页面框架、配色、尺寸、固定表格、折叠区和窄屏响应。 |
| [core.js](../web/core.js)、[selection.js](../web/selection.js)、[menu.js](../web/menu.js) | 标准化、筛选、排名和单一选择状态。所有入口汇入 selectRow，子图只读取 current 和 sel。 |
| [drive.js](../web/drive.js)、[drive.css](../web/drive.css) | 01 激励筛选、逐线与成对观测、并排差值及 06 覆盖统计。 |
| [eyes.js](../web/eyes.js)、[ruler.js](../web/ruler.js) | 波形、参考线、像素到工程单位换算、A/B 游标。 |
| [board.js](../web/board.js)、[locator.js](../web/locator.js) | Canvas 投影、过孔、地孔、路径累计弧长与板级游标。 |
| [plot.js](../web/plot.js)、[channels.js](../web/channels.js) | SVG 曲线、全局刻度、频带、悬停、对比与 CSV。 |
| [runtime.js](../web/runtime.js) | 固定、回放、快捷键、全屏和尺寸变化。 |

新类型先定义对象、方向、主指标及参考依据，使用同一页头、01、02 的通用曲线和 06。仅在有相应数据时启用 03 至 05。需要专用图表时沿用当前记录 ID 和公共绘图函数，新增测试覆盖切换及无数据状态。不要把 DDR 阈值、UI 或端接解释套到其他对象。接口不兼容变更时递增 schema，模板版本单独标注。
