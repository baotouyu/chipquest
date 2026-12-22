// Only the current tab's memory holds imported connectivity. No design state is mutated.
const netlistReader=(()=>{
  const key=v=>String(v??"").trim().toUpperCase();
  const limit=8*1024*1024;
  const group=(list,toKey)=>{
    const m=new Map();
    for(const x of list){
      const k=toKey(x);
      if(!m.has(k))m.set(k,[]);
      m.get(k).push(x);
    }
    return m;
  };
  function parse(text){
    if(!text.trim())throw Error("请先选择文件、粘贴网表或载入示例。");
    if(text.includes("\x00"))throw Error("请选择导出的文本文件，无法读取二进制工程。");
    if(text.length>limit)throw Error("网表过大，请导出主控与周边相关网络后重试。");
    const lines=text.replace(/^\uFEFF/,"").split(/\r\n?|\n/);
    const nodes=[],warnings=[];
    const warn=(line,msg)=>{
      if(warnings.length>=1000)throw Error("无法识别的记录过多，请检查分隔符与文本编码。");
      warnings.push({line,msg});
    };
    const append=(line,ref,pin,net,value="")=>{
      ref=key(ref);pin=key(pin);net=net?.trim();
      if(!ref||!pin||!net||[ref,pin,net,value].some(s=>s.length>512))return warn(line,"节点缺少位号、脚号或网名，或字段过长。");
      if(nodes.length>=150000)throw Error("节点超出 15 万个，请仅导出相关网络。");
      nodes.push({line,ref,pin,net,value:value.trim()});
    };
    // Only parse the flat net identifier and physical node. Ignore properties and canonical paths.
    const pst=lines.some(s=>/^\s*(NET_NAME\b|FILE_TYPE\s*=\s*EXPANDEDNETLIST)/i.test(s));
    if(pst){
      let net="",start=0,used=false,ended=false;
      const token=/^\s*(?:'((?:[^']|'')*)'|"([^"]*)"|([^\s,;:'"]+))/;
      const take=s=>{
        const m=s.match(token);
        return m?[(m[1]??m[2]??m[3]).replaceAll("''","'"),s.slice(m[0].length)]:["",""];
      };
      for(let i=0;i<lines.length;i++){
        const head=lines[i].match(/^\s*(NET_NAME|NODE_NAME|END\.)(?=\s|$|['"])(.*)$/i);
        if(!head)continue;
        const line=i+1,word=key(head[1]);
        if(word==="END."){ended=true;break;}
        let rest=head[2];
        function next(){
          while(!rest.trim()&&i+1<lines.length&&!/^\s*(?:NET_NAME|NODE_NAME|END)\b/i.test(lines[i+1]))rest=lines[++i];
          const [word,tail]=take(rest);rest=tail;return word;
        }
        if(word==="NET_NAME"){
          if(start&&!used)warn(start,"该网没有可用的 NODE_NAME 记录。");
          start=line;used=false;net=next().trim();
          if(!net||net.startsWith("@")||/['"]\s*&\s*$/.test(lines[i])){
            warn(line,"网名缺失或包含不支持的续行。");net="";
          }
        }else{
          const ref=next(),pin=next();
          if(!net||!ref||!pin||ref.startsWith("@")||pin.startsWith("@"))warn(line,"NODE_NAME 缺少有效网名、位号或物理脚号。");
          else{append(line,ref,pin,net);used=true;}
        }
      }
      if(start&&!used)warn(start,"该网没有可用的 NODE_NAME 记录。");
      if(!ended)warn(lines.length,"未找到 END.，输入可能是节选。");
    }else{
      const first=lines.findIndex(t=>t.trim()&&!/^\s*(#|\/\/)/.test(t));
      if(first<0)throw Error("没有可解析的记录。");
      const sep=lines[first].includes("\t")?"\t":lines[first].includes(",")?",":";";
      let cols=null;
      for(let i=first;i<lines.length;i++){
        if(!lines[i].trim()||/^\s*(#|\/\/)/.test(lines[i]))continue;
        const line=i+1,fields=[];
        let quoted=false,part="";
        for(;;){
          const s=lines[i];
          for(let k=0;k<s.length;k++){
            const ch=s[k];
            if(ch==='"'){
              if(quoted&&s[k+1]==='"'){part+='"';k++;}
              else quoted=!quoted;
            }else if(ch===sep&&!quoted){fields.push(part.trim());part="";}
            else part+=ch;
          }
          if(!quoted||i===lines.length-1)break;
          part+="\n";i++;
        }
        if(quoted){warn(line,"未闭合的 CSV 引号。");continue;}
        fields.push(part.trim());
        if(!cols){
          const heads=fields.map(v=>key(v).replace(/[_\s.-]/g,""));
          cols=[["REF","REFDES","REFERENCE","DESIGNATOR","位号","元件位号"],["PIN","PINNO","PINNUMBER","BALL","脚号","球位","引脚","引脚号"],
            ["NET","NETNAME","网名","网络","网络名"],["VALUE","VAL","阻值","数值","值"]].map(opts=>heads.findIndex(s=>opts.includes(s)));
          if(cols.slice(0,3).every(x=>x>=0))continue;
          if(cols.slice(0,3).filter(x=>x>=0).length>1)throw Error("表头不完整，请使用 Ref,Pin,Net,Value。");
          if(fields.length<3||fields.length>4||!/\d/.test(fields[0]))throw Error("请提供 OrCAD pstxnet.dat 或包含 Ref,Pin,Net 列的 CSV / TSV。");
          cols=[0,1,2,3];
        }
        append(line,...cols.map(k=>fields[k]??""));
      }
    }
    if(!nodes.length)throw Error("没有可用节点。"+(warnings.length?"第 "+warnings[0].line+" 行 "+warnings[0].msg:"请检查文件与列名。"));
    return {nodes,warnings,format:pst?"PSTXNET":"CSV / TSV",nets:group(nodes,x=>x.net),refs:group(nodes,x=>x.ref)};
  }
  function resistance(s){
    const raw=s.trim().replace(/(?:Ω|OHMS?)$/i,"").replace(/\s+/g,"");
    if(/^\d+(?:\.\d+)?$/.test(raw))return Number(raw);
    const m=raw.match(/^(\d+(?:\.\d+)?)([RrKkM])(\d*)$/);
    if(!m||m[3]&&m[1].includes("."))return;
    return Number(m[1]+(m[3]?"."+m[3]:""))*({K:1000,M:1e6,R:1}[key(m[2])]);
  }
  function check(parsed,ref,aliases,cfg){
    const rows=parsed.refs.get(key(ref));
    if(!rows)throw Error("找不到位号 "+ref+"，请核对主控位号。可选位号有 "+[...parsed.refs.keys()].slice(0,10).join("、")+"。");
    const fixed=new Map(cfg.voltages.flatMap(r=>r.names.map(n=>[key(n),r.v])));
    for(const item of aliases.split(/[\n;,，；]/).filter(s=>s.trim())){
      const m=item.match(/^([^=]+)=\s*(\d+(?:\.\d+)?)\s*V?\s*$/i);
      if(!m||!key(m[1])||!Number.isFinite(Number(m[2])))throw Error("请按「网名=电压」填写，每行一组。");
      const name=key(m[1]),v=Number(m[2]);
      if(fixed.has(name)&&fixed.get(name)!==v)throw Error(name+" 的标称电压定义有冲突。");
      fixed.set(name,v);
    }
    const voltage=net=>fixed.get(key(net));
    const byPin=group(rows,x=>x.pin);
    const report=[];
    const add=(state,group,pin,title,detail,nodes=[],refs=[])=>{
      report.push({state,group,pin,title,detail,lines:[...new Set(nodes.map(r=>r.line))],
        nets:[...new Set(nodes.map(r=>r.net).filter(Boolean))].join(" / "),refs});
    };
    for(const w of parsed.warnings)add("warn","导入","","解析提示",w.msg,[w]);
    const duplicates=new Set(),present=new Set();
    for(const [pin,list] of byPin){
      const b=ballByPosition.get(pin);
      if(!b||b.rawName==="NP")add("risk","导入",pin,"球位不存在","请核对主控位号、封装和物理脚号。",list,cfg.refs);
      else present.add(pin);
      if(new Set(list.map(x=>x.net)).size>1){
        duplicates.add(pin);add("risk","导入",pin,"同一脚出现多个网名","请先检查网表拼接、网别名与同名器件。",list);
      }
    }
    if(!present.size)throw Error("该位号没有匹配的封装球位。请改选主控位号，并确认导出的是物理脚号。");
    // This is a nominal voltage screen, never an absolute-maximum rating test.
    const overLevel=new Set();
    for(const pin of present){
      const domain=profile.ioLab?.balls[pin]?.domain;
      if(!domain||duplicates.has(pin))continue;
      const levels=ioLevels[domain]?[ioLevels[domain]]:profile.ioLab.domains[domain].allowed;
      const list=byPin.get(pin),v=voltage(list[0].net);
      if(v===undefined||!levels.length||v<=Math.max(...levels.map(Number)))continue;
      overLevel.add(pin);
      add("risk","电源",pin,domain+" 信号脚直连高电压网",
        "网名对应 "+v+" V，高于所列 IO 电平 "+levels.join(" / ")+" V。核对耐压与转换电路。",list,cfg.refs);
    }
    const expected=new Map();
    const expect=(pin,signal,source)=>{
      if(!expected.has(pin))expected.set(pin,new Map());
      const row=expected.get(pin);
      if(!row.has(signal))row.set(signal,new Set());
      row.get(signal).add(source);
    };
    const plan=analyzePlan();
    for(const r of [...plan.assignments,...headerRecords()])expect(r.entry.ball.position,r.entry.signal,r.block.title);
    for(const p of pins)for(const [,signal] of p.uses)expect(p.ball,signal,"项目登记");
    let covered=0;
    for(const [pin,signals] of expected){
      const list=byPin.get(pin)??[],title=[...signals.keys()].join(" / ");
      const origin=[...new Set([...signals.values()].flatMap(z=>[...z]))].join("、");
      if(!list.length){add("missing","引脚",pin,title,origin+" · 网表未列出此球位。");continue;}
      covered++;
      if(duplicates.has(pin)||signals.size>1){add("warn","引脚",pin,title,origin+" · 同一球位存在多种用途或网名。",list);continue;}
      const n=key(list[0].net),match=n===key(title);
      const shared=parsed.nets.get(list[0].net).filter(t=>t.ref===key(ref)&&t.pin!==pin&&expected.has(t.pin));
      if(shared.length){
        add("warn","引脚",pin,title,origin+" · 与 "+[...new Set(shared.map(t=>t.pin))].slice(0,8).join("、")+" 共网，核对并联或短接。",list);
      }else{
        add(match?"match":"warn","引脚",pin,title,origin+(match?" · 信号名一致，仍需核对对端。":" · 名称不同，核对网络别名与所选复用组。"),list);
      }
    }
    const modeled=new Set([...expected.keys(),...overLevel]);
    for(const [id,d] of Object.entries(profile.ioLab?.domains??{})){
      const levels=ioLevels[id]?[ioLevels[id]]:d.allowed;
      const planned=!!ioLevels[id]||levels.length===1;
      const label=id+" · "+(levels.length?levels.join(" / ")+" V":"待定");
      for(const pin of [d.ball,...(cfg.additionalSupplies?.[id]??[])].filter(Boolean)){
        modeled.add(pin);
        const list=byPin.get(pin)??[],v=voltage(list[0]?.net);
        const msg=v===undefined?"请在左侧填写该网的标称电压。":"网名映射为 "+v+" V。";
        if(!list.length)add("missing","电源",pin,label,"未列出供电脚，核对是否允许该域停供。",[],cfg.refs);
        else if(duplicates.has(pin)||!levels.length||v===undefined)add("warn","电源",pin,label,"供电未确认。"+msg,list,cfg.refs);
        else if(!levels.some(x=>Number(x)===v))add("risk","电源",pin,label,msg+"与固定或规划电压不符。",list,cfg.refs);
        else add(planned?"match":"warn","电源",pin,label,msg+(planned?"与目标标称值一致。":"请确认本板域电压及配置。"),list,cfg.refs);
      }
    }
    // Inspect only explicit two-pin R components. No inference through bridges or semiconductors.
    function pulls(net){
      const found=[];
      for(const r of parsed.nets.get(net)??[]){
        if(!/^R\d/i.test(r.ref))continue;
        const pair=parsed.refs.get(r.ref);
        if(pair.length!==2||pair[0].pin===pair[1].pin||pair[0].net===pair[1].net)continue;
        const other=pair.find(z=>z.pin!==r.pin);
        const values=pair.map(z=>z.value).filter(Boolean).map(resistance);
        found.push({ref:r.ref,net:other.net,v:voltage(other.net),pair,
          ohms:values.length&&new Set(values).size===1?values[0]:undefined});
      }
      return found;
    }
    for(const r of cfg.rules){
      modeled.add(r.pin);
      const list=byPin.get(r.pin)??[],net=list[0]?.net,v=voltage(net);
      const result=(state,msg,extra=[])=>add(state,r.group,r.pin,r.name,msg+" "+r.note,[...list,...extra],r.refs);
      if(!list.length){result("missing","网表未列出此球位。");continue;}
      if(duplicates.has(r.pin)){result("warn","网名不唯一。");continue;}
      if(r.kind==="strap"){
        const sup=byPin.get(r.supply)??[],s=voltage(sup[0]?.net);
        const target=r.levels[String(s)];
        if(duplicates.has(r.supply)||target===undefined){result("warn","需确认 "+r.supply+" 的实际供电网和电压。",sup);continue;}
        const candidates=pulls(net),pull=candidates.length===1?candidates[0]:null;
        const observed=v??pull?.v;
        const who=v===undefined&&pull?"经 "+pull.ref+" 到 "+pull.net:"直接网名";
        const evidence=observed===undefined?"电平待核。":who+" 对应 "+observed+" V。";
        const state=observed===undefined?"warn":observed!==target?"risk":"warn";
        result(state,r.supply+" 对应 "+s+" V，要求"+(target===0?"低":"高")+"电平。"+evidence,[...sup,...(pull?.pair??[])]);
      }else if(r.kind==="pull"){
        const candidates=pulls(net),toTarget=candidates.filter(x=>key(x.net)===key(r.target));
        const known=toTarget.length===1&&candidates.length===1?toTarget[0]:null;
        const msg=candidates.length?candidates.slice(0,4).map(x=>x.ref+" → "+x.net+
          (x.ohms===undefined?"（阻值未知）":"（"+x.ohms+" Ω）")).join("、")+"。":"未识别到两端齐全的上拉电阻。";
        const state=v!==undefined||known&&known.ohms!==undefined&&known.ohms!==r.ohms?"risk":
          known?.ohms===r.ohms?"match":"warn";
        result(state,msg,candidates.slice(0,4).flatMap(x=>x.pair));
      }else if(r.kind==="range"){
        result(v!==undefined&&(v<r.min||v>r.max)?"risk":"warn",v===undefined?"需实测管脚电压。":"直接网名映射为 "+v+" V。");
      }else result("warn","需要人工检查。");
    }
    const extra=[...present].filter(p=>!modeled.has(p));
    for(const pin of extra){
      const b=ballByPosition.get(pin);
      if(duplicates.has(pin))continue;
      const list=byPin.get(pin),v=voltage(list[0].net);
      const suspect=(b.type==="G"&&v>0)||(["PI","API"].includes(b.type)&&v===0);
      add(suspect?"risk":"other","其余",pin,b.label,suspect?"电源或地脚的网名与电气类型不符，先核对供电策略。":"本脚无对应检查规则或尚未规划。",list);
    }
    const order=["risk","warn","missing","match","other"];
    report.sort((a,b)=>order.indexOf(a.state)-order.indexOf(b.state));
    return {report,present:present.size,covered,total:expected.size,pending:plan.pending,conflicts:plan.issues.length};
  }
  function demo(cfg,pst){
    if(!pst)return "Ref,Pin,Net,Value\n"+cfg.sample.map(row=>[...row,...(row.length===3?[""]:[])].map(v=>'"'+v.replaceAll('"','""')+'"').join(",")).join("\n");
    const out=["FILE_TYPE = EXPANDEDNETLIST;"];
    for(const [net,items] of group(cfg.sample,z=>z[2])){
      out.push("NET_NAME","'"+net.replaceAll("'","''")+"'","'@EXAMPLE:"+net+"';");
      for(const [ref,pin] of items)out.push("NODE_NAME "+ref+" "+pin,"'@EXAMPLE:"+ref+"':","'"+pin+"':;");
    }
    return out.join("\n")+"\nEND.";
  }
  return {parse,check,demo,limit};
})();

let hasLocalNetlist;
const renderNetlistLab=(()=>{
  const state={text:"",ref:"",label:"",aliases:"",demo:false,checked:false,filter:"all",term:"",page:0};
  hasLocalNetlist=()=>!!((state.text.trim()&&(!state.demo||state.label.includes("已编辑")))||state.aliases.trim());
  const names={all:"全部",risk:"疑点",warn:"待核",missing:"缺记录",match:"对应",other:"未建模"};
  const pageSize=30;
  const csv=v=>'"'+String(v??"").replace(/^[\s]*[=+\-@]/,"'$&").replaceAll('"','""')+'"';
  return function renderNetlistLab(root,query=""){
    const cfg=profile.netlistLab,esc=escapeHtml;
    const $=s=>root.querySelector(s);
    let result,sourceLines=[],request=0;
    if(query){state.term=query;state.filter="all";state.page=0;}
    root.innerHTML='<section class="nla"><header class="panel nla-head"><h2>'+icon("list",27)+'网表检查</h2><span>OrCAD · PSTXNET / CSV</span>'+
      '<button type="button" class="lab-btn" data-lab="mux">引脚规划 ›</button></header>'+
      '<div class="nla-grid"><aside class="panel nla-input"><h3>01　导入连接关系</h3>'+
      '<div class="nla-bar"><button class="lab-btn main" id="nl-open">选择文件</button>'+
      '<button class="lab-btn" id="nl-demo">DAT 示例</button><button class="lab-btn" id="nl-csv-demo">CSV 示例</button>'+
      '<input type="file" accept=".dat,.csv,.tsv,.txt" id="nl-file" hidden></div>'+
      '<p id="nl-file-name" class="nla-note"></p>'+
      '<textarea id="nl-text" spellcheck="false" aria-label="网表原文" placeholder="拖入文件或粘贴文本&#10;Ref,Pin,Net,Value"></textarea>'+
      '<details class="nla-help"><summary>如何导出和填写网表</summary>'+
      '<p>在 Capture 中导出 PCB Editor 网表，选择生成的 <code>pstxnet.dat</code>。读取 NET_NAME 与 NODE_NAME 的物理位号、脚号。二进制 DSN、BRD 不能直接读取。</p>'+
      '<p>CSV / TSV 每行一脚。表头为 <code>Ref,Pin,Net,Value</code>，最后一列可省略。位号和脚号须与封装一致。识别 UTF-8、带 BOM 的 UTF-16 和 GB18030，上限 8 MiB、15 万个节点。</p>'+
      '<p>原文只在当前网页内存中使用，刷新即清除。点击报告中的行号回到原文。导入前请自行保存编辑内容。</p></details>'+
      '<div class="nla-fields"><label>主控位号<input type="text" id="nl-ref" list="nl-refs" spellcheck="false" autocomplete="off"></label>'+
      '<datalist id="nl-refs"></datalist><button id="nl-run" class="lab-btn main">开始检查</button>'+
      '<button id="nl-clear" class="lab-btn">清空</button></div>'+
      '<details class="nla-help" id="nl-mapping"><summary>补充电源网名和标称电压</summary>'+
      '<p>按原理图确认后每行填写一组，例如 <code>MY_IO=1.8</code>。未识别的网名保留待核。</p>'+
      '<textarea id="nl-alias" aria-label="标称电压映射" spellcheck="false" placeholder="MY_IO=1.8"></textarea>'+
      cfg.voltages.map(r=>'<p><b>'+esc(r.v)+' V</b>　'+esc(r.names.join(" · "))+'</p>').join("")+'</details>'+
      '<p id="nl-message" role="status" class="nla-note"></p></aside>'+
      '<section class="panel nla-output"><div class="nla-bar"><h3>02　核对结果</h3><button id="nl-export" class="lab-btn" disabled>导出全部 CSV</button></div>'+
      '<div id="nl-summary" aria-live="polite"></div><div id="nl-results" hidden>'+
      '<div class="nla-bar" id="nl-filter"></div><input id="nl-search" type="search" aria-label="筛选网表结果" placeholder="查球位、网名、模块或问题">'+
      '<div id="nl-rows"></div><div id="nl-pages" class="nla-bar"></div></div>'+
      '<div class="nla-bounds"><b>检查范围</b><p>关联当前框图、排针、已登记信号及 IO 域。对应仅表示名称、标称值或列出的连接与规则相符。缺记录可能来自节选。阻值只读 CSV 中的两脚 R 器件。实际电压、贴装、时序和信号质量仍需实测。</p>'+
      references(cfg.refs)+'</div></section></div></section>';
    const raw=$("#nl-text"),ref=$("#nl-ref"),map=$("#nl-alias"),results=$("#nl-results"),summary=$("#nl-summary"),msg=$("#nl-message");
    const file=$("#nl-file"),search=$("#nl-search"),exportBtn=$("#nl-export");
    raw.value=state.text;ref.value=state.ref||cfg.ref;map.value=state.aliases;search.value=state.term;
    const describe=()=>{
      $("#nl-file-name").textContent=(state.label||"本地读取 · 可拖入文件")+(state.demo?"　"+cfg.sampleNote:"");
    };
    function invalidate(note="原文或设置已更改，请重新检查。"){
      result=null;state.checked=false;results.hidden=true;exportBtn.disabled=true;
      msg.textContent=note;msg.className="nla-note";
      summary.innerHTML='<div class="nla-empty">'+icon("folder",46)+'<b>等待网表</b><span>选择左侧示例可试用报告和原文定位</span></div>'+
        '<div class="nla-hints">'+cfg.rules.map(r=>'<div><button class="pin-button" data-nl-ball="'+esc(r.pin)+'">'+esc(r.pin)+'</button><b>'+esc(r.name)+'</b><span>'+esc(r.note)+'</span></div>').join("")+'</div>';
    }
    function fail(e){invalidate(e.message);msg.className="lab-alert";}
    function display(){
      const terms=search.value.trim().toLowerCase().split(/\s+/);
      const filtered=result.report.filter(r=>{
        if(state.filter!=="all"&&state.filter!==r.state)return false;
        const label=[r.group,r.pin,r.title,r.detail,r.nets,r.lines.join(" ")].join(" ").toLowerCase();
        return terms.every(t=>label.includes(t));
      });
      const pages=Math.max(1,Math.ceil(filtered.length/pageSize));
      state.page=Math.min(Math.max(state.page,0),pages-1);
      $("#nl-filter").innerHTML=Object.entries(names).map(([k,n])=>'<button class="lab-btn" data-nl-filter="'+k+'" aria-pressed="'+(state.filter===k)+'">'+
        n+' '+(k==="all"?result.report.length:result.report.filter(r=>r.state===k).length)+'</button>').join("");
      $("#nl-rows").innerHTML=filtered.slice(state.page*pageSize,(state.page+1)*pageSize).map(row=>{
        const ball=ballByPosition.has(row.pin)?'<button class="pin-button" data-nl-ball="'+esc(row.pin)+'">'+esc(row.pin)+'</button>':esc(row.pin);
        const links=row.refs.map(r=>sourceLink(r.id,r,true)).join(" · ");
        return '<article data-nl-state="'+row.state+'"><div><span class="nla-badge">'+names[row.state]+'</span>'+ball+
          '<b>'+esc(row.title)+'</b><small>'+esc(row.group)+'</small></div>'+
          (row.nets?'<code>'+esc(row.nets)+'</code>':"")+'<p>'+esc(row.detail)+'</p>'+
          (links||row.lines.length?'<footer>'+row.lines.slice(0,8).map(n=>'<button data-nl-line="'+n+'">第 '+n+' 行</button>').join("")+
          (row.lines.length>8?'…':'')+(links?'<span>依据</span>'+links:'')+'</footer>':"")+'</article>';
      }).join("")||'<p class="lab-note">无匹配项，可选择「全部」或清除搜索词。</p>';
      $("#nl-pages").innerHTML='<span>共 '+filtered.length+' 项 · 第 '+(state.page+1)+' / '+pages+' 页</span>'+
        '<button class="lab-btn" data-nl-step="-1" '+(!state.page?"disabled":"")+'>上一页</button>'+
        '<button class="lab-btn" data-nl-step="1" '+(state.page>=pages-1?"disabled":"")+'>下一页</button>';
    }
    function run(){
      try{
        const parsed=netlistReader.parse(raw.value);
        $("#nl-refs").innerHTML=[...parsed.refs].sort((a,b)=>b[1].length-a[1].length).slice(0,120)
          .map(([name,list])=>'<option value="'+esc(name)+'">'+list.length+' 个节点</option>').join("");
        state.ref=ref.value.trim();state.text=raw.value;state.aliases=map.value;
        result=netlistReader.check(parsed,state.ref,state.aliases,cfg);
        state.checked=true;
        sourceLines=[0];
        for(let n=0;n<state.text.length;n++)if(state.text[n]==="\n")sourceLines.push(n+1);
        const info=parsed.format+" · "+parsed.nodes.length+" 个节点 · "+parsed.nets.size+" 个网络";
        msg.className="nla-note";msg.textContent=info;
        summary.innerHTML='<div class="nla-summary"><b>'+(state.demo?'示例　':'')+esc(state.ref)+' · '+result.present+' 个有效球位</b>'+
          '<span>已见 '+result.covered+' / '+result.total+' 个规划或登记球位</span></div>'+
          '<p class="nla-note">当前框图还有 '+result.pending+' 个待分配功能块、'+result.conflicts+' 项规划冲突。'+
          (parsed.warnings.length?'有 '+parsed.warnings.length+' 项解析提示，请先检查输入完整性。':'')+'</p>';
        results.hidden=false;exportBtn.disabled=false;display();
      }catch(e){fail(e);}
    }
    function resetFilter(){state.filter="all";state.page=0;state.term="";search.value="";}
    function replace(text,label,demo=false){
      raw.value=text;state.text=raw.value;state.label=label;state.demo=demo;
      state.ref=ref.value=demo?cfg.ref:ref.value.trim()||cfg.ref;
      map.value=state.aliases="";resetFilter();describe();run();
    }
    function allowReplace(){return !raw.value||state.demo&&!state.label.includes("已编辑")||confirm("将替换当前网表文本及补充电压映射，继续？");}
    async function readFile(item){
      if(!item||!allowReplace())return;
      const token=++request;
      try{
        if(item.size>netlistReader.limit)throw Error("文件超过 8 MiB，请仅导出相关网络。");
        if(/\.(?:dsn|brd|xlsx?|pdf|zip)$/i.test(item.name))throw Error("请选择 pstxnet.dat 或文本 CSV，工程文件不能直接检查。");
        const bytes=new Uint8Array(await item.arrayBuffer());
        if(token!==request||!root.isConnected)return;
        const enc=bytes[0]===255&&bytes[1]===254?"utf-16le":bytes[0]===254&&bytes[1]===255?"utf-16be":"utf-8";
        let text;
        try{text=new TextDecoder(enc,{fatal:true}).decode(bytes);}
        catch{text=new TextDecoder("gb18030",{fatal:true}).decode(bytes);}
        if(text.includes("\x00"))throw Error("不支持二进制文件，请提供文本导出。");
        replace(text,item.name);
      }catch(e){if(token===request)fail(e);}
    }
    function download(){
      if(!result)return;
      const rows=[["来源","位号","状态","分类","球位","检查项","关联网络","原文行号","说明","依据","补充电压映射"],
        ...result.report.map(r=>[state.label||"粘贴网表",state.ref,names[r.state],r.group,r.pin,r.title,r.nets,r.lines.join(" / "),r.detail,
          r.refs.map(ref=>[sourced.get(ref.id)?.title,ref.label,ref.page?"p."+ref.page:""].filter(Boolean).join(" ")).join(" · "),state.aliases])];
      downloadPlan(profile.slug+(state.demo?"-example":"")+"-netlist.csv",new Blob(["\ufeff"+rows.map(row=>row.map(csv).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
    }
    raw.oninput=()=>{
      request++;state.text=raw.value;
      state.label=state.demo?"示例（已编辑）":"粘贴或编辑内容";describe();invalidate();
    };
    ref.oninput=()=>{state.ref=ref.value;invalidate();};
    map.oninput=()=>{state.aliases=map.value;invalidate();};
    search.oninput=()=>{state.term=search.value;state.page=0;display();};
    file.onchange=()=>{readFile(file.files[0]);file.value="";};
    raw.ondragover=e=>{e.preventDefault();};
    raw.ondrop=e=>{e.preventDefault();readFile(e.dataTransfer.files[0]);};
    $("#nl-open").onclick=()=>file.click();
    $("#nl-run").onclick=()=>{request++;resetFilter();run();};
    $("#nl-clear").onclick=()=>{
      if(!allowReplace())return;
      request++;raw.value=state.text=state.label=state.aliases=map.value="";state.demo=false;
      $("#nl-refs").innerHTML="";state.ref=ref.value=cfg.ref;resetFilter();describe();invalidate("");
    };
    exportBtn.onclick=download;
    root.onclick=e=>{
      const btn=e.target.closest("button");
      if(!btn)return;
      const {nlFilter,nlLine,nlStep,nlBall}=btn.dataset;
      if(nlBall)locateBall(nlBall);
      if(nlFilter){state.filter=nlFilter;state.page=0;display();}
      if(nlStep){state.page+=Number(nlStep);display();$("#nl-filter").scrollIntoView({block:"nearest"});}
      if(nlLine){
        const n=Number(nlLine),start=sourceLines[n-1];
        raw.focus();raw.setSelectionRange(start,(sourceLines[n]??(raw.value.length+1))-1);
        raw.scrollTop=Math.max(0,(n-3)*parseFloat(getComputedStyle(raw).lineHeight));
        raw.scrollIntoView({block:"nearest"});
        msg.textContent="已定位第 "+n+" 行";
      }
      if((btn.id==="nl-demo"||btn.id==="nl-csv-demo")&&allowReplace()){
        request++;const pst=btn.id==="nl-demo";
        replace(netlistReader.demo(cfg,pst),pst?"示例 · PSTXNET":"示例 · CSV",true);
      }
    };
    describe();
    if(state.checked)run();else invalidate("");
  };
})();
