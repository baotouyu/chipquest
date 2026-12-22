// Choose the packet and immutable board identity before any pin, lab or version code runs.
const questDesk=(()=>{
  const el=id=>document.getElementById(id);
  const json=id=>JSON.parse(el(id).textContent);
  const root=json("workbench-profile");
  const spec=root.workspace??{id:root.slug,primary:root.slug,chips:[{id:root.slug,name:root.chip}]};
  const packets=new Map(Object.entries(json("chip-packets")));
  packets.set(spec.primary,{profile:root,pins:json("pin-data"),matrix:json("ball-data")});
  const key="chipquest:"+spec.id+":workspace-v1",nextView=key+":view";
  const chipSelect=el("desk-chip"),boardSelect=el("desk-board"),dialog=el("desk-dialog");
  const unsaved=new Set();
  let raw=null,fault="",state={version:1,chip:spec.primary,extra:[],boards:[],last:{}};
  const validId=id=>typeof id==="string"&&/^[a-z0-9-]+$/.test(id)&&id!=="prototype"&&!Object.hasOwn(Object.prototype,id);
  const validName=name=>typeof name==="string"&&name.trim()&&name.length<=80;
  const eq=(a,b)=>a.normalize("NFKC").trim().toLowerCase()===b.normalize("NFKC").trim().toLowerCase();
  try{
    raw=localStorage.getItem(key);
    if(raw!==null){
      const s=JSON.parse(raw);
      if(s.version!==1||!Array.isArray(s.boards)||!Array.isArray(s.extra)||!s.last||typeof s.last!=="object"||
        !s.boards.every(b=>validId(b?.id)&&validId(b.chip)&&validName(b.name))||
        !s.extra.every(c=>validId(c?.id)&&validName(c.name))||
        new Set(s.boards.map(b=>b.chip+"/"+b.id)).size!==s.boards.length)throw Error();
      state=s;
    }
  }catch{fault="无法读取本地方案目录。已保留旧记录，请检查浏览器存储设置。"}
  const chips=[...spec.chips,...state.extra.filter(c=>!spec.chips.some(r=>r.id===c.id))];
  // A platform groups chip IDs only. Changing it must not rename any existing board or history keys.
  const brands=spec.platforms??[],grouped=brands.length>0;
  const other={id:"@other",name:"未分类"};
  const groupOf=c=>brands.find(v=>v.id===c?.platform)??other;
  const groups=grouped?[...brands,...(chips.some(c=>groupOf(c)===other)?[other]:[])]:[];
  const inGroup=v=>grouped?chips.filter(c=>groupOf(c)===v):chips;
  const saved=chips.find(c=>c.id===state.chip);
  const platform=saved?groupOf(saved):groups.find(v=>v.id===state.platform)??groupOf(chips.find(c=>c.id===spec.primary));
  const visibleChips=inGroup(platform);
  const recent=v=>inGroup(v).find(c=>c.id===state.lastChip?.[v.id])??inGroup(v)[0];
  const brandName=v=>[v.name,v.label].filter(Boolean).join(" · ");
  const chip=saved??recent(platform)??{id:"",name:""};
  const onPlatform=grouped&&!chip.id;
  const custom=chip.id&&!spec.chips.some(c=>c.id===chip.id);
  const ofChip=(id,all=false)=>state.boards.filter(b=>b.chip===id&&(all||!b.archived));
  for(const c of chips){
    const main=packets.get(c.id)?.profile;
    if(main&&!ofChip(c.id,true).some(b=>b.id==="base")&&(main.board||main.preset||!ofChip(c.id,true).length)){
      const name=main.board||c.name+" 默认方案";
      state.boards.push({id:"base",chip:c.id,name:ofChip(c.id,true).some(b=>eq(b.name,name))?name+" · 内置":name});
    }
  }
  const ready=packets.has(chip.id);
  const current=ofChip(chip.id).find(b=>b.id===state.last[chip.id])??ofChip(chip.id)[0];
  const packet=packets.get(chip.id)??{profile:{chip:chip.name,sources:[],modules:[],package:{spec:"待补充芯片资料",title:"",orientation:""}},pins:[],matrix:{rows:[],columns:[],sites:[]}};
  const p=packet.profile,reference=p.board,baseSlug=p.slug,baseKey=p.storageKey;
  function identity(b){
    if(b?.id==="base"&&baseSlug)return {slug:baseSlug,storageKey:baseKey};
    const slug="cq-"+spec.id+"-"+chip.id+"-"+(b?.id??"empty");
    return {slug,storageKey:slug+"-board-plan-v1"};
  }
  Object.assign(p,identity(current),{board:current?.name??""});
  const blank=current?.id!=="base"&&!current?.fromBase;
  if(blank&&ready){
    delete p.preset;
    delete p.reviewItems;
    for(const pin of packet.pins)pin.uses=[];
    p.pinNote="此方案未导入板级登记表。芯片复用与原厂接法来自资料库。";
    p.pinSources=(p.pinSources??[]).filter(s=>s.id!=="assign");
    el("desk-scope").textContent="此方案从空白框图开始。请在板级规划和引脚规划中查看当前占用。";
  }
  function notice(text){
    el("desk-message").hidden=!text;
    el("desk-message").textContent=text;
  }
  function warning(){
    if(fault)return fault;
    if(unsaved.size)return "本地保存失败，切换前请先导出设计。";
    if(!ready)return "";
    if(current?.id!=="base"&&reference)return "参考设计 · "+reference+"　资料中的示例接法和检查条件请按本板复核。"+
      (blank?"本板未沿用参考板的 GPIO 登记。":"已沿用参考板的 GPIO 登记。");
    return "";
  }
  function write(k,v){
    try{localStorage.setItem(k,v);unsaved.delete(k)}
    catch(err){unsaved.add(k);throw err}
    finally{notice(warning())}
  }
  function fail(message){
    if(dialog.open){const box=el("desk-error");box.textContent=message;box.hidden=false}
    else notice(message);
    chipSelect.value=chip.id;
    boardSelect.value=current?.id??"";
  }
  function permits(view){
    return ready||view==="overview"||!!current&&["planner","lab"].includes(view);
  }
  // Store the directory last. Roll back only newly allocated, unreferenced board keys on a failed copy.
  function commit(mutator,entries=[]){
    if(fault){fail(fault);return false}
    const written=[];
    try{
      if(localStorage.getItem(key)!==raw){fail("方案目录已在其他窗口更新。请刷新页面后再试。");return false}
      const next=JSON.parse(JSON.stringify(state));
      mutator(next);
      const value=JSON.stringify(next);
      for(const [k,v] of entries){
        if(localStorage.getItem(k)!==null)throw Error();
        localStorage.setItem(k,JSON.stringify(v));written.push(k);
      }
      localStorage.setItem(key,value);
      raw=value;state=next;return true;
    }catch{
      for(const k of written)try{localStorage.removeItem(k)}catch{}
      fail("无法保存方案。请确认浏览器允许本地存储且空间充足。");
      return false;
    }
  }
  function enter(id,boardId,action,entries=[],view="overview",group=platform){
    if(unsaved.size){fail(warning());return}
    if(typeof hasLocalNetlist==="function"&&hasLocalNetlist()&&!confirm("切换后将清空本页临时网表，原文件保留。继续切换？")){
      chipSelect.value=chip.id;boardSelect.value=current?.id??"";return;
    }
    if(!commit(s=>{
      if(action)action(s);
      if(grouped){
        s.platform=group.id;
        s.lastChip={...s.lastChip};
        if(chip.id)s.lastChip[platform.id]=chip.id;
        if(id)s.lastChip[group.id]=id;
      }
      s.chip=id;
      if(boardId)s.last[id]=boardId;
    },entries))return;
    try{sessionStorage.setItem(nextView,JSON.stringify({chip:id,board:boardId,view,tab:labTab}))}catch{}
    // Reset in-memory netlists, route caches, diagram listeners and undo stacks as one unit.
    location.reload();
  }
  function openBoard(id){
    if(id===current?.id){if(dialog.open)dialog.close();return}
    if(ofChip(chip.id).some(b=>b.id===id))enter(chip.id,id,null,[],activeView);
  }
  function backup(){
    try{
      ensurePlan();
      const file={format:"chipquest-board",version:1,chip:chip.name,chipId:chip.id,board:current.name,fromBase:!blank,
        data:{...planData(),...questLabSnapshot()},versions:questVersions.history()};
      const filename=(chip.name+"-"+current.name).replace(/[\\/:*?"<>|\x00-\x1f]/g,"-")+"-board.json";
      downloadPlan(filename,new Blob([JSON.stringify(file)],{type:"application/json"}));
    }catch{fail("版本库无法读取。请先在板级规划中导出当前框图。")}
  }
  async function readBackup(file){
    if(!file)return;
    try{
      if(file.size>16*1024*1024)throw Error("备份超过 16 MB。");
      const bundle=JSON.parse(await file.text());
      if(bundle?.format!=="chipquest-board"||bundle.version!==1||!validName(bundle.board)||!Array.isArray(bundle.versions))
        throw Error("请选择「备份整板」导出的 JSON。");
      if(bundle.chip!==chip.name||bundle.chipId!==chip.id)throw Error("请先切换到与备份一致的芯片。");
      for(const version of bundle.versions){
        if(!validName(version?.name)||!Number.isFinite(Date.parse(version.date))||version.data?.bundle!==1)throw Error("备份中的版本记录无效。");
      }
      for(const data of [bundle.data,...bundle.versions.map(v=>v.data)]){
        readPlan(JSON.stringify({...data,project:p.slug}));
        if(data.power&&!p.powerLab||data.assist&&!p.assistLab||data.pcb&&!p.pcbLab)throw Error("当前资料包缺少该备份需要的设计专题。");
      }
      if(dialog.open)editor("restore",null,bundle);
    }catch(err){fail("导入失败。"+(err instanceof SyntaxError?"请选择有效的 JSON 文件。":err.message))}
  }
  function createBoard(name,copy,restore){
    const board={id:"b"+Array.from(crypto.getRandomValues(new Uint32Array(3)),n=>n.toString(16).padStart(8,"0")).join(""),chip:chip.id,name};
    const entries=[];
    if(restore||copy&&current){
      if(!restore)ensurePlan();
      const {slug,storageKey}=identity(board),labs=restore?.data??questLabSnapshot();
      board.fromBase=restore?restore.fromBase===true:!blank;
      const {version,chip:part,diagramLayout,chipPosition,blocks,headerAssignments,ioLevels,reviewMarks}=restore?.data??planData();
      entries.push([storageKey,{version,chip:part,diagramLayout,chipPosition,blocks,headerAssignments,ioLevels,reviewMarks}]);
      if(restore?.versions.length)entries.push([storageKey+"-versions-v1",restore.versions.map((v,i)=>({
        id:"restored-"+i,name:v.name,date:v.date,data:{...v.data,project:slug,board:name}
      }))]);
      if(labs.power)entries.push([slug+"-power-lab-v1",labs.power]);
      if(labs.assist)entries.push([slug+"-assist-v1",labs.assist]);
      if(labs.pcb)entries.push([storageKey+":pcb-v1",labs.pcb]);
    }
    enter(chip.id,board.id,s=>s.boards.push(board),entries,"planner");
  }
  function switchPlatform(next){
    if(next===platform)return;
    const id=recent(next)?.id??"";
    enter(id,state.last[id],null,[],"overview",next);
  }
  function platformButtons(){
    if(!grouped)return;
    const host=el("desk-platforms");
    host.hidden=false;
    host.innerHTML='<span class="desk-platform-label">平台</span>';
    for(const item of groups){
      const count=inGroup(item).length;
      const btn=document.createElement("button");
      btn.type="button";
      btn.className="desk-platform";
      btn.dataset.platform=item.id;
      if(item.label&&item.logoData)btn.dataset.label=item.label;
      btn.setAttribute("aria-pressed",String(item===platform));
      btn.setAttribute("aria-label",brandName(item));
      btn.title=brandName(item)+" · "+count+" 款芯片";
      if(item.logoData){
        const img=new Image();
        img.src=item.logoData;
        img.alt=item.name;
        img.draggable=false;
        btn.append(img);
      }else btn.textContent=item.name;
      btn.onclick=()=>switchPlatform(item);
      host.append(btn);
    }
    host.classList.toggle("many",groups.length>3);
  }
  function showContext(){
    const parts=[grouped?platform.name:"",chip.name,p.board].filter(Boolean);
    el("site-context").textContent=parts.join(" · ");
    el("site-context").title=parts.join(" → ");
    document.title="ChipQuest · 芯片设计工坊 · "+parts.join(" · ");
  }
  function updateSwitches(){
    const choices=visibleChips.map(c=>new Option(c.name+(packets.has(c.id)?"":" · 待补资料"),c.id));
    if(onPlatform)choices.push(new Option("暂无芯片",""));
    choices.push(new Option("＋ 添加芯片…","@add"));
    if(grouped&&custom)choices.push(new Option("调整所属平台…","@move"));
    chipSelect.replaceChildren(...choices);
    chipSelect.value=chip.id;
    const boards=ofChip(chip.id);
    boardSelect.replaceChildren(...boards.map(b=>new Option(b.name,b.id)));
    if(!boards.length)boardSelect.add(new Option("暂无方案",""));
    boardSelect.value=current?.id??"";
    boardSelect.title=current?.name||"新建第一个方案";
    boardSelect.disabled=!boards.length;
    if(onPlatform){
      boardSelect.closest("label").hidden=true;
      el("desk-manage").hidden=true;
      el("desk-new").textContent="＋ 添加芯片";
      el("desk-platforms").closest(".desk-bar").classList.add("no-chip");
    }
    el("desk-manage").textContent="方案管理 · "+boards.length;
  }
  const e=x=>escapeHtml(x);
  function show(title,content){
    dialog.innerHTML='<div class="desk-heading">'+icon("folder",27)+'<h2 id="desk-title">'+e(title)+'</h2><button type="button" aria-label="关闭" id="desk-close">×</button></div>'+
      '<div class="desk-body"><p role="alert" hidden id="desk-error"></p>'+content+'</div>';
    el("desk-close").onclick=()=>dialog.close();
    if(!dialog.open)dialog.showModal();
    dialog.scrollTop=0;
  }
  function groupField(){
    if(!grouped)return "";
    const options=[...brands,other].map(v=>'<option value="'+e(v.id)+'"'+(platform===v?' selected':'')+'>'+e(brandName(v))+'</option>');
    return '<label>所属平台<select id="desk-group">'+options.join("")+'</select></label>';
  }
  function selectedGroup(){
    return brands.find(v=>v.id===el("desk-group")?.value)??other;
  }
  function moveChip(){
    show("调整所属平台",'<form id="desk-form"><div class="desk-kicker">'+icon("map",24)+e(chip.name)+'</div>'+groupField()+
      '<p class="desk-note">此型号的全部方案、草图和版本会一起保留。</p><div class="desk-actions">'+
      '<button type="button" class="desk-btn" id="desk-cancel">取消</button><button type="submit" class="desk-btn primary">保存并切换</button></div></form>');
    el("desk-cancel").onclick=()=>dialog.close();
    el("desk-form").onsubmit=event=>{
      event.preventDefault();
      const next=selectedGroup();
      if(next===platform){dialog.close();return}
      enter(chip.id,current?.id,s=>{s.extra.find(c=>c.id===chip.id).platform=next.id},[],activeView,next);
    };
  }
  function editor(mode,board,restore){
    const chipMode=mode==="chip",rename=mode==="rename",copy=mode==="copy";
    const title=chipMode?"添加芯片":rename?"重命名方案":copy?"复制当前方案":restore?"从整板备份新建":"新建板级方案";
    const value=rename?board.name:copy?current.name.slice(0,42)+" 副本":restore?restore.board.slice(0,42)+(ofChip(chip.id,true).some(b=>eq(b.name,restore.board))?" 导入":""):"";
    show(title,'<form id="desk-form"><div class="desk-kicker">'+icon("map",24)+e(chipMode?"新芯片 · 待补资料":chip.name+(ready?"":" · 草图模式"))+'</div>'+
      (chipMode?groupField():"")+
      '<label>'+(chipMode?"芯片型号":"方案名称")+'<input id="desk-name" name="name" required maxlength="'+(chipMode?32:48)+'" autocomplete="off" placeholder="'+
      (chipMode?"输入完整芯片型号":"例如 智能网关 · Rev A")+'" value="'+e(value)+'"></label>'+
      (mode==="new"&&current?'<label>起始内容<select id="desk-origin"><option value="blank">空白方案 · 仅保留主控</option><option value="copy">复制当前方案 · '+e(current.name)+'</option></select></label>':'')+
      '<p class="desk-note" id="desk-tip"></p><div class="desk-actions"><button type="button" class="desk-btn" id="desk-cancel">取消</button>'+
      '<button class="desk-btn primary" type="submit">'+(chipMode?"添加并切换":rename?"保存名称":"创建并打开")+'</button></div></form>');
    const input=el("desk-name"),origin=el("desk-origin"),isCopy=()=>copy||origin?.value==="copy";
    function explain(){
      el("desk-tip").textContent=chipMode?"先建立型号入口和板级草图。待 Skill 接入原厂资料后再开放引脚和外设。":
        rename?"仅更改显示名称。规划内容、存储位置和版本历史保持不变。":
        restore?"导入 "+restore.data.blocks.length+" 个功能块和 "+restore.versions.length+" 个版本。将创建独立方案，保留已有方案。":
        isCopy()?"复制当前框图、引脚和设计记录。副本独立保存，版本列表为空，临时网表不复制。":
        ready?"从空白框图开始，使用当前芯片的封装和复用资料。其他方案的占用、设计记录和版本不会带入。":
        "可以添加功能块、拖动布局、保存版本。芯片资料接入后再绑定外设。";
    }
    if(origin)origin.onchange=explain;
    explain();
    el("desk-cancel").onclick=()=>dialog.close();
    input.focus();input.select();
    el("desk-form").onsubmit=event=>{
      event.preventDefault();
      const name=input.value.trim();
      if(!name){fail("请填写名称。");input.focus();return}
      if(chipMode){
        const id=name.toLowerCase().replace(/[\s._-]+/g,"-");
        if(!validId(id)||!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)){fail("请使用英文型号、数字和连字符。");return}
        const exists=chips.find(c=>c.id===id||eq(c.name,name));
        if(exists){fail("此芯片已存在"+(grouped?"于「"+groupOf(exists).name+"」":"")+"，请从芯片列表切换。");return}
        const group=selectedGroup();
        enter(id,null,s=>s.extra.push({id,name,...(grouped?{platform:group.id}:{})}),[],"overview",group);return;
      }
      if(ofChip(chip.id,true).some(b=>b.id!==board?.id&&eq(b.name,name))){
        fail("此芯片下已有同名方案，请换一个名称或查看已归档方案。");return;
      }
      if(!rename){createBoard(name,isCopy(),restore);return}
      if(!commit(s=>{s.boards.find(b=>b.chip===chip.id&&b.id===board.id).name=name}))return;
      if(board.id===current?.id){
        current.name=name;p.board=name;
        showContext();
        if(activeView==="overview")renderOverview();
      }
      updateSwitches();manage(!!board.archived);
    };
  }
  function manage(archive=false){
    const all=ofChip(chip.id,true),active=all.filter(b=>!b.archived);
    show(chip.name+" · 方案管理",'<div class="desk-commands"><button class="desk-btn primary" id="desk-add">＋ 新建方案</button>'+
      (current?'<button class="desk-btn" id="desk-duplicate">复制当前方案</button>':'')+'</div>'+
      '<div class="desk-filters"><button aria-pressed="'+!archive+'" id="desk-live">使用中 · '+active.length+'</button>'+
      '<button aria-pressed="'+archive+'" id="desk-archived">已归档 · '+(all.length-active.length)+'</button>'+
      '<input type="search" id="desk-filter" placeholder="搜索方案" aria-label="搜索方案"></div>'+
      '<div id="desk-list"></div><div class="desk-backups">'+
      (current?'<button class="desk-btn" id="desk-backup">备份整板</button>':'')+
      '<button class="desk-btn" id="desk-import">导入整板备份</button><input id="desk-file" type="file" accept=".json,application/json" hidden></div>'+
      '<p class="desk-note">方案保存在当前浏览器。整板备份包含当前方案及其版本，不含手册和临时网表。导入会新建方案。归档可随时恢复。</p>');
    if(current)el("desk-backup").onclick=backup;
    el("desk-import").onclick=()=>el("desk-file").click();
    el("desk-file").onchange=event=>{readBackup(event.target.files[0]);event.target.value=""};
    el("desk-add").onclick=()=>editor("new");
    if(current)el("desk-duplicate").onclick=()=>editor("copy");
    el("desk-live").onclick=()=>manage();
    el("desk-archived").onclick=()=>manage(true);
    const search=el("desk-filter");
    function draw(){
      const rows=all.filter(b=>!!b.archived===archive&&normalize(b.name).includes(normalize(search.value)));
      el("desk-list").innerHTML=rows.map(b=>{
        const selected=b.id===current?.id;
        const kind=b.id==="base"?"初始方案":b.fromBase?"基于初始方案":"独立方案";
        return '<div class="desk-row'+(selected?" active":"")+'" data-board-id="'+e(b.id)+'">'+icon(b.id==="base"?"pine":"planner",32)+
          '<div><strong>'+e(b.name)+'</strong><small>'+(selected?"当前 · ":"")+kind+'</small></div><div class="desk-row-tools">'+
          (!archive&&!selected?'<button data-action="open">打开</button>':'')+'<button data-action="rename">重命名</button>'+
          (!selected?'<button data-action="archive">'+(archive?"恢复":"归档")+'</button>':'')+'</div></div>';
      }).join("")||'<p class="desk-none">'+(search.value?"没有匹配的方案":archive?"还没有归档的方案":"这个芯片还没有板级方案")+'</p>';
    }
    el("desk-list").onclick=event=>{
      const btn=event.target.closest("[data-action]");
      if(!btn)return;
      const board=all.find(b=>b.id===btn.closest("[data-board-id]").dataset.boardId);
      if(btn.dataset.action==="open")openBoard(board.id);
      if(btn.dataset.action==="rename")editor("rename",board);
      if(btn.dataset.action==="archive"&&board.id!==current?.id&&commit(s=>{
        s.boards.find(b=>b.chip===chip.id&&b.id===board.id).archived=!archive;
      })){updateSwitches();manage(archive)}
    };
    search.oninput=draw;
    draw();
  }
  function renderDraft(){
    if(current)ensurePlan();
    const title=onPlatform?"这个平台还没有芯片":current?current.name:"尚未创建板级方案";
    const word=onPlatform?platform.name:chip.name;
    const lead=onPlatform?(platform.label||platform.name)+" · 芯片平台":"芯片资料待补充";
    const message=onPlatform?"添加型号后，即可创建独立的板级方案。":"草图模式 · 暂无引脚和外设数据";
    const action=onPlatform?"添加第一颗芯片":current?"打开板级草图":"创建第一个方案";
    const summary=onPlatform?"先填写芯片型号，便可绘制框图、保存版本。后续接入原厂资料，再分配外设和引脚。":
      (current?planBlocks.length+" 个功能块。":"可以先画功能框图并保存版本。")+"后续用对应的原厂手册、引脚表和设计指南补齐芯片资料，已建方案会保留。";
    overview.innerHTML='<section class="workshop"><canvas width="538" height="116" class="panorama" aria-hidden="true"></canvas>'+
      '<div class="workshop-console"><span class="board-name">'+e(lead)+'</span><h2 aria-label="'+e(word)+'"><canvas class="wordmark" aria-hidden="true"></canvas></h2>'+
      '<p>'+message+'</p><button class="desk-btn primary" id="desk-draw">'+icon(onPlatform?"map":"planner",22)+action+'</button></div></section>'+
      '<section class="panel desk-empty">'+(onPlatform&&platform.logoData?'<img class="desk-mark" alt="'+e(platform.name)+'" src="'+e(platform.logoData)+'">':icon("map",46))+
      '<div><h2>'+e(title)+'</h2><p>'+e(summary)+'</p></div>'+
      (onPlatform?(platform.website?'<a class="desk-btn" href="'+e(platform.website)+'" target="_blank" rel="noopener noreferrer">'+e(platform.label||platform.name)+'官网 ↗</a>':""):
        '<button class="desk-btn" id="desk-show">资料接入说明</button>')+'</section>';
    workshopScene(overview.querySelector(".panorama"));
    animateTerminal(overview.querySelector(".panorama"));
    pixelWord(overview.querySelector(".wordmark"),word);
    if(onPlatform){el("desk-draw").onclick=()=>editor("chip");return}
    el("desk-draw").onclick=()=>current?switchView("planner"):editor("new");
    el("desk-show").onclick=()=>show("接入 "+chip.name+" 资料",
      '<p>把对应封装的数据手册、复用表、参考原理图和硬件设计指南放在项目资料库中。</p>'+
      '<p>用 chip-hardware-workbench Skill 生成数据包，沿用'+(grouped&&platform!==other?'平台 ID <code>'+e(platform.id)+'</code>、':'')+
      '型号 <code>'+e(chip.name)+'</code> 和芯片 ID <code>'+e(chip.id)+'</code>，在当前路径更新工作台。已有草图和版本可以继续使用。</p>');
  }
  function start(){
    platformButtons();
    el("desk-chip-label").insertAdjacentHTML("afterbegin",icon("map",23));
    el("desk-board-label").insertAdjacentHTML("afterbegin",icon("planner",23));
    updateSwitches();
    notice(warning());
    chipSelect.onchange=()=>{
      const id=chipSelect.value;
      chipSelect.value=chip.id;
      if(id==="@add")editor("chip");
      else if(id==="@move"&&grouped&&custom)moveChip();
      else if(id!==chip.id&&visibleChips.some(c=>c.id===id))enter(id,state.last[id]);
    };
    boardSelect.onchange=()=>openBoard(boardSelect.value);
    el("desk-new").onclick=()=>editor(onPlatform?"chip":"new");
    el("desk-manage").onclick=()=>manage();
    dialog.onclick=event=>{if(event.target===dialog&&event.target.getClientRects().length){
      const r=dialog.getBoundingClientRect();
      if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();
    }};
    if(!ready){
      if(!current)el("overview-view").closest("nav").hidden=true;
      for(const id of ["map-view","peripheral-view","list-view","quick-open","plan-library-query","plan-library","plan-report","show-issues"])el(id).hidden=true;
      for(const id of ["planner-view","lab-view"])el(id).hidden=!current;
      document.querySelector(".source").hidden=true;
      document.querySelector(".plan-top [data-lab]").hidden=true;
      document.querySelector(".diagram-key").hidden=true;
      document.querySelector(".plan-library h2").textContent="草图工具";
      document.querySelector(".plan-top p").textContent="添加自定义功能块，拖动排布。接入芯片资料后再分配引脚。";
      el("lab-view").lastChild.textContent="项目版本";
      el("brand-icon").innerHTML=icon("map",43);
    }
    showContext();
    let target;
    try{
      target=JSON.parse(sessionStorage.getItem(nextView));
      sessionStorage.removeItem(nextView);
    }catch{}
    if(target?.chip===chip.id&&target.board===current?.id&&permits(target.view)){
      if(target.view==="lab")return openLab(target.tab);
      if(["planner","map","list","peripheral"].includes(target.view))return switchView(target.view);
    }
    switchView("overview");
  }
  return {packet,ready,start,write,permits,renderDraft};
})();
