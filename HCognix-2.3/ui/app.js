'use strict'
;(()=>{
const $=id=>document.getElementById(id)
const esc=x=>String(x??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]))
const lines=xs=>xs.length?'<ul>'+xs.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':''
const refs=ids=>ids.map(id=>'<span class="ref">'+esc(id)+'</span>').join('')
const alarmed=t=>t.history.at(-1)?.decision===Desk.answers[3]||t.c.isHazard
const done=t=>t.history.length>0
const state=t=>alarmed(t)?'安全升级':done(t)?t.history.at(-1).decision:t.c.state
const tone=t=>alarmed(t)?'red':!done(t)&&(t.c.urgent||t.c.a?.reject)?'amber':''
const fmt=Desk.sec
const act=(k,txt,css='')=>'<button type="button" data-act="'+k+'" class="'+css+'">'+txt+'</button>'
const sample=Hearing.analyze(Uint8Array.from(atob(DEMO.sound),x=>x.charCodeAt(0)).buffer)
sample.report.sha256=DEMO.hash;sample.report.source='synthetic'
const srcCSV='time_ms,level,code,message\n'
let items=[
 Book.make('HC-0001',{title:'自动拧紧 · 第 4 步扭矩确认失败',asset:'ST-04',motion:DEMO.AF301,log:srcCSV+'0,INFO,CYCLE,工位周期开始\n1483,INFO,TOOL4,进入扭矩确认窗口\n1950,WARN,TQ4,保持条件未确认',sync:true,notes:'仿真演练。日志为演示时间对齐而编写，运动报告由 EdgeMotion 生成。'},[],true),
 Book.make('HC-0002',{title:'11 秒录音 · 重复冲击',asset:'SYN-A003',audio:sample.report},[],true,sample.samples),
 Book.make('HC-0003',{title:'点胶轨迹 · X 轴持续偏差',asset:'SIM-XY',motion:DEMO.disturbed,notes:'用仿真轨迹演练如何复核持续残差，未记录实际胶路状态。'},[],true),
 Book.make('HC-0004',{title:'上下料 · 通信中断',asset:'ST-07',log:'机器人上报通信超时\n采集器记录网络链路断开',notes:'两端时钟尚未核对。'},[],true),
 Book.make('HC-0005',{title:'安全演练 · 防护异常',asset:'ST-02',notes:'自编演练。操作员报告安全门失效，人员状态未知。'},[],true)
]
let now=items[0], tab=0, filter=0, dirty=false,toastTimer, player, ctx
const filters=['全部','待复核','已记录','升级']
function toast(v){clearTimeout(toastTimer);$('toast').textContent=v;$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,4600)}
function message(e){return e instanceof SyntaxError?'JSON 文件解析失败，请检查格式。':e.message||'处理失败，请核对材料格式。'}
function ask(t,msg,cb){$('ask').textContent=t;$('askText').textContent=msg;$('yes').onclick=()=>{$('confirm').close();cb()};$('confirm').showModal()}
function queue(){
 let q=$('query').value.trim().toLowerCase()
 $('count').textContent=items.length
 $('filters').innerHTML=filters.map((k,i)=>'<button data-filter="'+i+'" class="'+(filter===i?'on':'')+'">'+k+'</button>').join('')
 $('queue').innerHTML=items.filter(t=>[true,!done(t),done(t),alarmed(t)][filter]&&[t.id,t.c.asset,t.c.title,t.c.m?.headline,...t.c.timeline.map(e=>e.text)].join(' ').toLowerCase().includes(q)).map(t=>
 '<button data-id="'+t.id+'" class="unit '+(now===t?'active':'')+'"><span class="line"><span class="ident">'+t.id+'</span><span class="tag '+tone(t)+'">'+state(t)+'</span></span><strong>'+esc(t.c.title)+'</strong><small>'+esc(t.c.asset)+' &nbsp; · &nbsp; '+(t.demo?'演练':'导入')+' &nbsp; · &nbsp; '+t.c.evidence.length+' 类材料</small></button>').join('')||'<p class="empty">没有匹配的工单</p>'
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
 return '<div class="callout">'+refs(c.evidence.map(e=>e.id))+esc(c.evidence[0].heading)+'<br>'+esc(c.evidence[0].details[0]?.slice(0,95))+'</div>'
}
function banner(t){
 const c=t.c, m=c.m,a=c.a, hazard=alarmed(t), best=c.candidates[0]
 const event=c.timeline.find(e=>['alarm','residual','status'].includes(e.kind))
 const info=hazard?'本单仅保留风险信息与证据。请由现场授权负责人核实，系统未自动通知任何人。':event?.text||a?.events[0]?.text||best.why
 const stats=m?[['记录时长',fmt(m.durationMs)],['轴数',m.metrics.length],['首条重点记录',event?fmt(event.start):'—']]:a?[['分析时长',fmt(a.duration*1000)],['声音事件',a.events.length],['质量筛查',a.reject?'拒判':'通过']]:[['材料类别',c.evidence.length],['事件条数',c.timeline.length],['复核记录',t.history.length]]
 return '<div class="overview"><div class="summaryRow"><div><div class="kicker '+(hazard?'risk':'')+'">'+(hazard?'安全优先':m?'运动分析':a?'声学初筛':'日志与描述')+' &nbsp; / &nbsp; '+(hazard?'S05':c.route)+'</div><h2>'+esc(hazard?'转交现场安全负责人':m?.headline||a?.observation||best.label)+'</h2><p>'+esc(info)+'</p>'+(t.wave?act('play','▶ 试听片段','text')+'　':a?.hash?act('attach','核验原声','text')+'　':'')+act('events','查看事件时序 →','text')+'</div><div class="signal">'+draw(t)+'</div></div><div class="stats">'+stats.map(([txt,val])=>'<div><small>'+txt+'</small><strong>'+esc(val)+'</strong></div>').join('')+'</div></div>'
}
function evidence(c,open=false){
 return '<div class="box"><div class="line"><h3>证据索引</h3><small>'+c.evidence.length+' 类材料</small></div>'+c.evidence.map(e=>'<details '+(open?'open':'')+'><summary>'+refs([e.id])+esc(e.label)+'<span class="badge">'+esc(e.heading)+'</span></summary>'+lines(e.details)+'</details>').join('')+'</div>'
}
function insights(t){
 const c=t.c, alert=alarmed(t)
 const status=alert?'<div class="box danger"><b>常规研判已暂停</b><p>按现场应急预案转交处理。工单只记录意见，不提供操作指令或复产许可。</p></div>':
 '<div class="box"><div class="line"><h3>候选解释</h3><small>'+(done(t)?'已记录工程师意见':'待人工核实')+'</small></div>'+c.candidates.map(x=>'<div class="row"><h4>'+refs(x.refs)+esc(x.label)+'</h4><p>'+esc(x.why)+'</p><div class="callout"><b>下一步核对</b>'+esc(x.check)+'</div></div>').join('')+'</div>'
 const last=t.history.at(-1)
 return banner(t)+'<div class="two"><div class="stack">'+status+(last?'<div class="box"><h3>最近一次复核</h3><p class="lead">'+refs(last.refs)+esc(last.decision)+' · '+esc(last.who)+'</p><p>'+esc(last.basis)+'</p></div>':'')+act('review',last?'查看复核记录 →':alert?'记录安全转交 →':'填写工程师复核 →','primary stretch')+'</div><div class="stack">'+evidence(c)+'<div class="box"><h3>证据缺口与边界</h3>'+lines(c.warnings.length?c.warnings:['缺少独立检查和对照证据，无法认定根因。'])+'</div></div></div>'
}
function timeline(t){
 const c=t.c, m=c.m
 let data='<div class="box"><div class="line"><h3>事件时序</h3><span class="pill '+(c.sync?'':'gray')+'">'+(c.sync?'已声明同一时基':'按来源分组')+'</span></div>'
 data+='<p class="dim">'+(c.sync?'时间已加偏移量。录音 '+c.offsets.A+' ms，日志 '+c.offsets.L+' ms。无时标记录仅保留行序。':'时间相对于各自的起点，跨来源的先后关系未知。')+'</p>'
 if(c.sync&&!alarmed(t))data+='<div class="callout"><b>时间近邻 · 相距不超过 50 ms</b>'+(c.links.map(l=>esc(l.ref+' ↔ '+l.near+'　相距 '+l.gapMs+' ms')).join('<br>')||'未发现符合条件的运动与声学或日志事件。')+'<br>只比较时间间隔，不能证明因果。最多取前 100 个运动重点事件、展示 40 对。</div>'
 data+='<div class="events">'+(c.timeline.map(e=>'<div class="event"><span>'+refs([e.id+'-'+e.index])+'</span><span class="mono">'+fmt(e.start)+(e.end!==e.start?' – '+fmt(e.end):'')+(e.start!==e.local?'<br><small>原 '+fmt(e.local)+'</small>':'')+'</span><div>'+esc(e.text)+(e.src==='A'&&t.wave?' '+act('clip-'+e.index,'试听附近','text'):'')+'</div></div>').join('')||'<p class="empty">没有可展示的事件</p>')+'</div></div>'
 if(m)data+='<div class="box"><div class="line"><h3>'+esc(m.type==='edge'?'EdgeMotion · 模型残差':'AxisFlow · 跟随误差')+'</h3><span class="ident">'+esc(m.asset)+' / '+esc(m.run)+'</span></div><div class="wideTable"><table><thead><tr><th>轴</th><th>绝对峰值 mm</th><th>均方根 mm</th><th>行程外</th><th>速度超出</th></tr></thead><tbody>'+m.metrics.map(v=>'<tr><td>'+esc(v.axis)+'</td><td>'+v.peakMm.toFixed(6)+'</td><td>'+(v.rmseMm==null?'—':v.rmseMm.toFixed(6))+'</td><td>'+esc(v.beyond??'—')+'</td><td>'+esc(v.speedExcess??'—')+'</td></tr>').join('')+'</tbody></table></div></div>'
 return data+evidence(c,true)
}
function reviews(t){
 const c=t.c
 const opts=arr=>arr.map(v=>'<option>'+esc(v)+'</option>').join('')
 const hist='<div class="box"><h3>复核历史 · '+t.history.length+'</h3><small>按追加顺序展示，签名与时间未经独立验证。</small>'+[...t.history].reverse().map(r=>'<div class="record"><b>'+esc(r.decision)+'</b><p>'+esc(r.target)+'</p><p>'+refs(r.refs)+esc(r.basis)+'</p><small>'+esc(r.who)+' · '+esc(new Date(r.when).toLocaleString('zh-CN',{hour12:false}))+'</small></div>').join('')+'</div>'
 const form=t.history.at(-1)?.decision===Desk.answers[3]?'<div class="box danger">本单已记录安全转交，常规复核已锁定。没有向外部发送任何消息。</div>':
 '<form id="review" class="box"><h3>追加工程师意见</h3><small>仅记录当前材料支持程度，不认定根因或允许复产。</small><label>复核对象<select id="target">'+opts(c.candidates.map(x=>x.label))+'</select></label><div class="pair"><label>复核结论<select id="decision">'+opts(c.isHazard?[Desk.answers[3]]:c.candidates[0].label.includes('尚无足够')?Desk.answers.slice(2):[Desk.answers[2],Desk.answers[0],Desk.answers[1],Desk.answers[3]])+'</select></label><label>复核人代号<input id="who" required maxlength="32" placeholder="如 ENG-01"></label></div><b>引用证据</b>'+c.evidence.map(e=>'<label class="tick"><input name="cite" type="checkbox" value="'+e.id+'">'+refs([e.id])+esc(e.heading)+'</label>').join('')+'<label>依据与待办<textarea id="basis" required maxlength="550" rows="4" placeholder="哪些观察支持或排除这条线索？还需核对哪些材料？"></textarea></label><p class="error" role="alert" id="reviewError"></p><button class="primary">保存复核记录</button></form>'
 return '<div class="two"><div class="stack">'+form+hist+'</div><div class="stack">'+evidence(c,true)+'</div></div>'
}
function render(){
 stop();queue()
 if(!now){$('case').innerHTML='<h1>新建第一张工单</h1><p class="lead">上传运动记录、录音或粘贴一段日志。</p>'+act('new','＋ 新建工单','primary');$('tabs').innerHTML=$('pane').innerHTML='';return}
 const t=now,c=t.c
 $('case').innerHTML='<div class="tags"><span class="ident">'+t.id+'</span><span class="pill '+tone(t)+'">'+state(t)+'</span><span class="pill gray">'+(t.demo?'内置演练':c.m?.source==='simulation'?'含仿真材料':'导入 · 未核实')+'</span></div><div class="head"><div><h1>'+esc(c.title)+'</h1><p class="dim">'+esc(c.asset)+' &nbsp; / &nbsp; '+c.evidence.map(e=>e.label).join(' + ')+'</p></div><div class="actions">'+(!alarmed(t)?act('extend','补充材料'):'')+act('json','保存工单')+act('report','导出报告 ↓','primary')+'</div></div>'
 $('tabs').innerHTML=['研判摘要','时间线与证据','工程师复核'+(t.history.length?' · '+t.history.length:'')].map((v,i)=>act('tab'+i,v,i===tab?'on':'')).join('')
 $('pane').innerHTML=[insights,timeline,reviews][tab](t)+'<div class="line"><div class="actions">'+(t.demo&&!alarmed(t)?act('gateway','网关练习输入 ↓','text'):'')+(t.input.audio?act('audio','声音报告 JSON ↓','text'):'')+'</div>'+act('delete','移除本单','text quiet')+'</div>'
 if($('review'))$('review').onsubmit=e=>{
  e.preventDefault()
  try{
   if(t.history.length>=60)throw Error('本单复核记录上限为 60 条')
   const note=Desk.note({target:$('target').value,decision:$('decision').value,who:$('who').value,basis:$('basis').value,refs:Array.from(document.querySelectorAll('[name="cite"]:checked'),x=>x.value),when:new Date().toISOString()},c)
   t.history.push(note);dirty=true;render();toast('复核已写入本页，请及时备份。')
  }catch(err){$('reviewError').textContent=message(err)}
 }
}
function select(t){now=t;tab=0;$('aside').classList.remove('open');render();window.scrollTo(0,0)}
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
$('attach').onchange=async()=>{
 const f=chosen('attach'),item=chosenItem
 if(!f||!item)return
 try{
  const buf=await read(f,64*1024*1024,true)
  const a=item.c.a,h=await digest(buf)
  if(!h)throw Error('当前浏览器不支持本机摘要校验。')
  if(h!==a.hash.toLowerCase())throw Error('原声摘要不符，已拒绝关联。')
  const {samples}=Hearing.analyze(buf,a.offset)
  if(Math.abs(samples.length/16000-a.duration)>.001)throw Error('摘要相符但片段长度不符，未关联。')
  if(item!==now||!items.includes(item))return
  item.wave=samples
  if(tab===2)tab=0
  render();toast('原声摘要和片段长度相符，已恢复试听。')
 }catch(e){toast(message(e))}
 finally{$('attach').value=''}
}
let parent=null,record=null,rev=0,pendingLog=null
function openForm(base=null){
 stop();parent=base;rev++;record=base?.input.motion||null
 $('entry').reset();$('entryError').textContent='';$('submit').disabled=false
 $('batchWrap').hidden=true;$('offsets').hidden=true
 $('entry').querySelector('details').open=false
 $('entry').querySelector('h2').textContent=base?'补充材料 · 新建关联单':'新建工单'
 if(base){
  $('title').value=base.c.title.slice(0,70)+' · 补充'
  $('asset').value=base.c.asset
  $('notes').value='关联 '+base.id+'（'+(base.demo?'演练':'导入')+'）\n'+(base.input.notes||'')
  $('log').value=base.input.log||''
  if(record)fillRuns(base.input.runIndex||0)
  $('entryError').textContent='未另选文件时保留本单运动与声音资料。请重新确认时间基准，原复核仅保留在原工单。'
 }
 $('create').showModal()
}
function fillRuns(index){
 const list=Motion.read(record)
 $('runIndex').innerHTML=list.map((m,i)=>'<option value="'+i+'">'+esc(m.run+' · '+m.headline)+'</option>').join('')
 if(list.length>1&&index==null)$('runIndex').insertAdjacentHTML('afterbegin','<option value="" selected>选择一个批次</option>')
 else $('runIndex').value=String(index||0)
 $('batchWrap').hidden=false
 if(!$('asset').value)$('asset').value=list[0].asset.slice(0,50)
}
async function read(file,limit,bytes=false){
 if(!file||!file.size||file.size>limit)throw Error('文件为空或过大，当前上限 '+(limit/1024).toFixed(0)+' KiB。')
 const buf=await file.arrayBuffer()
 if(bytes)return buf
 return new TextDecoder('utf-8',{fatal:true}).decode(buf)
}
const chosen=id=>$(id).files[0]
const readJSON=async f=>JSON.parse(await read(f,4*1024*1024))
$('motion').onchange=async()=>{
 const f=chosen('motion'),session=rev
 $('batchWrap').hidden=true;$('entryError').textContent='';record=null
 if(!f){if(parent?.input.motion){record=parent.input.motion;fillRuns(parent.input.runIndex||0)}return}
 try{const d=await readJSON(f);if(session===rev&&chosen('motion')===f){fill(d)}}
 catch(err){if(session===rev&&chosen('motion')===f){record=null;$('entryError').textContent=message(err)}}
 function fill(d){record=d;fillRuns(null)}
}
$('logfile').onchange=async()=>{
 const f=chosen('logfile'),session=rev;pendingLog=f
 if(!f)return
 try{
  const s=await read(f,256*1024);Desk.logs(s)
  if(rev===session&&chosen('logfile')===f){$('log').value=s;$('entryError').textContent=''}
 }catch(e){if(rev===session){$('entryError').textContent=message(e);$('logfile').value=''}}
 finally{if(pendingLog===f)pendingLog=null}
}
$('sync').onchange=()=>$('offsets').hidden=!$('sync').checked
$('entry').onsubmit=async e=>{
 e.preventDefault()
 const session=rev
 $('submit').disabled=true;$('entryError').textContent=''
 try{
  if(items.length>=Book.maxCases)throw Error('已达 36 张上限，请备份后清理工单。')
  const f=chosen('sound'),ref=chosen('reference')
  if(pendingLog&&pendingLog===chosen('logfile'))throw Error('请等待日志文件读取完成')
  if(chosen('motion')&&!record)throw Error('请等待有效运动报告读取完成')
  if(record&&$('runIndex').value==='')throw Error('请先选择一条运行记录')
  const sync=$('sync').checked
  const input={title:$('title').value,asset:$('asset').value,notes:$('notes').value,log:$('log').value,sync,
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
  let n=Math.max(0,...items.map(i=>Number(i.id.slice(3))))+1
  if(n>999999){n=1;while(items.some(i=>+i.id.slice(3)===n))n++}
  const item=Book.make('HC-'+String(n).padStart(4,'0'),input,[],false,wave)
  items.unshift(item);dirty=true;$('create').close();resetList();select(item)
 }catch(err){if(session===rev)$('entryError').textContent=message(err)}
 finally{if(session===rev)$('submit').disabled=false}
}
$('new').onclick=()=>openForm()
$('help').onclick=()=>$('manual').showModal()
$('query').oninput=queue
$('openMenu').onclick=()=>$('aside').classList.add('open')
$('closeMenu').onclick=()=>$('aside').classList.remove('open')
$('backup').onclick=()=>{try{save('HCognix-workspace.json',Book.pack(items));toast('请确认备份已下载。文件含日志和原报告，不含 WAV 原声。')}catch(e){toast(message(e))}}
$('empty').onclick=()=>ask('清空当前队列？','清空后未备份的材料和复核记录会丢失。下载到电脑的文件不会被删除。',()=>{items=[];resetList();dirty=false;select(null)})
$('reload').onclick=()=>$('load').click()
$('load').onchange=async()=>{
 const f=chosen('load')
 if(!f)return
 try{
  const doc=JSON.parse(await read(f,Book.maxBytes))
  if(['synthetic','public_approved'].includes(doc?.source_type)&&Array.isArray(doc.evidence)){
   const log=doc.evidence.map(x=>{if(!/^[A-Z]\d{1,6}$/.test(x.id)||typeof x.text!=='string')throw Error('网关证据格式错误');return '['+x.id+'] '+x.text}).join('\n')
   const id='HC-'+String(Math.max(0,...items.map(i=>+i.id.slice(3)))+1).padStart(4,'0')
   const item=Book.make(id,{title:'文本材料 · 网关输入',asset:doc.project,notes:doc.task,log})
   if(items.length>=Book.maxCases)throw Error('队列已满')
   items.unshift(item);dirty=true;resetList();select(item);return
  }
  const list=Book.restore(JSON.stringify(doc))
  ask('载入 '+list.length+' 张工单？','将替换整个队列。请先备份当前内容。恢复后仅按本地材料处理，不恢复原声。',()=>{items=list;dirty=false;resetList();select(items[0])})
 }catch(e){toast(message(e))}
 finally{$('load').value=''}
}
document.addEventListener('click',async e=>{
 if($('aside').classList.contains('open')&&!$('aside').contains(e.target)&&e.target.id!=='openMenu')$('aside').classList.remove('open')
 const b=e.target.closest('button')
 if(!b)return
 const d=b.dataset,k=d.act
 if(d.close){$(d.close).close();return}
 if(d.filter!=null){filter=+d.filter;queue();return}
 if(d.id){select(items.find(t=>t.id===d.id));return}
 if(!k)return
 try{
  if(k==='new')return openForm()
  const t=now
  if(k==='extend')return openForm(t)
  if(k.startsWith('tab')||k==='review'||k==='events'){tab=k==='review'?2:k==='events'?1:+k.slice(3);render();if(k==='review')$('tabs').scrollIntoView();return}
  if(k==='delete')ask('移除 '+t.id+'？','未保存的复核内容将丢失。',()=>{items=items.filter(r=>r!==t);dirty=items.length>0;select(items[0]||null)})
  if(k==='report')save('HCognix-'+t.id+'.html',ReviewDoc.html(t),'text/html')
  if(k==='json')save(t.id+'.json',Book.pack([t]))
  if(k==='attach'){chosenItem=t;$('attach').click();return}
  if(k==='audio')save(t.id+'-audio.json',t.input.audio)
  if(k==='gateway')save(t.id+'-gateway.json',Book.gateway(t))
  if(k==='play')await play()
  if(k.startsWith('clip-')){
   const target=t.c.timeline.find(x=>x.src==='A'&&x.index===+k.slice(5))
   await play(Math.max(.001,target.local/1000-t.c.a.offset-.35))
  }
 }catch(err){toast(message(err))}
})
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}})
render()
})()
