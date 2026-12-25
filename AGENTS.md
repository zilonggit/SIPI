# SIPI 报告维护约定

- 新增仿真报告时，先阅读 [DDR 仿真规范](docs/ddr-simulation.md)、[网页报告规范](docs/report.md) 和 [共享架构](docs/architecture.md)。通用项目复用页面框架，按项目定义专用指标与单位。
- 用明确指定并确认版本的输入。缺少工程时保留假设与缺口，不自动搜索附近的 Vivado 工程。未经确认的工程不用于球位判定。
- 复用 `web/`、`build.py` 和 schema 1。项目适配放在数据转换层。优先维护共享组件，让所有报告获得相同的交互。保留 01 统一筛选及 02 至 05 同步切换。
- 真实输入与生成报告放在项目受控目录。仓库演示仅用合成数据。修改模板后用 `python examples/make_demo.py` 和 `python build.py examples/demo.json -o examples/DDR-demo.html` 重建示例，按 [验收清单](docs/acceptance.md) 回归。
