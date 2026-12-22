# HCognix 2.3 声音批处理与复核

把一批短录音转换成 HCognix 可以导入的逐条声音卡。只描述片段中的声学现象，根因需结合报警、工步、负载和现场复核。保留原版 README.md、local_baseline.py 和 baseline_result.json 用于对照。

## 先运行随包样本

在 pilot 目录执行。使用 Python 3.10 或更高版本的标准库，在本机或授权服务器的 CPU 上运行。无需安装依赖、联网、密钥或 GPU。本次仅在本地测试，未接入江门智算中心或 A800。

```sh
python3 -B batch_audio.py predict audio100/manifest.jsonl trial-new
python3 -B batch_audio.py score trial-new audio100/synthetic_key.jsonl report-new
python3 -B test_batch_audio.py -v
```

包内 trial 和 report 是本次实跑结果，上述复跑命令写入 trial-new 与 report-new。每次运行指定一个尚不存在的输出目录。需要复跑时，同时更改两条命令中的 trial，再更改第二条命令中的 report。Windows 可将 python3 换为 py -3。

| 文件 | 用途 |
| --- | --- |
| trial/cards/SYN-A002.json | 在 HCognix 的声音导入入口选这张 JSON 卡，可复核窄带音调变化时间 |
| trial/predictions.jsonl | 一条录音一行，便于后续系统读取 |
| trial/summary.json | 过滤和声型计数、清单与预测文件的 SHA-256、本次运行时长 |
| report/score.json | 合成标签一致条数、质量拒判数、声型及质量混淆计数 |
| report/comparisons.jsonl | 包含答案和预测，仅供事后核对，勿用作预测输入 |

Audio-100 随包仅有 12 段已知合成样本，每段 11 秒。原版记录吻合 10 段，漏掉两处音调变化。新版实跑 12 段与生成标签一致，其中可用于声型复核的有 10 段，另 2 段明显削波，按预期拒判。开发时已看过样本，以上只检验流程回归。未做真实设备盲评，也不能据此推算故障识别率。

## 处理自己的录音

将已获授权的片段放入一个独立的、可写的 records 目录。只扫描该目录第一层的 WAV。使用 16 kHz、单声道、16 位 PCM，单段 3 至 11 秒，单文件不超过 2 MiB，每批 1 至 1000 条。工具不自动重采样或截断长文件。

```sh
python3 -B batch_audio.py prepare records records/manifest.jsonl
python3 -B batch_audio.py predict records/manifest.jsonl field-run
```

1. 在 field-run/cards 中选一个 JSON 导入 HCognix。用 records/manifest.jsonl 将本批编号与原件对应。编号从 LOC-0001 重新分配，跨批核对应使用音频 SHA-256。清单中含原文件名，注意保密。
2. 核对 source 为 local_unverified。卡片采用 hcognix.audio/1 格式。events 中的 start 和 end 为从片段开头算起的秒数。与机器日志对齐前需另记片段在工序中的起点和时钟偏差。
3. quality 为 reject 时查看 issues，先处理削波或信号不足。质量通过而 observation 为 unknown 时，证据不足，交给人工复核。steady 仅表示本规则未发现典型变化。任何卡片均不可作为设备启动、停机或更改参数的指令。
4. 实际试点评估时将正常、异常和无结论记录分开，按设备及采集会话留出未见样本。由独立人员确认声型、起止时间和检修证据，另计误报、漏报、拒判及人工复核耗时。此处的 score 只接受合成器标签。

## 规则和数据完整性

- 逐条读取音频，先检查近满幅采样比例和去直流后的电平。绝对幅值达到 32670 的样本超过 0.5% 时拒判。有效声段少于四分之一或整体电平过低时也拒判。
- 用 20 毫秒帧查找短时冲击。一次、两次和三次以上分别记录为单次、证据不足和重复。再对比开头与结尾各约 0.8 秒的电平与归一化频谱，检测持续音量或窄带变化。频谱采用 1024 点 Hann 窗，步长 100 毫秒。持续变化的结束时间取片段末尾，便于回听。每段只取一个主声型，多声源或转速改变可能混淆。
- predict 仅使用清单及 WAV，特征函数只接收波形。清单每行必需 id、file、source、sample_rate_hz、duration_s、sha256，可选 split，拒收答案字段。score 单独核对预测摘要、逐条卡、样本编号及 generator_only 标签范围。摘要可用于发现意外更改，无法证明样本来源或防止全套文件被同时替换。
- 输入错误会停止整批，质量拒判会保留卡片。普通校验失败会清理临时目录，已有目标不会被替换。prepare 需要文件系统支持硬链接。若失败，可改用本地磁盘中的工作目录。结果与清单为本地明文文件，按现场授权设置访问权限和保留期限，原始录音中可能包含人声。
