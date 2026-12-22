const artCache=new Map();
function icon(name,size=26) {
  const id=name+size;
  if(!artCache.has(id)) artCache.set(id,sprite(name,size));
  return artCache.get(id);
}
const homeTools=[
  ["map","封装引脚图",()=>balls.filter(ball=>ball.rawName!=="NP").length+" 个封装引脚"],
  ["peripheral","外设复用",()=>peripherals.length+" 个外设与信号组"],
  ["list","GPIO 列表",()=>pins.length+" 个 · "+registeredCount+" 已登记"],
  ["planner","板级规划",()=>planBlocks.length+" 块 · "+analyzePlan().pending+" 待分配"]
];
const topicIcon={"peripheral-details":"peripheral",guidance:"book",boot:"boot",timing:"timing",power:"power"};
const fileFormat=source=>source.href.split("#")[0].split(".").pop().toLowerCase();
const fileIcon=source=>icon(fileFormat(source),23);
function libraryFile(source){
  if(!profile.libraryRoot||source.catalogOnly)return null;
  const root=new URL(profile.libraryRoot,document.baseURI);
  const file=new URL(source.href,document.baseURI);
  if(!file.href.startsWith(root.href))return null;
  const relative=decodeURIComponent(file.pathname.slice(root.pathname.length));
  const directory=new URL(".",file).href;
  let path=file.href;
  if(file.protocol==="file:"){
    path=decodeURIComponent(file.pathname);
    if(/^\/[A-Za-z]:\//.test(path))path=path.slice(1).replaceAll("/","\\");
    if(file.host)path="//"+file.host+path;
  }
  return {relative,directory,path};
}
function libraryRow(source){
  const file=libraryFile(source);
  const type=fileFormat(source).toUpperCase();
  const title=sourceLink(source.id)+'<span class="file-type">'+escapeHtml(type)+'</span>';
  const location=source.catalogOnly?'<small class="library-path">'+escapeHtml(decodeURIComponent(source.href.split("/").pop().split("#")[0]))+'</small>':file?'<small class="library-path" title="'+escapeHtml(file.path)+'">'+escapeHtml(file.relative)+'</small>':"";
  const actions=file?'<div class="library-actions"><a target="_blank" rel="noopener" href="'+escapeHtml(file.directory)+
    '" aria-label="'+escapeHtml(source.title+' 所在目录')+'">所在目录 ↗</a>'+
    '<button type="button" data-copy-file="'+escapeHtml(source.id)+'" aria-label="'+escapeHtml('复制路径 · '+source.title)+'">复制路径</button></div>':"";
  return '<li data-source-id="'+escapeHtml(source.id)+'">'+fileIcon(source)+'<div class="library-info"><div title="'+escapeHtml(source.note??source.title)+'">'+
    title+'</div>'+location+'</div>'+actions+'</li>';
}
function renderOverview(moduleId) {
  if(!questDesk.ready)return questDesk.renderDraft();
  ensurePlan();
  const areas=labTabs().map(([key,name,art,note])=>'<div class="topic"><button class="site-card lab-entry" type="button" data-lab="'+key+'">'+
    icon(art,26)+'<strong>'+escapeHtml(name)+'</strong><span class="topic-state">'+escapeHtml(note)+'</span><b>›</b></button></div>').join("")+
    profile.modules.filter(item=>!labForTopic(item)).map(item=>{
    const open=item.id===moduleId;
    return '<div class="topic"><button class="site-card" type="button" data-module="'+escapeHtml(item.id)+
      '" aria-expanded="'+open+'">'+icon(topicIcon[item.id]??"book",24)+'<strong>'+escapeHtml(item.title)+
      '</strong><span class="topic-state">'+(item.items?.length?"已整理":"待整理")+
      '</span><span class="caret" aria-hidden="true">'+(open?"−":"+")+'</span></button>'+
      (open?'<div id="overview-module" tabindex="-1"><p>'+escapeHtml(item.note ?? "")+'</p>'+moduleBody(item)+
        '<div class="topic-refs">'+references(item.refs)+'</div></div>':"")+'</div>';
  }).join("");
  const plans=analyzePlan();
  const program=plans.issues.length ? plans.issues.length+" 项冲突" : "";
  const board=profile.board ? '<span class="board-name">'+escapeHtml(profile.board)+'</span>' : "";
  const folder=profile.catalogOnly?'<span title="运行 npm run local 可接入本机资料库">仅索引</span>':profile.libraryRoot?'<a class="library-folder" target="_blank" rel="noopener" href="'+
    escapeHtml(profile.libraryRoot)+'" title="'+escapeHtml(decodeURIComponent(profile.libraryRoot))+'">打开目录 ↗</a>':"";
  const fileRows=profile.sources.map(libraryRow).join("");
  const tools=homeTools.map(([name,title,stats])=>'<button type="button" class="tool-link" data-tool="'+name+'">'+
    icon(name,48)+'<span><strong>'+title+'</strong><small>'+
    (name==="planner" && program?escapeHtml(program):escapeHtml(stats()))+'</small></span><b aria-hidden="true">›</b></button>').join("");
  overview.innerHTML='<section class="workshop"><canvas width="538" height="116" class="panorama" aria-hidden="true"></canvas>'+
    '<div class="workshop-console">'+board+'<h2 aria-label="'+escapeHtml(profile.chip)+'"><canvas class="wordmark" aria-hidden="true"></canvas></h2>'+
    '<p>'+escapeHtml(profile.package.spec).replace(/ · /g," ·<wbr> ").replace(/(\d+) (mm|balls)\b/g,"$1&nbsp;$2")+'</p><button type="button" id="hero-search">'+icon("find",22)+
    '<span>搜索引脚、外设或设计资料</span><kbd>/</kbd></button></div></section>'+
    '<div class="home-tools">'+tools+'</div>'+progressBanner()+'<div class="resources">'+
    '<section class="panel topics"><h2>'+icon("book",26)+'设计室</h2>'+areas+'</section>'+
    '<section class="panel library"><h2>'+icon("folder",26)+'资料库<span>'+profile.sources.length+' 份</span>'+folder+'</h2>'+
    '<ul>'+fileRows+'</ul></section></div>';
  workshopScene(overview.querySelector(".panorama"));
  animateTerminal(overview.querySelector(".panorama"));
  pixelWord(overview.querySelector(".wordmark"),profile.chip);
}
overview.addEventListener("click",async event=>{
  const copy=event.target.closest("[data-copy-file]");
  if(copy){
    const {path}=libraryFile(sourced.get(copy.dataset.copyFile));
    try{
      await navigator.clipboard.writeText(path);
      copy.textContent="已复制";
      setTimeout(()=>{copy.textContent="复制路径";},1600);
    }catch{
      // Some browsers block clipboard writes from local files.
      window.prompt("请复制完整文件路径",path);
    }
    return;
  }
  const tool=event.target.closest("[data-tool]");
  if(tool) {
    clearQuery();
    switchView(tool.dataset.tool);
    return;
  }
  if(event.target.closest("#hero-search")) return openFinder();
  const card=event.target.closest("[data-module]");
  if (!card) return;
  const sectionId=card.dataset.module;
  const expand=card.getAttribute("aria-expanded")!=="true";
  const scroll=window.scrollY;
  renderOverview(expand?sectionId:null);
  window.scrollTo(0,scroll);
  const focus=[...overview.querySelectorAll("[data-module]")].find(item=>item.dataset.module===sectionId);
  focus.focus({preventScroll:true});
  if(expand) document.getElementById("overview-module").scrollIntoView({block:"nearest"});
});

function clearQuery() {
  for(const control of [ui.query,ui.bank,ui.status,ui.family]) control.value="";
  mapScope=null;
}
const filterToggle=document.getElementById("toggle-filters");
function refreshFilterBadge() {
  const active=[ui.status,ui.bank,ui.family].filter(control=>control.value).length;
  filterToggle.textContent=(filterToggle.getAttribute("aria-expanded")==="true"?"收起":"筛选")+(active?" · "+active:"");
}
filterToggle.addEventListener("click",()=>{
  filterToggle.setAttribute("aria-expanded",String(filterToggle.getAttribute("aria-expanded")!=="true"));
  refreshFilterBadge();
});
const finder=document.getElementById("finder");
const findInput=document.getElementById("find-input");
const findResults=document.getElementById("find-results");
let found=[],cursor=0;
function openFinder() {
  findInput.value="";
  updateFinder();
  finder.showModal();
  findInput.focus();
}
function updateFinder() {
  const terms=findInput.value.trim().split(/\s+/).map(normalize).filter(Boolean);
  const exact=terms.join("");
  const items=[];
  function push(kind,title,description,activate,keywords="",priority=0) {
    const titleKey=normalize(title);
    const labels=[titleKey,normalize(description),normalize(keywords)];
    if(terms.every(term=>labels.some(label=>label.includes(term)))) {
      const score=titleKey===exact?100:titleKey.startsWith(exact)?40:0;
      items.push({kind,title,description,activate,score:score+priority});
    }
  }
  for(const [name,label,stats] of homeTools) push(name,label,stats(),()=>{clearQuery();switchView(name)});
  for(const [id,label,art,note] of labTabs())push(art,label,"设计室 · "+note,()=>openLab(id),id);
  for(const item of profile.modules.filter(item=>!labForTopic(item))) push(topicIcon[item.id]??"book",item.title,"设计笔记",()=>{
    switchView("overview");
    renderOverview(item.id);
    document.getElementById("overview-module").scrollIntoView({block:"nearest"});
  },item.note);
  for(const source of profile.sources){
    const file=libraryFile(source);
    push(fileFormat(source),source.title,(source.catalogOnly?"资料索引 · ":"资料库 · ")+(file?.relative??source.note??""),()=>{
      if(!source.catalogOnly){window.open(source.href,"_blank","noopener");return}
      switchView("overview");
      const row=[...overview.querySelectorAll("[data-source-id]")].find(el=>el.dataset.sourceId===source.id);
      row?.scrollIntoView({block:"center"});
      if(row){row.tabIndex=-1;row.focus({preventScroll:true})}
    },[fileFormat(source),source.note,file?.path,source.href.split("/").pop()].join(" "),
      exact&&normalize(source.title).includes(exact)?10:0);
  }
  if(terms.length) {
    for(const block of profile.resourceLab?.blocks??[])push(block.art,block.title,"芯片架构 · "+block.sub,()=>openLab("architecture",block.id),block.keys.join(" "),4);
    for(const t of profile.assistLab?.sections??[])push("book",t.topic,"原理图助手 · 电路检查",()=>openLab("assist",t.topic),t.checks.map(c=>c.title).join(" "),3);
    if(profile.pcbLab)push("planner","DDR 专项","PCB 约束 · 封装长度与等长",()=>openLab("pcb","memory"),"DQ DQS LPDDR DDR");
    for(const {cells,refs} of guidanceModule()?.items??[]){
      const [group,name,rule,check]=cells;
      const pages=refs.map(r=>r.page?"p."+r.page:r.label).join(" ");
      push("book",name,"硬件设计指南 · "+group+" · "+pages,()=>openLab("guidance",name),[rule,check].join(" "),3);
    }
    for(const item of peripherals) push("peripheral",item.label,"外设复用 · "+item.entries.length+" 条信号",
      ()=>goToPeripheral(item.key),item.key,5);
    for(const ball of balls) {
      const title=ball.gpio?.id??ball.label;
      const open=()=>locateBall(ball.position);
      if(terms.length===1 && exact===normalize(ball.position)) {
        push("map",ball.position,title+" · "+ball.kind,open,"",30);
        continue;
      }
      const pin=ball.gpio;
      if (pin) {
        const modes=matchingModes(pin,{terms,family:""});
        const strings=modes.map(mode=>mode[1]+" · CFG "+mode[0]);
        const name=pin.uses.map(use=>use[2]).join(" ");
        if(!modes.length && !terms.every(term=>normalize(name).includes(term))) continue;
        const signals=strings.filter((value,i)=>modes[i][1]!==pin.id);
        push("map",title,ball.position+" · "+(signals[0]||name||ball.kind),
          open,[name,...modes.map(modeText)].join(" "),0);
      } else if(ball.rawName!=="NP") {
        push("map",title,ball.position+" · "+ball.kind,open,ball.rawName);
      }
    }
  }
  found=items.sort((a,b)=>b.score-a.score).slice(0,30);
  cursor=0;
  findResults.innerHTML=found.map((item,index)=>'<button type="button" role="option" id="find-'+index+
    '" data-index="'+index+'" tabindex="-1">'+icon(item.kind,24)+'<span><strong>'+escapeHtml(item.title)+
    '</strong><small>'+escapeHtml(item.description)+'</small></span><b aria-hidden="true">↵</b></button>').join("") ||
    '<p class="empty">没有匹配结果，请换个关键词。</p>';
  findResults.scrollTop=0;
  moveFinder(0);
}
function moveFinder(index) {
  if (!found.length) {findInput.removeAttribute("aria-activedescendant");return}
  cursor=(index+found.length)%found.length;
  findInput.setAttribute("aria-activedescendant","find-"+cursor);
  for(const item of findResults.children) item.setAttribute("aria-selected",String(Number(item.dataset.index)===cursor));
  findResults.children[cursor]?.scrollIntoView({block:"nearest"});
}
function selectFinder(index) {
  if(!found[index])return;
  finder.close();
  found[index].activate();
}
findInput.addEventListener("input",updateFinder);
findInput.addEventListener("keydown",event=>{
  if(event.isComposing) return;
  if(event.key==="Escape") {
    event.preventDefault();
    finder.close();
    return;
  }
  if(["ArrowDown","ArrowUp","Enter"].includes(event.key)) event.preventDefault();
  if(event.key==="Enter") selectFinder(cursor);
  if(event.key==="ArrowDown") moveFinder(cursor+1);
  if(event.key==="ArrowUp") moveFinder(cursor-1);
});
findResults.addEventListener("click",event=>{
  const option=event.target.closest("[data-index]");
  if(option) selectFinder(Number(option.dataset.index));
});
finder.addEventListener("click",event=>{if(event.target===finder)finder.close()});
document.getElementById("find-close").addEventListener("click",()=>finder.close());
document.getElementById("quick-open").addEventListener("click",openFinder);
document.addEventListener("keydown",event=>{
  if (!questDesk.ready || document.querySelector("dialog[open]") || event.isComposing || event.target.matches("input,textarea,select,[contenteditable]")) return;
  if(event.key==="/" || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase()==="k")){
    event.preventDefault();
    openFinder();
  }
});
document.getElementById("brand-icon").innerHTML=icon("pine",43);
document.getElementById("quick-open").insertAdjacentHTML("afterbegin",icon("find",22));
for(const button of document.querySelectorAll(".site-nav button")) {
  button.insertAdjacentHTML("afterbegin",icon(button.id==="overview-view"?"home":button.id==="lab-view"?"book":button.id.split("-")[0],22));
}
