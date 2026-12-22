// Navigation and review share the current board. No hardware decisions are inferred from the example board.
const labHost=document.getElementById("lab-content");
const labMenu=document.getElementById("lab-nav");
let labTab=profile.resourceLab?"architecture":"mux",labQuery="";
const reviewItems=profile.reviewItems??[
  {id:"schematic",title:"原理图复核",detail:"按原厂资料核对供电、复位、时钟与未用引脚。"},
  {id:"layout",title:"PCB 复核",detail:"复查实际封装、叠层、回流路径及制造能力。"}
];
// Four-column guidance tables group rules by topic, keeping board checks separate.
function guidanceModule(){
  return profile.modules.find(m=>m.id==="guidance" && m.kind==="table" && m.columns?.length===4 && m.items?.length);
}
function labTabs(){
  if(!questDesk.ready)return [["versions","项目版本","folder","保存 · 对比 · 恢复"]];
  const tabs=[];
  if(profile.resourceLab)tabs.push(["architecture","芯片架构","map","核心 · 总线 · 共享 PHY"],["allocation","智能分配","planner","组合试排 · 冲突解释"]);
  tabs.push(["mux","引脚规划","map","选组 · 占用 · 电平"]);
  if(profile.headerLab)tabs.push(["header","40 针排针","list","物理针位 · 功能对照"]);
  if(profile.assistLab)tabs.push(["assist","原理图助手","book","电路要点 · 测量记录"]);
  if(profile.powerLab)tabs.push(["power","电源树","power","供电路径 · 电流预算"],
    ["timing","电源时序","timing","上电 · 复位 · 关机"],["boot","启动流程","boot","启动路径 · 故障定位"]);
  tabs.push(["guide","外设百科","peripheral","接口 · 电路 · 布线"]);
  const guide=guidanceModule();
  if(guide)tabs.push(["guidance",guide.title,"book",guide.items.length+" 项 · 查原文"]);
  if(profile.pcbLab)tabs.push(["pcb","PCB 约束","planner","叠层 · 布线 · DDR"]);
  if(profile.netlistLab)tabs.push(["netlist","网表检查","find","本地导入 · 逐项核对"]);
  tabs.push(["review","设计检查","list","核对进度 · 资料导出"],["versions","项目版本","folder","保存 · 对比 · 恢复"]);
  return tabs;
}
function labForTopic(item){
  if(item===guidanceModule())return true;
  if(item.items?.length)return false;
  if(["boot","timing","power"].includes(item.id))return !!profile.powerLab;
  return item.id==="peripheral-details" && profile.peripheralLab || item.id==="guidance" && profile.reviewItems;
}
function openLab(tab,lookup=""){
  labTab=labTabs().some(x=>x[0]===tab)?tab:(questDesk.ready?"mux":"versions");
  labQuery=lookup;
  switchView("lab");
}
document.getElementById("lab-view").addEventListener("click",()=>openLab(labTab));
document.addEventListener("click",event=>{
  const jump=event.target.closest("[data-lab]");
  if(jump)openLab(jump.dataset.lab,jump.dataset.lookup||"");
  const block=event.target.closest("[data-lab-block]");
  if(block) {
    const id=block.dataset.labBlock;
    if(planBlocks.some(b=>b.id===id))planSelected=id;
    switchView("planner");
    if(id)focusPlanSelection();
  }
  const edit=event.target.closest("[data-lab-edit]");
  if(edit)edit.dataset.labEdit==="undo"?restoreEdit(undoStack,redoStack):restoreEdit(redoStack,undoStack);
});
function renderLab(){
  ensurePlan();
  labMenu.innerHTML=labTabs().map(([key,label,art])=>'<button type="button" data-lab="'+key+'" aria-pressed="'+(key===labTab)+'">'+
    icon(art,22)+escapeHtml(label)+'</button>').join("");
  const edit=["mux","header","review","allocation","versions"].includes(labTab);
  labHost.innerHTML=(edit?'<div class="lab-tools"><span role="status">'+escapeHtml(planStatus)+'</span>'+
    '<button class="lab-btn" data-lab-block="">返回框图</button><button class="lab-btn" data-lab-edit="undo"'+(!undoStack.length?" disabled":"")+'>撤销</button>'+
    '<button class="lab-btn" data-lab-edit="redo"'+(!redoStack.length?" disabled":"")+'>重做</button></div>':"")+'<div class="lab-area"></div>';
  const root=labHost.querySelector(".lab-area");
  const query=labQuery;
  labQuery="";
  if(labTab==="architecture")questResources.architecture(root,query);
  else if(labTab==="allocation")questResources.allocation(root,query);
  else if(labTab==="assist")renderAssistLab(root,query);
  else if(labTab==="pcb")renderPcbLab(root,query);
  else if(labTab==="netlist")renderNetlistLab(root,query);
  else if(labTab==="versions")questVersions.render(root);
  else if(labTab==="mux")renderMuxLab(root,query);
  else if(labTab==="header")renderHeaderLab(root);
  else if(labTab==="guide")renderPeripheralLab(root,query);
  else if(labTab==="guidance")renderGuidance(root,query);
  else if(labTab==="review")renderDesignReview(root);
  else renderPowerLab(root,labTab,query);
  if(profile.assistLab && ["power","timing"].includes(labTab))root.insertAdjacentHTML("afterbegin",
    '<div class="cq-cross"><button class="lab-btn" data-lab="assist" data-lookup="@'+labTab+'">'+(labTab==="power"?"查看电源负载与余量":"查看时序波形与实测窗口")+' ›</button></div>');
  if(profile.resourceLab && labTab==="mux")root.querySelector(".mux-banner .mux-buttons")?.insertAdjacentHTML("afterbegin",'<button class="lab-btn" data-lab="allocation">全局组合试排 ›</button>');
}
function renderGuidance(root,query){
  const {title,columns,note,items,refs}=guidanceModule();
  const groups=[...new Set(items.map(item=>item.cells[0]))];
  const esc=escapeHtml;
  let active=-1;
  root.innerHTML='<section class="panel hw-guide"><div class="hw-heading"><h2>'+icon("book",29)+esc(title)+'</h2>'+
    '<button type="button" class="lab-btn" data-lab="review">设计检查 ›</button></div>'+
    '<div class="hw-controls"><p>'+esc(note??"")+' '+references(refs)+'</p>'+
    '<div class="hw-toolbar"><input id="hw-search" type="search" autocomplete="off" placeholder="搜信号、参数或页码" aria-label="搜索指南">'+
    '<button type="button" class="lab-btn" id="hw-reset">重置</button><b role="status"></b></div>'+
    '<div class="hw-filters" role="group" aria-label="按'+esc(columns[0])+'筛选">'+
    ["全部",...groups].map((g,i)=>'<button type="button" class="lab-btn" data-hw-group="'+(i-1)+'">'+esc(g)+'</button>').join("")+
    '</div></div><table><thead><tr>'+[...columns.slice(1),"查原文"].map(c=>'<th scope="col">'+esc(c)+'</th>').join("")+
    '</tr></thead><tbody></tbody></table><p class="lab-note" hidden>未找到匹配的条目。试试其他关键词或重置筛选。</p></section>';
  const search=root.querySelector("#hw-search"),table=root.querySelector("table");
  search.value=query;
  function draw(){
    const terms=search.value.split(/\s+/).map(normalize).filter(Boolean);
    const rows=items.filter(({cells,refs})=>{
      if(active!==-1 && cells[0]!==groups[active])return false;
      const fields=[...cells,...refs.map(r=>[r.page,r.label].join(" "))].map(normalize);
      return terms.every(t=>fields.some(field=>field.includes(t)));
    });
    for(const button of root.querySelectorAll("[data-hw-group]"))
      button.setAttribute("aria-pressed",Number(button.dataset.hwGroup)===active);
    root.querySelector("[role=status]").textContent=rows.length+" / "+items.length+" 项";
    table.hidden=!rows.length;
    root.querySelector(".lab-note").hidden=!!rows.length;
    table.tBodies[0].innerHTML=rows.map(({cells:[group,name,rule,check],refs})=>
      '<tr><th scope="row"><span data-tone="'+groups.indexOf(group)%6+'">'+esc(group)+'</span>'+esc(name)+'</th>'+
      '<td data-field="'+esc(columns[2])+'">'+esc(rule)+'</td><td data-field="'+esc(columns[3])+'">'+esc(check)+'</td>'+
      '<td class="hw-links">'+refs.map(ref=>sourceLink(ref.id,ref,true)).join("")+'</td></tr>').join("");
  }
  search.oninput=draw;
  root.querySelector(".hw-filters").onclick=event=>{
    const btn=event.target.closest("[data-hw-group]");
    if(btn){active=Number(btn.dataset.hwGroup);draw();}
  };
  root.querySelector("#hw-reset").onclick=()=>{active=-1;search.value="";draw();search.focus();};
  draw();
}
function commitHeader(){
  planStatus="";
  persistPlan();
  renderLab();
}
function hasPlanWork(){
  return !!(planBlocks.length || chipPosition || [ioLevels,headerAssignments,reviewMarks].some(map=>Object.keys(map).length));
}
function parseLabData(raw){
  const header={},levels={},marks={};
  if(raw.bundle && raw.project!==profile.slug)throw new Error("完整设计属于其他板卡项目。");
  const valid=new Set((profile.headerLab?.pins??[]).filter(p=>!p.fixed).map(p=>String(p.number)));
  for(const [n,id] of Object.entries(raw.headerAssignments??{})){
    if(!valid.has(n) || !muxKeys.has(id))throw new Error("无法识别的排针分配 #"+n);
    header[n]=id;
  }
  for(const [d,v] of Object.entries(raw.ioLevels??{})){
    if(!profile.ioLab?.domains[d]?.allowed?.includes(v))throw new Error("无效的 IO 域设置 "+d);
    levels[d]=v;
  }
  for(const {id} of reviewItems){
    const m=raw.reviewMarks?.[id];
    if(m)marks[id]={done:m.done===true,note:String(m.note??"").slice(0,500)};
  }
  return {headerAssignments:header,ioLevels:levels,reviewMarks:marks};
}
function isHeaderBlock(block){
  return !!profile.headerLab && (block.header || profile.headerLab.blockTitle===block.title);
}
function planEditorTools(block){
  const editor=planUi.editor;
  if(block.locked)for(const ctrl of editor.querySelectorAll("[data-select-route],[data-pick-link],[data-remove-link],#plan-bind,#plan-remove")){
    ctrl.disabled=true;
  }
  const lookup=escapeHtml(block.title);
  const section=profile.assistLab?.sections.find(r=>r.topic===block.title);
  const rule=profile.pcbLab?.rules.find(r=>block.links.some(l=>r.keys?.includes(l.key)));
  const tools='<div class="lab-inline"><button type="button" data-lab="mux" data-lookup="'+block.id+'">引脚规划</button>'+
    '<button type="button" data-lab="guide" data-lookup="'+lookup+'">外设百科</button>'+
    (section?'<button type="button" data-lab="assist" data-lookup="'+lookup+'">核对电路</button>':"")+
    (rule?'<button type="button" data-lab="pcb" data-lookup="'+escapeHtml(rule.id)+'">布线规则</button>':"")+
    '<button type="button" id="lock-plan" aria-pressed="'+!!block.locked+'">'+(block.locked?"解除锁定":"锁定引脚")+'</button>'+
    (isHeaderBlock(block)?'<button type="button" data-lab="header">排针定义 · '+Object.keys(headerAssignments).length+' 个信号</button>':"")+'</div>'+
    (!block.links.length&&!block.parent?'<label class="lab-standalone"><input type="checkbox" id="standalone-block"'+(block.locked?" disabled":"")+(block.standalone?" checked":"")+'> 无需直接分配芯片引脚</label>':"");
  editor.querySelector("h2").insertAdjacentHTML("afterend",tools);
  editor.querySelector("#lock-plan").onclick=()=>{
    block.locked=!block.locked;
    persistPlan();renderPlan();
  };
}
function pinPlanDetail(pin){
  const rows=analyzePlan().assignments.filter(({entry})=>entry.ball.position===pin.ball)
    .map(({block,entry})=>block.title+" · "+entry.signal);
  for(const item of headerRecords())if(item.entry.ball.position===pin.ball)rows.push(item.block.title+" · "+item.entry.signal);
  const io=ioInfo({ball:{position:pin.ball}});
  return (rows.length?'<p>规划中 · '+escapeHtml(rows.join("、"))+'</p>':"")+
    (io.domain?'<button class="lab-btn" data-lab="mux" data-lookup="@levels">'+escapeHtml(io.domain+" · "+ioLevelLabel(io))+'</button>':"")+ioCaution(pin.ball);
}
function designTasks(){
  const a=analyzePlan(),assigned=planBlocks.length-a.pending;
  const all=[...a.assignments,...headerRecords()];
  const io=all.filter(r=>r.entry.ball.gpio);
  const unknown=new Set(io.filter(r=>!ioInfo(r.entry).level).map(r=>r.entry.ball.position));
  const tasks=[
    {id:"diagram",title:"功能框图",detail:planBlocks.length+" 个功能块，"+a.pending+" 个待分配",done:assigned>0&&!a.pending,tab:"planner"},
    {id:"iomux",title:"引脚与复用",detail:a.ballCount+" 个框图球位，"+a.issues.length+" 项冲突",done:!!all.length&&!a.issues.length&&!a.pending,tab:"mux"}
  ];
  if(profile.ioLab)tasks.push({id:"levels",title:"IO 域供电",detail:io.length?unknown.size+" 个已选 GPIO 仍需确认域电压。另行核对外设电平。":"尚未选用 GPIO",done:!!io.length&&!unknown.size&&!all.some(r=>levelIssue(r.entry,r.link.target)),tab:"mux"});
  if(profile.headerLab)tasks.push(...headerReview());
  if(profile.powerLab)tasks.push(...powerReview());
  if(profile.assistLab && typeof assistReview==="function")tasks.push(...assistReview());
  if(profile.resourceLab)tasks.push(questResources.review());
  for(const item of reviewItems)tasks.push({...item,manual:true,done:reviewMarks[item.id]?.done===true,note:reviewMarks[item.id]?.note??""});
  return tasks;
}
function designStats(tasks=designTasks()){
  const done=tasks.filter(t=>t.done).length;
  return {done,total:tasks.length,percent:Math.round(100*done/Math.max(1,tasks.length))};
}
function progressBanner(){
  const tasks=designTasks(),{done,total,percent}=designStats(tasks),next=tasks.find(t=>!t.done);
  return '<button class="mission" data-lab="review">'+icon("planner",34)+
    '<span><strong>设计检查　'+done+' / '+total+'</strong><small>'+escapeHtml(next?"下一项 · "+next.title:"已逐项记录，请复核设计")+'</small></span>'+
    '<span class="mission-bar" aria-hidden="true"><i style="width:'+percent+'%"></i></span><b>'+percent+'%</b><span>查看任务 ›</span></button>';
}

function exportAssignments(){
  const a=analyzePlan();
  const cols=["功能块","外设","选组","GPIO","球位","信号","CFG","IO 域","本板标称 V","目标 V","参考板网络","复核项"];
  const out=[cols];
  const header=new Map((profile.headerLab?headerRows():[]).map(r=>[r.number,r]));
  for(const {entry,block,link,number} of [...a.assignments,...headerRecords()]){
    const io=ioInfo(entry);
    const flags=number?header.get(number)?.issues:[...(a.byBlock.get(block.id)??[])];
    out.push([block.title,link.key,link.route,entry.ball.gpio?.id,entry.ball.position,entry.signal,entry.cfg??"专用",io.domain,io.level,link.target,entry.ball.gpio?.reference??entry.ball.reference,flags?.join(" / ")]);
  }
  for(const block of planBlocks.filter(needsAssignment))out.push([block.title,"待分配",...Array(10).fill("")]);
  const cell=v=>'"'+String(v??"").replace(/^\s*[=+\-@\t\r]/,"'$&").replaceAll('"','""')+'"';
  downloadPlan(profile.slug+"-signals.csv",new Blob(["\ufeff"+out.map(r=>r.map(cell).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
}
function exportDesign(){
  const a=analyzePlan();
  const payload={...planData(),bundle:1,project:profile.slug,board:profile.board,exportedAt:new Date().toISOString(),
    tasks:designTasks(),issues:a.issues,headerRows:profile.headerLab?headerRows():[],
    ...questLabSnapshot(),power:profile.powerLab?powerSnapshot():null,sources:profile.sources};
  downloadPlan(profile.slug+"-design.json",new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}));
}
function renderDesignReview(root){
  const tasks=designTasks(),a=analyzePlan(),stats=designStats(tasks);
  const row=(t,i)=>{
    const jump=t.tab==="planner"?'data-lab-block=""':'data-lab="'+escapeHtml(t.tab)+'"'+(t.id==="levels"?' data-lookup="@levels"':'');
    return '<section class="check-row" data-done="'+!!t.done+'"><strong class="check-number">'+(t.done?"✓":String(i+1).padStart(2,"0"))+
      '</strong><div><h3>'+escapeHtml(t.title)+'</h3><p>'+escapeHtml(t.detail)+'</p>'+
      (t.refs?'<small>'+references(t.refs)+'</small>':"")+
      (t.manual?'<input type="text" maxlength="500" data-review-note="'+escapeHtml(t.id)+'" aria-label="'+escapeHtml(t.title)+'复核记录" placeholder="记录结论、页码或测量结果" value="'+escapeHtml(t.note)+'">':"")+
      '</div>'+(t.manual?'<label><input type="checkbox" data-review-check="'+escapeHtml(t.id)+'"'+(t.done?' checked':'')+'> 已复核</label>':
        '<button type="button" class="lab-btn" '+jump+'>'+(t.done?"查看":"去处理")+' ›</button>')+'</section>';
  };
  root.innerHTML='<div class="lab-review"><section class="panel"><h2>设计检查 · '+stats.done+' / '+stats.total+'</h2>'+
    '<p class="lab-note">按完成的检查项计数。自动检查只覆盖已建模的条件，人工记录请在改版后重新核对。</p>'+
    tasks.map(row).join("")+'</section><aside><div class="panel lab-export"><h2>'+icon("folder",26)+'设计资料</h2>'+
    '<button class="lab-btn main" id="design-json">导出完整设计 JSON</button>'+
    '<button class="lab-btn" id="design-csv">导出信号分配 CSV</button>'+
    '<button class="lab-btn" id="design-png">导出框图 PNG</button>'+
    '<button class="lab-btn" data-lab-block="">回到框图导入 JSON</button>'+
    '<button class="lab-btn" data-lab="versions">保存版本与比较</button><p>完整 JSON 包含规划、排针、电平、检查、电源及已启用的原理图和 PCB 记录。原始网表与本机版本历史单独保留。</p></div>'+
    '<div class="panel lab-export"><h2>复核提示</h2><p>'+a.pending+' 个待分配功能块 · '+a.issues.length+' 项冲突</p>'+
    a.issues.map(s=>'<p class="lab-alert">'+escapeHtml(s)+'</p>').join("")+
    (guidanceModule()?'<button class="lab-btn" data-lab="guidance">查看硬件设计指南</button>':'')+
    '<button class="lab-btn" data-lab="mux">查看引脚建议</button></div></aside></div>';
  root.querySelector("#design-json").onclick=exportDesign;
  root.querySelector("#design-csv").onclick=exportAssignments;
  root.querySelector("#design-png").onclick=()=>{
    canvasHeight=Math.max(baseHeight,chipPosition ? chipPosition.y+chipHeight+chipMargin : 0,
      ...planBlocks.map(block=>block.y+blockHeight(block)+22));
    exportDiagram();
  };
  root.oninput=e=>{
    const id=e.target.dataset.reviewNote;
    if(!id)return;
    reviewMarks[id]={...reviewMarks[id],note:e.target.value};
    persistPlan("note-"+id);
    labHost.querySelector('[data-lab-edit="undo"]').disabled=!undoStack.length;
    labHost.querySelector('[data-lab-edit="redo"]').disabled=!redoStack.length;
  };
  root.onchange=e=>{
    const id=e.target.dataset.reviewCheck;
    if(!id)return;
    reviewMarks[id]={...reviewMarks[id],done:e.target.checked};
    persistPlan();renderLab();
  };
}
