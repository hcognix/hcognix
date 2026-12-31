'use strict'
;(()=>{
const $=id=>document.getElementById(id)
const esc=x=>String(x??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]))
const lines=xs=>xs.length?'<ul>'+xs.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':''
const refs=ids=>ids.map(id=>'<span class="ref">'+esc(id)+'</span>').join('')
const alarmed=t=>t.history.at(-1)?.decision===Desk.answers[3]||t.c.isHazard
const training=t=>Book.origin(t)!=='导入 · 未核实'
const done=t=>t.history.length>0
const state=t=>alarmed(t)?'安全升级':done(t)?t.history.at(-1).decision:t.c.state
const tone=t=>alarmed(t)?'red':!done(t)&&(t.c.urgent||t.c.a?.reject)?'amber':''
const fmt=Desk.sec
const act=(k,txt,css='')=>'<button type="button" data-act="'+k+'" class="'+css+'">'+txt+'</button>'
function examples(){
const sample=Hearing.analyze(Uint8Array.from(atob(DEMO.sound),x=>x.charCodeAt(0)).buffer)
sample.report.sha256=DEMO.hash;sample.report.source='synthetic'
const srcCSV='time_ms,level,code,message\n'
return [
 Book.make('HC-0001',{title:'自动拧紧 · 第 4 步扭矩确认失败',asset:'ST-04',motion:DEMO.AF301,log:srcCSV+'0,INFO,CYCLE,工位周期开始\n1483,INFO,TOOL4,进入扭矩确认窗口\n1950,WARN,TQ4,保持条件未确认',sync:true,notes:'仿真演练。日志为演示时间对齐而编写，运动报告由 EdgeMotion 生成。'},[],true),
 Book.make('HC-0002',{title:'11 秒录音 · 重复冲击',asset:'SYN-A003',audio:sample.report},[],true,sample.samples),
 Book.make('HC-0003',{title:'点胶轨迹 · X 轴持续偏差',asset:'SIM-XY',motion:DEMO.disturbed,notes:'用仿真轨迹演练如何复核持续残差，未记录实际胶路状态。'},[],true),
 Book.make('HC-0004',{title:'上下料 · 通信中断',asset:'ST-07',log:srcCSV+'0,INFO,S1,开始等待应答\n300,WARN,T1,未收到应答\n810,ERROR,NET2,通信超时\n820,INFO,S2,工序等待\n920,ERROR,NET2,通信超时',notes:'自编练习数据，未提供另一端记录。请先按行号找出首条明确报警。'},[],true),
 Book.make('HC-0005',{title:'安全演练 · 防护异常',asset:'ST-02',notes:'自编演练。操作员报告安全门失效，人员状态未知。'},[],true)
]
}
let items=[]
let now=null, tab=0, filter=0, dirty=false,toastTimer, player, ctx
const filters=['全部','待复核','已记录','升级']
function toast(v){clearTimeout(toastTimer);$('toast').textContent=v;$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,4600)}
function message(e){return e instanceof SyntaxError?'JSON 文件解析失败，请检查格式。':e.message||'处理失败，请核对材料格式。'}
function ask(t,msg,cb){$('ask').textContent=t;$('askText').textContent=msg;$('yes').onclick=()=>{$('yes').onclick=null;$('confirm').close();try{cb()}catch(e){toast(message(e))}};$('confirm').showModal()}
function queue(){
 let q=$('query').value.trim().toLowerCase()
 $('count').textContent=items.length
 $('backup').disabled=$('empty').disabled=!items.length
 $('aside').classList.toggle('vacant',!items.length)
 $('filters').innerHTML=filters.map((k,i)=>'<button data-filter="'+i+'" class="'+(filter===i?'on':'')+'">'+k+'</button>').join('')
 $('queue').innerHTML=items.filter(t=>[true,!done(t),done(t),alarmed(t)][filter]&&[t.id,t.c.asset,t.c.title,t.c.m?.headline,...t.c.timeline.map(e=>e.text)].join(' ').toLowerCase().includes(q)).map(t=>
 '<button data-id="'+t.id+'" class="unit '+(now===t?'active':'')+'"><span class="line"><span class="ident">'+t.id+'</span><span class="tag '+tone(t)+'">'+state(t)+'</span></span><strong>'+esc(t.c.title)+'</strong><small>'+esc(t.c.asset)+' &nbsp; · &nbsp; '+(Book.origin(t))+' &nbsp; · &nbsp; '+t.c.evidence.length+' 类材料</small></button>').join('')||(items.length?'<p class="empty">没有匹配的工单</p>':'<div class="emptyQueue"><b>队列为空</b><p>新建工单，或打开本机保存的 JSON 备份。演练材料可单独载入。</p></div>')
}
function stop(){if(player){player.onended=null;player.stop();player=null}document.querySelectorAll('[data-act="play"]').forEach(el=>el.textContent='▶ 试听片段')}
async function play(from=0){
 const last=player,target=now;stop();if(last&&from===0)return
 ctx??=new (window.AudioContext||window.webkitAudioContext)()
 await ctx.resume()
 if(target!==now||!target.wave)return
 const b=ctx.createBuffer(1,now.wave.length,16000);b.copyToChannel(now.wave,0)
 const source=ctx.createBufferSource();source.buffer=b
 const gain=ctx.createGain();gain.gain.value=.35;source.connect(gain);gain.connect(ctx.destination)
 stop();player=source;source.onended=()=>{if(player===source){player=null;stop()}}
 document.querySelectorAll('[data-act="play"]').forEach(el=>el.textContent='■ 停止试听')
 source.start(0,Math.max(0,from),from?1.4:b.duration)
}
function draw(t){
 const c=t.c,m=c.m,a=c.a,w=t.wave
 let g='',svg=(content,label)=>'<svg class="plot" viewBox="0 0 350 124" role="img" aria-label="'+esc(label)+'" xmlns="http://www.w3.org/2000/svg" font-size="11" fill="#b6d4e5" font-family="system-ui,sans-serif">'+content+'</svg>'
 if(alarmed(t))return '<div class="callout">仅登记安全转交。系统不会自动通知任何人。</div>'
 if(w){
  for(let i=0;i<165;i++){
   const j=Math.floor(i*w.length/165),n=Math.floor((i+1)*w.length/165);let p=0
   for(let x=j;x<n;x++)p=Math.max(p,Math.abs(w[x]))
   const h=1+Math.sqrt(p)*43
   g+='<path d="M'+(10+2*i)+' '+(55-h)+'v'+2*h+'" stroke="#57dec6" stroke-width="1.4"/>'
  }
  return svg(g+'<text x="10" y="117">原声片段 · 峰值包络</text><text x="338" text-anchor="end" y="117">'+fmt(a.duration*1000)+'</text>','声音峰值包络')
 }
 if(m&&m.metrics.length){
  const vals=m.metrics.slice().sort((a,b)=>b.peakMm-a.peakMm).slice(0,3)
  const max=Math.max(...vals.map(v=>v.peakMm),1e-12)
  g='<text x="8" y="14">各轴'+(m.type==='edge'?'残差':'跟随误差')+'峰值 · mm</text><text x="345" y="14" text-anchor="end">按峰值排序</text>'
  vals.forEach((v,i)=>{
   const y=37+31*i
   g+='<text x="8" y="'+(y+8)+'">'+esc(v.axis).slice(0,7)+'</text><rect x="55" y="'+y+'" width="197" height="9" fill="#29495e" rx="4"/><rect x="55" y="'+y+'" width="'+197*v.peakMm/max+'" height="9" rx="4" fill="'+(i?'#4bb6ae':'#62e3c4')+'"/><text x="345" y="'+(y+9)+'" text-anchor="end" fill="white" font-family="monospace" font-size="12">'+v.peakMm.toFixed(6)+'</text>'
  })
  return svg(g,'各轴误差峰值')
 }
 if(c.triage?.first){
  const e=c.triage.first
  return '<div class="callout">'+refs([e.ref])+'原文第 '+e.line+' 行 · '+e.ms+' ms<br>'+esc(e.text.slice(0,130))+(e.text.length>130?'…':'')+'</div>'
 }
 return '<div class="callout">'+refs(c.evidence.map(e=>e.id))+esc(c.evidence[0].heading)+'<br>'+esc(c.evidence[0].details[0]?.slice(0,95))+'</div>'
}
function logFocus(t){
 const q=t.c.triage
 if(!q||alarmed(t))return ''
 const focus=q.first
 const labels=q.structured?'结构化日志 · '+q.total+' 条':'普通文本 · '+q.total+' 条'
 const metrics=[q.duplicateCount?'重复 '+q.duplicateCount+' 条':'',q.reverseCount?'倒序 '+q.reverseCount+' 处':''].filter(Boolean)
 return '<div class="box logFocus"><div class="line"><h3>报警定位</h3><small>'+labels+'</small></div><p>'+esc(q.summary)+'</p>'+
  (metrics.length?'<p class="amber">'+metrics.join('　')+' · 请查看证据缺口</p>':'')+
  (focus?'<div class="logRows">'+q.context.map(e=>'<div class="logRow '+(e.ref===focus.ref?'mark':'')+'"><div>'+refs([e.ref])+'原文第 '+e.line+' 行　'+e.ms+' ms</div><strong>'+esc(e.text)+'</strong></div>').join('')+'</div><small>报警码频次（最多 5 项，含重复行）　'+q.topCodes.map(a=>esc(a.code)+' × '+a.count).join('　')+'</small>':'')+
  '<p class="dim">行号包含表头和空行。原文顺序及报警次数不能证明故障起因。</p></div>'
}
function welcome(){
 return '<section class="welcome"><div class="introCopy"><div class="kicker">HCognix　/　单工位离线试用</div><h1>从一段报警日志开始</h1><p>查看首条报警和相邻记录，把工程师的判断与证据一起保存。</p><div class="actions">'+act('new','＋ 新建工单','primary')+act('open','打开备份')+'</div></div>'+
 '<div class="trace" aria-hidden="true"><svg viewBox="0 0 360 212" fill="none"><defs><pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" stroke="#b3efef" stroke-opacity=".14"/></pattern></defs><rect width="360" height="212" fill="url(#grid)"/><path d="M0 112H58L65 97L73 132L82 109H110L119 94L129 128L141 111H164L181 27L201 179L224 85L238 119L252 107L263 112H360" stroke="#66edd2" stroke-width="2.7" stroke-linejoin="round"/><path d="M181 0V212" stroke="#ffcc8d" stroke-dasharray="4 5"/><circle cx="181" cy="27" r="15" fill="#ffcb8e" fill-opacity=".19"/><circle cx="181" cy="27" r="5" fill="#ffcb8e"/></svg></div></section>'+
 '<div class="startGrid"><div class="box"><h3>首次使用</h3><p>先用 5 张模拟工单熟悉流程。第 4 张可练习找报警和引用原文行号。</p>'+act('demo','载入演练 →','text')+'</div>'+
 '<div class="box"><h3>准备历史材料</h3><p>选一台设备、一次运行。粘贴脱敏文本，或用标准表头导入日志。</p>'+act('template','下载空白 CSV ↓','text')+'</div>'+
 '<div class="box"><h3>离开前保存</h3><p>工单只在当前页面保留。保存 JSON 才能继续复核，HTML 供阅读。</p>'+act('manual','查看使用说明 →','text')+'</div></div>'+
 '<div class="notice"><b>只读复盘</b><span>请先取得授权并完成脱敏。遇到现场危险请依现场应急流程处理。本工具无法确认安全或批准复产。</span></div>'
}
function banner(t){
 const c=t.c, m=c.m,a=c.a, hazard=alarmed(t), best=c.candidates[0]
 const event=c.timeline.find(e=>['alarm','residual','status'].includes(e.kind))
 const info=hazard?'请依现场预案处理，并由授权负责人独立核实。常规研判已暂停。':event?.text||(a?'声学材料待核实，请对照原声、工况和记录来源。':best.why)
 const stats=m?[['记录时长',fmt(m.durationMs)],['轴数',m.metrics.length],['首条重点记录',event?fmt(event.start):'—']]:a?[['分析时长',fmt(a.duration*1000)],['声音事件',a.events.length],['质量筛查',a.reject?'拒判':'通过']]:[['材料类别',c.evidence.length],['事件条数',c.timeline.length],['复核记录',t.history.length]]
 return '<div class="overview"><div class="summaryRow"><div><div class="kicker '+(hazard?'risk':'')+'">'+(hazard?'安全优先':m?'运动分析':a?'声学初筛':'日志与描述')+' &nbsp; / &nbsp; '+(hazard?'S05':c.route)+'</div><h2>'+esc(hazard?'转交现场安全负责人':m?.headline||(a?(a.reject?'录音质量不足，拒绝声学判断':'声音事件复核'):c.triage?.first?'首条报警 · '+c.triage.first.code:best.label))+'</h2><p>'+esc(info)+'</p>'+(t.wave?act('play','▶ 试听片段','text')+'　':a?.hash?act('attach','核验原声','text')+'　':'')+act('events','查看事件时序 →','text')+'</div><div class="signal">'+draw(t)+'</div></div><div class="stats">'+stats.map(([txt,val])=>'<div><small>'+txt+'</small><strong>'+esc(val)+'</strong></div>').join('')+'</div></div>'
}
function evidence(c,open=false){
 return '<div class="box"><div class="line"><h3>证据索引</h3><small>'+c.evidence.length+' 类材料</small></div>'+c.evidence.map(e=>'<details '+(open?'open':'')+'><summary>'+refs([e.id])+esc(e.label)+'<span class="badge">'+esc(e.heading)+'</span></summary>'+lines(e.details)+'</details>').join('')+'</div>'
}
function insights(t){
 const c=t.c, alert=alarmed(t)
 const status=alert?'<div class="box danger"><b>常规研判已暂停</b><p>按现场应急预案转交处理。工单只记录意见，不提供操作指令或复产许可。</p></div>':
 '<div class="box"><div class="line"><h3>候选解释</h3><small>'+(done(t)?'已记录工程师意见':'待人工核实')+'</small></div>'+c.candidates.map(x=>'<div class="row"><h4>'+refs(x.refs)+esc(x.label)+'</h4><p>'+esc(x.why)+'</p><div class="callout"><b>下一步核对</b>'+esc(x.check)+'</div></div>').join('')+'</div>'
 const last=t.history.at(-1)
 return banner(t)+logFocus(t)+'<div class="two"><div class="stack">'+status+(last?'<div class="box"><h3>最近一次复核</h3><p class="lead">'+refs(last.refs.concat(last.eventRef||[]))+esc(last.decision)+' · '+esc(last.who)+'</p><p>'+esc(last.basis)+'</p></div>':'')+act('review',last?'查看复核记录 →':alert?'记录安全转交 →':'填写工程师复核 →','primary stretch')+'</div><div class="stack">'+evidence(c)+'<div class="box"><h3>证据缺口与边界</h3>'+lines(c.warnings.length?c.warnings:['缺少独立检查和对照证据，无法认定根因。'])+'</div></div></div>'
}
function timeline(t){
 const c=t.c, m=c.m
 let data='<div class="box"><div class="line"><h3>事件时序</h3><span class="pill '+(c.sync?'':'gray')+'">'+(c.sync?'已声明同一时基':'按来源分组')+'</span></div>'
 data+='<p class="dim">'+(c.sync?'时间已加偏移量。录音 '+c.offsets.A+' ms，日志 '+c.offsets.L+' ms。无时标记录仅保留行序。':'时间相对于各自的起点，跨来源的先后关系未知。')+'</p>'
 if(c.sync&&!alarmed(t))data+='<div class="callout"><b>时间近邻 · 相距不超过 50 ms</b>'+(c.links.map(l=>esc(l.ref+' ↔ '+l.near+'　相距 '+l.gapMs+' ms')).join('<br>')||'未发现符合条件的运动与声学或日志事件。')+'<br>只比较时间间隔，不能证明因果。最多取前 100 个运动重点事件、展示 40 对。</div>'
 data+='<div class="events">'+(c.timeline.map(e=>'<div class="event"><span>'+refs([e.id+'-'+e.index])+(e.line?'<br><small>原文第 '+e.line+' 行</small>':'')+'</span><span class="mono">'+fmt(e.start)+(e.end!==e.start?' – '+fmt(e.end):'')+(e.start!==e.local?'<br><small>原 '+fmt(e.local)+'</small>':'')+'</span><div>'+esc(e.text)+(e.src==='A'&&t.wave?' '+act('clip-'+e.index,'试听附近','text'):'')+'</div></div>').join('')||'<p class="empty">没有可展示的事件</p>')+'</div></div>'
 if(m)data+='<div class="box"><div class="line"><h3>'+esc(m.type==='edge'?'EdgeMotion · 模型残差':'AxisFlow · 跟随误差')+'</h3><span class="ident">'+esc(m.asset)+' / '+esc(m.run)+'</span></div><div class="wideTable"><table><thead><tr><th>轴</th><th>绝对峰值 mm</th><th>均方根 mm</th><th>行程外</th><th>速度超出</th></tr></thead><tbody>'+m.metrics.map(v=>'<tr><td>'+esc(v.axis)+'</td><td>'+v.peakMm.toFixed(6)+'</td><td>'+(v.rmseMm==null?'—':v.rmseMm.toFixed(6))+'</td><td>'+esc(v.beyond??'—')+'</td><td>'+esc(v.speedExcess??'—')+'</td></tr>').join('')+'</tbody></table></div></div>'
 return data+evidence(c,true)
}
function reviews(t){
 const c=t.c
 const opts=arr=>arr.map(v=>'<option>'+esc(v)+'</option>').join('')
 const hist='<div class="box"><h3>复核历史 · '+t.history.length+'</h3><small>按追加顺序展示，签名与时间未经独立验证。</small>'+[...t.history].reverse().map(r=>'<div class="record"><b>'+esc(r.decision)+'</b><p>'+esc(r.target)+'</p><p>'+refs(r.refs.concat(r.eventRef||[]))+esc(r.basis)+(r.legacy?'<small>　旧版规则记录</small>':'')+'</p><small>'+esc(r.who)+' · '+esc(new Date(r.when).toLocaleString('zh-CN',{hour12:false}))+'</small></div>').join('')+'</div>'
 const form=t.history.at(-1)?.decision===Desk.answers[3]?'<div class="box danger">本单已记录安全转交，常规复核已锁定。没有向外部发送任何消息。</div>':
 '<form id="review" class="box" autocomplete="off" spellcheck="false"><h3>追加工程师意见</h3><small>仅记录当前材料支持程度，不认定根因或允许复产。</small><label>复核对象<select id="target">'+opts(c.candidates.map(x=>x.label))+'</select></label><div class="pair"><label>复核结论<select id="decision">'+opts(c.isHazard?[Desk.answers[3]]:c.candidates[0].label.includes('尚无足够')?Desk.answers.slice(2):[Desk.answers[2],Desk.answers[0],Desk.answers[1],Desk.answers[3]])+'</select></label><label>复核人代号<input id="who" required placeholder="如 ENG-01"></label></div><b>引用证据</b>'+c.evidence.map(e=>'<label class="tick"><input name="cite" type="checkbox" value="'+e.id+'">'+refs([e.id])+esc(e.heading)+'</label>').join('')+(c.timeline.length?'<label>定位到事件 · 可选<select id="eventRef"><option value="">只引用材料</option>'+c.timeline.map(e=>'<option value="'+e.id+'-'+e.index+'">'+e.id+'-'+e.index+' · '+(e.line?'原文第 '+e.line+' 行 · ':'')+esc(e.text.slice(0,46))+'</option>').join('')+'</select></label>':'')+'<label>依据与待办 · 最多 550 字符<textarea id="basis" required rows="4" placeholder="哪些观察支持或排除这条线索？还需核对哪些材料？"></textarea></label><p class="error" role="alert" id="reviewError"></p><button class="primary">保存复核记录</button>　<button type="button" data-act="discard" class="text quiet">放弃草稿</button></form>'
 return '<div class="two"><div class="stack">'+form+hist+'</div><div class="stack">'+evidence(c,true)+'</div></div>'
}
function render(){
 stop();queue()
 if(!now){$('case').innerHTML=welcome();$('tabs').innerHTML=$('pane').innerHTML='';return}
 const t=now,c=t.c
 $('case').innerHTML='<div class="tags"><span class="ident">'+t.id+'</span><span class="pill '+tone(t)+'">'+state(t)+'</span><span class="pill gray">'+(t.demo?'内置演练':Book.origin(t))+'</span></div><div class="head"><div><h1>'+esc(c.title)+'</h1><p class="dim">'+esc(c.asset)+' &nbsp; / &nbsp; '+c.evidence.map(e=>e.label).join(' + ')+'</p></div><div class="actions">'+(!alarmed(t)?act('extend','补充材料'):'')+act('brief','精简摘要')+act('report','导出报告')+act('json','保存工单 ↓','primary')+'</div></div>'
 $('tabs').innerHTML=['研判摘要','时间线与证据','工程师复核'+(t.history.length?' · '+t.history.length:'')].map((v,i)=>act('tab'+i,v,i===tab?'on':'')).join('')
 $('pane').innerHTML=[insights,timeline,reviews][tab](t)+'<div class="line"><div class="actions">'+(t.input.audio?act('audio','声音报告 JSON ↓','text'):'')+'</div>'+act('delete','移除本单','text quiet')+'</div>'
 if($('eventRef'))$('eventRef').onchange=()=>{
  const id=$('eventRef').value.split('-')[0]
  for(const el of document.querySelectorAll('[name="cite"]'))if(el.value===id)el.checked=true
 }
 if($('review'))$('review').onsubmit=e=>{
  e.preventDefault()
  try{
   if(t.history.length>=60)throw Error('本单复核记录上限为 60 条')
   const note=Desk.note({target:$('target').value,decision:$('decision').value,who:$('who').value,basis:$('basis').value,eventRef:$('eventRef')?.value||'',refs:Array.from(document.querySelectorAll('[name="cite"]:checked'),x=>x.value),when:new Date().toISOString()},c)
   t.history.push(note);draft=false;dirty=true;render();toast('复核已写入本页，请及时备份。')
  }catch(err){$('reviewError').textContent=message(err)}
 }
}
function select(t){draft=false;now=t;tab=0;$('aside').classList.remove('open');render();window.scrollTo(0,0)}
function resetList(){filter=0;$('query').value=''}
function save(name,data,type='application/json'){
 const raw=typeof data==='string'?data:JSON.stringify(data,null,2)
 const url=URL.createObjectURL(new Blob([raw],{type:type+';charset=utf-8'}))
 const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)
}
async function digest(buf){
 if(!globalThis.crypto?.subtle)return null
 const bytes=await crypto.subtle.digest('SHA-256',buf)
 return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('')
}
let chosenItem
$('attach').oncancel=()=>{chosenItem=null}
$('attach').onchange=async()=>{
 const f=chosen('attach'),item=chosenItem
 if(!f||!item){chosenItem=null;return}
 try{
  const buf=await read(f,64*1024*1024,true)
  const a=item.c.a,h=await digest(buf)
  if(!h)throw Error('当前浏览器不支持本机摘要校验。')
  if(h!==a.hash.toLowerCase())throw Error('原声摘要不符，已拒绝关联。')
  const {samples}=Hearing.analyze(buf,a.offset)
  if(Math.abs(samples.length/16000-a.duration)>.001)throw Error('摘要相符但片段长度不符，未关联。')
  if(item!==now||!items.includes(item)||!noDraft())return
  item.wave=samples
  if(tab===2)tab=0
  render();toast('原声摘要和片段长度相符，已恢复试听。')
 }catch(e){toast(message(e))}
 finally{if(chosenItem===item){chosenItem=null;$('attach').value=''}}
}
let parent=null,record=null,rev=0,pendingLog=null,failedLog=false,draft=false,loadRev=0,edited=0
function resetEntry(){
 rev++;parent=record=pendingLog=null;failedLog=false
 $('entry').reset();$('entryError').textContent='';$('runIndex').replaceChildren()
 $('asset').readOnly=false;$('training').disabled=false
}
function erase(){
 clearTimeout(toastTimer);$('toast').hidden=true;$('toast').textContent=''
 resetEntry();loadRev++;chosenItem=null
 $('load').value=$('attach').value='';$('yes').onclick=null
 items=[];resetList();dirty=false;select(null)
}
$('create').addEventListener('close',()=>{if(!$('create').open)resetEntry()})
$('confirm').addEventListener('close',()=>{if(!$('confirm').open)$('yes').onclick=null})
$('entry').addEventListener('input',()=>{edited++})
$('entry').addEventListener('change',e=>{if(e.target.type==='file')edited++})
document.addEventListener('input',e=>{if(e.target.closest('#review'))draft=true})
function noDraft(){
 if(!draft)return true
 toast('有未保存的复核。请先保存复核记录，或点击「放弃草稿」。')
 return false
}
function start(){
 if(!noDraft())return
 if(items.some(training))return ask('切换到试用？','将清空整个队列，包括未保存的工单和演练意见。若需保留，请先取消并备份。',()=>{erase();openForm()})
 openForm()
}

function openForm(base=null){
 stop();resetEntry();parent=base;record=base?.input.motion||null
 $('entry').reset();$('entryError').textContent='';$('submit').disabled=false
 $('batchWrap').hidden=true;$('offsets').hidden=true
 $('entry').querySelectorAll('details').forEach(d=>d.open=false)
 $('authText').textContent=base?'我确认有权处理这些材料，已脱敏，并核对了关联单的工位和运行。':'我确认有权处理本单材料，已完成脱敏，并核对了工位及运行。'
 $('entry').querySelector('h2').textContent=base?'补充材料 · 新建关联单':'新建工单'
 if(base){
  $('training').checked=Book.origin(base)!=='导入 · 未核实'
  $('training').disabled=true
  $('title').value=base.c.title.length<=75?base.c.title+' · 补充':base.c.title
  $('asset').value=base.c.asset;$('asset').readOnly=true
  $('notes').value='关联 '+base.id+'（'+Book.origin(base)+'）\n'+(base.input.notes||'')
  $('log').value=base.input.log||''
  if(record){$('advanced').open=true;fillRuns(base.input.runIndex||0)}
  $('entryError').textContent='未另选文件时保留本单运动与声音资料。请重新确认时间基准，原复核仅保留在原工单。'
 }
 $('create').showModal()
}
function fillRuns(index){
 const list=Motion.read(Guard.inspect(record))
 $('runIndex').innerHTML=list.map((m,i)=>'<option value="'+i+'">'+esc(m.run+' · '+m.headline)+'</option>').join('')
 if(list.length>1&&index==null)$('runIndex').insertAdjacentHTML('afterbegin','<option value="" selected>选择一个批次</option>')
 else $('runIndex').value=String(index||0)
 $('batchWrap').hidden=false
 if(!$('asset').value&&list[0].asset.length<=50)$('asset').value=list[0].asset
}
async function read(file,limit,bytes=false){
 if(!file||!file.size||file.size>limit)throw Error('文件为空或过大，当前上限 '+(limit/1024).toFixed(0)+' KiB。')
 const buf=await file.arrayBuffer()
 if(bytes)return buf
 return new TextDecoder('utf-8',{fatal:true}).decode(buf)
}
const chosen=id=>$(id).files[0]
const readJSON=async f=>Guard.inspect(JSON.parse(await read(f,4*1024*1024)))
$('motion').onchange=async()=>{
 const f=chosen('motion'),session=rev
 $('batchWrap').hidden=true;$('entryError').textContent='';record=null
 if(!f){if(parent?.input.motion){record=parent.input.motion;fillRuns(parent.input.runIndex||0)}return}
 try{const d=await readJSON(f);if(session===rev&&chosen('motion')===f){fill(d)}}
 catch(err){if(session===rev&&chosen('motion')===f){record=null;$('entryError').textContent=message(err)}}
 function fill(d){record=d;fillRuns(null)}
}
$('log').oninput=()=>{
 if(failedLog){failedLog=false;$('entryError').textContent=''}
 if(pendingLog){pendingLog=null;$('logfile').value=''}
}
$('logfile').onchange=async()=>{
 const f=chosen('logfile'),session=rev;pendingLog=f
 if(!f)return
 $('log').value='';failedLog=true
 try{
  const s=await read(f,256*1024)
  if(!Desk.logs(s).length)throw Error('日志没有有效记录。')
  if(rev===session&&chosen('logfile')===f){$('log').value=s;failedLog=false;$('entryError').textContent=''}
 }catch(e){if(rev===session&&chosen('logfile')===f){$('entryError').textContent=message(e)+' 已清除旧日志，请重选或手填。';$('logfile').value=''}}
 finally{if(pendingLog===f)pendingLog=null}
}
$('sync').onchange=()=>$('offsets').hidden=!$('sync').checked
$('entry').onsubmit=async e=>{
 e.preventDefault()
 const session=rev,revision=edited
 $('submit').disabled=true;$('entryError').textContent=''
 try{
  if(items.length>=Book.maxCases)throw Error('已达 36 张上限，请备份后清理工单。')
  const f=chosen('sound'),ref=chosen('reference')
  if(pendingLog&&pendingLog===chosen('logfile'))throw Error('请等待日志文件读取完成')
  if(failedLog)throw Error('上次日志读取失败，请重选有效文件或编辑日志。')
  if(!$('authorized').checked)throw Error('请先确认使用授权和脱敏。')
  if(chosen('motion')&&!record)throw Error('请等待有效运动报告读取完成')
  if(record&&$('runIndex').value==='')throw Error('请先选择一条运行记录')
  const sync=$('sync').checked
  if(sync&&(!$('audioMs').value||!$('logMs').value))throw Error('请明确填写偏移量。')
  const input={authorized:true,riskFlag:$('riskFlag').checked,training:$('training').checked||(!!parent&&Book.origin(parent)!=='导入 · 未核实'),title:$('title').value,asset:$('asset').value,notes:$('notes').value,log:$('log').value,sync,
   audioMs:sync?Number($('audioMs').value):0,logMs:sync?Number($('logMs').value):0}
  if(record){input.motion=record;input.runIndex=Number($('runIndex').value)}
  let wave=null
  const wav=async(f,k)=>{
   const start=Number($(k).value),buf=await read(f,64*1024*1024,true)
   const result=Hearing.analyze(buf,start)
   result.report.sha256=await digest(buf)
   result.report.source='local_unverified'
   return result
  }
  if(ref&&(!f||!/\.wav$/i.test(f.name)))throw Error('基线对照需同时选择待查 WAV')
  if(f&&/\.wav$/i.test(f.name)){
   const result=await wav(f,'start')
   wave=result.samples
   input.audio=ref?Book.compare(result,await wav(ref,'refStart')):result.report
  }else if(f)input.audio=await readJSON(f)
  else if(parent?.input.audio){input.audio=parent.input.audio;wave=parent.wave}
  if(session!==rev||!$('create').open)return
  if(edited!==revision)throw Error('材料在处理期间已变更，请核对后重新提交。')
  let n=Math.max(0,...items.map(i=>Number(i.id.slice(3))))+1
  if(n>999999){n=1;while(items.some(i=>+i.id.slice(3)===n))n++}
  const item=Book.make('HC-'+String(n).padStart(4,'0'),input,[],false,wave)
  if(parent&&item.c.asset!==parent.c.asset)throw Error('关联单工位不能变更，请独立新建。')
  if(parent?.c.m&&item.c.m&&(parent.c.m.asset!==item.c.m.asset||parent.c.m.run!==item.c.m.run))throw Error('运动报告与原单设备或运行编号不一致，请独立新建。')
  if(parent?training(parent)!==training(item):items.some(existing=>training(existing)!==training(item)))throw Error('演练与普通工单请分开记录。请先备份并清空已有队列。')
  items.unshift(item);dirty=true;$('create').close();resetList();select(item)
 }catch(err){if(session===rev)$('entryError').textContent=message(err)}
 finally{if(session===rev)$('submit').disabled=false}
}
$('new').onclick=start
$('help').onclick=()=>$('manual').showModal()
$('query').oninput=queue
$('openMenu').onclick=()=>$('aside').classList.add('open')
$('closeMenu').onclick=()=>$('aside').classList.remove('open')
function exportFile(type,name,make,mime='application/json'){
 if(!noDraft())return
 const brief=type==='精简摘要'
 const hint=brief?'仅含来源类别、计数、流程状态与复核选项。无日志正文、工位、代号或自由文本。仍请核实接收范围。':
  '文件为明文，可能含日志、标识、报告或复核原文，不含可播放录音。请仅保存到获准的本机位置。'+(type==='完整报告'?'只读 HTML 不能恢复工单，继续复核请另存 JSON。':'')
 ask('保存'+type+'？',hint,()=>{save(name,make(),mime);toast('已请求下载，请确认文件存在并可打开后再关闭本页。')})
}
$('backup').onclick=()=>exportFile('全部 '+items.length+' 张工单','HCognix-workspace.json',()=>Book.pack(items))
$('empty').onclick=()=>ask('清空当前队列？','未保存的材料、草稿和复核记录会丢失。下载到电脑的文件不会被删除。',erase)
$('reload').onclick=()=>{if(noDraft())$('load').click()}
$('load').onchange=async()=>{
 const f=chosen('load'),session=++loadRev
 if(!f)return
 try{
  const raw=await read(f,Book.maxBytes)
  if(session!==loadRev||!noDraft())return
  const doc=Guard.inspect(JSON.parse(raw))
  if(['synthetic','public_approved'].includes(doc?.source_type)&&Array.isArray(doc.evidence)){
   const log=doc.evidence.map(x=>{if(!/^[A-Z]\d{1,6}$/.test(x.id)||typeof x.text!=='string')throw Error('网关证据格式错误');return '['+x.id+'] '+x.text}).join('\n')
   const item=Book.make('HC-0001',{title:'文本材料 · 网关输入',asset:doc.project,notes:doc.task,log,training:doc.source_type==='synthetic'})
   ask('打开文本材料？','确认有权处理且已脱敏。将替换整个队列，未备份的材料会丢失。',()=>{erase();items=[item];dirty=true;select(item)});return
  }
  const list=Book.restore(raw)
  const drills=list.filter(training).length
  ask('载入 '+list.length+' 张工单？','其中 '+drills+' 张为演练或含仿真材料。请确认有权处理且已脱敏。将替换整个队列，未备份的材料会丢失。恢复后不含原声，来源及授权未经核实。',()=>{erase();items=list;select(items[0])})
 }catch(e){toast(message(e))}
 finally{if(session===loadRev)$('load').value=''}
}
document.addEventListener('click',async e=>{
 if($('aside').classList.contains('open')&&!$('aside').contains(e.target)&&e.target.id!=='openMenu')$('aside').classList.remove('open')
 const b=e.target.closest('button')
 if(!b)return
 const d=b.dataset,k=d.act
 if(d.close){$(d.close).close();return}
 if(d.filter!=null){filter=+d.filter;queue();return}
 if(d.id){if(!noDraft())return;select(items.find(t=>t.id===d.id));return}
 if(!k)return
 try{
  if(k==='discard')return ask('放弃本次复核草稿？','已保存的意见会保留。',()=>{draft=false;render()})
  if(!noDraft())return
  if(k==='new')return start()
  if(k==='demo'&&!items.length){items=examples();select(items[0]);return}
  if(k==='open')return $('reload').click()
  if(k==='manual')return $('manual').showModal()
  if(k==='template')return save('HCognix-log.csv','time_ms,level,code,message\r\n','text/csv')
  const t=now
  if(k==='extend')return openForm(t)
  if(k.startsWith('tab')||k==='review'||k==='events'){tab=k==='review'?2:k==='events'?1:+k.slice(3);render();if(k==='review')$('tabs').scrollIntoView();return}
  if(k==='delete')ask('移除 '+t.id+'？','未保存的复核内容将丢失。',()=>{
   items=items.filter(r=>r!==t)
   if(!items.length){erase();return}
   if(chosenItem===t){chosenItem=null;$('attach').value=''}
   dirty=true;select(items[0])
  })
  if(k==='brief')exportFile('精简摘要','HCognix-summary.html',()=>ReviewDoc.brief(t),'text/html')
  if(k==='report')exportFile('完整报告','HCognix-'+t.id+'.html',()=>ReviewDoc.html(t),'text/html')
  if(k==='json')exportFile('单张工单',t.id+'.json',()=>Book.pack([t]))
  if(k==='attach'){chosenItem=t;$('attach').click();return}
  if(k==='audio')exportFile('声学记录',t.id+'-audio.json',()=>t.input.audio)

  if(k==='play')await play()
  if(k.startsWith('clip-')){
   const target=t.c.timeline.find(x=>x.src==='A'&&x.index===+k.slice(5))
   await play(Math.max(.001,target.local/1000-t.c.a.offset-.35))
  }
 }catch(err){toast(message(err))}
})
window.addEventListener('beforeunload',e=>{if(dirty||draft){e.preventDefault();e.returnValue=''}})
render()
$('new').disabled=false
$('boot').hidden=true
})()
