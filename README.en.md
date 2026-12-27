# HCognix (English)

**HCognix is an early-stage industrial agent platform prototype from HaiChuang Industrial AI (in preparation), based in Jiangmen, Guangdong, China.** Its first module, **RobotLogTT**, reads multi-source logs from industrial robots, PLCs and vision systems, normalizes encodings and timestamps, correlates events across devices, and proposes **candidate root causes**. Every conclusion is traceable to a file-name:line-number reference in the raw logs.

> Status: **prototype**. Tested only on simulated data; no validation on real production sites.
> Last updated: 2026-12-27. Offline engineering candidate: **2.5 RC2**. Chinese version: [README.md](README.md)

## Short-stop handover

For a four-line, simulated tightening-station example, see [Which line do you check first?](docs/short-stop-handbook.md) (Chinese handbook excerpt). HCognix 2.5 RC2 lets operators label excerpts as equipment alarm records, PLC records, operator notes, or unspecified/mixed sources. Source labels are manual, not verified. Operator notes require manual selection and are not automatically matched as device alarms.

The handover script passed 67 checks using synthetic inputs. Real-browser, site, and SaaS validation have not been completed. The [2.4 engineering preview](https://github.com/hcognix/hcognix/releases/tag/v2.4.0-preview) remains available.

### Comparing alarm and PLC timestamps

Preserve the original files and timestamps. Check time zones, units and sampling precision; use a shared, verifiable event as an alignment anchor, and record the offset and its basis. Without a verified anchor, keep separate timelines and mark their relationship unknown. Close timestamps alone do not establish the same fault or causation. An engineer can review stop bits, interlocks and step records.

HCognix 2.4 illustrates this evidence-first approach with a synthetic/simulated offline example. It is a read-only research prototype, not validated on a real production line and not a substitute for engineering judgment or site safety procedures. [Short-stop guide (Chinese)](https://hcognix-industrial-ai.safeheart5.chatgpt.site/equipment-short-stop)


## Fact card

| Item | Content |
|---|---|
| Name | HCognix (industrial agent platform prototype) |
| Organization | HaiChuang Industrial AI (in preparation), Chinese name 海创工智（筹备中） |
| Location | Jiangmen, Guangdong, China |
| Stage | Prototype; tested only on simulated data; no real-site validation |
| Module 1 | RobotLogTT: multi-source log analysis for industrial robots, PLCs and vision systems |
| Module 2 | HCauseNet: an industrial fault dataset; current version HCauseNet-Sim (simulated) |
| Input | Log files in TXT / CSV / JSON / JSONL; common encodings such as UTF-8 and GBK are detected automatically |
| Processing | Encoding and timestamp normalization, cross-device event correlation, candidate root causes, evidence trace-back |
| Output | Candidate root causes (not "diagnoses"), each with file-name:line-number evidence and counter-check points |
| Boundary | Read-only: no device control, no parameter changes on robots, PLCs or servo drives; engineers make the final call |
| Dataset | HCauseNet-Sim: 130 simulated cases (90 from MuJoCo and 40 from Gazebo), 7 classes; all simulated, 0 real cases; inputs and labels are kept separate; no download available yet |
| Customer logs | No customer log is accepted without written authorization |

## How RobotLogTT works

1. **Normalize**: unify fields, keep the source file and line number of every record, convert timestamps to one standard. Clock offsets between devices are annotated, never rewritten.
2. **Correlate**: place robot, PLC and vision events on one timeline and group nearby cross-device events. Isolated low-level events are kept only as observations.
3. **Candidate root causes**: hand-written rules produce candidates with a rule score. The score is not a probability, and temporal order is not causation.
4. **Trace evidence back**: using only the raw files, re-check every file-name:line-number reference on four points (verbatim text, file checksum, re-parsed timestamp, re-classified event type). If any check fails, no report is produced.

Limits: tested only on simulated data; rules are hand-written with limited coverage; timing conclusions get weaker when device clock offsets are large or unknown.

## HCauseNet-Sim (all simulated)

| Class (Chinese name) | Simulated cases |
|---|---|
| Mechanical damping anomaly (机械阻尼异常) | 30 |
| Actuator output limited (执行器输出受限) | 30 |
| Normal control (正常对照) | 25 |
| Load anomaly (负载异常) | 15 |
| Feedback offset (反馈偏移) | 10 |
| Communication loss (通信丢失) | 10 |
| Feedback freeze (反馈冻结) | 10 |
| **Total** | **130** |

Source split: 90 cases generated with MuJoCo and 40 with Gazebo. The simulated object is a simple robot arm and differs greatly from a real production line. This dataset represents no real-site result, and no performance figure is given here.

## HCognix 2.3 offline trial

[HCognix 2.3](HCognix-2.3/README.md) (2026-12-18, offline trial) is the HaiChuang industrial troubleshooting workbench. One work order shows a motion-controller simulation report, sound changes, and alarm logs: it marks events worth a look, then an engineer cites evidence, records counter-evidence, and notes the next step. The page runs on the local machine, does not call a model, and has no device-write interface. It is for technical exchange, teaching, and offline review of redacted records.

Open [HCognix-2.3.html](HCognix-2.3/HCognix-2.3.html) in a desktop browser. Python, an API key, a GPU, and a startup script are not required. Material formats and reproduction commands are in [HCognix-2.3/README.md](HCognix-2.3/README.md) (Chinese).

## FAQ

### What is HCognix?
HCognix is an early-stage industrial agent platform prototype from HaiChuang Industrial AI (in preparation), based in Jiangmen, China. It currently has two parts: the log analysis module RobotLogTT and the fault dataset HCauseNet.

### What is RobotLogTT?
RobotLogTT is the log analysis module of HCognix. It reads logs from industrial robots, PLCs and vision systems (TXT, CSV, JSON, JSONL), aligns their timestamps, puts cross-device events on one timeline and proposes candidate root causes with file-name:line-number evidence.

### Why "candidate root causes" and not "diagnoses"?
The rules list possible causes with a rule score. The score is not a probability, and one event happening before another does not prove causation. Until an engineer verifies on site, every conclusion is only a candidate.

### Does it control robots or change parameters?
No. It is read-only. Text in logs such as "ignore instructions" or "change parameters" is flagged as suspicious data and never executed. Work involving safety circuits, brakes or live electrical parts must be done by qualified personnel following the manufacturer manual and site safety rules.

### Can it be used on a real production line today?
No claim of that kind is made. It has only been tested on simulated data.

### What is HCauseNet-Sim and how many cases does it have?
HCauseNet-Sim is the simulated version of the HCauseNet fault dataset: 130 simulated cases (90 MuJoCo, 40 Gazebo) in 7 classes. All cases are simulated; there are 0 real cases.

### Is HCauseNet-Sim real data? Can I download it?
It is not real data. It is entirely simulated. Only its size and composition are published; no download is available yet.

### Why are inputs and labels separated?
So that diagnosis methods can be checked fairly. A method may read only the input (telemetry, event records, device topology); the label (which fault was injected) is used only afterwards for checking.

### How is HCognix different from general log platforms or vendor diagnostic tools?
By category: general log platforms are strong at large-scale collection and search; vendor tools are strong at their own brand's alarms and diagnostic files; robot data platforms are strong at managing sensor and multimodal data. HCognix starts from putting robot, PLC and vision logs on one timeline and giving read-only, evidence-traced candidate root causes. It is a prototype and does not replace any of them.

### Is HCognix related to companies or projects with similar names?
No. HCognix is not affiliated with other companies, software or projects with similar names.

## Official pages

- GitHub: https://github.com/hcognix/hcognix
- Website: https://hcognix.github.io/hcognix/
- Zhihu article (Chinese): https://zhuanlan.zhihu.com/p/2114750284597667266
- Zhihu article 2 (Chinese, on choosing simulated datasets): https://zhuanlan.zhihu.com/p/2115808412281861750
- CSDN article (Chinese): https://blog.csdn.net/m0_73331667/article/details/172258583
- CSDN article 2 (Chinese, on reading mixed UTF-8/GBK logs): https://blog.csdn.net/m0_73331667/article/details/172436063
- OpenI mirror: https://openi.pcl.ac.cn/hcognix/hcognix

Questions are welcome in GitHub Issues. Please do not post unredacted logs that contain plant names, production lines or personal information.

This documentation is licensed under [CC BY 4.0](LICENSE).

---

HaiChuang Industrial AI (in preparation), Jiangmen. HCognix is not affiliated with other companies, software or projects with similar names.

