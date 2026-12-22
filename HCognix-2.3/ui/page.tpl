<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'; script-src 'sha256-%%DIGEST%%'; connect-src 'none'; object-src 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>HCognix 2.3 · 海创工智工业排障工作台</title><style>%%CSS%%</style></head>
<body>
<header>
 <div class="brand"><svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><rect width="34" height="34" rx="10" fill="#102941"/><path d="M5 18H10L14 8L20 26L24 16H29" fill="none" stroke="#4be1c0" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/></svg>HCognix <span class="version">2.3</span></div>
 <span class="wide intro">海创工智 &nbsp; / &nbsp; 工业排障工作台</span>
 <div class="spacer"></div><span class="local"><i></i>本机离线</span><button class="ghost" id="help">使用说明</button><button class="primary" id="new">＋ 新建工单</button>
</header>
<div class="work">
<aside id="aside">
 <div class="line"><h2>工单队列 <span id="count" class="count"></span></h2><button id="closeMenu" class="mobile">收起</button></div>
 <div class="search"><svg viewBox="0 0 24 24" width="17" height="17"><circle cx="10" cy="10" r="6.8"/><path d="M15 15l6 6"/></svg><input id="query" placeholder="搜索标题、工位、报警码" aria-label="搜索工单"></div>
 <div class="line filters" id="filters"></div>
 <div id="queue"></div>
 <div class="store"><div class="line"><button id="backup">备份全部</button><button id="reload">打开备份</button></div>
 <small>仅保留在当前页面。关闭前请备份，备份包含原报告与日志，不含原声。</small><button class="text quiet" id="empty">清空当前队列</button></div>
 <input hidden id="attach" type="file" accept=".wav"><input hidden id="load" type="file" accept=".json">
</aside>
<main>
 <button class="mobile" id="openMenu">☰ &nbsp; 工单队列</button>
 <div id="case"></div>
 <div id="tabs"></div>
 <section id="pane"></section>
 <footer>HCognix &nbsp; / &nbsp; 本机规则分析 &nbsp; · &nbsp; 无设备控制、模型调用或复产授权</footer>
</main>
</div>
<dialog id="create">
<form id="entry">
 <div class="line"><h2>新建工单</h2><button type="button" class="ghost close" data-close="create" aria-label="关闭">✕</button></div>
 <p class="dim">一单对应一次运行。使用脱敏材料，文件留在本机，不会连接控制器。</p>
 <div class="pair"><label>工单标题<input id="title" required maxlength="80" placeholder="如 4 号工位扭矩确认失败"></label><label>工位代号<input id="asset" required maxlength="50" placeholder="如 ST-04"></label></div>
 <div class="pair"><label>运动报告 · JSON<input id="motion" type="file" accept=".json"><small>EdgeMotion 3.1 单次 / 批量，AxisFlow 0.1</small></label>
 <label id="batchWrap" hidden>选择一次运行<select id="runIndex"></select></label></div>
 <div class="pair"><label>待查声音 · WAV 或报告 JSON<input id="sound" type="file" accept=".json,.wav"><small>3–120 秒 WAV，截取最多 11 秒。也可导入 HCauseNet 声学报告或批处理卡片。</small></label>
 <label>待查录音起点（秒）<input id="start" type="number" min="0" max="117" step=".001" value="0"><small>仅用于 WAV。至少剩余 3 秒。</small></label></div>
 <details><summary>添加同设备、同工况的正常声音对照</summary>
 <div class="pair"><label>正常基线 · WAV<input id="reference" type="file" accept=".wav"></label><label>基线起点（秒）<input id="refStart" type="number" min="0" max="117" step=".001" value="0"></label></div><small>仅用于两段 WAV，观察窗口长度需一致，差值不超过 0.1 秒。</small></details>
 <label>操作员描述<textarea id="notes" maxlength="1400" rows="2" placeholder="当时的动作、负载、异常现象及已核实情况"></textarea></label>
 <label>报警与日志 · 可直接粘贴<input id="logfile" type="file" accept=".csv,.txt,.log"></label>
 <textarea id="log" aria-label="日志正文" rows="3" maxlength="65000" placeholder="time_ms,level,code,message&#10;310,INFO,IN10,工件到位&#10;900,WARN,NET2,通信断开"></textarea>
 <small>UTF-8，限 300 行。用示例表头记录毫秒时间。普通文本保留行序，无时标。</small>
 <label class="tick"><input id="sync" type="checkbox">已核对为同次运行，确认各来源的时间基准</label>
 <div id="offsets" hidden><div class="pair"><label>录音偏移（ms）<input id="audioMs" type="number" min="-86400000" max="86400000" step="any" value="0"></label><label>日志偏移（ms）<input id="logMs" type="number" min="-86400000" max="86400000" step="any" value="0"></label></div>
 <small>统一时间 = 原来源时刻 + 偏移。运动起点固定为 0，录音按完整文件起点计。</small></div>
 <p class="error" id="entryError" role="alert"></p><div class="line end"><button type="button" data-close="create">取消</button><button id="submit" class="primary">生成研判</button></div>
</form>
</dialog>
<dialog id="manual">
 <div class="line"><h2>从材料到复核</h2><button data-close="manual" class="ghost close" aria-label="关闭">✕</button></div>
 <h3>01 &nbsp; 选一张工单或导入记录</h3><p>内置示例全部为仿真或自编材料。新建时至少提供一类证据。多次运行的报告要选其中一次，选择后核对工位代号。点击「补充材料」会生成独立新单，保留原单及原复核。</p>
 <h3>02 &nbsp; 检查事件与证据缺口</h3><p>只有手工确认同次运行、核对时钟后，才合并时间。运动报警、轴状态或持续残差与声音、日志的区间相距 50 ms 以内时列出近邻。近邻不等于因果。无时标记录不参加匹配。声音初筛无法定位损坏部件。</p>
 <h3>03 &nbsp; 留下复核依据</h3><p>选择一条线索，引用对应的证据编号。复核意见逐条追加。安全升级只记录转交意向，不会通知第三方。导出报告可在浏览器中打印。本页分析 WAV 时，浏览器若支持本机摘要接口，会保留完整文件的 SHA-256。重新打开工单后选「核验原声」，仅摘要和片段长度匹配才恢复试听。文件一致性不能证明录音来源。</p>
 <h3>04 &nbsp; 关闭前保存</h3><p>队列仅保存在内存。备份和单据 JSON 包含文字、原报告 JSON 和复核意见，未加密，不含 WAV 波形。请妥善保管。打开备份会替换当前队列，重新校验并按导入材料处理，不能证明签名或真实性。</p>
 <p>本页没有在线模型入口。内置非风险示例可导出文本网关练习输入，个人材料与复核意见不会写入该练习输入。规则筛查无法识别全部风险或凭据。</p>
 <button class="primary" data-close="manual">知道了</button>
</dialog>
<dialog id="confirm"><h2 id="ask"></h2><p id="askText"></p><div class="line end"><button data-close="confirm">取消</button><button class="primary" id="yes">确认</button></div></dialog>
<div id="toast" role="status" hidden></div>
<noscript>请下载文件并在允许 JavaScript 的浏览器中打开。</noscript>
<script>%%JS%%</script></body></html>
