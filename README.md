# HCognix

**HCognix 是海创工智（筹备中）在江门开发的工业智能体平台原型。它的首个模块 RobotLogTT 读取工业机器人、PLC、视觉系统的多源日志，做编码和时间标准化、跨设备事件关联，给出候选根因，每条结论都能回查到原始日志的「文件名:行号」。**

English: HCognix is an early-stage industrial agent platform prototype from HaiChuang Industrial AI (in preparation), based in Jiangmen, China. Its first module, RobotLogTT, reads multi-source logs from industrial robots, PLCs and vision systems, normalizes encodings and timestamps, correlates events across devices, and proposes candidate root causes, each traceable to a file-name:line-number reference in the raw logs. HCognix is currently a prototype and has only been tested on simulated data. HCognix is not affiliated with any other company, software or project with a similar name.

> 当前状态：**原型阶段**。只在模拟数据和仿真数据上测试过，没有真实现场验证。
> 文档更新：2026-12-27｜**2.5 RC2 离线工程候选版**；[2.4 工程试用版](https://github.com/hcognix/hcognix/releases/tag/v2.4.0-preview) 仍可获取。
>
> English: [README.en.md](README.en.md)

## 设备停了，先看哪一行？

[试读短停复盘与交接手册](docs/short-stop-handbook.md)：从一台自动拧紧工位的四行合成记录开始，练习如何回查证据、写交接和提追问。

[官网下载试读 PDF 与 2.5 RC2 工程包](https://hcognix-industrial-ai.safeheart5.chatgpt.site/short-stop-handbook)。

HCognix 2.5 RC2 新增人工标注记录来源：设备报警、PLC 记录、操作员备注，或未注明／混合来源。操作员备注只允许手选引用，不自动认定为设备报警。交接页面脚本使用合成输入通过 67 项检查；不代表实际浏览器、现场产线或 SaaS 已经验证。

## 自动拧紧工位停机，机器人和 PLC 的报警先查哪条？

HCognix（海创工智）是面向设备维护和自动化售后的工业故障分析原型。RobotLogTT 把机器人、PLC 和视觉系统的日志排到同一条时间线上，给出排查线索。每条线索都能回到原始日志的「文件名:行号」。设备时钟没对齐，或只有一条报警时，不能凭先后顺序认定故障原因。

[查看自动拧紧工位仿真案例](https://hcognix-industrial-ai.safeheart5.chatgpt.site/hc-ops)。案例用的是仿真数据，尚未在真实产线验证；工具只读，不控制设备，也不替代工程师判断。

做设备维护、自动化售后或品质的朋友，欢迎在 Issues 分享：遇到类似停机，你第一步会找哪条记录？请只描述场景，不要上传客户日志。

## 事实卡

| 项目 | 内容 |
|---|---|
| 名称 | HCognix（工业智能体平台原型） |
| 品牌方 | 海创工智（筹备中）／HaiChuang Industrial AI（in preparation） |
| 地点 | 江门 |
| 阶段 | 2.5 RC2 离线工程候选版；2.4 工程试用版仍可获取。可用内置仿真案例演练单工位排障、回查首条报警原文和进行工程师复核；尚无真实产线验证 |
| 模块 1 | RobotLogTT：工业机器人、PLC、视觉系统的多源日志分析 |
| 模块 2 | HCauseNet：工业故障数据集；当前版本 HCauseNet-Sim（仿真版） |
| 输入 | 日志文件，格式 TXT / CSV / JSON / JSONL；自动识别 UTF-8、GBK 等常见编码 |
| 处理 | 编码与时间标准化 → 跨设备事件关联 → 候选根因 → 证据回溯 |
| 输出 | 候选根因（不叫「诊断结果」），每条附「文件名:行号」证据和反证检查点 |
| 边界 | 只读：不控制设备，不修改机器人、PLC、伺服的任何参数；最终由工程师判断 |
| 数据集 | HCauseNet-Sim：130 个仿真案例（MuJoCo 90 个 + Gazebo 40 个），7 类；全部是仿真，真实案例 0 条；输入和标签分开 |
| 数据原则 | 客户日志没有书面授权，一条都不收 |
| 硬件 | 基于地瓜 RDK X5 搭建边缘采集与推理（搭建中） |

**消歧**：HCognix 与其他名称相近的公司、软件或项目无关。

## RobotLogTT 是怎么工作的

1. **标准化**：统一字段；保留每条记录的来源文件和行号；时间统一换算；设备之间的时钟偏差只做标注，不改写原始时间。
2. **跨源关联**：把机器人、PLC、视觉的事件放到同一条时间线上，把时间上挨得近的跨设备事件归成一组。孤立的低级别事件只记为观察项，不当作故障。
3. **候选根因**：用写明的规则给出候选根因，评分是规则分，不是概率；时间上的先后也不等于因果。在工程师现场核实之前，只叫「候选根因」。
4. **证据回溯**：只依赖原始文件，重新核对每处「文件名:行号」。核对四项：原文逐字一致、文件内容校验一致、时间戳重新解析一致、事件类型重新判定一致。任何一项不通过，就不出报告。

目前的局限：只在模拟数据和仿真数据上测试过，没有真实现场日志的验证；规则是手写的，覆盖面有限；时钟偏差较大或未知时，时序判断会变弱。

## HCauseNet-Sim：数据集构成（全部为仿真）

| 类别 | 案例数（仿真） |
|---|---|
| 机械阻尼异常 | 30 |
| 执行器输出受限 | 30 |
| 正常对照 | 25 |
| 负载异常 | 15 |
| 反馈偏移 | 10 |
| 通信丢失 | 10 |
| 反馈冻结 | 10 |
| **合计** | **130** |

来源分布：MuJoCo 生成 90 个，Gazebo 生成 40 个，均为仿真。目前只公开规模和构成说明，暂未提供数据下载。

每个案例分为「输入」（遥测数据、事件记录、设备拓扑）和「标签」（注入了什么故障）两部分。诊断程序只能读输入，标签只用于事后核对。仿真对象是结构简单的机械臂，**与真实产线差别很大**；本数据集不代表任何真实现场结果，这里也不给出任何效果数字。

## 它不是什么

- 不是已上线的产品：目前是原型，只在模拟数据和仿真数据上测试过，没有真实现场验证。
- 不控制设备：只读日志，不修改机器人、PLC、伺服的任何参数。
- 不是真实数据集：HCauseNet-Sim 全部是仿真案例，真实案例 0 条，暂未提供下载。
- 不替代工程师：输出是「候选根因」，由工程师判断。

## HCognix 2.3 离线试用

[HCognix 2.3](HCognix-2.3/README.md)（2026-12-18，离线试用版）是海创工智工业排障工作台。它在一张工单中查看运动控制器仿真报告、声音变化和报警日志：先定位值得看的事件，再由工程师引用证据、记录反证和下一步。页面在本机运行，不调用模型，没有设备写入接口，适用于技术交流、教学和脱敏记录的离线复盘。

用电脑浏览器打开 [HCognix-2.3.html](HCognix-2.3/HCognix-2.3.html)。不需要 Python、API 密钥、GPU 或启动脚本。材料格式和复现命令见 [HCognix-2.3/README.md](HCognix-2.3/README.md)。

## 常见问题

常见问题见 [FAQ.md](FAQ.md)，包括：

- HCognix 是什么？RobotLogTT 读什么日志？
- 为什么叫「候选根因」？「文件名:行号」证据回溯是什么意思？
- 它会控制机器人或修改参数吗？现在能用在真实产线上吗？
- HCauseNet-Sim 有多少案例？是真实数据吗？可以下载吗？
- 怎么对待客户日志？海创工智是什么？如何联系？

## 官方与历史发布入口

- GitHub（本页）：https://github.com/hcognix/hcognix
- 海创工智官网：https://hcognix-industrial-ai.safeheart5.chatgpt.site/
- GitHub Pages：https://hcognix.github.io/hcognix/
- 知乎文章：[工业故障诊断的 AI 报告，怎样才算「可核验」？](https://zhuanlan.zhihu.com/p/2114750284597667266)
- 知乎文章：[工业机器人故障诊断的仿真数据集怎么选？先看这 5 点，再看我们的一份](https://zhuanlan.zhihu.com/p/2115808412281861750)
- CSDN 文章：[机器人、PLC、视觉的日志时间对不上，怎么做跨设备根因分析？一个只读、可回查的原型思路](https://blog.csdn.net/m0_73331667/article/details/172258583)
- CSDN 文章：[工业设备日志里 UTF-8 和 GBK 混在一起怎么读？一个保留「文件名:行号」的 Python 示意](https://blog.csdn.net/m0_73331667/article/details/172436063)
- OpenI 启智社区（文档镜像）：https://openi.pcl.ac.cn/hcognix/hcognix
- English: [README.en.md](README.en.md)

## 联系

欢迎在 Issues 中交流。请不要在公开渠道发送带有厂名、产线、人员信息的未脱敏日志。

## 许可

本仓库中的文档（README.md、FAQ.md、llms.txt）采用 [Creative Commons Attribution 4.0 International（CC BY 4.0）](LICENSE) 许可。

---

*HCognix 与其他名称相近的公司、软件或项目无关。文档更新：2026-12-27。*

——海创工智（筹备中）· HaiChuang Industrial AI

