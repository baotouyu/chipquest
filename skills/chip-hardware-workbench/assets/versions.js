// Snapshot only project state. Source manuals, raw netlists and the version collection stay outside.
function questLabSnapshot(){
  const s={};
  if(profile.powerLab){s.power=powerSnapshot();delete s.power.estimate;}
  if(profile.assistLab)s.assist=assistSnapshot();
  if(profile.pcbLab)s.pcb=pcbSnapshot();
  return s;
}
function questLabRestore(data){
  if(profile.powerLab&&data.power?.version===1)powerRestore(data.power);
  if(profile.assistLab&&data.assist?.version===1)assistRestore(data.assist);
  if(profile.pcbLab&&data.pcb?.version===1)pcbRestore(data.pcb);
}
const questVersions=(()=>{
  const storeKey=planStorageKey+"-versions-v1",e=escapeHtml;
  const clone=x=>JSON.parse(JSON.stringify(x));
  const collate=arr=>[...new Set(arr)].sort(collator.compare);
  const now=()=>clone({...planData(),bundle:1,project:profile.slug,board:profile.board,issues:analyzePlan().issues,...questLabSnapshot()});
  let list=[],error="",message="",left="",right="live";
  try{
    const parsed=JSON.parse(localStorage.getItem(storeKey)??"[]");
    if(!Array.isArray(parsed)||parsed.some(x=>typeof x?.id!=="string"||!x.name||x.data?.project!==profile.slug||!Array.isArray(x.data.blocks)))throw Error();
    list=parsed;
  }catch{error="版本库读取失败，已保留原内容。请先从设计检查导出当前设计。"}
  function save(next,success){
    if(error)return false;
    try{localStorage.setItem(storeKey,JSON.stringify(next));list=next;message=success;return true}
    catch{message="本地存储空间不足或被禁用。请先导出 JSON，现有版本未删除。";return false}
  }
  function capture(name,data){
    const id="v"+Date.now().toString(36)+Math.random().toString(36).slice(2,7);
    return {id,name:name.trim().slice(0,52)||"方案 "+(list.length+1),date:new Date().toISOString(),data};
  }
  function checkBundle(data){
    if(data.chip!==profile.chip||data.project!==profile.slug||data.bundle!==1)throw Error("请导入同一项目的完整设计 JSON。");
    const parsed=readPlan(JSON.stringify(data));
    return parsed;
  }
  function showDate(v){return new Date(v.date).toLocaleString("zh-CN",{hour12:false})}
  function summary(data){
    const selected=data.blocks.flatMap(b=>b.links);
    const balls=new Set(selected.flatMap(l=>selectedEntries(l).map(x=>x.ball.position)));
    for(const id of Object.values(data.headerAssignments??{})){
      const signal=muxKeys.get(id);if(signal)balls.add(signal.entry.ball.position);
    }
    return data.blocks.length+" 块 · "+balls.size+" 球位 · "+Object.keys(data.headerAssignments??{}).length+" 排针信号"+
      (!questDesk.ready?" · 尚未检查引脚":Array.isArray(data.issues)?" · "+data.issues.length+" 项冲突":" · 无冲突记录");
  }
  function fields(data){
    const groups=new Map(),names=new Map(),byId=new Map();
    const labels=new Map([["notes","记录"],["checks","核对"],["measures","测量"],["fields","预算"],["done","已确认"],["note","备注"],["peak","峰值 (mA)"],["eta","效率 (%)"],["voltage","电压 (V)"],["capacity","容量 (mA)"],["trace","板线 (mil)"],["via","过孔 (mil)"],["lengths","长度"]]);
    const powerNames=new Map();
    for(const rail of profile.powerLab?.rails??[]){
      powerNames.set(rail.id,rail.name);powerNames.set("rail-"+rail.id,rail.name);
    }
    for(const group of ["up","down","boot"])for(const row of profile.powerLab?.[group]??[])
      powerNames.set(group+"-"+row.id,({up:"上电",down:"关机",boot:"启动"})[group]+" · "+row.title);
    const schematic=new Map();
    for(const topic of profile.assistLab?.sections??[])for(const c of topic.checks)schematic.set(c.id,topic.topic+" · "+c.title);
    for(const m of profile.assistLab?.measures??[])schematic.set(m.id,m.title+" ("+m.unit+")");
    const reviewNames=new Map(reviewItems.map(t=>[t.id,t.title]));
    function put(section,key,value){
      if(!groups.has(section))groups.set(section,new Map());
      groups.get(section).set(key,String(value));
    }
    for(const b of data.blocks){
      const n=(names.get(b.title)??0)+1;
      names.set(b.title,n);byId.set(b.id,b.title+(n>1?" #"+n:""));
    }
    for(const b of data.blocks){
      const title=byId.get(b.id),roles=b.links.map(l=>l.key+(l.route?" "+l.route:"")+(l.target?" / "+l.target+" V":""));
      put("功能与路线",title,[roles.sort().join(" + ")||"未绑定",b.locked?"锁定":"",b.standalone?"独立":"",byId.get(b.parent)].filter(Boolean).join(" · "));
      put("框图位置",title,b.x+", "+b.y);
      for(const l of b.links)for(const x of selectedEntries(l)){
        const pos=x.ball.position;const prior=groups.get("引脚分配")?.get(pos);
        put("引脚分配",pos,[prior,title+" / "+x.signal+(x.cfg==null?"":" · CFG "+x.cfg)].filter(Boolean).join("；"));
      }
      if(profile.resourceLab)for(const l of b.links){
        for(const c of questResources.resourcesFor(l)){
          const prior=groups.get("共享资源")?.get(c);
          put("共享资源",c,[prior,title+" / "+l.key].filter(Boolean).join("；"));
        }
      }
    }
    put("框图位置","主控",data.chipPosition?data.chipPosition.x+", "+data.chipPosition.y:"居中");
    for(const [n,v] of Object.entries(data.headerAssignments??{}))put("排针","#"+n,v);
    for(const [n,v] of Object.entries(data.ioLevels??{}))put("IO 域",n,v+" V");
    function flatten(label,obj,lookup,prefix=""){
      for(const [k,v] of Object.entries(obj??{})){
        if(k==="version"||k==="estimate")continue;
        const name=lookup?.get(k)??labels.get(k)??k;
        const key=prefix?prefix+" / "+name:name;
        if(v&&typeof v==="object")flatten(label,v,lookup,key);
        else if(v!=null&&v!==""&&v!==false)put(label,key,v===true?"已核对":v);
      }
    }
    flatten("设计检查",data.reviewMarks,reviewNames);flatten("电源与启动",data.power,powerNames);
    flatten("原理图与测量",data.assist,schematic);flatten("PCB 长度",data.pcb);
    return groups;
  }
  function compare(a,b){
    const before=fields(a),after=fields(b);
    const output=[];
    if(Array.isArray(a.issues)&&Array.isArray(b.issues)){
      const l=new Set(a.issues),r=new Set(b.issues);
      for(const issue of new Set([...l,...r]))if(l.has(issue)!==r.has(issue))
        output.push(["规划冲突",issue,l.has(issue)?"有冲突":"—",r.has(issue)?"新增":"已消除"]);
    }
    for(const name of collate([...before.keys(),...after.keys()])){
      const l=before.get(name)??new Map(),r=after.get(name)??new Map();
      for(const key of collate([...l.keys(),...r.keys()]))if(l.get(key)!==r.get(key))
        output.push([name,key,l.get(key)??"—",r.get(key)??"—"]);
    }
    return output;
  }
  function render(root){
    const find=id=>list.find(x=>x.id===id);
    if(!find(left))left=list[0]?.id??"live";
    if(!find(right))right="live";
    function options(id){
      return [{id:"live",name:"当前工作区"},...list].map(x=>'<option value="'+e(x.id)+'" '+(x.id===id?"selected":"")+'>'+e(x.name)+'</option>').join("");
    }
    root.innerHTML='<div class="cq-v-grid"><section class="panel"><header class="cq-head">'+icon("folder",25)+'<h2>项目版本 · '+list.length+'</h2></header>'+
      '<div class="cq-pad"><p class="cq-note">版本保存在当前浏览器。包含框图、引脚、排针、电源、检查和 PCB 记录。换电脑前请导出完整设计。原始网表不随版本保存。</p>'+
      '<form id="cq-save-version"><label>版本名<input maxlength="52" name="name" autocomplete="off" placeholder="例如 V1 最小系统"></label>'+
      '<div class="cq-wrap"><button class="lab-btn main" '+(error?"disabled":"")+'>保存当前版本</button><button class="lab-btn" id="cq-read-version" type="button">导入为新版本</button></div></form>'+
      '<input type="file" hidden id="cq-v-file" accept=".json,application/json"><p role="status" class="'+(error?"lab-alert":"cq-note")+'">'+e(error||message)+'</p>'+
      list.map(v=>'<div class="cq-v-item"><b>'+e(v.name)+'</b><small>'+e(showDate(v))+'</small><div class="cq-wrap">'+
      [["diff","对比"],["open","恢复"],["out","导出"],["del","删除"]].map(([k,t])=>'<button class="lab-btn" data-v-id="'+e(v.id)+'" data-'+k+'>'+t+'</button>').join("")+'</div></div>').join("")+
      '</div></section><section class="panel"><header class="cq-head">'+icon("list",26)+'<h2>版本对比</h2><button class="lab-btn" id="cq-diff-csv">导出差异 CSV</button></header>'+
      '<div class="cq-pad"><div class="cq-v-diff"><label>基准 A<select id="cq-left">'+options(left)+'</select></label><label>目标 B<select id="cq-right">'+options(right)+'</select></label></div>'+
      '<div id="cq-changes"></div></div></section></div>';
    const report=root.querySelector("#cq-changes");
    root.querySelector("#cq-save-version").onsubmit=event=>{
      event.preventDefault();const v=capture(event.target.elements.name.value,now());
      if(save([v,...list],"已保存 "+v.name)){left=v.id;right="live"}render(root);
    };
    const input=root.querySelector("#cq-v-file");
    root.querySelector("#cq-read-version").onclick=()=>input.click();
    input.onchange=async()=>{
      const file=input.files[0];if(!file)return;
      try{
        if(file.size>2*1024*1024)throw Error("文件大于 2 MB。");
        const raw=JSON.parse(await file.text());
        checkBundle(raw);
        const fields=["version","chip","diagramLayout","chipPosition","blocks","headerAssignments","ioLevels","reviewMarks","power","assist","pcb","project","bundle","board","issues"];
        const data=Object.fromEntries(fields.filter(k=>Object.hasOwn(raw,k)).map(k=>[k,raw[k]]));
        const v=capture(raw.versionName||file.name.replace(/\.json$/i,""),data);
        if(save([v,...list],"已导入为独立版本，未改动工作区。")){left=v.id;right="live"}
      }catch(err){message="导入失败 · "+err.message}
      if(root.isConnected)render(root);
    };
    root.onclick=ev=>{
      const btn=ev.target.closest("[data-v-id]");if(!btn)return;
      const v=find(btn.dataset.vId);if(!v)return;
      if(btn.hasAttribute("data-out")){
        downloadPlan(profile.slug+"-"+v.id+".json",new Blob([JSON.stringify({...v.data,versionName:v.name,exportedAt:v.date},null,2)],{type:"application/json"}));return;
      }
      if(btn.hasAttribute("data-del")){
        if(!confirm("删除本机保存的「"+v.name+"」？工作区仍会保留。"))return;
        save(list.filter(x=>x!==v),"已删除 "+v.name);
      }else if(btn.hasAttribute("data-open")){
        if(!confirm("将工作区切换到「"+v.name+"」？会先保存当前工作区，未包含的旧版专题保持原值。"))return;
        try{
          const next=checkBundle(v.data),backup=capture("恢复前 · "+showDate({date:Date.now()}),now());
          if(!save([backup,...list],"已恢复 "+v.name)){render(root);return}
          next.priorLabs=questLabSnapshot();questLabRestore(v.data);
          resetPlan(next.blocks,message,next.position,next);left=backup.id;right="live";renderLab();return;
        }catch(err){message="恢复失败 · "+err.message}
      }else{left=v.id;right="live";message=""}
      render(root);
    };
    function draw(){
      left=root.querySelector("#cq-left").value;right=root.querySelector("#cq-right").value;
      const a=find(left)?.data??now(),b=find(right)?.data??now(),csv=root.querySelector("#cq-diff-csv");
      try{
        const changes=compare(a,b);
        report.innerHTML='<div class="cq-v-diff"><p class="cq-note">'+e(summary(a))+'</p><p class="cq-note">'+e(summary(b))+'</p></div>'+
          '<h3>'+changes.length+' 项差异</h3><p class="cq-note">'+(!list.length?'先保存一个版本，再修改当前方案即可逐项比较。':'按功能块名称和同名顺序匹配，重命名会显示为移除与新增。空白项以 — 表示。')+'</p>'+
          collate(changes.map(r=>r[0])).map(group=>{
            const rows=changes.filter(r=>r[0]===group);
            return '<details open><summary>'+e(group)+' · '+rows.length+'</summary><table><thead><tr><th>项目</th><th>基准 A</th><th>目标 B</th></tr></thead><tbody>'+
              rows.map(r=>'<tr>'+r.slice(1).map(c=>'<td>'+e(c)+'</td>').join("")+'</tr>').join("")+'</tbody></table></details>';
          }).join("");
        csv.disabled=!changes.length;csv.onclick=()=>{
          const q=v=>'"'+String(v).replace(/^([=+@\-\t\r])/,"'$1").replaceAll('"','""')+'"';
          const rows=[["类别","项目","基准 A","目标 B"],...changes].map(r=>r.map(q).join(",")).join("\r\n");
          downloadPlan(profile.slug+"-diff.csv",new Blob(["\ufeff"+rows],{type:"text/csv;charset=utf-8"}));
        };
      }catch{csv.disabled=true;report.textContent="当前芯片数据无法识别某个旧版本的信号，请导出原记录核对。"}
    }
    root.querySelector("#cq-left").onchange=draw;root.querySelector("#cq-right").onchange=draw;draw();
  }
  function history(){if(error)throw Error(error);return clone(list)}
  return {render,compare,history};
})();
