// Geometry recorded in mil. A missing PCB segment never silently becomes zero.
const pcbWorkbench=(()=>{
  const lab=profile.pcbLab;
  if(!lab)return null;
  const {stack,rules,groups,package:pkg}=lab,esc=escapeHtml;
  const storeKey=(profile.storageKey||profile.slug)+":pcb-v1";
  const byRule=new Map(rules.map(r=>[r.id,r]));
  const pins=new Map(groups.flatMap(g=>g.pins.map(([ball,name])=>[ball,{name,group:g}])));
  const byNet=new Map(groups.map(g=>[g.id,g]));
  const all=Object.entries(pkg);
  let lengths={},warning="";
  function safe(value){
    const result={};
    if(value?.version!==1)return result;
    for(const b of pins.keys()){
      const row=value.lengths?.[b],clean={};
      for(const f of ["trace","via"])if(Number.isFinite(row?.[f])&&row[f]>=0&&row[f]<=1e7)clean[f]=row[f];
      if(Object.keys(clean).length)result[b]=clean;
    }
    return result;
  }
  const snapshot=()=>({version:1,lengths:safe({version:1,lengths})});
  try{lengths=safe(JSON.parse(localStorage.getItem(storeKey)));}
  catch{warning="未能读取本地记录。请导出完整设计备份。";}
  function save(){
    try{questDesk.write(storeKey,JSON.stringify(snapshot()));warning="";}
    catch{warning="浏览器未能保存。请导出完整设计备份。";}
  }
  function restore(value){lengths=safe(value);save();}
  const fmt=n=>Number.isFinite(n)?String(+n.toFixed(3)):"—";
  const refLinks=refs=>refs.map(r=>sourceLink(r.id,r,true)).join(" · ");
  const refText=refs=>refs.map(r=>(sourced.get(r.id)?.title||r.id)+" "+(r.page?"p."+r.page:r.label)).join(" / ");
  const button=(attr,value,label,on=false)=>'<button type="button" class="lab-btn" data-pcb-'+attr+'="'+esc(value)+'" aria-pressed="'+on+'">'+esc(label)+'</button>';
  const ballLink=b=>'<button type="button" class="pin-button" data-pcb-location="'+esc(b)+'" title="在封装图定位 '+esc(b)+'">'+esc(b)+'</button>';
  const metricText=([,op,val,unit,kind])=>[kind,op.startsWith("±")?val+" "+unit+" "+op:op+" "+val+" "+unit].filter(Boolean).join(" ");
  const metricNames=r=>Object.values(r.metrics).map(m=>m.join(" ")).join(" ");
  const ruleText=r=>[r.id,...(r.keys??[]),r.category,r.title,metricNames(r),r.note].map(normalize);
  const filterText=(s,fields)=>s.trim().split(/\s+/).map(normalize).every(q=>fields.some(f=>f.includes(q)));
  const total=b=>{const v=lengths[b];return v?.trace!=null&&v.via!=null?pkg[b][1]+v.trace+v.via:null;};
  const finished=g=>g.pins.filter(([b])=>total(b)!=null).length;
  // Header/byte comparisons use the worst cross-product difference. Limits keep the published strictness.
  function check(g,[key,left,right]){
    const m=byRule.get(g.rule).metrics[key];
    const balls=[...left,...right],missing=balls.filter(b=>total(b)==null);
    if(missing.length)return {m,left,right,missing,state:"pending",result:"待录入 "+missing.join(" / ")};
    let delta=-1,short="",long="";
    for(const a of left)for(const b of right){
      const diff=total(a)-total(b);
      if(Math.abs(diff)>delta){delta=Math.abs(diff);short=diff<0?a:b;long=diff<0?b:a;}
    }
    const pass=m[1]==="<"?delta<m[2]:delta<=m[2],advisory=!!m[4];
    const state=pass?"ok":advisory?"advise":"over";
    const result=pass?(advisory?"建议内":"满足"):advisory?"超建议":"超限";
    return {m,left,right,delta,short,long,state,result};
  }
  function exportCSV(tab){
    const quotes=x=>{
      const v=String(x??"");
      return '"'+(/^[=+@\-\t\r]/.test(v)?"'":"")+v.replaceAll('"','""')+'"';
    };
    const rows=[];
    if(tab==="rules"){
      rows.push(["分类","接口","检查项","关系或公差","数值","单位","级别","条件与备注","来源"]);
      for(const r of rules)for(const [name,op,v,u,kind] of Object.values(r.metrics))
        rows.push([r.category,r.title,name,op,v,u,kind||"要求",r.note,refText(r.refs)]);
    }else if(tab==="package"){
      rows.push(["球位","原始信号","封装长度 (mil)","换算 (mm)","源行","来源"]);
      for(const [b,[i,mil,raw]] of all)rows.push([b,raw,mil,mil*0.0254,i,refText(lab.lengthRefs)]);
    }else{
      rows.push(["行类型","组","球位 / 组 1","信号 / 组 2","封装 mil","平面走线 mil","过孔 mil","合计 mil","核查项目","约束","最差差值 mil","结果","来源"]);
      for(const g of groups.filter(g=>g.mode===tab)){
        for(const [b,name] of g.pins)rows.push(["布线",g.title,b,name,pkg[b][1],lengths[b]?.trace,lengths[b]?.via,total(b),"","","","",refText(lab.lengthRefs)+" · 行 "+pkg[b][0]]);
        for(const c of g.checks){
          const v=check(g,c);
          rows.push(["长度差",g.title,v.left.join("/"),v.right.join("/"),"","","","",v.m[0],metricText(v.m),v.delta,v.result,refText(byRule.get(g.rule).refs)]);
        }
      }
    }
    downloadPlan(profile.slug+"-pcb-"+tab+".csv",new Blob(["\ufeff"+rows.map(row=>row.map(quotes).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
  }
  function render(root,query=""){
    const tabs=[["rules","叠层与约束"],["memory","DDR 专项"],["pair","差分对"],["package","封装长度"]]
      .filter(([name])=>name==="rules"||name==="package"&&all.length||groups.some(g=>g.mode===name));
    let tab=tabs.find(t=>t[0]===query)?.[0]||"rules",selected=byRule.get(query)||rules[0],group=null,filter="";
    if(query&&!tabs.some(t=>t[0]===query)&&!byRule.has(query)){
      const named=byNet.get(query)||pins.get(query)?.group||groups.find(g=>g.pins.some(p=>normalize(p[1])===normalize(query)));
      const rule=rules.find(r=>r.keys?.includes(query))??rules.find(r=>filterText(query,ruleText(r)));
      if(named){tab=named.mode;group=named;}
      else if(rule)selected=rule;
      else if(all.length){tab="package";filter=query;}
    }
    root.innerHTML='<section class="pcb-view"><div class="panel pcb-bar"><h2>'+icon("map",27)+'PCB 约束中心</h2><div id="pcb-tabs"></div>'+
      '<button type="button" class="lab-btn main" id="pcb-export">导出 CSV</button></div><div id="pcb-body"></div></section>';
    const at=s=>root.querySelector(s),body=at("#pcb-body");
    function display(){
      at("#pcb-tabs").innerHTML=tabs.map(([id,label])=>button("tab",id,label,id===tab)).join("");
      at("#pcb-export").textContent="导出"+({rules:"约束",package:"封装",memory:"DDR",pair:"差分对"})[tab]+" CSV";
      if(tab==="rules")showRules();
      else if(tab==="package")showPackage();
      else showGroup();
    }
    function showRules(){
      body.innerHTML='<div class="pcb-duo"><section class="panel pcb-card"><h3>'+esc(stack.title)+'</h3>'+
        '<div class="pcb-stack">'+stack.layers.map(([name,type,role,ref,cu,gap],i)=>
          '<div class="pcb-layer" data-kind="'+esc(type)+'"><div><strong>L'+(i+1)+' · '+esc(name)+'</strong><b>'+cu+' µm</b></div>'+
          '<span>'+esc(role)+(ref?" · 参考 "+esc(ref):"")+'</span></div>'+
          (gap?'<div class="pcb-dielectric">介质 '+gap+' µm</div>':"")).join("")+
        '</div><p class="pcb-sub">'+esc(stack.note)+'</p><ul>'+stack.cautions.map(t=>'<li>'+esc(t)+'</li>').join("")+
        '</ul><div class="pcb-links">依据 '+refLinks(stack.refs)+'</div></section>'+
        '<section class="panel pcb-card"><h3>接口布线规则 <small>'+rules.length+' 组</small></h3>'+
        '<input id="pcb-filter" type="search" placeholder="查接口、约束或参数" aria-label="查接口、约束或参数">'+
        '<div id="pcb-list" class="pcb-set"></div><div id="pcb-rule"></div></section></div>';
      const input=at("#pcb-filter");
      input.value=filter;
      const planned=new Set(planBlocks.flatMap(b=>b.links.map(l=>l.key)));
      function draw(){
        const hits=rules.filter(r=>filterText(filter,ruleText(r)));
        if(!hits.includes(selected)&&hits.length)selected=hits[0];
        at("#pcb-list").innerHTML=hits.map(r=>button("rule",r.id,r.title,r===selected)).join("");
        const related=groups.find(g=>g.rule===selected.id);
        const routes=(selected.keys??[]).filter(k=>planned.has(k));
        at("#pcb-rule").innerHTML=hits.length?'<div class="pcb-label"><h3>'+esc(selected.title)+'</h3>'+
          (related?button("group",related.id,"核查长度差 ›"):"")+'</div>'+
          (routes.length?'<p class="pcb-sub">框图已绑定 · '+esc(routes.join(" / "))+'，按实际接口模式确认适用性。</p>':"")+
          '<dl class="pcb-metrics">'+Object.values(selected.metrics).map(m=>'<div><dt>'+esc(m[0])+'</dt><dd>'+esc(metricText(m))+'</dd></div>').join("")+
          '</dl><p class="pcb-comment">'+esc(selected.note)+'</p><p class="pcb-sub">W 为信号线宽。间距指边到边净距，1 mil = 0.0254 mm。</p>'+
          '<div class="pcb-links">查原文 '+refLinks(selected.refs)+'</div>':'<p>没有匹配的规则，请更换关键词。</p>';
      }
      input.oninput=()=>{filter=input.value;draw();};
      at("#pcb-list").onclick=event=>{const b=event.target.closest("[data-pcb-rule]");if(b){selected=byRule.get(b.dataset.pcbRule);draw();at('#pcb-list [aria-pressed=true]').focus({preventScroll:true});}};
      draw();
    }
    function showPackage(){
      body.innerHTML='<section class="panel pcb-card"><h3>封装引脚长度 <small id="pcb-count"></small></h3>'+
        '<p class="pcb-sub">只列原厂提供长度的球位。信号名用 / 分隔，点击球位查看封装。表格按 0.001 显示，CSV 保留原始值。</p>'+
        '<div class="pcb-links">依据 '+refLinks(lab.lengthRefs)+'</div>'+
        '<input type="search" id="pcb-filter" placeholder="输入球位或信号名" aria-label="查封装长度">'+
        '<div class="pcb-scroll pcb-catalog"><table><thead><tr><th>球位</th><th>原始信号</th><th>mil</th><th>mm</th><th>表格行</th><th>专项</th></tr></thead>'+
        '<tbody></tbody></table></div></section>';
      const input=at("#pcb-filter");input.value=filter;
      function draw(){
        const hits=all.filter(([b,[i,,net]])=>filterText(filter,[normalize(b),normalize(net),String(i)]));
        at("#pcb-count").textContent=hits.length+" / "+all.length+" 个球位";
        at("tbody").innerHTML=hits.map(([b,[i,mil,net]])=>'<tr><td>'+ballLink(b)+'</td><td>'+esc(net)+'</td><td>'+fmt(mil)+'</td><td>'+fmt(mil*.0254)+'</td><td>'+i+'</td><td>'+
          (pins.has(b)?button('group',pins.get(b).group.id,pins.get(b).group.title):"—")+'</td></tr>').join("")||'<tr><td colspan="6">没有匹配的封装记录。</td></tr>';
        at(".pcb-catalog").scrollTop=0;
      }
      input.oninput=()=>{filter=input.value;draw();};draw();
    }

    function showGroup(){
      const choices=groups.filter(g=>g.mode===tab);
      if(!choices.includes(group))group=choices[0];
      const rule=byRule.get(group.rule);
      const field=(b,name,k,label)=>'<input type="number" inputmode="decimal" min="0" max="10000000" step="any" aria-label="'+esc(name+" "+label+" mil")+
        '" placeholder="待填" data-pcb-ball-input="'+esc(b)+'" data-pcb-field="'+k+'" value="'+(lengths[b]?.[k]??"")+'">';
      body.innerHTML='<div class="panel pcb-card"><div class="pcb-label"><h3>'+esc(rule.title)+' · '+esc(group.title)+'</h3>'+
        button("detail",group.rule,"查布线规则 ›")+'</div><div class="pcb-set pcb-groups">'+choices.map(g=>button('group',g.id,g.title,g===group)).join("")+
        '</div><p class="pcb-comment">'+esc(group.note)+'</p><div class="pcb-links">依据 '+refLinks([...rule.refs,...lab.lengthRefs])+'</div>'+
        '<div class="pcb-stats"><strong id="pcb-score"></strong><span id="pcb-count"></span><span role="status" id="pcb-saving"></span></div>'+
        '<p class="pcb-sub">单位 mil。合计 = 主控封装 + 平面走线 + 过孔路径。无过孔填 0，留空视作未知。若 PCB 报表已含过孔，将合并值填入走线并填过孔 0，避免重复计算。</p>'+
        '<div class="pcb-measure"><div class="pcb-scroll"><table><thead><tr><th>球位</th><th>芯片信号</th><th>封装</th><th>走线</th><th>过孔</th><th>合计</th></tr></thead><tbody>'+
        group.pins.map(([b,name])=>'<tr><td>'+ballLink(b)+'</td><td>'+esc(name)+'</td><td title="原表行 '+pkg[b][0]+'">'+fmt(pkg[b][1])+'</td><td>'+
          field(b,name,'trace','走线')+'</td><td>'+field(b,name,'via','过孔')+'</td><td data-pcb-sum="'+esc(b)+'"></td></tr>').join("")+
        '</tbody></table></div><div class="pcb-checks"><h4>长度差检查 · mil</h4><div id="pcb-results"></div>'+
        '<p class="pcb-sub">两组比较取左右信号两两差值中的最大绝对值。仅对单对给出短线到等长的差额，满足上限时无需补齐。显示值取三位小数，判定用原值。</p></div></div></div>';
      for(const input of body.querySelectorAll("[data-pcb-ball-input]"))input.oninput=()=>{
        const {pcbBallInput:b,pcbField:k}=input.dataset;
        const row=lengths[b]??{},valid=input.validity.valid;
        if(valid && input.value!=="")row[k]=input.valueAsNumber;
        else delete row[k];
        if(Object.keys(row).length)lengths[b]=row;
        else delete lengths[b];
        input.setAttribute("aria-invalid",String(!valid));
        save();update();
      };
      function update(){
        for(const cell of body.querySelectorAll("[data-pcb-sum]"))cell.textContent=fmt(total(cell.dataset.pcbSum));
        const checks=group.checks.map(c=>check(group,c));
        const count=s=>checks.filter(c=>c.state===s).length;
        at("#pcb-score").textContent=count("ok")+" 项满足 · "+count("over")+" 项超限 · "+count("advise")+" 项超建议 · "+count("pending")+" 项待填";
        at("#pcb-count").textContent="本组已录 "+finished(group)+" / "+group.pins.length+" 脚";
        at("#pcb-saving").textContent=body.querySelector('[aria-invalid="true"]')?"无效输入已排除，请填写 0 至 10000000 的数值。":warning||"本地自动保存";
        const side=arr=>arr.map(b=>{
          const info=pins.get(b);
          return group===info.group?'<span title="'+esc(info.name)+'">'+esc(b)+'</span>':
            '<button type="button" class="link-button" data-pcb-group="'+esc(info.group.id)+'" title="'+esc(info.name+" · "+info.group.title)+'">'+esc(b)+' ›</button>';
        }).join(" / ");
        at("#pcb-results").innerHTML=checks.map(v=>{
          const gap=v.delta!=null&&v.delta>0&&v.left.length===1&&v.right.length===1?
            '<small>'+esc(v.short)+' 较短 · 等长差额 '+fmt(v.delta)+' mil</small>':"";
          return '<div class="pcb-result" data-state="'+v.state+'"><div><b>'+side(v.left)+' ↔ '+side(v.right)+'</b><small>'+esc(v.m[0]+" "+metricText(v.m))+'</small>'+gap+
            '</div><strong>'+(v.delta!=null?fmt(v.delta)+" · ":"")+esc(v.result)+'</strong></div>';
        }).join("")||'<p class="pcb-sub">本组仅记录长度。</p>';
      }
      update();
    }
    at(".pcb-view").onclick=event=>{
      const el=event.target.closest("button");
      if(!el)return;
      const {pcbLocation,pcbGroup,pcbDetail,pcbTab}=el.dataset;
      if(pcbLocation){locateBall(pcbLocation);return;}
      if(el.id==="pcb-export"){exportCSV(tab);return;}
      if(pcbGroup){group=byNet.get(pcbGroup);tab=group.mode;}
      else if(pcbDetail){selected=byRule.get(pcbDetail);tab="rules";}
      else if(pcbTab)tab=pcbTab;
      else return;
      filter="";display();
      if(body.getBoundingClientRect().top<0)at(".pcb-bar").scrollIntoView({block:"start"});
    };
    display();
  }
  return {render,snapshot,restore};
})();
function renderPcbLab(root,query){pcbWorkbench?.render(root,query);}
function pcbSnapshot(){return pcbWorkbench?.snapshot()??null;}
function pcbRestore(value){pcbWorkbench?.restore(value);}
