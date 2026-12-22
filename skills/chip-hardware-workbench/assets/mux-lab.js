// Use the existing per-signal identities for all four views (ball, plan, mux and header).
const muxKeys=new Map();
const registeredMux=[];
for(const item of peripherals)for(const entry of item.entries){
  if(!entry.ball.gpio || entry.cfg===null)continue;
  const row={entry,key:item.key};
  muxKeys.set(entryKey(entry),row);
  if(entry.ball.gpio.uses.some(u=>u[0]===entry.cfg && u[1]===entry.signal))registeredMux.push(row);
}
function headerRecords(){
  return Object.entries(headerAssignments).flatMap(([num,id])=>{
    const match=muxKeys.get(id);
    if(!match)return [];
    const {entry,key}=match;
    const link={key,route:entry.route in routeNames?"":entry.route,target:profile.headerLab?.targetLevel};
    return [{entry,link,number:Number(num),block:{id:"header-"+num,title:"排针 #"+num,locked:true}}];
  });
}
function levelChoices(){
  return [...new Set(Object.values(profile.ioLab?.domains??{}).flatMap(d=>d.allowed))];
}
function ioInfo(entry){
  const meta=profile.ioLab?.balls[entry.ball.position];
  const domain=meta?.domain??"";
  return {domain,level:ioLevels[domain]??"",allowed:profile.ioLab?.domains[domain]?.allowed??[],row:meta?.row};
}
function ioCaution(position){
  const pin=profile.ioLab?.balls[position];
  if(!pin?.note)return "";
  const links=(pin.refs??[]).map(ref=>sourceLink(ref.id,ref,true)).join(" · ");
  return '<span class="io-caution">'+escapeHtml(pin.note)+(links?" "+links:"")+'</span>';
}
function ioLevelLabel({allowed,level}){
  if(allowed?.length===1)return "固定 "+allowed[0]+" V";
  return level?level+" V":"电压待核对";
}
function levelIssue(entry,target){
  if(!target || !entry.ball.gpio)return "";
  const {domain,level,allowed}=ioInfo(entry);
  if(level && level!==target)return domain+" 已设 "+level+" V，接口目标 "+target+" V，检查电平转换";
  if(allowed.length && !allowed.includes(target))return domain+" 不支持直接使用 "+target+" V";
  return "";
}
function routeClash(a,b){
  return a.key===b.key && a.route && b.route && a.route!==b.route;
}
function checkExtraConnections(assignments,addIssue){
  const reported=new Set();
  const warn=(label,blocks)=>{
    const key=blocks.map(b=>b.id).join(",")+label;
    if(!reported.has(key)){reported.add(key);addIssue(label,blocks);}
  };
  const header=headerRecords();
  const targets=new Map();
  for(const r of [...assignments,...header]){
    const {block,link,entry}=r;
    const domain=ioInfo(entry).domain;
    if(domain && link.target){
      const prior=targets.get(domain);
      if(!prior)targets.set(domain,r);
      else if(prior.link.target!==link.target)
        warn(domain+" 的直连目标不一致 · "+prior.block.title+" "+prior.link.target+" V / "+block.title+" "+link.target+" V",[prior.block,block]);
    }
    const voltage=levelIssue(entry,link.target);
    if(voltage)warn(block.title+" · "+voltage,[block]);
    for(const reg of registeredMux){
      if(reg.key===link.key && !(reg.entry.route in routeNames) && link.route && reg.entry.route!==link.route)
        warn(block.title+" · "+link.key+" "+link.route+" 与项目登记 "+reg.entry.route+" 不同",[block]);
    }
    if(r.number){
      if(entry.ball.gpio.uses.length)warn(block.title+" · "+entry.ball.position+" 已在项目中登记",[block]);
    }
    for(const h of header){
      if(r.number && r.number>=h.number)continue;
      if(h.entry.ball.position===entry.ball.position || routeClash(link,h.link)){
        const why=h.entry.ball.position===entry.ball.position?entry.ball.position+" 重复占用":link.key+" 复用组不一致";
        warn(block.title+" 与 "+h.block.title+" · "+why,[block,h.block]);
      }
    }
  }
}
function selectedPlanRecords(blocks=planBlocks){
  const records=[];
  for(const block of blocks)for(const link of block.links)
    for(const entry of selectedEntries(link))records.push({block,link,entry});
  return [...records,...headerRecords()];
}
function muxCandidate(link,route){
  const next={...link,route};
  // Keep explicit exclusions of optional lines when their suffix changes.
  if(link.route && route!==link.route && link.excluded.length){
    const role=e=>e.signal.replace(/_(?:M\d+|ORG)$/,"");
    const excluded=new Set(plannedEntries(link).filter(e=>link.excluded.includes(entryKey(e))).map(role));
    next.excluded=[...new Set([...link.excluded,...plannedEntries(next).filter(e=>excluded.has(role(e))).map(entryKey)])];
  }
  return next;
}
function scoreRoute(block,link,route,records){
  const next=muxCandidate(link,route);
  const entries=selectedEntries(next);
  const obstacles=new Set(),unverified=new Set(),project=new Set(),ref=new Set();
  const busy=records.filter(r=>r.link!==link);
  const selected=new Map();
  for(const other of busy)if(routeClash(next,other.link))obstacles.add(other.block.title+" 正在使用 "+link.key+" "+other.link.route);
  for(const reg of registeredMux)if(reg.key===link.key && route && !(reg.entry.route in routeNames) && reg.entry.route!==route)
    obstacles.add("项目登记了 "+link.key+" "+reg.entry.route);
  for(const e of entries){
    const pos=e.ball.position,pin=e.ball.gpio;
    if(selected.has(pos) && entryKey(selected.get(pos))!==entryKey(e))obstacles.add(pos+" 组内信号重叠，需手选");
    selected.set(pos,e);
    if(pin?.uses.length){
      if(pin.uses.some(u=>u[1]===e.signal && u[0]===e.cfg))project.add(pos);
      else obstacles.add(pos+" 已登记 "+pin.uses.map(u=>u[2]||u[1]).join("、"));
    }
    if(referenceMatch(e))ref.add(pos);
    for(const other of busy){
      if(other.entry.ball.position!==pos)continue;
      if(!other.number && !lineConflicts([other,{entry:e,block,link:next}]))continue;
      obstacles.add(pos+" · "+other.block.title+(other.block.locked?"（锁定）":"")+" / "+other.entry.signal);
    }
    const problem=levelIssue(e,next.target);
    if(problem)obstacles.add(problem);
    if(next.target && pin){
      const domain=ioInfo(e).domain;
      const incompatible=domain&&busy.find(r=>r.link.target && r.link.target!==next.target && ioInfo(r.entry).domain===domain);
      if(incompatible)obstacles.add(domain+" · "+incompatible.block.title+" 目标 "+incompatible.link.target+" V，与本接口直连目标不同");
    }
    if(pin && (!ioInfo(e).level || !next.target))unverified.add(ioInfo(e).domain||pos);
  }
  if(!entries.length)obstacles.add(link.key==="gpio"?"请在框图中勾选具体 GPIO":"没有可用信号，请检查勾选项");
  return {next,entries,route,obstacles:[...obstacles],unverified:[...unverified],ref:ref.size,project:project.size};
}
function referenceMatch(entry){
  const reference=entry.ball.gpio?.reference??entry.ball.reference;
  return !!reference && (reference===entry.signal || reference.startsWith(entry.signal+"_") || reference.endsWith("_"+entry.signal));
}
function routeOptions(block,link,records){
  const routes=planRoutes(link.key);
  return (routes.length?routes:[""]).map(r=>scoreRoute(block,link,r,records)).sort((a,b)=>
    a.obstacles.length-b.obstacles.length || b.project-a.project || Number(!!a.unverified.length)-Number(!!b.unverified.length) ||
    Number(b.route===link.route)-Number(a.route===link.route) || b.ref-a.ref || collator.compare(a.route,b.route));
}
// Trial changes are evaluated on a copy. Recheck each later choice against prior recommendations.
function proposeRoutes(){
  const draft=JSON.parse(JSON.stringify(planBlocks)),proposals=[];
  const jobs=draft.flatMap((block,i)=>block.locked?[]:block.links.map((link,j)=>({block,link,i,j})))
    .filter(j=>planRoutes(j.link.key).length)
    .sort((a,b)=>Number(!a.link.route)-Number(!b.link.route)||planRoutes(a.link.key).length-planRoutes(b.link.key).length);
  for(const {block,link,i,j} of jobs){
    const options=routeOptions(block,link,selectedPlanRecords(draft));
    const now=options.find(o=>o.route===link.route),best=options[0];
    if(now && !now.obstacles.length || best.obstacles.length || best.route===link.route)continue;
    proposals.push({i,j,title:block.title,key:link.key,from:link.route,to:best.route,next:best.next,pending:best.unverified.length});
    block.links[j]=best.next;
  }
  return proposals;
}
let muxBlock="",muxIndex=0,muxProbe="",muxSearch="";
function muxDomainPanel(){
  if(!profile.ioLab)return "";
  const {domains,balls,refs}=profile.ioLab;
  const budget=profile.powerLab?powerSnapshot().estimate:{};
  const counts=new Map();
  for(const rec of selectedPlanRecords()){
    const item=ioInfo(rec.entry);
    if(!counts.has(item.domain))counts.set(item.domain,new Set());
    counts.get(item.domain).add(rec.entry.ball.position);
  }
  return '<details class="panel mux-domains" id="io-panel"><summary>本板 IO 电压域 · '+Object.keys(ioLevels).length+' / '+
    Object.values(domains).filter(d=>d.allowed.length).length+' 已设置</summary><div class="io-grid">'+
    Object.entries(domains).sort(([a],[b])=>collator.compare(a,b)).map(([key,d])=>{
      const total=Object.values(balls).filter(b=>b.domain===key).length;
      const rail=d.ball && profile.powerLab?.rails?.find(r=>r.pins?.includes(d.ball));
      const v=rail && budget[rail.id]?.v;
      const differs=v && ioLevels[key] && Number(ioLevels[key])!==v;
      return '<div><b>'+escapeHtml(key)+'</b><small>'+ (counts.get(key)?.size||0)+' / '+total+' 脚使用中</small>'+
        (d.allowed.length?'<select data-domain="'+escapeHtml(key)+'" aria-label="'+escapeHtml(key)+' 本板标称电压"><option value="">待核对</option>'+
        d.allowed.map(v=>'<option value="'+escapeHtml(v)+'"'+(ioLevels[key]===v?" selected":"")+'>'+escapeHtml(v)+' V</option>').join("")+'</select>'+
        '<small>'+escapeHtml([d.ball,d.refNet].filter(Boolean).join(" · 参考网 "))+'</small>':'')+
        (d.note?'<small>'+escapeHtml(d.note)+'</small>':'')+
        (v?'<button class="lab-btn" data-lab="power" data-lookup="'+escapeHtml(rail.id)+'">预算 '+escapeHtml(v)+' V'+(differs?' · 有差异':'')+' ›</button>':'')+'</div>';
    }).join("")+'</div><p class="lab-note">每个域共用一项本板标称电压，按原理图确认后填写。这里只比较静态直连电平，切换电压、转换器、上拉和上电状态需另查。参考网名不代表本板接法。'+references(refs)+'</p></details>';
}

function muxTable(entries){
  return '<div class="lab-scroll"><table><thead><tr><th>球位</th><th>GPIO</th><th>本次信号</th><th>CFG</th><th>IO 域</th><th>原厂参考网</th><th>本板登记</th></tr></thead><tbody>'+
    entries.map(e=>{
      const pin=e.ball.gpio, io=ioInfo(e);
      const ref=pin?.reference||e.ball.reference||"—";
      return '<tr><td><button class="pin-button" data-mux-ball="'+escapeHtml(e.ball.position)+'">'+escapeHtml(e.ball.position)+'</button></td>'+
        [pin?.id||"专用",e.signal,e.cfg??"—",io.domain?io.domain+" · "+ioLevelLabel(io):"—",
        ref+(referenceMatch(e)?" ✓":""),pin?.uses.map(u=>u[2]||u[1]).join("、")||"—"].map((t,i)=>"<td>"+escapeHtml(t)+(i===5?ioCaution(e.ball.position):"")+"</td>").join("")+"</tr>";
    }).join("")+'</tbody></table></div>';
}
function renderMuxLab(root,lookup){
  const a=analyzePlan(),proposals=proposeRoutes(),esc=escapeHtml;
  const showLevels=lookup==="@levels"||document.getElementById("io-panel")?.open;
  if(lookup && !showLevels){
    const found=planBlocks.find(b=>b.id===lookup)??planBlocks.find(b=>b.links.some(l=>l.key===lookup));
    if(found){
      muxBlock=found.id;muxIndex=Math.max(0,found.links.findIndex(l=>l.key===lookup));muxProbe="";
    }else if(peripheralByKey.has(lookup))muxProbe=lookup;
    muxSearch="";
  }
  const block=planBlocks.find(b=>b.id===muxBlock)??planBlocks.find(b=>b.links.some(l=>planRoutes(l.key).length&&!l.route))??
    planBlocks.find(b=>b.links.some(l=>planRoutes(l.key).length))??planBlocks[0];
  muxBlock=block?.id??"";
  if(!block?.links[muxIndex])muxIndex=0;
  const probe=peripheralByKey.has(muxProbe);
  const link=probe?makePlanLink(muxProbe):block?.links[muxIndex];
  const item=link&&peripheralByKey.get(link.key);
  const options=link?routeOptions(block??{id:"new"},link,selectedPlanRecords()):[];
  const locked=!!block?.locked && !probe;
  const rows=planBlocks.map(b=>{
    const label=b.locked?"已锁定":a.affected.has(b.id)?"冲突":needsAssignment(b)?"待分配":b.standalone?"独立":"已规划";
    const tone=a.affected.has(b.id)?"bad":needsAssignment(b)?"warn":"good";
    return '<button class="mux-block" data-mux-block="'+b.id+'" data-match="'+esc(normalize(b.title+" "+b.links.map(l=>l.key).join(" ")))+
      '" aria-pressed="'+(b===block)+'"><b>'+esc(b.title)+'</b><span class="dot-state '+tone+'">'+label+'</span></button>';
  }).join("");
  const panel=options.map((o,i)=>{
    const {route,obstacles,entries,unverified}=o;
    const current=!probe && route===link.route;
    const suggested=!obstacles.length && !i && !current && !locked;
    const tone=obstacles.length?"bad":unverified.length?"warn":"good";
    const mark=obstacles.length?"有冲突":unverified.length?"电平待核":"占用检查通过";
    const unique=route?entries.filter(e=>e.route===route):[];
    const peek=unique.length?unique.slice(0,4).map(e=>e.signal+" · "+e.ball.position+" / "+e.ball.gpio?.id).join("　")+
      (unique.length>4?" …":""):entries.slice(0,6).map(e=>e.ball.position).join(" · ")+(entries.length>6?" …":"");
    const disabled=locked||obstacles.length;
    return '<article class="mux-choice '+tone+'"><div class="mux-heading"><h3>'+esc(route||"当前信号")+
      (current?' <span class="lab-tag">当前</span>':suggested?' <span class="lab-tag">优先比较</span>':"")+'</h3><b class="dot-state '+tone+'">'+mark+'</b></div>'+
      '<div class="mux-heading"><p class="mux-signal">'+esc(peek||"未选择信号")+'</p><div class="mux-buttons">'+
      (probe && block && !block.locked && !block.links.some(l=>l.key===link.key)?'<button class="lab-btn" data-attach-route="'+i+'"'+(disabled?" disabled":"")+'>绑定至所选块</button>':"")+
      (current?"":'<button class="lab-btn main" data-apply-route="'+i+'"'+(disabled?" disabled":"")+'>'+(probe?"新增功能块":"应用 "+esc(route))+'</button>')+'</div></div>'+
      '<p>'+entries.length+' 条信号 · 参考网名匹配 '+o.ref+' · 本板登记匹配 '+o.project+'</p>'+
      (obstacles.length?'<p class="lab-alert">'+esc(obstacles.join("　/　"))+'</p>':"")+
      (unverified.length?'<p class="lab-warn">待确认域或外设电平 · '+esc(unverified.join(" / "))+'</p>':"")+
      (entries.length?'<details'+((current||suggested)&&entries.length<=12?" open":"")+'><summary>信号与参考接法对比</summary>'+
        muxTable([...unique,...entries.filter(e=>!unique.includes(e))])+'</details>':"")+'</article>';
  }).join("");
  const levels=levelChoices();
  const chooseTarget=link && !probe && levels.length && item.entries.some(e=>e.ball.gpio)?
    '<label class="mux-level">外设直连电平 <select id="mux-target"'+(locked?" disabled":"")+'><option value="">待确认</option>'+
    levels.map(v=>'<option value="'+esc(v)+'"'+(link.target===v?" selected":"")+'>'+esc(v)+' V</option>').join("")+'</select></label>':"";
  root.innerHTML='<div class="panel mux-banner"><div><h2>'+icon("map",27)+'引脚规划</h2><span>'+a.ballCount+' 个框图球位 · '+headerRecords().length+' 个排针信号 · '+a.issues.length+' 项冲突</span></div>'+
    '<div class="mux-buttons"><button class="lab-btn" id="show-levels"'+(!profile.ioLab?' hidden':'')+'>设置 IO 电压域</button><button class="lab-btn main" id="mux-auto">查看选组建议 · '+proposals.length+'</button></div></div>'+
    '<div id="mux-suggest" class="panel" hidden></div>'+muxDomainPanel()+
    '<div class="mux-grid"><aside class="panel mux-blocks"><h2>功能块 <small>'+planBlocks.length+'</small></h2>'+
    '<input id="mux-search" type="search" placeholder="查找名称或外设" aria-label="搜索已规划的功能块" value="'+esc(muxSearch)+'">'+
    '<div id="mux-b-list">'+(rows||'<p class="lab-note">先在右侧选择外设试排</p>')+'</div></aside>'+
    '<section class="panel mux-work"><div class="mux-heading"><h2>'+esc(block?.title||"外设试排")+'</h2><div class="mux-buttons">'+
    (block?'<button class="lab-btn" id="mux-lock" aria-pressed="'+!!block.locked+'">'+(block.locked?"已锁定 · 解锁":"锁定引脚")+'</button>'+
    '<button class="lab-btn" data-lab-block="'+block.id+'">编辑功能块</button>':"")+'</div></div>'+
    '<div class="mux-heading"><div class="mux-buttons">'+(block?.links??[]).map((l,i)=>
      '<button class="lab-btn" data-mux-index="'+i+'" aria-pressed="'+(!probe && muxIndex===i)+'">'+esc(l.key+" "+l.route)+'</button>').join("")+'</div>'+
    '<select id="mux-try" aria-label="选择外设试排"><option value="">选择外设试排…</option>'+
    categories.map(([cat,label])=>'<optgroup label="'+esc(label)+'">'+peripherals.filter(p=>p.category===cat&&p.key!=="gpio").map(p=>'<option value="'+esc(p.key)+'"'+(p.key===muxProbe?" selected":"")+'>'+esc(p.label)+'</option>').join("")+'</optgroup>').join("")+'</select></div>'+
    (a.byBlock.has(muxBlock)?'<p class="lab-alert">'+esc([...a.byBlock.get(muxBlock)].join(" / "))+'</p>':"")+
    (link?'<div class="mux-heading"><h3>'+esc(item.label)+(probe?" · 试排":"")+'</h3>'+chooseTarget+'<button class="lab-btn" data-lab="guide" data-lookup="'+esc(link.key)+'">外设百科 ›</button></div>'+
      (locked?'<p class="lab-warn">已锁定，参与冲突检查，换组前请解锁。</p>':"")+panel:
      '<p class="lab-note">此功能块没有绑定的外设。选择上方的外设试排，或回到框图标记无需占用芯片引脚。</p>')+
    '<p class="lab-note">逐组检查当前球位、登记用途、排针与已填电平，优先保留已有且无冲突的方案。✓ 仅表示参考网名匹配。必需信号、共享 PHY、时钟与实际电路仍需核对。</p></section></div>';
  const io=root.querySelector("#io-panel");
  const redraw=()=>{const opened=io?.open;renderMuxLab(root,"");if(opened)root.querySelector("#io-panel").open=true;};
  if(showLevels && io){io.open=true;if(lookup)io.scrollIntoView({block:"nearest"});}
  const search=root.querySelector("#mux-search");
  search.oninput=()=>{
    muxSearch=search.value;
    for(const btn of root.querySelectorAll("[data-mux-block]"))btn.hidden=!btn.dataset.match.includes(normalize(muxSearch));
  };
  search.oninput();
  const picked=root.querySelector('.mux-block[aria-pressed="true"]');
  if(picked&&!picked.hidden)picked.parentNode.scrollTop=Math.max(0,picked.offsetTop-picked.parentNode.clientHeight/2);
  const save=(message="")=>{
    planStatus=message;
    persistPlan();
    const opened=io?.open;
    renderLab();
    if(opened)labHost.querySelector("#io-panel").open=true;
  };
  root.onchange=e=>{
    const el=e.target;
    if(el.id==="mux-try"){muxProbe=el.value;redraw();return;}
    if(el.dataset.domain){
      if(el.value)ioLevels[el.dataset.domain]=el.value;
      else delete ioLevels[el.dataset.domain];
      save();
    }else if(el.id==="mux-target"&&!locked){link.target=el.value;save();}
  };
  root.onclick=e=>{
    const btn=e.target.closest("button");if(!btn)return;
    const d=btn.dataset;
    if(d.muxBlock){muxBlock=d.muxBlock;muxIndex=0;muxProbe="";redraw();}
    else if(d.muxIndex!==undefined){muxIndex=Number(d.muxIndex);muxProbe="";redraw();}
    else if(d.muxBall)locateBall(d.muxBall);
    else if(btn.id==="show-levels"){io.open=true;io.scrollIntoView({block:"nearest"});}
    else if(btn.id==="mux-lock"){block.locked=!block.locked;save();}
    else if(btn.id==="mux-auto"){
      const box=root.querySelector("#mux-suggest");box.hidden=!box.hidden;
      box.innerHTML='<h3>选组预览</h3><p>依次试排未选组或有冲突的外设，保留锁定项和已可用的组。按当前信号检查，仍需确认电平与接口完整性。</p>'+
        proposals.map(p=>'<p><b>'+esc(p.title+" · "+p.key)+'</b>　'+esc(p.from||"待选")+' → '+esc(p.to)+(p.pending?"　电平待核":"")+'</p>').join("")+
        (proposals.length?'<button class="lab-btn main" id="commit-routes">应用这 '+proposals.length+' 项建议</button>':'<p>暂无可直接换组的功能块。未绑定的外设、已锁定的组和无可用组的冲突需要手动处理。</p>')+
        a.issues.map(s=>'<p class="lab-alert">'+esc(s)+'</p>').join("");
    }else if(btn.id==="commit-routes"){
      for(const p of proposals)if(!planBlocks[p.i].locked)planBlocks[p.i].links[p.j]=p.next;
      muxBlock=planBlocks[proposals[0].i].id;muxIndex=proposals[0].j;muxProbe="";
      save("已应用 "+proposals.length+" 项选组建议，可一次撤销。");
    }else if(d.applyRoute!==undefined||d.attachRoute!==undefined){
      const opt=options[Number(d.applyRoute??d.attachRoute)];
      if(!opt||opt.obstacles.length||locked)return;
      if(d.attachRoute!==undefined){
        if(!block || block.locked)return;
        block.links.push(opt.next);delete block.standalone;
        muxIndex=block.links.length-1;
      }else if(probe){
        if(planBlocks.length>=planLimit){labHost.querySelector('[role="status"]').textContent="已达到功能块上限。";return;}
        const created=newPlanBlock(item.label,[opt.next],nextPosition());
        planBlocks.push(created);planSelected=muxBlock=created.id;muxIndex=0;
      }else block.links[muxIndex]=opt.next;
      muxProbe="";muxSearch="";save();
    }
  };
}
