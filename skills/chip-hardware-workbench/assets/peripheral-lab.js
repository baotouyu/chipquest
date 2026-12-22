// Controller names come from the signal map. Board notes group related controllers without assigning pins.
function renderPeripheralLab(root,query="") {
  ensurePlan();
  const book=profile.peripheralLab ?? {};
  const e=escapeHtml;
  const catalog=book.topics ?? [];
  const topics=catalog.map(item=>({...item,board:true}));
  const labels=new Map(categories.map(([id,label])=>[id,label]));
  const groups=peripherals.map(p=>{
    const note=[...topics,...(book.extra??[])].find(item=>item.keys.includes(p.key));
    return {title:p.label,keys:[p.key],key:p.key,category:labels.get(p.category),note};
  });
  const items=[...topics,...groups];
  const header=headerRecords();
  const bound=new Set([...planBlocks.flatMap(b=>b.links.map(l=>l.key)),...header.map(r=>r.link.key)]);
  const namesAt=new Map();
  for(const {block,entry} of [...analyzePlan().assignments,...header]) {
    const pos=entry.ball.position;
    if(!namesAt.has(pos))namesAt.set(pos,new Set());
    namesAt.get(pos).add(block.title);
  }
  const groupsFor=item=>item.keys.map(k=>peripheralByKey.get(k)).filter(Boolean);
  const isBound=item=>item.keys.some(k=>bound.has(k));
  const searchItems=items.map(item=>normalize([item.title,item.category,...item.keys,item.plan,
    ...groupsFor(item).flatMap(p=>p.entries.map(entry=>entry.searchText))].join(" ")));
  const needle=normalize(query);
  const exact=items.find(item=>item.key===query) ?? items.find(item=>normalize(item.title)===needle);
  let active=exact ?? (needle ? items.find((_,i)=>searchItems[i].includes(needle)) : null) ?? items[0];
  let subset=active?.board ? "board" : "groups";
  const panel=document.createElement("div");
  panel.className="per-book";
  root.replaceChildren(panel);
  panel.innerHTML='<aside class="panel per-index"><h2>'+icon("book",25)+'外设设计百科</h2>'+
    '<input type="search" aria-label="搜索设计百科" placeholder="搜索接口、信号、球位" autocomplete="off">'+
    '<div class="per-filters">'+(topics.length?'<button type="button" data-scope="board">板上功能</button>':'')+
    '<button type="button" data-scope="groups">信号组</button><button type="button" data-scope="bound">已绑定</button></div>'+
    '<p role="status"></p><nav aria-label="外设设计条目"></nav></aside>'+
    '<article class="panel per-article" tabindex="-1"></article>';
  const nav=panel.querySelector("nav"),search=panel.querySelector("input"),article=panel.querySelector("article");
  const types={I:"输入",O:"输出",B:"双向","I/O":"双向",A:"模拟",AI:"模拟输入",AO:"模拟输出","AI/O":"模拟双向",
    CI:"晶体输入",CO:"晶体输出",PI:"电源输入",PO:"电源输出",API:"模拟电源输入",APO:"模拟电源输出",G:"地",AG:"模拟地"};
  function direction({ball,signal}) {
    const raw=book.directions?.[ball.position]?.[signal];
    if(raw && Object.hasOwn(types,raw))return e(types[raw]);
    return ball.type && Object.hasOwn(types,ball.type) ? '<small>球位 · '+e(types[ball.type])+'</small>' : '待核对';
  }
  function reference(ref) {
    return sourceLink(ref.id,{...ref,label:ref.label ?? (ref.page?"第 "+ref.page+" 页":"")});
  }
  function signals(item) {
    const set=groupsFor(item);
    if(!set.length)return '<p class="per-mute">这项功能没有预设的芯片信号组。若增加控制线，请按实际接法分配。</p>';
    const rows=set.flatMap(p=>p.entries.map(entry=>({p,entry})));
    const count=new Set(rows.map(row=>row.entry.ball.position)).size;
    const entries=rows.map(({p,entry})=>{
      const {ball,signal,route,cfg}=entry;
      const occupancy=[...(namesAt.get(ball.position)??[])].join("、");
      return '<tr data-pkey="'+e(p.key)+'" data-find="'+e(entry.searchText)+'"><td><button type="button" class="pin-button mono" data-pball="'+
        e(ball.position)+'">'+e(ball.position)+'</button></td><td><code>'+e(signal)+'</code></td><td>'+direction(entry)+'</td>'+
        '<td>'+e(ball.gpio?.id??"—")+'</td><td>'+e(cfg??"—")+'</td><td>'+e(routeNames[route]??route)+'</td><td>'+
        (occupancy?'<strong>'+e(occupancy)+'</strong>':'—')+'</td></tr>';
    }).join("");
    const directionSource=book.directionRef?reference(book.directionRef):"";
    return '<section class="per-signals"><h3>信号与球位 <small>'+count+' 个球位 · '+rows.length+' 条记录</small></h3>'+
      '<p class="per-mute">相关接口供查阅，包含可选信号和互斥方案。方向以芯片为视角，标有“球位”的值仅指引脚类型。占用包含当前框图与扩展排针。</p>'+
      '<div class="per-links">'+set.map(p=>'<button type="button" data-pgroup="'+e(p.key)+'">'+e(p.label)+' · 查看复用 ↗</button>').join("")+'</div>'+
      '<div class="per-tools"><select aria-label="选择相关信号组"><option value="">所有相关组</option>'+
      set.map(p=>'<option value="'+e(p.key)+'">'+e(p.label)+'</option>').join("")+
      '</select><input type="search" aria-label="在当前信号中查找" placeholder="筛选信号、球位或 GPIO"><output>'+rows.length+' 条</output></div>'+
      '<div class="per-gridbox"><table><thead><tr>'+["球位","信号","方向","GPIO","CFG","复用组","规划占用"].map(t=>'<th scope="col">'+t+'</th>').join("")+
      '</tr></thead><tbody>'+entries+'</tbody></table></div>'+ (directionSource?'<p class="per-source">'+directionSource+'</p>':'')+'</section>';
  }
  function details(item) {
    if(!item) {
      article.innerHTML='<h2>未找到匹配的条目</h2><p>可尝试使用信号名、球位或接口名称搜索。</p>';
      return;
    }
    const note=item.board ? item : item.note;
    const tag=item.board?"板级草案":item.category??"引脚表";
    const category=item.board && typeof blockStyle==="function" ? blockStyle({title:item.title,links:[]}).iconName : "chip";
    const linked=planBlocks.filter(b=>b.links.some(l=>item.keys.includes(l.key)));
    const related=linked.length?'<p class="per-live">框图中使用相关接口的功能块　'+linked.map(b=>e(b.title)).join("、")+'</p>':'';
    const top='<div class="per-head"><span class="per-pixel"></span><div><small>'+e(tag)+'</small><h2>'+e(item.title)+'</h2></div>'+
      '<button type="button" data-pback>↑ 目录</button></div>'+related;
    const cards=[["电路参考","circuit"],["供电与外围","power"],["PCB 核查","pcb"],["软件与调试","software"]];
    const refs=(note?.refs??profile.pinSources??[]).map(reference).filter(Boolean);
    const body=note?'<div class="per-brief">'+(!item.board?'<small>关联专题 · '+e(note.title)+'</small>':'')+
      (note.plan?'<p><b>本板目标</b>'+e(note.plan)+'</p>':'')+'<p><b>能力与限制</b>'+e(note.capability)+'</p></div>'+
      '<div class="per-notes">'+cards.filter(([,key])=>note[key]).map(([title,key])=>
      '<section><h3>'+title+'</h3><p>'+e(note[key])+'</p></section>').join("")+'</div>'+
      '<p class="per-mute">参考电路用于对照。PCB 和软件条目为核查建议，最终配置待与本板原理图、器件手册及目标 BSP 核对。</p>':
      '<p class="per-brief">此组由原厂引脚表整理。电路、供电、布线与软件细节待补充，当前可查询球位、方向和复用。</p>';
    article.innerHTML=top+body+(refs.length?'<div class="per-source"><b>查原文</b>'+refs.join("")+'</div>':'')+signals(item);
    const pixel=article.querySelector(".per-pixel");
    if(typeof blockIcon==="function"){
      const canvas=document.createElement("canvas");
      canvas.width=canvas.height=24;
      canvas.setAttribute("aria-hidden","true");
      canvas.getContext("2d").drawImage(blockIcon(category),0,0);
      pixel.append(canvas);
    } else pixel.innerHTML=icon("peripheral",32);
    const tools=article.querySelector(".per-tools");
    if(tools) {
      const filter=tools.querySelector("input"),select=tools.querySelector("select"),count=tools.querySelector("output");
      const update=()=>{
        const term=normalize(filter.value);
        let n=0;
        for(const row of article.querySelectorAll("tbody tr")){
          row.hidden=!!(select.value && select.value!==row.dataset.pkey) || !row.dataset.find.includes(term);
          if(!row.hidden)n++;
        }
        count.value=n+" 条";
      };
      filter.addEventListener("input",update);
      select.addEventListener("change",update);
    }
  }
  function refresh() {
    const term=normalize(search.value);
    const matching=items.filter((item,i)=>term?searchItems[i].includes(term):
      subset==="board"?item.board:!item.board && (subset==="groups" || isBound(item)));
    if(!matching.includes(active))active=matching[0];
    for(const btn of panel.querySelectorAll("[data-scope]"))btn.setAttribute("aria-pressed",String(!term && btn.dataset.scope===subset));
    panel.querySelector('[role="status"]').textContent=(term?"跨目录搜索 · ":"")+matching.length+" 项";
    nav.innerHTML=matching.map(item=>'<button type="button" data-pitem="'+items.indexOf(item)+'" aria-pressed="'+(item===active)+
      '"><span>'+e(item.title)+'</span><small>'+e(item.board?"板级":item.category)+'</small></button>').join("");
    details(active);
  }
  panel.addEventListener("click",event=>{
    const btn=event.target.closest("button");
    if(!btn)return;
    const {scope,pitem,pball,pgroup,pback}=btn.dataset;
    if(scope){
      subset=scope;search.value="";active=null;refresh();nav.scrollTop=0;
    } else if(pitem!==undefined){
      active=items[Number(pitem)];
      for(const candidate of nav.children)candidate.setAttribute("aria-pressed",String(candidate===btn));
      details(active);
      article.focus({preventScroll:true});
      if(matchMedia("(max-width:860px)").matches || article.getBoundingClientRect().top<0)article.scrollIntoView({block:"start"});
    } else if(pball)locateBall(pball);
    else if(pgroup)goToPeripheral(pgroup);
    else if(pback!==undefined)search.focus();
  });
  search.addEventListener("input",()=>{refresh();nav.scrollTop=0;});
  if(!exact && needle)search.value=query;
  refresh();
  const current=nav.querySelector('[aria-pressed="true"]');
  if(current)nav.scrollTop=Math.max(0,current.offsetTop-nav.offsetTop-nav.clientHeight/2);
}
