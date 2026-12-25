# SIPI · DDR 仿真与报告规范

**v2.2.1　|　板级评审　|　中文离线网页**

01 每条记录占一行，窄窗口可横向滚动查看各列。固定表格随屏幕放大，可点「A＋」加大字号。04 可单独全屏。项目清单支持逐工况复核板级和全链路 TDR 的数量，详见[交付验收](docs/acceptance.md)。

[DDR 仿真规范](docs/ddr-simulation.md)　·　[报告规范](docs/report.md)　·　[共享架构与数据格式](docs/architecture.md)　·　[验收清单](docs/acceptance.md)

**先看效果**　下载 [DDR 网页演示](examples/DDR-demo.html) 后双击打开。示例使用虚构的 DDR4-2400 信号、几何和波形，供界面验收。真实工程、器件库和客户结果均不随模板发布。

## 新项目怎么用

| 你要做的事 | 从这里开始 |
|---|---|
| 规划仿真 | 按[仿真规范](docs/ddr-simulation.md)确认目标阶段，复制[工况表](templates/cases.csv)和[结果表](templates/results.csv)。PCB 评估无需 Vivado，链路初筛可以采用有来源的假设。 |
| 交付评审 | 复制[摘要模板](templates/report.md)和[最小输入](templates/report.json)。将已核对的结果转换成 JSON，生成单文件网页。 |
| 接入其他项目 | 复用 [web](web) 与 [build.py](build.py)。更换项目数据转换程序。新增对象和指标参见[通用曲线示例](examples/series.json)。 |
| 验证一致性 | 运行[检查脚本](docs/acceptance.md)，并按测试清单核对读写、眼图、球位、TDR、S21 与证据。 |

## 生成报告

使用 Python 3.10 或更高版本，在仓库根目录运行。生成器仅负责校验和显示已有数据，无需安装求解器或联网。

```sh
python examples/make_demo.py
python build.py examples/demo.json --check
python build.py examples/demo.json -o build/demo.html
python audit.py examples/demo.json --plan examples/coverage.json --html build/demo.html --strict
```

实际项目把 `examples/demo.json` 换成自己的 `private/report.json`，并将输出指向独立的项目目录。只想试用空白模板时运行 `python build.py templates/report.json -o build/starter.html`。已有其他类型曲线时可运行 `python build.py examples/series.json -o build/series.html`。

**交付前对比**　按本板拓扑预先填写[应测清单](examples/coverage.json)。[audit.py](audit.py) 对比清单、JSON 和成品网页，单列抽样图及 DQ 链路缺口。首次交付或改版时还要做[浏览器逐行检查和原始样本回查](docs/acceptance.md)。同一界面允许不同板卡使用各自的模型、阻抗、速率和评审依据。

## 统一的网页操作

| 章节 | 关键行为 |
|---|---|
| **01 通路筛选** | 固定在顶部，默认按 DQ 显示读写各最差两项。按组、层和方向筛选。每个结果右侧给参考值。↑ ↓ 联动下方通路。 |
| **02 眼图回放** | 逐位或叠加。保留橙色参考线，蓝色十字测量 ΔX 与 ΔY。← → 切换，空格播放，F 全屏。 |
| **03 PCB 三维通路** | 走线、换层、残桩、参考面与邻近地孔。可旋转、放大和定位。 |
| **04 TDR 阻抗测试** | 同端接全链路与仅 PCB 对照，显示极值、首返分区和 mm / mil。可全屏，游标同步到 03。 |
| **05 S21 正向传输** | 固定纵轴，浅橙色标注发送边沿估算频带。可导出当前通路 CSV。 |
| **06 复核记录** | 覆盖、判定、证据、模型限制和下一步。未完成验证保留 OPEN。 |

**数据边界**　只读取明确指定的输入。未确认配置工程与硬件版本对应时，不自动查找、引用或对比其他工程。网页会内嵌输入数据。项目文件请放在受控目录，`private/` 和 `build/` 默认不纳入 Git。
