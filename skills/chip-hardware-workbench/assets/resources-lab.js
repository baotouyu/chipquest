// All hardware groups, aliases and signal profiles come from the selected chip.
const questResources=(()=>{
  const model=profile.resourceLab,e=escapeHtml;
  const role=s=>s.replace(/_(?:M\d+|ORG)$/,"");
  const links=blocks=>blocks.flatMap(block=>block.links.map(link=>({block,link})));
  const badges=refs=>(refs??[]).map(r=>sourceLink(r.id,r,true)).join(" · ");
  const missing=link=>{
    const r=model.requirements[link.key];
    const have=new Set(selectedEntries(link).map(x=>role(x.signal)));
    return r?r.signals.filter(s=>!have.has(s)):[];
  };
  function occupied(c,link){
    return c.uses.some(u=>u.key===link.key&&(!u.route||u.route===link.route)&&
      selectedEntries(link).some(entry=>!u.signals || u.signals.includes(entry.signal)));
  }
  function resourcesFor(link){
    return model.channels.filter(c=>occupied(c,link)).map(c=>c.name);
  }
  function conflicts(blocks,report){
    const list=links(blocks);
    for(const c of model.channels){
      const owners=list.filter(r=>occupied(c,r.link));
      const names=[...new Set(owners.map(r=>r.link.key))];
      if(names.length>1)report(c.name+" 资源互斥 · "+names.join(" / "),owners.map(r=>r.block));
    }
    for(const {block,link} of list){
      for(const rule of model.triggerPairs??[]){
        if(rule.key!==link.key)continue;
        const selected=selectedEntries(link).map(x=>x.signal);
        const need=rule.signals.filter(s=>!selected.includes(s));
        if(need.length&&need.length<rule.signals.length)report(block.title+" · 高速信号组不完整，缺 "+need.join("、"),[block]);
      }
    }
  }
  function review(){
    const list=links(planBlocks),covered=list.filter(v=>model.requirements[v.link.key]);
    const count=covered.filter(v=>missing(v.link).length).length;
    return {id:"profiles",title:"接口信号完整性",tab:"allocation",done:!!covered.length&&!count&&covered.length===list.length,
      detail:covered.length+" 组有信号模板，"+count+" 组缺线，"+(list.length-covered.length)+" 组需人工核对。按试排页所列工作模式判断。"};
  }
  function architecture(root,query){
    const list=links(planBlocks),groups=model.blocks;
    let current=groups.find(b=>b.id===query||b.keys.includes(query))??groups[0];
    const state=b=>[...new Set(list.filter(x=>b.keys.includes(x.link.key)).map(x=>x.link.key))];
    const node=(b,i)=>'<button type="button" class="cq-unit" data-unit="'+e(b.id)+'" data-tone="'+Math.floor(i/4)%4+'">'+
      '<span>'+icon(b.art,22)+e(b.title)+'</span><small>'+e(b.sub)+'</small>'+
      (state(b).length?'<i title="框图已选">'+state(b).length+'</i>':'')+'</button>';
    const grid=(items,offset)=>'<div class="cq-fabric">'+items.map((b,i)=>node(b,i+offset)).join("")+'</div>';
    const channel=c=>{
      const used=list.filter(r=>occupied(c,r.link)).map(r=>r.link.key);
      return '<div class="cq-lane" data-state="'+(new Set(used).size>1?"bad":used.length?"on":"off")+'"><b>'+e(c.name)+'</b><div>'+
        c.uses.map(u=>'<button class="cq-pin" data-resource="'+e(u.key)+'" aria-pressed="'+used.includes(u.key)+'">'+e(u.key+(u.route?" "+u.route:""))+'</button>').join("")+
        '</div><small>'+badges(c.refs)+'</small></div>';
    };
    const lanes=model.channels.map(channel);
    root.innerHTML='<div class="cq-arch"><section class="panel cq-chip"><header class="cq-head">'+icon("map",29)+'<h2>'+e(profile.chip)+' · '+e(model.title)+'</h2><button class="lab-btn main" data-lab="allocation">智能分配 ›</button></header>'+
      '<div class="cq-zoom"><button aria-label="缩小架构图" data-scale="-1">−</button><output>100%</output><button aria-label="放大架构图" data-scale="1">+</button><button data-scale="0">适合窗口</button></div>'+
      '<div class="cq-viewport" tabindex="0" aria-label="芯片架构图"><div class="cq-silicon">'+grid(groups.slice(0,4),0)+'<div class="cq-bus"><b>'+e(model.bus)+'</b></div>'+grid(groups.slice(4),4)+'</div></div>'+
      '<p class="cq-note">选择模块查看接口。绿色数字为框图涉及的接口种类。按功能分组，位置和连线仅作示意。 '+references(model.refs)+'</p></section>'+
      '<section class="panel cq-spec"></section></div>'+
      '<section class="panel cq-shares"><header class="cq-head">'+icon("timing",26)+'<h2>共享资源</h2><small>绿色已选 · 红色冲突 · 按当前信号计算</small></header>'+lanes.join("")+'</section>';
    const spec=root.querySelector(".cq-spec");
    const viewport=root.querySelector(".cq-viewport");
    let zoom=1;
    function show(focus){
      for(const btn of root.querySelectorAll("[data-unit]"))btn.setAttribute("aria-pressed",btn.dataset.unit===current.id);
      const keys=current.keys.filter(k=>peripheralByKey.has(k));
      const key=keys.includes(focus)?focus:state(current)[0]??keys[0];
      const info=peripheralByKey.get(key);
      const users=list.filter(r=>r.link.key===key);
      const routes=info?planRoutes(key):[];
      const domains=[...new Set((info?.entries??[]).map(x=>ioInfo(x).domain).filter(Boolean))];
      const shares=model.channels.filter(c=>c.uses.some(u=>u.key===key)).map(c=>c.name);
      spec.innerHTML='<header class="cq-head">'+icon(current.art,25)+'<h2>'+e(current.title)+'</h2></header><div class="cq-pad">'+
        '<p>'+e(current.detail)+'</p><div class="cq-wrap">'+keys.map(k=>'<button class="cq-pin" data-resource="'+e(k)+'" aria-pressed="'+(key===k)+'">'+e(k)+'</button>').join("")+'</div>'+
        (key?'<div class="cq-facts"><b>'+e(key)+'</b> · '+new Set(info.entries.map(x=>x.ball.position)).size+' 个候选球位<br>路线　'+e(routes.join(" / ")||"固定或公共信号")+
         '<br>IO 域　'+e(domains.map(d=>d+(ioLevels[d]?" "+ioLevels[d]+" V":"")).join(" / ")||"查专用管脚")+
         (shares.length?'<br>共享　'+e(shares.join(" / ")):'')+
         '<br>规划　'+e(users.map(r=>r.block.title+" "+r.link.route).join("、")||"未绑定")+'</div>'+
         '<div class="cq-wrap"><button class="lab-btn" data-cq-signals>查球位与复用</button><button class="lab-btn" data-lab="guide" data-lookup="'+e(key)+'">接口资料</button>'+
         (users.length?'<button class="lab-btn main" data-lab="mux" data-lookup="'+e(users[0].block.id)+'">查看分配</button>':
         '<button class="lab-btn main" data-cq-add>加入框图</button>')+'</div>':
         '<div class="cq-facts">片内功能 · 无需在此选择复用引脚。</div>')+
        '<div class="cq-wrap">'+(profile.powerLab?'<button class="cq-pin" data-lab="power">电源树 ›</button><button class="cq-pin" data-lab="boot">启动路径 ›</button>':"")+
         (profile.assistLab&&profile.peripheralLab?.topics?.some(t=>t.keys.includes(key))?'<button class="cq-pin" data-lab="assist" data-lookup="'+e(key)+'">原理图 ›</button>':"")+
         (profile.pcbLab?.rules.some(r=>r.keys?.includes(key))?'<button class="cq-pin" data-lab="pcb" data-lookup="'+e(key)+'">查 PCB ›</button>':"")+'</div>'+
         '<p class="cq-note">'+references(current.refs)+'</p></div>';
      if(key){
        spec.querySelector("[data-cq-signals]").onclick=()=>goToPeripheral(key);
        const add=spec.querySelector("[data-cq-add]");
        if(add)add.onclick=()=>{addPlannerBlock(key);openLab("allocation")};
      }
    }
    root.onclick=ev=>{
      const scale=ev.target.closest("[data-scale]");
      if(scale){
        const step=Number(scale.dataset.scale);
        zoom=step?Math.min(2,Math.max(.75,zoom+step*.25)):1;
        viewport.firstElementChild.style.zoom=zoom;
        viewport.firstElementChild.style.minWidth=Math.max(100,zoom*100)+"%";
        root.querySelector(".cq-zoom output").textContent=Math.round(zoom*100)+"%";
        if(!step)viewport.scrollTo(0,0);
        return;
      }
      const btn=ev.target.closest("[data-unit],[data-resource]");
      if(!btn)return;
      const k=btn.dataset.resource;
      current=groups.find(b=>k?b.keys.includes(k):b.id===btn.dataset.unit)??current;show(k);
      if(k&&btn.closest(".cq-lane")||window.innerWidth<1061)spec.scrollIntoView({block:"nearest"});
    };
    show(query);
  }
  // A branch is evaluated against fixed records first. A smaller candidate set gets priority.
  function propose(enabled,bias){
    const fixed=[],jobs=[],errors=new Set(),locked=[],fallback=[];
    const addError=msg=>{if(errors.size<22)errors.add(msg)};
    const choices=(block,link,fresh)=>{
      const routes=planRoutes(link.key);
      return (routes.length?routes:[""]).map(route=>{
        const next=muxCandidate(link,route);
        if(fresh && model.minimal.includes(next.key)){
          const keep=model.requirements[next.key].signals;
          next.excluded=plannedEntries(next).filter(x=>!keep.includes(role(x.signal))).map(entryKey);
        }
        return next;
      });
    };
    for(const [i,b] of planBlocks.entries()){
      const rec=model.recipes.find(r=>r.title===b.title);
      if(b.locked)locked.push(b.title);
      // Controller substitution is opt-in. Keep custom picks and direct voltage targets intact.
      if(enabled.has(i)&&canReplace(b,rec)){
        const current=b.links[0];
        const variants=rec.choices.flatMap(([k])=>{
          if(k===current.key)return choices(b,current,false).map(l=>[l]);
          return choices(b,{...makePlanLink(k),target:current.target},true).map(l=>[l]);
        });
        jobs.push({block:b,i,j:0,variants});continue;
      }
      if(!b.links.length){
        if(!rec || !enabled.has(i)||b.locked||b.parent||b.standalone){
          if(needsAssignment(b))fallback.push(b.title);
          continue;
        }
        const variants=rec.choices.flatMap(keys=>keys.reduce((rows,k)=>rows.flatMap(arr=>
          choices(b,makePlanLink(k),true).map(l=>[...arr,l])),[[]]));
        jobs.push({block:b,i,j:-1,variants});
      }
      b.links.forEach((link,j)=>{
        if(b.locked||!planRoutes(link.key).length){
          fixed.push({block:b,link});
          if(!link.route&&planRoutes(link.key).length)addError(b.title+" 已锁定，需先选组");
        }else jobs.push({block:b,i,j,variants:choices(b,link,false).map(l=>[l])});
      });
    }
    const records=headerRecords(),owners=new Map(),answers=[];
    const pack=(block,link)=>selectedEntries(link).map(entry=>({block,link,entry}));
    for(const {block,link} of fixed){
      records.push(...pack(block,link));
      for(const c of resourcesFor(link))owners.set(c,link.key);
    }
    const skipped=new Set(jobs.map(t=>t.i+"/"+t.j));
    const work=planBlocks.map((b,i)=>({...b,links:b.links.filter((l,j)=>!skipped.has(i+"/"+j))}));
    conflicts(work,addError);
    for(const {block,link} of fixed){
      if(link.key!=="gpio"||selectedEntries(link).length)
        for(const reason of scoreRoute(block,link,link.route,records).obstacles)addError(block.title+" · "+reason);
    }
    for(const row of headerRecords()){
      const issue=levelIssue(row.entry,row.link.target);
      if(issue)addError(row.block.title+" · "+issue);
      if(row.entry.ball.gpio.uses.length)addError(row.block.title+" 与项目登记占用 "+row.entry.ball.position);
    }
    const fixedBad=errors.size>0;
    jobs.sort((x,y)=>x.variants.length-y.variants.length);
    let visits=0,limited=false;
    const cap=4200;
    function search(index,used,taken,picks,value){
      if(index===jobs.length){
        const stamp=picks.map(t=>t.i+":"+t.options.map(l=>l.key+l.route).join("+")).join();
        if(!answers.some(s=>s.stamp===stamp))answers.push({stamp,picks,value});
        answers.sort((a,b)=>b.value-a.value);answers.length=Math.min(answers.length,3);return;
      }
      const job=jobs[index],{block,i,j}=job;
      const viable=[];
      for(const options of job.variants){
        if(++visits>cap){limited=true;break}
        const next=used.slice(),reserved=new Map(taken);
        const bad=new Set();let score=0;
        for(const link of options){
          const report=scoreRoute(block,link,link.route,next);
          for(const msg of report.obstacles)bad.add(msg);
          for(const c of resourcesFor(link)){
            if(reserved.has(c)&&reserved.get(c)!==link.key)bad.add(c+" 被 "+reserved.get(c)+" 占用");
            reserved.set(c,link.key);
          }
          const sameKey=block.links[j]?.key===link.key;
          const same=sameKey&&block.links[j].route===link.route;
          score+=report.project*200+report.ref*(bias==="ref"?10:1)+(same?(bias==="ref"?1:100):0)+(sameKey?300:0)-report.unverified.length;
          next.push(...pack(block,link));
        }
        if(bad.size) addError(block.title+" / "+options.map(l=>l.key+" "+l.route).join(" + ")+" · "+[...bad].slice(0,3).join("，"));
        else viable.push({options,next,reserved,score});
      }
      for(const v of viable.sort((a,b)=>b.score-a.score)){
        search(index+1,v.next,v.reserved,[...picks,{i,j,options:v.options}],value+v.score);
        if(limited)break;
      }
    }
    if(!fixedBad&&jobs.length)search(0,records,owners,[],0);
    return {answers,locked,fallback,errors:[...errors],visits,limited,jobs};
  }
  function canReplace(block,recipe){
    const link=block.links[0];
    return !block.locked && block.links.length===1 && recipe?.choices.length>1 &&
      recipe.choices.every(keys=>keys.length===1) && recipe.choices.some(([key])=>key===link.key) &&
      !link.picked.length && (!link.excluded.length || model.minimal.includes(link.key) &&
        !missing(link).length && selectedEntries(link).every(s=>model.requirements[link.key].signals.includes(role(s.signal))));
  }
  function allocation(root){
    const requests=planBlocks.map((b,i)=>({b,i,r:model.recipes.find(t=>t.title===b.title)}))
      .filter(x=>x.r&&!x.b.locked&&!x.b.parent&&!x.b.standalone&&(!x.b.links.length||canReplace(x.b,x.r)));
    const esc=e;
    root.innerHTML='<div class="cq-allocate"><section class="panel"><header class="cq-head">'+icon("planner",27)+'<h2>智能资源分配</h2></header>'+
      '<div class="cq-pad"><p class="cq-note">已绑定的接口一起参与试排。锁定块、已登记用途和排针占用保持不变。勾选要补齐的功能。</p>'+
      requests.map(({r,i,b})=>'<div class="cq-request"><label class="cq-check"><input type="checkbox" '+(!b.links.length?'checked':'')+' value="'+i+'"><span><b>'+esc((b.links.length?"允许更换控制器 · ":"")+r.title)+'</b><small>'+e(r.note)+'</small></span></label><small>'+badges(r.refs)+'</small></div>').join("")+
      '<label class="cq-pref">候选排序<select id="cq-prefer"><option value="keep">尽量保留现有路线</option><option value="ref">优先匹配参考网名</option></select></label>'+
      '<div class="cq-wrap"><button class="lab-btn main" id="cq-solve">重新试排</button><button class="lab-btn" data-lab="architecture">从架构添加</button><button class="lab-btn" data-lab="mux">手动选组</button></div>'+
      '<p class="cq-note">按原厂表枚举复用组，最多探索 4200 个候选分支，保留最多三组。参考网名仅作排序依据。'+badges(model.refs)+'</p></div></section>'+
      '<section class="panel" id="cq-results"></section></div><section class="panel cq-complete" id="cq-coverage"></section>';
    const output=root.querySelector("#cq-results"),coverage=root.querySelector("#cq-coverage");
    const signature=JSON.stringify(planData());
    function solve(){
      const enabled=new Set([...root.querySelectorAll(".cq-check input:checked")].map(el=>+el.value));
      const search=propose(enabled,root.querySelector("#cq-prefer").value);
      const {answers,locked,errors,visits,limited,fallback,jobs}=search;
      function show(index){
        const answer=answers[index];
        const draft=planBlocks.map(b=>({...b,links:b.links.slice()})),deltas=[];
        for(const {i,j,options} of answer?.picks??[]){
          const old=draft[i].links[j];
          if(j===-1)draft[i].links=options;
          else draft[i].links[j]=options[0];
          if(!old || old.key!==options[0].key || old.route!==options[0].route)deltas.push({title:draft[i].title,old,options});
        }
        const format=l=>l.key+(l.route?" "+l.route:"");
        output.innerHTML='<header class="cq-head">'+icon("find",24)+'<h2>组合预览</h2><small>'+visits+' 个分支 · '+(limited?"已达搜索上限":answers.length+" 组候选")+'</small></header><div class="cq-pad">'+
          '<div class="cq-wrap">'+answers.map((a,i)=>'<button class="lab-btn" data-choice="'+i+'" aria-pressed="'+(i===index)+'">方案 '+String.fromCharCode(65+i)+'</button>').join("")+'</div>'+
          (answer?deltas.map(d=>'<div class="cq-change"><b>'+e(d.title)+'</b><span>'+e(d.old?format(d.old):"未绑定")+' → <strong>'+e(d.options.map(format).join(" + "))+'</strong></span></div>').join("")||'<p>此方案保留当前分配。</p>':
            '<p class="lab-warn">'+(jobs.length?"未找到满足当前约束的组合。可取消部分待选功能或检查已锁定的路线。":"没有待试排的路线。可从架构视图加入更多外设。")+'</p>')+
          (locked.length?'<p class="cq-note">已锁定 · '+e(locked.join("、"))+'</p>':"")+
          (fallback.length?'<p class="cq-note">仍需手动规划 · '+e(fallback.join("、"))+'</p>':"")+
          (errors.length?'<details class="cq-errors" '+(!answer?"open":"")+'><summary>查看被排除的组合及原因</summary>'+errors.map(s=>'<p>'+e(s)+'</p>').join("")+'</details>':"")+
          '<div class="cq-wrap"><button class="lab-btn main" id="cq-apply" '+(!deltas.length?"disabled":"")+'>应用 '+deltas.length+' 处变更</button><button class="lab-btn" data-lab-block="">打开框图</button></div>'+
          '<p class="cq-note">仅验证已录入的占用与电平约束。下表列出缺线和待核项目。应用后可撤销。</p></div>';
        const rows=links(draft);
        coverage.innerHTML='<header class="cq-head">'+icon("list",23)+'<h2>'+(answer?"候选方案":"当前框图")+' · 信号完整性</h2><small>'+rows.length+' 组接口</small></header>'+
          '<div class="lab-scroll"><table><thead><tr><th>功能块 / 接口</th><th>模板与缺线</th><th>域电平与资源</th><th>引脚明细</th></tr></thead><tbody>'+
          rows.map(({block,link})=>{
            const r=model.requirements[link.key],entries=selectedEntries(link),need=missing(link);
            const domains=[...new Set(entries.map(a=>ioInfo(a).domain).filter(Boolean))];
            const power=domains.map(d=>d+" "+(ioLevels[d]?ioLevels[d]+" V":"待核"));
            const skip=plannedEntries(link).filter(a=>!entries.includes(a));
            return '<tr><td>'+e(block.title)+'<br><b>'+e(format(link))+'</b></td><td>'+
              (r?e(r.mode)+' · '+badges(r.refs)+'<br><strong class="'+(need.length?"cq-bad":"cq-good")+'">'+(need.length?'缺 '+e(need.join("、")):'模板信号齐全')+'</strong>':'待人工核对')+'</td><td>'+
              e([...power,...resourcesFor(link)].join(" · ")||"核对专用引脚")+
              (domains.length&&!link.target?'<br>接口目标电平待核':"")+'</td><td><details><summary>'+entries.length+' 脚'+(skip.length?" · 未选 "+skip.length:"")+'</summary>'+
              entries.map(x=>'<button class="pin-button" data-cq-ball="'+e(x.ball.position)+'">'+e(x.ball.position+' '+x.signal)+'</button>').join(" ")+
              (skip.length?'<p>未选 · '+e(skip.map(x=>x.signal).join("、"))+'</p>':"")+'</details></td></tr>';
          }).join("")+'</tbody></table></div>';
        output.querySelector("#cq-apply").onclick=()=>{
          if(!answer||!deltas.length||signature!==JSON.stringify(planData())){renderLab();return}
          const prior=planBlocks;
          planBlocks=draft;
          const check=analyzePlan();
          if(check.issues.length){planBlocks=prior;output.insertAdjacentHTML("beforeend",'<p class="lab-alert">'+e(check.issues[0])+'</p>');return}
          planStatus="已应用方案 "+String.fromCharCode(65+index)+" · "+deltas.length+" 处变更，可撤销。";persistPlan();renderLab();
        };
        for(const b of output.querySelectorAll("[data-choice]"))b.onclick=()=>show(+b.dataset.choice);
      }
      show(0);
    }
    coverage.onclick=ev=>{const b=ev.target.closest("[data-cq-ball]");if(b)locateBall(b.dataset.cqBall)};
    root.querySelector("#cq-solve").onclick=solve;
    root.onchange=solve;
    solve();
  }
  return {architecture,allocation,review,conflicts,resourcesFor};
})();
