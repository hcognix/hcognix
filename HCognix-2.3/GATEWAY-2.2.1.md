# HCognix 2.2.1 — GPT-6.3 Powered Industrial Agent Platform
海创工智 · 受控文本模型网关研究版

## 本次交付
在 2026-12-16 的 HCognix 2.1 Beta 1 HTML 基础上提取完整原始规则和十个技能（legacy_rules.md），保留原 HTML（legacy/）供离线使用。新增独立 Python 命令行网关；并未修改正在使用的远端 Bot，也不代表旧 HTML 已具备联网能力。S01—S10 仍由一个模型按规则分析，并非十个独立可执行工具。

唯一目标模型 GPT-6.3 Astra；OpenAI 直连固定 Responses API，OpenRouter 固定 Chat Completions API；CLI 默认 OpenRouter，Python run() 默认 OpenAI（兼容旧版）。没有模型选择、自动降级、工具执行或重试。默认离线预检（非模型推理）。管理员须明确逐单确认才能发送自编模拟或已获准公开的非敏感文本。此为单独的受控试验模式，不自动解除旧版离线限制。没有对真实生产设备发出命令的接口。

## macOS 启动
Python 3.10+，仅 Python 标准库。解压后进入目录，例如：

```sh
cd ~/Downloads/HCognix-2.2.1
python3 -m unittest discover -s tests -v
python3 hcx.py --skills
python3 hcx.py examples/synthetic.json
```

真实 API 试运行（需要受支持的 API 账户、模型权限、独立计费及网络条件）：

```sh
python3 hcx.py examples/synthetic.json --channel openrouter --live --budget 1 --max-output 2000
```

阅读终端展示的待发送材料，确认为模拟数据后输入 `APPROVE`，然后在不回显的密钥提示中输入所选渠道的 API 密钥。OpenRouter 自动读取 OPENROUTER_API_KEY，OpenAI 自动读取 OPENAI_API_KEY。不要把密钥写到源码、JSON、聊天记录或共享文件；不要使用非官方中转地址。ChatGPT Plus 不提供独立 API 额度。没有获得许可或不具备官方服务使用资格时仅使用离线模式。默认 UTC 日预算预留 1 美元，存放在 `~/.hcx22_budget.sqlite3`；使用 `--db` 可选择其他库（多个库之间不会汇总）。预算为短上下文标准价下的保守估算，不是服务端硬限额；建议另设平台费用告警与权限限制。预留即计入日预算，失败不释放，避免不明计费后重复发送。不要把它当成账单。模型输出包含 usage（如服务返回）。严格模型 ID 校验可能拒绝供应商返回的版本化 ID，需要管理员核实后更新，绝不自动换模型。

## 输入格式
见 examples/synthetic.json。`source_type` 仅允许 `synthetic` 与 `public_approved`；必须由管理员独立审核真实性及授权，标签不能证明已脱敏。`project` 单项目、`task` 单任务、`evidence` 为 id/text 列表，证据编号必须唯一。正文 UTF-8 最大 16000 字节，最多 50 条。当前只支持文本和传感器文字摘要，不支持直接传图、音视频或连接工业设备。输出保留原 route/decision/refs/reply 结构，编号存在不等于引用准确或结论正确。安全关键词和凭据正则只是初步防线，不能完整识别危险、泄密或提示注入。禁止真实内部工单、客户日志与凭据上传。紧急情况按现场应急预案办理，不依赖本系统识别。模型输出为待审核草稿，不允许直接操作、自动外发或复产。store=false 并不等于平台零留存；需另行确认数据政策。预算记录不保存正文或密钥，终端输出可能被本地终端记录。

## 验收范围
34 项 Python 自动化测试（16 项回归 + 18 项新增）（模拟响应、未进行真实 API 联网）。Linux 容器验证，未在用户 Mac 实机安装。examples/offline_result.json 与 offline_openai.json 是真实执行的离线预检结果，而非 GPT-6.3 答卷。尚未接入 EdgeServe、RobotLogTT、EdgeMotion、EdgeRecorder 或 HCauseNet-Bench 的实际工具接口，不包含桌面图形控制台、生产级身份认证、硬件控制、真实工业部署或线上模型质量评测。API 的真实响应兼容性、权限、推理效果与费用均待用户环境验证。

## 官方参考
https://developers.openai.com/api/docs/models/gpt-6.3-astra
https://developers.openai.com/api/docs/guides/structured-outputs
https://developers.openai.com/api/docs/pricing

## 2.2.1 新增 OpenRouter 通道

- 模型固定为 `openai/gpt-6.3-astra`，允许返回该模型的已核实日期版本 `openai/gpt-6.3-astra-20261211`。路由仅允许 OpenAI 供应商，关闭 fallback，要求参数支持、data_collection=deny、zdr=true；没有合规端点时失败停止，不自动放宽策略。若响应没有 provider 字段或与 OpenAI 不符，同样拒绝输出，可能已经计费。
- OpenRouter 是额外的数据处理方。ZDR 路由要求并不证明所有数据或元数据均零留存。严禁上传内部材料、客户日志或密钥。
- 两渠道共用默认旧版 SQLite 日预算；预留金额沿用 $8/$40 每百万 token 的估算，并非精确上限，可能不含平台费用、价格变化及其他计费。请在服务方设置独立限额。返回 usage 及可用的 usage.cost，不将估算当作账单。
- Mac 已使用 openrouter-api-key 服务名、当前用户名作为账户名保存密钥时，可选 `--keychain` 安全读取，不写入或创建钥匙串条目。若没有条目，可在钥匙串访问中手工添加，或直接使用不回显的交互输入。未在真实 macOS 上测试。

```sh
# OpenRouter，现有钥匙串
python3 hcx.py examples/synthetic.json --channel openrouter --live --keychain --budget 1 --max-output 2000
# OpenAI 官方直连（需要不同密钥）
python3 hcx.py examples/synthetic.json --channel openai --live --budget 1 --max-output 2000
```

实际账户是否具备模型权限、ZDR 合规路由是否有可用端点、响应字段兼容性，均待真实联网验证。模拟测试不构成服务安全保证。

OpenRouter 官方参考：
https://openrouter.ai/openai/gpt-6.3-astra
https://learn.openrouter.ai/courses/control-routing/provider-selection
https://openrouter.ai/docs/api/api-reference/chat/send-chat-completion-request
