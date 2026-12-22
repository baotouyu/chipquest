// Keep manual schematic evidence separate from the live route and power estimates.
const schematicAssistant=(()=>{
  const model=profile.assistLab??{}, sections=model.sections??[],measures=model.measures??[];
  const rails=profile.powerLab?.rails??[],catalog=new Map((profile.peripheralLab?.topics??[]).map(t=>[t.title,t]));
  const rules=sections.flatMap(s=>s.checks),storage=profile.slug+"-assist-v1",e=escapeHtml;
  const rail=id=>rails.find(r=>r.id===id);
  const fmt=n=>Number.isFinite(n)?Number(n.toFixed(3)).toLocaleString("zh-CN",{maximumFractionDigits:3}):"—";
  const refs=list=>list.map(ref=>{
    const [id,num]=ref.split("/");
    return sourceLink(id,{page:num?Number(num):undefined});
  }).join(" · ");
  const cmp={gt:[">",(v,t)=>v>t],gte:["≥",(v,t)=>v>=t],lt:["<",(v,t)=>v<t],lte:["≤",(v,t)=>v<=t]};
  function clean(raw){
    const result={version:1,checks:{},notes:{},measures:{}};
    if(raw?.version!==1)return result;
    for(const {id} of rules){
      if(raw.checks?.[id]===true)result.checks[id]=true;
      const note=raw.notes?.[id];
      if(typeof note==="string"&&note.trim())result.notes[id]=note.slice(0,500);
    }
    for(const {id} of measures){
      const n=raw.measures?.[id];
      if(Number.isFinite(n)&&n>=0)result.measures[id]=n;
    }
    return result;
  }
  let state=clean(),stored=true,active=sections[0]?.id,mode="items",filter="all",keyword="";
  try{state=clean(JSON.parse(localStorage.getItem(storage)))}catch{stored=false}
  const storeLabel=()=>stored?"自动保存到本机":"无法写入本机，请导出完整设计";
  function save(){
    try{questDesk.write(storage,JSON.stringify(state));stored=true}catch{stored=false}
    document.dispatchEvent(new CustomEvent("assist-change"));
  }
  function linked(s){
    const keys=s.matchKeys??catalog.get(s.topic)?.keys??[];
    return planBlocks.filter(b=>normalize(b.title)===normalize(s.topic)||b.links.some(l=>keys.includes(l.key)));
  }
  const planned=s=>linked(s).length>0;
  const count=checks=>checks.filter(c=>state.checks[c.id]).length;
  const ratio=checks=>count(checks)+" / "+checks.length;
  function review(){
    const checks=sections.filter(planned).flatMap(s=>s.checks);
    return checks.length?[{id:"assist-checks",tab:"assist",title:"原理图逐项核对",done:count(checks)===checks.length,
      detail:ratio(checks)+" 项已人工核对 · 只统计当前框图关联的专题"}]:[];
  }
  const jump=(tab,label,lookup="")=>'<button type="button" class="lab-btn" data-lab="'+e(tab)+'" data-lookup="'+e(lookup)+'">'+e(label)+' ›</button>';
  const powerJump=id=>jump("power",rail(id).name,id);
  const progress=checks=>'<progress max="'+Math.max(checks.length,1)+'" value="'+count(checks)+'" aria-label="核对进度"></progress>';
  function render(root,query=""){
    ensurePlan();
    if(!sections.length){root.innerHTML='<p class="lab-note">此项目尚未登记原理图检查项。</p>';return}
    const tabs=[["items","逐项核对","list"]];
    if(rails.length)tabs.push(["power","负载与余量","power"]);
    if(measures.length||profile.powerLab?.up?.length)tabs.push(["timing","时序实测","timing"]);
    const scope=document.createElement("div");
    scope.className="asl";
    root.replaceChildren(scope);
    const requested=tabs.find(([k])=>query==="@"+k);
    if(requested) mode=requested[0];
    else if(query){
      mode="items";filter="all";
      const exact=sections.find(s=>s.id===query||normalize(s.topic)===normalize(query)||catalog.get(s.topic).keys.includes(query));
      if(exact)active=exact.id;
      keyword=exact?"":query;
    }
    scope.innerHTML='<section class="panel asl-bar"><h2>'+icon("book",25)+'原理图助手</h2><div class="asl-links">'+
      tabs.map(([k,t,i])=>'<button type="button" class="lab-btn" data-assist-tab="'+k+'">'+icon(i,17)+e(t)+'</button>').join("")+
      '</div><small data-as-save></small></section><div data-as-body></div>';
    const body=scope.querySelector("[data-as-body]");
    function sync(){
      scope.querySelector("[data-as-save]").textContent=storeLabel();
      for(const b of scope.querySelectorAll("[data-assist-tab]"))b.setAttribute("aria-pressed",String(b.dataset.assistTab===mode));
    }
    function show(){
      sync();
      if(mode==="power")showBudget(body);
      else if(mode==="timing")showTiming(body,sync);
      else showItems(body,sync);
    }
    scope.querySelector(".asl-links").onclick=event=>{
      const btn=event.target.closest("[data-assist-tab]");
      if(btn){mode=btn.dataset.assistTab;show()}
    };
    show();
  }

  function showItems(body,sync){
    body.innerHTML='<div class="asl-layout"><aside class="panel asl-menu"><div class="asl-controls">'+
      '<input type="search" id="assist-search" placeholder="找接口、信号或参数" aria-label="搜索原理图检查项">'+
      '<div class="asl-links">'+[["all","全部"],["board","框图内"],["todo","未完成"]].map(([k,t])=>
        '<button type="button" class="lab-btn" data-assist-filter="'+k+'">'+t+'</button>').join("")+
      '</div><div data-as-total role="status"></div></div><nav aria-label="原理图专题"></nav></aside>'+
      '<article class="panel asl-sheet" tabindex="-1"></article></div>';
    const page=body.firstElementChild,menu=page.querySelector("nav"),article=page.querySelector("article"),input=page.querySelector("input");
    const scheme=analyzePlan();
    const board=sections.filter(planned).flatMap(s=>s.checks);
    const search=new Map(sections.map(s=>[s,normalize([s.topic,...catalog.get(s.topic).keys,...s.rails.map(id=>rail(id).name),
      ...s.checks.flatMap(c=>[c.title,c.detail,...c.refs])].join(" "))]));
    let visible=[];
    input.value=keyword;
    function nav(){
      const terms=keyword.split(/\s+/).map(normalize).filter(Boolean);
      visible=sections.filter(s=>(filter!=="board"||planned(s))&&(filter!=="todo"||count(s.checks)!==s.checks.length)&&terms.every(t=>search.get(s).includes(t)));
      if(!visible.some(s=>s.id===active))active=visible[0]?.id;
      for(const b of page.querySelectorAll("[data-assist-filter]"))b.setAttribute("aria-pressed",String(b.dataset.assistFilter===filter));
      page.querySelector("[data-as-total]").innerHTML='<div>框图核对 <b>'+ratio(board)+'</b></div>'+progress(board)+
        '<small>'+visible.length+' 个匹配专题 · '+rules.length+' 项总表</small>';
      const top=menu.scrollTop;
      menu.innerHTML=visible.map(s=>'<button type="button" data-assist-section="'+s.id+'" aria-pressed="'+(s.id===active)+'"><span>'+
        (planned(s)?'<i title="框图内" aria-label="框图内"></i>':"")+e(s.topic)+'</span><b>'+ratio(s.checks)+'</b></button>').join("");
      menu.scrollTop=top;
    }
    function detail(){
      const s=visible.find(a=>a.id===active);
      if(!s){article.innerHTML='<p class="lab-note">当前筛选下没有匹配专题。</p><button type="button" class="lab-btn" data-as-clear>显示全部</button>';return}
      const topic=catalog.get(s.topic),blocks=linked(s);
      const issues=[...new Set(blocks.flatMap(b=>[...(scheme.byBlock.get(b.id)??[])]))];
      const hint=blocks.length?blocks.map(b=>'<button class="lab-btn" data-lab-block="'+e(b.id)+'">'+e(b.title)+
        (needsAssignment(b)?" · 待分配":"")+' ↗</button>').join(""):"框图中暂无同名功能块或匹配的控制器";
        article.innerHTML='<div class="asl-strip"><div><small>原理图核对</small><h2>'+e(s.topic)+'</h2></div><strong data-as-ratio>'+ratio(s.checks)+'</strong>'+
        jump("guide","外设百科",s.topic)+'</div><div class="asl-context"><p>'+e(topic.plan??topic.capability)+'</p>'+
        '<div class="asl-links"><b>框图关联</b>'+hint+'</div>'+
        (s.rails.length?'<div class="asl-links"><b>参考电源</b>'+s.rails.map(powerJump).join("")+'</div>':"")+
        (issues.length?'<p class="lab-alert">'+e(issues.join(" · "))+'</p>':"")+
        '</div><p class="asl-note">逐条对照本板原理图。勾选仅记录人工核对，改动方案后需复查。条件不适用时请写明原因。</p>'+
        '<div class="asl-rules">'+s.checks.map(c=>'<section class="asl-rule" data-checked="'+!!state.checks[c.id]+'"><label><input type="checkbox" data-assist-check="'+
          c.id+'"'+(state.checks[c.id]?" checked":"")+'><strong>'+e(c.title)+'</strong></label><p>'+e(c.detail)+'</p>'+
          '<div class="asl-source">'+refs(c.refs)+'</div><details'+(state.notes[c.id]?" open":"")+'><summary>核对记录</summary>'+
          '<textarea rows="2" maxlength="500" data-assist-note="'+c.id+'" aria-label="'+e(c.title)+'核对记录" placeholder="原理图页码、位号、计算结果或未用原因">'+
          e(state.notes[c.id]??"")+'</textarea></details></section>').join("")+'</div>'+
        '<div class="asl-links asl-footer"><button class="lab-btn" data-as-return>↑ 专题目录</button><button class="lab-btn main" data-as-next>下一待核专题 ›</button></div>';
    }
    function draw(){nav();detail()}
    function focusSheet(){
      article.focus({preventScroll:true});
      if(article.getBoundingClientRect().top<0||matchMedia("(max-width:760px)").matches)article.scrollIntoView({block:"start"});
    }
    function reset(){keyword="";input.value="";filter="all";draw()}
    page.onclick=event=>{
      const b=event.target.closest("button");
      if(!b)return;
      const d=b.dataset;
      if(d.assistFilter){filter=d.assistFilter;draw()}
      else if(d.assistSection){active=d.assistSection;draw();focusSheet()}
      else if(b.hasAttribute("data-as-clear"))reset();
      else if(b.hasAttribute("data-as-return")){input.focus();input.scrollIntoView({block:"center"})}
      else if(b.hasAttribute("data-as-next")){
        const index=visible.findIndex(s=>s.id===active);
        const next=visible.slice(index+1).concat(visible.slice(0,index)).find(s=>count(s.checks)<s.checks.length);
        if(next){active=next.id;draw();focusSheet();menu.querySelector('[aria-pressed="true"]')?.scrollIntoView({block:"nearest"})}
        else {b.textContent="当前筛选下无其他待核专题";b.disabled=true}
      }
    };
    page.oninput=event=>{
      const el=event.target,d=el.dataset;
      if(el===input){keyword=input.value;draw();return}
      if(d.assistNote)state.notes[d.assistNote]=el.value;
      else if(d.assistCheck){
        state.checks[d.assistCheck]=el.checked;
        el.closest(".asl-rule").dataset.checked=String(el.checked);
        const prev=active;
        nav();
        if(prev!==active){detail();focusSheet()}
        else article.querySelector("[data-as-ratio]").textContent=ratio(visible.find(s=>s.id===active).checks);
      }else return;
      save();sync();
    };
    draw();
  }
  function showBudget(body){
    const snapshot=powerSnapshot();
    const rows=snapshot.estimate,all=Object.values(rows);
    body.innerHTML='<section class="panel asl-load"><div class="asl-strip"><h2>各路负载与余量</h2>'+
      '<b>'+all.filter(r=>r.complete).length+' / '+rails.length+' 预算完整 · '+all.filter(r=>r.warnings.length).length+' 路异常</b>'+
      jump("power","编辑电源树")+'</div>'+
      '<p class="asl-note">每路按输出端峰值估算。不同层级请勿相加。容量留空时沿用参考上限，数据不齐仅显示小计和已知超额。关闭支路按实际用途录入峰值。</p>'+
      '<div class="asl-grid" tabindex="0"><table><thead><tr>'+["支路 · 点名称编辑","预算电压","峰值 / 容量 (mA)","负载率","余量 (mA)","待核项目"].map(t=>'<th>'+t+'</th>').join("")+'</tr></thead><tbody>'+
      rails.map(r=>{
        const row=rows[r.id],fields=snapshot.fields[r.id]??{},known=row.complete||row.sum>0||fields.peak!=null;
        const percent=row.limit&&known?row.sum/row.limit*100:null;
        const margin=row.complete||row.margin<0?fmt(row.margin):"—";
        const notes=[...row.warnings,...row.missing];
        if(!row.complete&&!row.missing.length)notes.push("下游预算未齐");
        const reference=r.limit!=null&&(fields.capacity==null||fields.capacity>r.limit);
        return '<tr data-as-rail="'+e(r.id)+'" data-bad="'+!!row.warnings.length+'"><td>'+powerJump(r.id)+'<small>'+e(r.via)+'</small></td><td>'+
          fmt(row.v)+' V</td><td>'+(known?fmt(row.sum):"—")+' / '+fmt(row.limit)+(reference?" 参考":"")+(known&&!row.complete?"<small>小计</small>":"")+
          '</td><td>'+(percent!=null?'<b>'+(row.complete?"":"≥ ")+fmt(percent)+'%</b><progress aria-label="'+e(r.name)+'负载率" max="100" value="'+Math.min(percent,100)+'"></progress>':"—")+
          '</td><td>'+margin+'</td><td>'+e(notes.join(" · ")||"预算已填")+'</td></tr>';
      }).join("")+'</tbody></table></div></section>';
  }
  function powerWaves(){
    const steps=profile.powerLab?.up??[];
    const lines=steps.map(step=>({step,group:rails.filter(r=>String(r.slot)===String(step.code))})).filter(l=>l.group.length);
    if(!lines.length)return "";
    const cols=lines.length;
    const labels=lines.map(({step})=>'<b>'+e(step.code)+'</b>').join("");
    const off=rails.filter(r=>r.slot==="OFF");
    const staircase=lines.map(({step,group},i)=>{
      const x=(i+0.3)*100;
      return '<div class="asl-wave"><strong>'+e(step.title)+'</strong><svg role="img" aria-label="时隙 '+e(step.code)+' 起" viewBox="0 0 '+cols*100+' 32" preserveAspectRatio="none">'+
        '<path vector-effect="non-scaling-stroke" d="M0 26 H'+x+' V6 H'+cols*100+'"/></svg><div class="asl-links">'+group.map(r=>powerJump(r.id)).join("")+'</div></div>';
    }).join("");
    return '<div class="asl-wave-wrap" tabindex="0"><div class="asl-traces" style="--slots:'+cols+'"><div class="asl-wave"><b>参考时隙</b><div class="asl-axis">'+labels+
      '</div><b>对应支路 · 点击查看电源树</b></div>'+staircase+'</div></div>'+
      (off.length?'<div class="asl-links asl-off"><b>默认关闭</b>'+off.map(r=>powerJump(r.id)).join("")+'</div>':"")+
      '<details class="asl-ref"><summary>时序依据</summary>'+lines.map(({step})=>'<p><b>'+e(step.title)+'</b> · '+refs(step.refs)+'</p>').join("")+'</details>';
  }
  function showTiming(body,sync){
    body.innerHTML='<section class="panel asl-timing"><div class="asl-strip"><h2>上电顺序与实测窗口</h2>'+
      (profile.powerLab?jump("timing","上下电步骤"):"")+'</div>'+
      (profile.powerLab?'<p class="asl-note">'+e(profile.powerLab.note??"")+' 波形只表示参考时隙的先后顺序，宽度和高度没有时间与电压刻度。仅绘制与时隙对应的支路。</p>'+powerWaves():"")+
      (measures.length?'<div class="asl-measured"><h3>实测值对照 <small role="status"></small></h3><p class="asl-note">从同一次采样读取各测点，按所列单位输入非负测量值。结果只比较单个判据，不会自动勾选人工检查。</p>'+
        '<div class="asl-cells">'+measures.map(m=>'<section><strong>'+e(m.title)+'</strong><p>'+e(m.detail)+'</p><label>判据 '+e(cmp[m.op][0]+" "+m.threshold+" "+m.unit)+
          '<input type="number" step="any" min="0" data-assist-measure="'+m.id+'" aria-label="'+e(m.title+" · "+m.unit)+'" placeholder="未测" value="'+(state.measures[m.id]??"")+'">'+e(m.unit)+'</label>'+
          '<div class="asl-source"><output data-as-result="'+m.id+'"></output> '+refs(m.refs)+'</div></section>').join("")+'</div></div>':"")+'</section>';
    if(!measures.length)return;
    const panel=body.firstElementChild;
    function refresh(){
      let filled=0,bad=0;
      for(const m of measures){
        const field=panel.querySelector('[data-assist-measure="'+m.id+'"]');
        const result=panel.querySelector('[data-as-result="'+m.id+'"]'),n=state.measures[m.id];
        const valid=field.validity.valid;
        const ok=valid&&(n===undefined||cmp[m.op][1](n,m.threshold));
        if(n!==undefined)filled++;
        if(!ok)bad++;
        result.dataset.tone=!ok?"bad":n===undefined?"empty":"ok";
        result.textContent=!valid?"输入无效":!ok?"不满足":n===undefined?"待测":"符合此项";
      }
      panel.querySelector('[role="status"]').textContent=filled+" / "+measures.length+" 已录 · "+bad+" 项需检查";
    }
    panel.oninput=event=>{
      const box=event.target,id=box.dataset.assistMeasure;
      if(!id)return;
      if(!box.validity.valid||!Number.isFinite(box.valueAsNumber))delete state.measures[id];
      else state.measures[id]=box.valueAsNumber;
      save();sync();refresh();
    };
    refresh();
  }
  return {render,review,snapshot:()=>clean(state),restore:raw=>{state=clean(raw);save()}};
})();
function renderAssistLab(root,query){schematicAssistant.render(root,query)}
function assistReview(){return schematicAssistant.review()}
function assistSnapshot(){return schematicAssistant.snapshot()}
function assistRestore(snapshot){schematicAssistant.restore(snapshot)}
