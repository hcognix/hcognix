# 运动报告接入与复核

从 AxisFlow 0.1 导出运行报告，或从 EdgeMotion 3.1 导出单次全轴报告或 batch31 批次报告。选择 JSON 报告后，每次只复核一条运行。三种报告都使用本地解析，无设备连接、联网、控制指令或自动复产操作。

## 先跑一次演示

打开 examples/motion 目录。以下五份文件均为仿真产物，可用于核对时间轴和分流。

| 文件 | 预期观察 |
|---|---|
| AxisFlow-AF301.json | 自动拧紧仿真，第 4 步在 1962 ms 记录 AF301。工步和确认只有时间点。 |
| EdgeMotion-AF301.json | 同一案例的全轴复核。三轴镜像只产生一条工位报警，模拟扭矩为 0.552 N·m，无持续残差段。 |
| EdgeMotion-disturbed.json | X 轴在 535–815 ms 出现一段持续残差，峰值约 0.264 mm。 |
| EdgeMotion-batch.json | holdout 和 disturbed 分开返回。前者无复核段，后者与上一例的区段一致。 |
| EdgeMotion-batch-station.json | 分别选 AF_001、AF_002、AF_003。可看到 AF301、超出标定行程、AF201 伴两轴持续残差。 |

AF301 表示模拟判据下扭矩未达到或保持不足。现有证据不足以确认具体机械原因。复核时还需独立的工艺要求、工具记录和实际检修结果。无持续残差也不能推导设备状态正常或安全。标定行程范围描述模型的适用范围，与机械硬限位不同。

## 本地调用

~~~js
const Motion = require('./core/motion.js')
const report = require('./examples/motion/EdgeMotion-batch.json')
const runs = Motion.read(report)
for (const run of runs) console.log(run.run, run.headline, run.gaps)
~~~

在浏览器中将 core/motion.js 作为普通脚本先加载，后续脚本可直接调用 Motion.read(JSON.parse(text))。建议调用方先限制文件大小，再解析 JSON，捕获整份报告的异常，并以纯文本渲染返回字段。接入层不执行输入中的文字，不保留任意原因描述、HTML 或状态标签。运行、设备及轴名称限 1–64 个字符，支持字母、数字、下划线和非首位的点号、短横线。输入必须是解析后的 JSON 对象。

| schema | 输入要求 | 指标含义 |
|---|---|---|
| axisflow.run/1 | 1 ms 仿真运行报告，工位 screw、glue 或 pick | peakMm 为 XYZ 轴最大跟随误差，其他三个指标为空。 |
| edgemotion.review/3.1 | 全轴复核，含标定运行、轴指标及 summary | peakMm 和 rmseMm 为模型残差绝对峰值和均方根。轴状态事件只覆盖命中掩码的区段，未命中掩码的非零状态另提示。 |
| edgemotion.batch/3.1 | batch31 原生 report.json，含标定、模型标识、分轴表和 runs | 每个运行独立返回。脉冲输入按原始非零状态字分段，未知状态位需核对对应设备文档。 |

- 返回顺序与输入批次一致。AxisFlow 原生报告没有唯一运行号，以工位和场景拼接显示名称，重复采集时请另存文件标识。不同来源时间轴均从本次运行起算，不可凭显示名或相对时间合并。
- events 中 ms、endMs 为首尾采样帧的相对毫秒时间，含末帧。只有时刻的记录两值相同。durationMs 为首末帧时差。批次 residual、range 的 step 为区段峰值所在工步。工位报警以 AF 编码记录，EdgeMotion 的轴状态字保留十六进制值，二者分开解释。
- beyond 表示指令位置超出标定区间的帧数。speedExcess 表示指令速度超过标定峰速的采样数。均非百分比，也非实际设备极限。空值表示报告未提供该指标。
- 只接受 simulation 和 bench_unverified，AxisFlow 限仿真。缺少 schema、标识冲突、非有限指标、区段越界、时钟或关键计数矛盾时整份拒绝。每批最多 32 个运行，单次最多 64 轴、2048 条输出事件，整批最多 8192 条。超限请分批导出，不自动忽略尾部。
- 这是报告一致性检查，无法从摘要重算轨迹或证明文件真实性。请单独保存原始文件及版本、采样参数、标定输入与来源。生产判断应由有权限的现场人员复核。

使用 Node.js 执行 node checks/motion.cjs 验证五份仿真文件、跨运行隔离、事件去重、无效输入拒绝及普通脚本加载。
