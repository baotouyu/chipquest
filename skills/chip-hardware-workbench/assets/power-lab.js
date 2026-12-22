// Keep estimates and bench observations independent of the board netlist.
const powerWorkbench=(()=>{
  const model=profile.powerLab, rails=model?.rails??[];
  const key=profile.slug+"-power-lab-v1";
  const e=escapeHtml;
  const allSteps=["up","down","boot"].flatMap(group=>(model?.[group]??[]).map(step=>group+"-"+step.id));
  const recordIds=new Set([...allSteps,...rails.map(r=>"rail-"+r.id)]);
  const railIds=new Set(rails.map(r=>r.id));
  const reset=()=>({version:1,fields:{},notes:{},checks:{}});
  let state=reset(),saved=true,selected=rails[0]?.id,flow="up",path="normal";
  const current={};
  function clean(raw) {
    const out=reset();
    if(raw?.version!==1)return out;
    for(const id of recordIds) {
      const note=raw.notes?.[id];
      if(typeof note==="string")out.notes[id]=note.slice(0,600);
      if(raw.checks?.[id]===true)out.checks[id]=true;
    }
    for(const id of railIds) {
      const fields=raw.fields?.[id];
      if(!fields)continue;
      const row={};
      for(const name of ["peak","eta","capacity","voltage"]){
        const n=fields[name];
        if(Number.isFinite(n)&&n>=0&&n<=1e7&&(name==="peak"||n>0)&&(name!=="eta"||n<=100))row[name]=n;
      }
      out.fields[id]=row;
    }
    return out;
  }
  try{state=clean(JSON.parse(localStorage.getItem(key)))}catch{saved=false}
  function save(){
    try{questDesk.write(key,JSON.stringify(state));saved=true}catch{saved=false}
  }
  function restore(data){state=clean(data);save()}
  const fmt=n=>Number.isFinite(n)?Number(n.toFixed(3)).toLocaleString("zh-CN",{maximumFractionDigits:3}):"—";
  const children=id=>rails.filter(r=>r.parent===id);
  const ranges=r=>r.range?.length?Array.from({length:r.range.length/2},(_,i)=>r.range.slice(i*2,i*2+2).join("–")+" V").join(" 或 "):"依实际选型核对";
  const input=(id,k,label,placeholder,unit="")=>{
    const val=state.fields[id]?.[k];
    return '<label>'+e(label)+'<span><input data-power-field="'+k+'" data-rail="'+e(id)+'" type="number" step="any" inputmode="decimal" min="0" max="'+(k==="eta"?100:1e7)+'" value="'+e(val??"")+'" placeholder="'+e(placeholder)+'">'+unit+'</span></label>';
  };
  // Direct loads exclude downstream supplies. Sum child input currents once.
  // An LDO or load switch draws approximately its load current, ignoring Iq.
  function budget() {
    const results={};
    function solve(r,vin,seen) {
      if(seen.has(r.id))throw new Error("电源树存在循环");
      const row=state.fields[r.id]??{},v=row.voltage??r.v;
      const below=children(r.id).map(c=>solve(c,v,new Set([...seen,r.id])));
      const sum=below.reduce((acc,c)=>acc+c.draw,(row.peak??0));
      const limit=r.limit?Math.min(row.capacity??r.limit,r.limit):row.capacity;
      const needEta=r.mode==="buck"&&sum>0;
      const eff=needEta?row.eta:null;
      const draw=r.mode==="buck"?(eff?sum*v*100/(vin*eff):0):sum;
      const validV=!r.range?.length||r.range.some((low,i)=>i%2===0&&v>=low&&v<=r.range[i+1]);
      const warnings=[];
      if(!validV)warnings.push("预算电压超出所列范围");
      if(r.mode!=="input"&&v>vin)warnings.push("输出高于上游电压");
      if(limit!=null&&sum>limit)warnings.push("峰值超出容量");
      if(r.limit&&row.capacity>r.limit)warnings.push("录入容量超出参考上限");
      const missing=[];
      if(row.peak==null)missing.push("直供峰值");
      if(needEta&&!eff)missing.push("转换效率");
      if(!limit)missing.push("实际容量");
      if(r.mode==="input"&&sum===0&&row.peak!=null&&below.every(c=>c.complete))warnings.push("整板负载合计为零，请核对");
      return results[r.id]={v,sum,limit,draw,watts:v*sum/1000,margin:limit==null?null:limit-sum,
        warnings,missing,complete:!missing.length&&below.every(c=>c.complete)};
    }
    for(const r of children(""))solve(r,null,new Set());
    return results;
  }
  function review() {
    if(!model)return [];
    const rows=budget(),list=Object.values(rows);
    const alerts=list.filter(a=>a.warnings.length).length;
    const missing=list.filter(a=>a.missing.length).length;
    const groups=[
      ["power","电源分配与峰值预算",rails.map(r=>"rail-"+r.id)],
      ["timing","上电和关机时序",allSteps.filter(k=>!k.startsWith("boot-"))],
      ["boot","启动与 USB 下载路径",allSteps.filter(k=>k.startsWith("boot-"))]
    ];
    return groups.filter(([, ,ids])=>ids.length).map(([tab,title,ids])=>{
      const n=ids.filter(id=>state.checks[id]).length;
      return {id:"powerlab-"+tab,title,tab,done:n===ids.length&&(tab!=="power"||(!alerts&&!missing)),
        detail:n+" / "+ids.length+" 已核对"+(tab==="power"?" · "+missing+" 路待补 · "+alerts+" 路异常":"")};
    });
  }
  function links(refs=[]) {
    return '<div class="pwl-refs">'+[...new Set(refs)].map(ref=>{
      const [id,page]=ref.split("/");
      const src=profile.sources.find(source=>source.id===id);
      if(!src||!/^\d*$/.test(page??""))return "";
      return sourceLink(id,page?{page}:undefined);
    }).join("")+'</div>';
  }
  function pads(pins=[]) {
    return pins.length?'<h4>相关球位 · 点击定位</h4><div class="pwl-pads">'+pins.map(p=>{
      const ball=ballByPosition.get(p);
      return ball?'<button type="button" data-power-pad="'+e(p)+'" title="'+e(ball.rawName)+'">'+e(p)+'</button>':"";
    }).join("")+'</div>':"";
  }
  function record(id) {
    return '<div class="pwl-record"><label>核对记录<textarea maxlength="600" data-power-note="'+e(id)+'" rows="2" placeholder="记录原理图页码、测量值或日志">'+e(state.notes[id])+'</textarea></label>'+
      '<label><input type="checkbox" data-power-check="'+e(id)+'"'+(state.checks[id]?' checked':'')+'> 已人工核对本项</label><small data-store></small></div>';
  }
  function tree(r) {
    const group=children(r.id);
    return '<li><button type="button" class="pwl-node" data-power-node="'+e(r.id)+'" aria-pressed="'+(selected===r.id)+'"><span>'+e(r.via)+'</span><strong>'+e(r.name)+'</strong><b data-mark="'+e(r.id)+'"></b></button>'+
      (group.length?'<ul>'+group.map(tree).join("")+'</ul>':"")+'</li>';
  }
  function powerView(){
    const main=rails.find(r=>!r.parent);
    const r=rails.find(a=>a.id===selected)??main;
    const parent=rails.find(p=>p.id===r.parent);
    const slot=r.slot==="OFF"?"上电默认关闭":r.mode==="input"?r.slot:"时隙 "+r.slot;
    return '<div class="pwl-caption"><b>'+e(model.title)+'</b> '+e(model.note)+'</div>'+
      '<div class="pwl-totals" aria-live="polite"></div>'+
      '<div class="pwl-columns"><div class="pwl-box"><h3>供电路径 <small>参考分配 · '+rails.length+' 个节点</small></h3>'+
      '<ul class="pwl-tree">'+children("").map(tree).join("")+'</ul></div>'+
      '<section class="pwl-box pwl-detail" tabindex="-1"><small>'+e(parent?.name??"输入")+' → '+e(r.via)+' · '+e(slot)+'</small><h3>'+e(r.name)+' <span class="pwl-token">'+e(r.v)+' V</span></h3>'+
      '<p>'+e(r.load)+'</p><p class="pwl-fact">负载侧电压范围 · '+e(ranges(r))+'<br>通道参考上限 · '+(r.limit?fmt(r.limit)+" mA":"按选型录入")+'</p>'+
      '<div class="pwl-form">'+input(r.id,"peak","直供峰值","未填","mA")+input(r.id,"capacity",r.mode==="input"?"适配器容量":"设计容量",r.limit??"未填","mA")+
      input(r.id,"voltage","预算电压",r.v,"V")+(r.mode==="buck"?input(r.id,"eta","转换效率","未填","%"):"")+'</div>'+
      '<div class="pwl-result" role="status"></div>'+
      (Object.values(profile.ioLab?.domains??{}).some(d=>d.ball && r.pins?.includes(d.ball))?
        '<button type="button" class="lab-btn" data-lab="mux" data-lookup="@levels">对照本板 IO 电压域 ›</button>':"")+
      '<details><summary>估算方法及边界</summary><p>每级电流 = 直供峰值 + 各下游输入电流。降压输入电流按输出功率 ÷ 效率 ÷ 输入电压折算。LDO 和开关按输入、输出电流相等估算。母线直供负载不得重复包含下游。无负载请明确填 0。</p><p>缺少效率的降压支路暂不计入上游，数据未齐时仅显示小计。留空电压使用参考值，留空容量使用已列出的参考上限。按峰值同时出现估算，另核浪涌、静态损耗、压差、热降额及电容直流偏压。此处不修改 IO 域配置。</p></details>'+
      '<h4>去耦及复核</h4><p>'+e(r.design)+'</p>'+pads(r.pins)+record("rail-"+r.id)+links([...(r.refs??[]),...(model.powerRefs??[])])+'</section></div>';
  }
  function stepView(tab){
    const timing=tab==="timing";
    const choices=timing?[["up","上电"],["down","关机"]].filter(([id])=>model[id]?.length):
      [["normal","介质启动"],["usb","USB 下载"]].filter(([id])=>model.boot?.some(step=>step.when===id||id==="normal"&&!step.when));
    if(!choices.length)return '<p>此路径待补充资料。</p>';
    if(timing&&!choices.some(([id])=>id===flow))flow=choices[0][0];
    if(!timing&&!choices.some(([id])=>id===path))path=choices[0][0];
    const group=timing?flow:"boot";
    const steps=(model[group]??[]).filter(item=>!item.when||item.when===path);
    if(!steps.length)return '<p>此路径待补充资料。</p>';
    const item=steps.find(a=>a.id===current[group])??steps[0];
    const active=steps.indexOf(item);
    const mode=timing?flow:path;
    return '<div class="pwl-caption"><div class="pwl-choice">'+choices.map(([key,label])=>'<button type="button" aria-pressed="'+(mode===key)+'" data-power-mode="'+key+'">'+label+'</button>').join("")+'</div>'+
      e(timing?"按先后顺序显示，各段宽度不代表实际时间。点击阶段查看测点与异常排查。":choices.length>1?"选择启动路径，点选关卡记录结果。两条路径共用分支之前的核对记录。":"点选关卡查看检查项并记录结果。")+'</div>'+
      '<div class="pwl-columns"><section class="pwl-box"><h3>'+(timing?"顺序图":"启动关卡")+' <small data-power-count></small></h3>'+
      '<div class="pwl-steps '+(timing?"pwl-sequence":"")+'">'+steps.map((s,i)=>'<button type="button" class="pwl-step" data-power-step="'+e(s.id)+'" aria-pressed="'+(i===active)+'"><span>'+e(s.code)+'</span><strong>'+e(s.title)+'</strong>'+
        (timing?'<i aria-hidden="true" style="--start:'+Math.round(86*i/steps.length)+'%"></i>':"")+'<b data-mark="'+e(group+"-"+s.id)+'"></b></button>').join("")+'</div></section>'+
      '<section class="pwl-box pwl-detail" tabindex="-1"><small>'+e(choices.find(pair=>pair[0]===mode)[1])+' · '+(active+1)+' / '+steps.length+'</small><h3>'+e(item.title)+'</h3>'+
      '<p>'+e(item.what)+'</p><div class="pwl-fact"><h4>观察点</h4>'+e(item.test)+'</div><h4>出现异常时</h4><p>'+e(item.fix)+'</p>'+pads(item.pins)+record(group+"-"+item.id)+links(item.refs)+
      '<div class="pwl-choice">'+[[-1,"上一项"],[1,"下一项"]].map(([d,label])=>'<button type="button" '+(steps[active+d]?'data-power-step="'+e(steps[active+d].id)+'"':"disabled")+'>'+label+'</button>').join("")+'</div></section></div>';
  }
  function update(scope,tab) {
    const notice=scope.querySelector("[data-store]");
    if(notice)notice.textContent=saved?"自动保存在本机":"浏览器无法保存，请导出记录";
    if(tab!=="power"){
      const marks=[...scope.querySelectorAll("[data-mark]")];
      for(const el of marks)el.textContent=state.checks[el.dataset.mark]?"✓":"○";
      const count=scope.querySelector("[data-power-count]");
      if(count)count.textContent=marks.filter(el=>state.checks[el.dataset.mark]).length+" / "+marks.length+" 已核对";
      return;
    }
    const rows=budget(),all=Object.values(rows),main=rows[rails.find(r=>!r.parent).id],row=rows[selected];
    const n=all.filter(a=>!a.missing.length).length,alerts=all.filter(a=>a.warnings.length).length;
    const counted=main.sum>0||main.complete;
    const stats=[[main.complete?"预计总输入":"已计入小计",counted?fmt(main.watts)+" W":"待录入"],["适配器电流",counted?fmt(main.sum)+" mA":"待录入"],["可用余量",main.margin!=null&&(main.complete||main.margin<0)?fmt(main.margin)+" mA":"待补齐"],["预算录入",n+" / "+all.length],["异常支路",alerts+" 路"]];
    scope.querySelector(".pwl-totals").innerHTML=stats.map(([label,value])=>'<div><small>'+label+'</small><strong>'+value+'</strong></div>').join("");
    for(const el of scope.querySelectorAll("[data-mark]")){
      const id=el.dataset.mark,r=rows[id];
      el.textContent=(r.warnings.length?"! ":state.checks["rail-"+id]?"✓ ":"")+fmt(r.v)+" V";
      el.parentElement.dataset.bad=!!r.warnings.length;
    }
    const box=scope.querySelector(".pwl-result");
    box.dataset.bad=!!row.warnings.length;
    box.textContent="本级"+(row.complete?"合计":"小计")+" "+fmt(row.sum)+" mA · "+fmt(row.watts)+" W"+
      (row.margin!=null&&(row.complete||row.margin<0)?" · 余量 "+fmt(row.margin)+" mA":"")+
      (row.missing.length?" · 待补 "+row.missing.join("、"):row.complete?"":" · 下游预算未齐")+
      (row.warnings.length?" · "+row.warnings.join("、"):"");
  }
  function render(root,tab,rail){
    if(tab==="power" && railIds.has(rail))selected=rail;
    if(!model||!rails.length){root.innerHTML='<p class="hint">此项目尚未整理电源和启动资料。</p>';return}
    root.innerHTML='<div class="pwl">'+(tab==="power"?powerView():stepView(tab))+'</div>';
    const scope=root.querySelector(".pwl");
    update(scope,tab);
    scope.addEventListener("click",event=>{
      const button=event.target.closest("button");
      if(!button)return;
      const d=button.dataset;
      if(d.powerPad)return locateBall(d.powerPad);
      if(d.powerNode)selected=d.powerNode;
      else if(d.powerMode){
        if(tab==="timing")flow=d.powerMode;
        else {path=d.powerMode;current.boot=model.boot.find(s=>s.when===path)?.id}
      }
      else if(d.powerStep)current[tab==="boot"?"boot":flow]=d.powerStep;
      else return;
      const treeTop=scope.querySelector(".pwl-tree")?.parentElement.scrollTop;
      render(root,tab);
      if(treeTop)root.querySelector(".pwl-tree").parentElement.scrollTop=treeTop;
      const target=root.querySelector(".pwl-detail");
      if(!target)return;
      target.focus({preventScroll:true});
      if(target.getBoundingClientRect().top<0||target.getBoundingClientRect().top>innerHeight/2)target.scrollIntoView({block:"start"});
    });
    scope.addEventListener("input",event=>{
      const el=event.target,d=el.dataset;
      if(d.powerField){
        const row=state.fields[d.rail]??={};
        const val=el.valueAsNumber;
        const valid=!el.validity.badInput&&(el.value===""||(Number.isFinite(val)&&val>=0&&val<=Number(el.max)&&(val>0||d.powerField==="peak")));
        if(!valid||el.value==="")delete row[d.powerField];else row[d.powerField]=val;
        el.setCustomValidity(valid?"":"请输入有效的正数，峰值可填零，效率不能超过 100%");
        el.setAttribute("aria-invalid",String(!valid));
        if(!valid)el.reportValidity();
        for(let item=rails.find(r=>r.id===d.rail);item;item=rails.find(r=>r.id===item.parent)){
          state.checks["rail-"+item.id]=false;
        }
        scope.querySelector("[data-power-check]").checked=false;
      }else if(d.powerCheck)state.checks[d.powerCheck]=el.checked;
      else if(d.powerNote)state.notes[d.powerNote]=el.value;
      else return;
      save();update(scope,tab);
    });
  }
  return {render,review,restore,snapshot:()=>({...clean(state),estimate:budget()})};
})();
function renderPowerLab(root,tab,rail){powerWorkbench.render(root,tab,rail)}
function powerReview(){return powerWorkbench.review()}
function powerSnapshot(){return powerWorkbench.snapshot()}
function powerRestore(snapshot){powerWorkbench.restore(snapshot)}
