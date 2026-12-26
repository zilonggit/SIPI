# SIPI 报告维护约定

- DDR 评价以[审核标准](docs/review-method.md)为准。保持“DDR 仿真”和“DDR 仿真审核”同级。更新判据时同步维护共享计算、边界测试和操作指南。工程初筛与硬限分开，复测同时列出持续、消除和新增风险。用 `node tests/evaluation.cjs` 和 `node tests/ui.cjs examples/DDR-demo.html --review` 验证。

- 新增仿真报告时，先阅读 [DDR 仿真规范](docs/ddr-simulation.md)、[网页报告规范](docs/report.md) 和 [共享架构](docs/architecture.md)。通用项目复用页面框架，按项目定义专用指标与单位。
- 用明确指定并确认版本的输入。缺少工程时保留假设与缺口，不自动搜索附近的 Vivado 工程。未经确认的工程不用于球位判定。
- 每个启用的同步功能按物理线、方向、接收点和工况拆行，独立与多线结果配对。DQS、CK 成对激励，P、N 各有单端图并另存差分图。辅助事件有依据才标 NA。
- 共享项目只维护数据。先独立规划 coverage.json，再导出 report.json，执行 `python sipi.py link 报告目录`。项目不得自行拼装界面或在构建后改写网页。共享源码改动后运行 `python sipi.py publish`，提交 dist/sipi.js 及合成演示，验证 `node tests/shared.cjs`。本地入口刷新更新，快照按需重新导出。
- 复用 `web/`、`build.py` 和 schema 1。项目适配放在数据转换层。优先维护共享组件，让所有报告获得相同的交互。保留 01 统一筛选及 02 至 05 同步切换。
- 真实输入与生成报告放在项目受控目录。仓库演示仅用合成数据。修改模板后用 `python examples/make_demo.py` 和 `python build.py examples/demo.json -o examples/DDR-demo.html` 重建示例，按 [验收清单](docs/acceptance.md) 回归。
- DDR 交付时按设计清点 `coverage.json`，用 `audit.py` 比对交付清单、JSON 与网页，再做 `tests/ui.cjs --walk` 逐行检查。区分板级和全链路、基线和对照、统计与展示轨迹。记录缺口及依据，勿将模板通过等同于仿真通过。
