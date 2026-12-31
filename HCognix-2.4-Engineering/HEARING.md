# HCognix 本地声音初筛

用于把一段值得复核的声音精确定位到录音中。输入现场设备的 WAV，取 3–11 秒观察，得到声型、片段内的事件时间和录音质量。算法在本机执行，不发送音频。声音、转速、负载和轴信号应由工程师结合现场记录核对。单凭录音无法确定损坏部件、判断设备正常或决定复机。

## 现场使用

1. 选择同一工位、同一动作、相近转速与负载下的录音。尽量固定麦克风位置和增益，保留变化前后的背景声。不要为录音接近运转部件。
2. 将起点设在可疑声音之前，文件够长时分析连续 11 秒。余量不足 11 秒时分析剩余部分，至少保留 3 秒。长录音需手动选择片段，未选中的区间没有检测结论。
3. 出现拒判时查看 `query.issues`。过低或过短的有效声段应调整采集条件，明显削波时降低录音增益重新采集。换起点只适合录音里另有质量合格的区段。
4. 把 `offsetSec` 与事件的 `start`、`end` 相加，还原到文件时间。例如从第 18 秒截取，冲击点在片段 2.205 秒，原录音中为第 20.205 秒。设备日志若使用另一个时钟，先对齐可辨识的同一动作。导出前检查报告是否含有不宜外传的工况信息。

## 在 Node 中调用

在项目根目录执行，参数依次为录音路径和起点秒数。报告中不含原始录音。

```bash
node - pilot/audio100/audio/SYN-A003.wav 0 <<'JS'
const fs = require('node:fs')
const Hearing = require('./core/hearing.js')
const { report } = Hearing.analyze(fs.readFileSync(process.argv[2]), Number(process.argv[3]))
console.log(JSON.stringify(report, null, 2))
JS
```

浏览器使用经典脚本，按顺序载入 `core/signal-engine.js`、`core/acoustic.js`、`core/wav.js` 和 `core/hearing.js`。调用 `Hearing.analyze(await file.arrayBuffer(), startSec)`。返回的 `samples` 为 16 kHz 单声道 Float32Array，`report` 为可单独序列化的对象。无效容器、格式或起点抛出异常。有效容器内的低质录音返回有原因的拒判报告。

支持小端 RIFF/WAVE，8–96 kHz，单声道或双声道，整数 PCM 8/16/24/32 位及浮点 32/64 位。文件最长 120 秒，解码模块上限 192 MiB，试用页面限制为 64 MiB。全文件先解码并混为单声道，再切片和重采样。双声道平均时如发生强烈相位抵消，解码器会保留能量较强的一侧。需要检查单通道失真时应先分轨。输出采样率限制了可观察的高频范围，无法覆盖超声振动。

## 解读报告

保留 `hcausenet.audio/0.1` 原有的 `schema`、`sampleRate`、`query`、`baseline`、`events`、`delta`、`condition` 和 `referenceRequired` 字段。本接口只筛查一个片段，不提供健康基线。通过初筛时 `condition` 仍为 `unknown`，`referenceRequired` 为真。质量不合格时 `condition` 和 `quality` 均为 `reject`，清空事件、冲击计数与节拍。

| 字段 | 解释 |
| --- | --- |
| `quality` 、`query.issues` | `pass` 表示允许初筛。拒判时提供原因。 |
| `observation` 、`observationZh` | 主声型及中文显示名。并发时优先展示冲击，其他有时间证据的候选保留在事件列表。 |
| `inputRate` 、`sourceDurationSec` 、`offsetSec` | 原采样率、原文件时长、实际起点。时间单位为秒。 |
| `sourceClipPercent` 、`query.clipPercent` | 重采样前后所选单声道片段接近满幅的样本百分比。 |
| `levelChangeDb` 、`diffEnergyRatio` | 合格片段首尾的音量变化量及归一化差分能量之比。 |
| `events[]` | 每项含 `kind`、`start`、`end`。冲击还给出 `times`。单次冲击用同一时间标起止。周期冲击的 `hz` 是重复频率，窄带事件的 `hz` 是频谱峰值所在频点。 |

### 筛查规则和局限

- 接近满幅的样本绝对值达到 0.997 且占比超过 0.5% 时，标为 `clipped`。去直流后电平低于 −58 dBFS 或有效频谱帧少于四分之一时拒判，通常标为 `unusable`。自动增益、软限幅和单侧通道失真仍可能漏检。
- `single_impulse` 与 `repeated_impulse` 使用短时差分峰和 20 毫秒均方根包络。包络超出中位数 2.2 倍并超过最低门限的帧按间距合并，持续过长的变化不按短冲击处理。邻近冲击可能合并，撞击录音设备也会触发。
- `tonal_change`、`narrow_tone` 与 `broadband` 使用 1024 点加窗频谱和 256 点步长。新增窄带筛查从约 250 Hz 起，要求相邻三个频点合计能量超过 20%，且主峰连续至少 22 帧保持邻近。只保留最长的稳定候选，快速扫频或短促音调可能漏检。一个贯穿片段的稳定电机声也可能被标为持续窄带声。
- `gain_change` 使用首尾各四分之一、最长各两秒的短时电平中位数。幅度比需超过 1.8 倍或低于其倒数，归一化差分能量变化需较小，且无新增窄带候选。事件指首次连续 0.30 秒跨过两端电平几何中值的确认窗，不能据此推断实际变化持续时间。
- `spectrum_change` 只表示首尾频谱代理指标有变化，无可靠定位时不填事件。`steady` 表示规则未检出典型变化。麦克风位置、环境语音、启停、负载和变速都可能影响结果。拒判阈值、检测门限及合并规则均为本地启发式参数。

## 复现合成回归

在工程根目录执行 `node checks/hearing.cjs`，或一并运行 `python3 -B qa/replay.py`。结果见 qa/results.txt。合成音频用于回归，无法估算现场准确率。浏览器页面的工单和声音报告导出只保留复盘所需字段，未保留全部底层计算结果。