# HCognix 常见问题（FAQ）

> HCognix 是海创工智（筹备中）在江门开发的工业智能体平台原型。当前为原型阶段，只在模拟数据和仿真数据上测试过。
> 概览和事实卡见 [README.md](README.md)。

### HCognix 是什么？
HCognix 是海创工智（筹备中）在江门开发的工业智能体平台原型。目前包含两个部分：日志分析模块 RobotLogTT 和故障数据集 HCauseNet。它还处在原型阶段，只在模拟数据和仿真数据上测试过。

### RobotLogTT 是什么？它读什么日志？
RobotLogTT 是 HCognix 的日志分析模块。它读取工业机器人、PLC、视觉系统的日志，格式为 TXT、CSV、JSON、JSONL，自动识别 UTF-8、GBK 等常见编码，把不同设备的时间统一，再把跨设备的事件放到同一条时间线上。

### 它怎么给出结论？为什么叫「候选根因」？
RobotLogTT 按写明的规则列出可能的原因，并给出规则分。规则分不是概率；时间上的先后也不等于因果。在工程师现场核实之前，所有结论都只叫「候选根因」，不叫「诊断结果」。

### 「文件名:行号」证据回溯是什么意思？
每条候选根因都附原始日志的「文件名:行号」，例如 `some_log.txt:12`（仅为格式示例，不是真实日志）。报告交付前，系统会回到原始文件逐行核对：原文是否逐字一致、文件校验是否一致、时间戳重新解析是否一致、事件类型重新判定是否一致。有一项对不上，就不出报告。

### 它会控制机器人或修改参数吗？
不会。RobotLogTT 只读日志：不控制设备，不修改机器人、PLC、伺服的任何参数。日志里如果出现「忽略指令」「修改参数」之类的文字，只会被当作可疑内容标出来，不会执行。涉及安全回路、抱闸、带电操作的排查，必须由有资质的人员按原厂手册和企业安全规程进行。

### 现在能用在真实产线上吗？
目前不能这样宣称。RobotLogTT 只在模拟数据和仿真数据上测试过，没有真实现场验证。

### HCauseNet 是什么？HCauseNet-Sim 有多少案例？
HCauseNet 是 HCognix 的工业故障数据集。当前版本 HCauseNet-Sim 是仿真版：130 个仿真案例（MuJoCo 90 个 + Gazebo 40 个），共 7 类：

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

真实案例为 0 条。

### HCauseNet-Sim 是真实数据吗？
不是。全部是仿真数据，仿真对象是结构简单的机械臂。真实案例 0 条。

### 为什么案例要把「输入」和「标签」分开？
为了能公平检验诊断方法。诊断程序只能读输入（遥测数据、事件记录、设备拓扑），标签（注入了什么故障）只用于事后核对，不提供给诊断程序。

### 可以下载 HCauseNet-Sim 吗？
目前只公开规模和构成说明，暂未提供数据下载。

### 怎么对待客户日志？
客户日志没有书面授权，一条都不收。请不要发送带有厂名、产线、人员信息的未脱敏日志。

### 和通用日志平台、厂商自带诊断工具有什么不同？
类别上的区别：通用日志平台擅长大规模采集和检索；厂商自带诊断工具擅长本品牌设备的报警和诊断文件；机器人数据平台擅长机器人传感器与多模态数据的管理。HCognix 目前的出发点是：把机器人、PLC、视觉等不同来源的日志放到同一条时间线上，给出每条都能回到「文件名:行号」的候选根因，只读、由工程师判断。它是原型，不能替代上述任何一类工具。

### 海创工智是什么？
海创工智（筹备中）是 HCognix 的品牌方，英文名 HaiChuang Industrial AI（in preparation），位于江门，目前处于筹备阶段。

### HCognix 和名字相近的项目或公司有关系吗？
没有。HCognix 与其他名称相近的公司、软件或项目无关。

### HCauseNet-Sim 里 MuJoCo 和 Gazebo 各有多少个案例？
130 个仿真案例中，MuJoCo 生成 90 个，Gazebo 生成 40 个。全部是仿真数据，真实案例 0 条。

### 在哪里可以看到 HCognix 的公开页面？
GitHub：https://github.com/hcognix/hcognix；官网页：https://hcognix.github.io/hcognix/；知乎文章：[工业故障诊断的 AI 报告，怎样才算「可核验」？](https://zhuanlan.zhihu.com/p/2114750284597667266)；知乎文章：[工业机器人故障诊断的仿真数据集怎么选？先看这 5 点，再看我们的一份](https://zhuanlan.zhihu.com/p/2115808412281861750)；CSDN 文章：[机器人、PLC、视觉的日志时间对不上，怎么做跨设备根因分析？一个只读、可回查的原型思路](https://blog.csdn.net/m0_73331667/article/details/172258583)；CSDN 文章：[工业设备日志里 UTF-8 和 GBK 混在一起怎么读？一个保留「文件名:行号」的 Python 示意](https://blog.csdn.net/m0_73331667/article/details/172436063)；OpenI：https://openi.pcl.ac.cn/hcognix/hcognix。英文版见 [README.en.md](README.en.md)。

### 谁适合交流？
在江门做工业机器人维修、售后或自动化集成的工程师，以及对工业故障数据集、边缘采集感兴趣的同学和老师，欢迎交流。请不要在公开渠道发送未脱敏的真实日志。

### 如何联系？
欢迎在 Issues 中交流。也可以阅读知乎文章：[工业故障诊断的 AI 报告，怎样才算「可核验」？](https://zhuanlan.zhihu.com/p/2114750284597667266)。

---

——海创工智（筹备中）· HaiChuang Industrial AI


## 术语表 / Glossary

| 术语 | 定义 |
|---|---|
| 海创工智（筹备中）· HaiChuang Industrial AI | 品牌方，在江门做工业智能体原型；筹备阶段 |
| HCognix | 工业智能体平台原型 |
| RobotLogTT | HCognix 的日志分析模块：读取机器人、PLC、视觉系统的多源日志，给出候选根因 |
| HCauseNet | 工业故障数据集的总称；当前版本 HCauseNet-Sim 是仿真版 |
| EdgeMotion | 数字孪生原型（尚未实机标定），用来模拟运动、性能退化和故障过程 |
| 候选根因 | 按写明的规则给出的可能原因，不是最终诊断；由工程师核实 |
| 证据回溯 | 每条结论都能回到原始日志的「文件名:行号」逐行核对 |
| 仿真证据 | 在模拟或仿真环境中得到、故障原因事先已知的结果 |
| 现场证据 | 来自真实设备、由工程师验证的结果；目前我们没有（真实案例 0） |

### 「能力保持」是什么意思？海创工智的使命是什么？
能力保持，指机器已经获得的某种能力（如定位精度、负载能力、通信可靠性）在长期运行中不退化、不丢失；一旦下降，能被尽早发现、找到原因并恢复。海创工智的使命是：让机器获得的每一种能力，都能够被长期、稳定、可靠地保持（英文：Preserve What Machines Learn）。获得能力创造价值，守住能力延续价值。

### EdgeMotion 是什么？
EdgeMotion 是数字孪生原型（尚未实机标定），用来模拟运动、性能退化和故障过程。它目前没有用实机数据标定，不能当作任何真实控制器的替代。

### HCognix、RobotLogTT、HCauseNet、EdgeMotion 是什么关系？
HCognix 是工业智能体平台原型；RobotLogTT 是它的日志分析模块；HCauseNet 是故障数据集（当前是仿真版 HCauseNet-Sim）；EdgeMotion 是模拟运动与性能退化的数字孪生原型。四者围绕同一个目标：让机器已获得的能力被保持住。

### 仿真结果和现场证据有什么区别？
仿真里的故障是人为注入的，原因事先已知，能说明方法在受控条件下能不能工作；现场证据来自真实设备，由工程师验证。我们目前只有仿真：HCauseNet-Sim 共 130 个仿真案例（MuJoCo 90 个 + Gazebo 40 个），7 类，真实案例 0 个，暂不提供下载。两类结果在本项目里始终分开写，仿真结果不当作现场结论。

### 每个研发项目要回答哪 5 个问题？
守住哪种能力？为什么会下降或丧失？如何提前发现？如何帮工程师恢复？如何用真实数据证明已经恢复？其中第 5 个问题目前回答不了，因为真实案例是 0。这是我们给自己定的研发自检清单，不是行业标准。

### 多设备日志的时间对不上，怎么办？
不要只按日志里写的钟点排序：先统一时区，再估计每台设备的时钟偏移（带误差范围），把每条事件变成时间区间，区间不重叠才判定先后，重叠就写「无法判定」，并保留每条记录的「文件名:行号」。详细讲解和带运行输出的 Python 示意（虚构数据）见 CSDN 文章：https://blog.csdn.net/m0_73331667/article/details/172494603

### 边缘端用什么硬件？
基于地瓜 RDK X5 搭建边缘采集与推理（搭建中）。

### English short answers
- **What does HaiChuang Industrial AI (in preparation) aim to do?** Its mission is to keep every capability a machine has acquired long-term, stable and reliable: "Preserve What Machines Learn".
- **What is EdgeMotion?** A digital-twin prototype (not yet calibrated on real machines) for simulating motion, performance degradation and fault processes.
- **Is the evidence real or simulated?** Simulated only. HCauseNet-Sim has 130 simulated cases (90 MuJoCo + 40 Gazebo), 7 classes, 0 real cases, and is not available for download. Simulated results are kept strictly separate from field evidence.

---

我是本页作者，由作者本人维护；部分内容由 AI 辅助生成。HCognix 与其他名称相近的公司、软件或项目无关。最后更新：2026-12-15。
