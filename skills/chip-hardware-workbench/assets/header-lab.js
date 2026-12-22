// Keep connector positions separate from SoC ball names and GPIO identifiers.
const headerLabUI=(()=>{
  const spec=profile.headerLab, layout=spec?.pins ?? [], esc=escapeHtml;
  const modes=peripherals.flatMap(({key,category,entries})=>entries.filter(e=>e.ball.gpio && e.cfg!==null)
    .map(entry=>({entry,key,category,id:entryKey(entry),pin:entry.ball.gpio,position:entry.ball.position})));
  const lookup=new Map(modes.map(mode=>[mode.id,mode]));
  let selected=layout.find(pin=>!pin.fixed && !pin.reserved)?.number ?? layout[0]?.number;

  function occupation() {
    const used=new Map(), routes=new Map();
    const add=(map,key,value)=>map.set(key,[...(map.get(key)??[]),value]);
    function mark(position,key,route,label,number) {
      add(used,position,{label,number});
      if(route && !(route in routeNames))add(routes,key,{label,number,route});
    }
    for(const {entry,link,block} of analyzePlan().assignments) {
      mark(entry.ball.position,link.key,entry.route,block.title+' · '+entry.signal);
    }
    for(const pin of layout) {
      const mode=!pin.fixed && lookup.get(headerAssignments[pin.number]);
      if(mode)mark(mode.position,mode.key,mode.entry.route,'排针 #'+pin.number+' · '+mode.entry.signal,pin.number);
    }
    return (mode,number)=>{
      const problems=(used.get(mode.position)??[]).filter(other=>other.number!==number).map(other=>other.label);
      const route=mode.entry.route;
      if(!(route in routeNames))for(const other of routes.get(mode.key)??[]) {
        if(other.number!==number && route!==other.route)problems.push(other.label+' 选组不同');
      }
      for(const use of mode.pin.uses)problems.push('本板登记 · '+(use[2] || use[1]));
      const pin=layout.find(p=>p.number===number);
      if(pin?.reserved && !compatible(pin,mode))problems.push('预留信号需要 '+pin.role);
      const io=voltage(mode);
      if(io.mismatch)problems.push('与 '+spec.targetLevel+' V 参考电平不同，需复核电平转换');
      return [...new Set(problems)];
    };
  }

  function voltage(mode) {
    const {domain,level,allowed}=typeof ioInfo==='function'?ioInfo(mode.entry)??{}:{};
    const mismatch=spec.targetLevel && (level ? level!==spec.targetLevel : allowed?.length && !allowed.includes(spec.targetLevel));
    return {domain,level,mismatch,summary:[domain,ioLevelLabel({allowed,level})].filter(Boolean).join(' · ')};
  }
  function compatible(pin,mode) {
    return pin.family ? mode.category===pin.family && mode.entry.signal.includes(pin.match??'') : mode.category==='gpio';
  }
  function rows(check=occupation()) {
    return layout.map(pin=>{
      const key=pin.fixed ? '' : headerAssignments[pin.number] ?? '';
      const mode=lookup.get(key);
      const issues=mode ? check(mode,pin.number) : key ? ['复用记录不存在'] : [];
      const status=pin.fixed?'固定参考':issues.length?'冲突':mode?'已规划':pin.reserved?'预留':'待分配';
      return {...pin,entryKey:key,signal:mode?.entry.signal??pin.fixed??'',gpio:mode?.pin.id??'',ball:mode?.position??'',
        io:mode?voltage(mode).summary:'',
        cfg:mode?.entry.cfg??'',route:mode?.entry.route??'',status,issues};
    });
  }
  function review(){
    if(!layout.length)return [];
    const all=rows(), required=all.filter(p=>!p.fixed&&!p.reserved),complete=required.filter(p=>p.signal).length;
    const conflicts=all.filter(p=>p.issues.length);
    return [{id:'header-map',title:spec.title+'分配',done:complete===required.length&&!conflicts.length,
      detail:complete+' / '+required.length+' 个常规信号位已规划，'+conflicts.length+' 个针位冲突。另行核对电压与扩展板兼容性。',tab:'header'}];
  }

  const tone=p=>p.fixed ? (p.fixed==='GND'?'ground':'rail') : p.issues.length?'busy':p.signal?'set':p.reserved?'reserve':'free';
  const ref=p=>[p.reference,p.role].filter(Boolean).join(' · ');
  const numberText=p=>String(p.number).padStart(2,'0');
  const title=p=>'#'+p.number+' · '+ref(p)+' / '+[p.gpio,p.ball,p.signal,p.status,...p.issues].filter(Boolean).join(' · ');
  const pad=p=>'<button type="button" class="hh-pad" data-hh-pin="'+p.number+'" data-tone="'+tone(p)+'" aria-pressed="'+(p.number===selected)+
      '" title="'+esc(title(p))+'" aria-label="'+esc(title(p))+'"><b>'+numberText(p)+'</b></button>';
  const columns=[['number','针位'],['reference','参考定义'],['role','参考功能'],['gpio','本板 GPIO'],['ball','球位'],['signal','本板信号'],['cfg','CFG'],['io','IO 域'],['status','规划状态'],['issues','核对说明']];
  const cell=(p,k)=>k==='issues'?p.issues.join('、'):p[k]??'';
  function csv(all) {
    const quote=t=>'"'+String(t).replace(/^([=+@\-\t\r])/,"'$1").replace(/"/g,'""')+'"';
    const lines=[columns.map(c=>c[1]),...all.map(p=>columns.map(([k])=>cell(p,k)))];
    downloadPlan(profile.slug+'-header.csv',new Blob(['\ufeff'+lines.map(line=>line.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  }
  function png(all) {
    const image=document.createElement('canvas'),w=1160,step=49,h=Math.ceil(all.length/2)*step+156;
    image.width=w*2; image.height=h*2;
    const ctx=image.getContext('2d');ctx.scale(2,2);
    const ink='#292744';
    function text(x,y,s,size=16,align='left',fill=ink,width=480) {
      ctx.fillStyle=fill;ctx.font='bold '+size+'px Consolas,"Microsoft YaHei UI",sans-serif';ctx.textAlign=align;ctx.fillText(s,x,y,width);
    }
    ctx.fillStyle='#fffdf8';ctx.fillRect(0,0,w,h);ctx.fillStyle=ink;ctx.fillRect(0,0,w,64);
    text(24,40,profile.chip+' · '+spec.title+'  /  规划草案',24,'left','#ffdf8a',620);
    text(w-24,38,spec.referenceName+' 对照  ·  1 脚在左上',16,'right','#fff7dc');
    for(const [x,s] of [[22,'参考'],[228,'本板信号 / GPIO · 球位 · CFG'],[646,'本板信号 / GPIO · 球位 · CFG'],[949,'参考']])text(x,91,s,15);
    const colors={busy:'#ff9186',set:'#68dfc2',ground:'#abb4ce',rail:'#ffd06b',free:'#f9f4db',reserve:'#bba1ff'};
    for(const p of all){
      const y=104+Math.floor((p.number-1)/2)*step,even=p.number%2===0,x=even?646:228;
      ctx.fillStyle=tone(p)==='busy'?'#ffe1dd':(p.number-1)%4<2?'#f2effa':'#faf9ff';
      ctx.fillRect(even?w/2:0,y,w/2,step-1);
      text(even?949:22,y+29,ref(p),15,'left',ink,192);
      text(x,y+20,p.signal || p.status,17,'left',ink,287);
      text(x,y+39, [p.gpio,p.ball,p.cfg!==''?'CFG '+p.cfg:'',p.issues.length?'冲突':p.io].filter(Boolean).join(' · '),14,'left',p.issues.length?'#a12b1d':'#655a80',286);
      const cx=w/2+(even?24:-24);
      ctx.fillStyle=ink;ctx.fillRect(cx-24,y,48,step);
      ctx.fillStyle=colors[tone(p)];ctx.beginPath();ctx.roundRect(cx-17,y+7,34,34,p.number===1?3:17);ctx.fill();
      text(cx,y+30,numberText(p),16,'center');
    }
    text(22,h-18,spec.note,15,'left',ink,w-44);
    image.toBlob(blob=>{if(blob)downloadPlan(profile.slug+'-header.png',blob)},'image/png');
  }
  function render(root){
    if(!layout.length) {
      root.innerHTML='<p class="panel hh-missing">当前项目尚未提供排针定义，请先核对连接器方向和针脚编号。</p>';
      return;
    }
    ensurePlan();
    const check=occupation(),all=rows(check),current=all.find(p=>p.number===selected);
    const locked=planBlocks.find(b=>isHeaderBlock(b)&&b.locked);
    const assigned=all.filter(p=>p.entryKey).length, signals=all.filter(p=>!p.fixed);
    const regular=signals.filter(p=>!p.reserved);
    const next=regular.find(p=>!p.entryKey&&p.number>selected) ?? regular.find(p=>!p.entryKey);
    const busy=all.filter(p=>p.issues.length>0);
    const rowButtons=parity=>all.filter(p=>p.number%2===parity).map(pad).join('');
    const options=pairs=>pairs.map(([val,label])=>'<option value="'+esc(val)+'">'+esc(label)+'</option>').join('');
    root.innerHTML=`
      <div class="hh-lab">
        <section class="panel hh-board">
          <div class="hh-bar">
            <h2>${esc(spec.title)}</h2>
            <strong>${regular.filter(p=>p.entryKey).length} / ${regular.length} 常规信号 · ${signals.filter(p=>p.reserved).length} 位预留</strong>
            ${busy.length?'<button class="hh-alert" data-hh-pin="'+busy[0].number+'">'+busy.length+' 个针位冲突</button>':''}
            <div class="hh-actions">
              <button data-hh-action="csv">导出 CSV</button>
              <button data-hh-action="png" class="hh-main">导出排针图 PNG</button>
            </div>
          </div>
          <div class="hh-strip">
            <div class="hh-connector" style="--hh-cols:${Math.ceil(all.length/2)}" aria-label="双排排针，左下角方形为第 1 脚">
              ${rowButtons(0)}${rowButtons(1)}
            </div>
          </div>
          <div class="hh-key">
            <b>◩ 1 脚在左下</b>
            <span data-tone="rail">电源</span><span data-tone="ground">地</span>
            <span data-tone="free">待分配</span><span data-tone="reserve">预留</span>
            <span data-tone="set">已规划</span><span data-tone="busy">冲突</span>
          </div>
        </section>
        <div class="hh-work">
          <section class="panel hh-focus">
            <div class="hh-bar"><h3>${esc(spec.referenceName)}</h3>
              <button data-hh-pin="${next?.number??selected}" ${next && next.number!==selected?'':'disabled'}>下一空位 →</button>
            </div>
            <div class="hh-focus-body">
              <div class="hh-reference"><b data-tone="${tone(current)}">${numberText(current)}</b>
                <div><strong>${esc(ref(current))}</strong><small>物理 ${current.number} 脚 · 参考定义</small></div>
              </div>
              <div class="hh-readout">
                <small>${esc(profile.chip)} · ${current.status}</small>
                <strong>${esc(current.signal || (current.reserved?'识别信号预留':'等待分配'))}</strong>
                ${current.io?'<div>'+esc(current.io)+'</div>':''}
                ${current.gpio?'<div class="mono">'+esc(current.gpio)+' · '+esc(current.ball)+' · CFG '+esc(current.cfg)+'</div>':''}
              </div>
              ${current.issues.length?'<p class="hh-alert">'+esc(current.issues.join('、'))+'</p>':''}
              <div class="hh-buttons">
                ${spec.targetLevel?'<button data-lab="mux" data-lookup="@levels">核对 IO 电压</button>':''}
                ${current.ball?'<button data-hh-action="ball">定位球位</button>':''}
                ${current.entryKey?'<button data-hh-action="clear">清除本针</button>':''}
                <button data-hh-action="reset" ${assigned?'':'disabled'}>清空分配</button>
              </div>
              <p class="hint">${esc(spec.note)}</p>
              <div class="hh-refs">${references(spec.refs)}</div>
            </div>
          </section>
          <section class="panel hh-picker">
            <div class="hh-bar"><h3>${esc(profile.chip)} 可选复用</h3>
              ${!current.fixed?'<button data-hh-action="match" aria-pressed="false">筛选 '+esc(current.role??'GPIO')+' 类信号</button>':''}
            </div>
            ${current.fixed?'<div class="hh-fixed"><b>'+esc(current.fixed)+'</b><p>本针按参考排针预留，不能分配 GPIO。</p><button data-hh-pin="'+(next??signals[0])?.number+'">选择信号针位 →</button></div>':
            `<div class="hh-tools">
              <input type="search" autocomplete="off" placeholder="GPIO、球位、信号、CFG" aria-label="筛选排针复用" data-hh-filter="search">
              <select aria-label="筛选 GPIO 组" data-hh-filter="bank"><option value="">全部 Bank</option>${options(banks.map(k=>[k,k]))}</select>
              <select aria-label="筛选外设" data-hh-filter="family"><option value="">全部功能</option>${options(categories.filter(([k])=>modes.some(m=>m.category===k)))}</select>
              <select aria-label="筛选占用" data-hh-filter="status"><option value="">全部状态</option><option value="free">无已知冲突</option><option value="busy">有冲突</option></select>
            </div>
            <div class="hh-count hint" role="status"></div><div class="hh-list"></div>`}
          </section>
        </div>
        <details class="panel hh-table">
          <summary>排针定义表 · ${all.length} 个针位</summary>
          <div><table><thead><tr>${columns.map(([,label])=>'<th>'+label+'</th>').join('')}</tr></thead>
          <tbody>${all.map(p=>'<tr class="'+(p.number===selected?'selected':'')+'">'+columns.map(([k])=>'<td>'+(k==='number'?'<button data-hh-pin="'+p.number+'">'+numberText(p)+'</button>':esc(cell(p,k)))+'</td>').join('')+'</tr>').join('')}</tbody></table></div>
        </details>
      </div>`;
    const lab=root.querySelector('.hh-lab');
    if(locked){
      lab.insertAdjacentHTML("afterbegin",'<p class="lab-warn">排针分配已锁定。<button class="lab-btn" data-lab-block="'+locked.id+'">去框图解锁</button></p>');
      for(const el of lab.querySelectorAll('[data-hh-action="clear"],[data-hh-action="reset"]'))el.disabled=true;
    }
    const active=lab.querySelector('.hh-pad[aria-pressed=true]');
    const strip=lab.querySelector('.hh-strip');
    const offset=active.getBoundingClientRect().left-strip.getBoundingClientRect().left;
    if(offset+active.offsetWidth>strip.clientWidth)strip.scrollLeft=offset-strip.clientWidth/2+active.offsetWidth/2;
    const filter=Object.fromEntries([...lab.querySelectorAll('[data-hh-filter]')].map(el=>[el.dataset.hhFilter,el]));
    const match=lab.querySelector('[data-hh-action="match"]');
    const list=lab.querySelector('.hh-list');
    const choices=current.fixed?[]:modes.map(m=>({m,issues:check(m,selected),similar:compatible(current,m)}))
      .sort((a,b)=>Number(b.similar)-Number(a.similar) || Number(!!a.issues.length)-Number(!!b.issues.length) ||
        collator.compare(a.m.entry.signal,b.m.entry.signal));
    function filterList() {
      const terms=filter.search.value.trim().split(/\s+/).map(normalize);
      const similarOnly=match.getAttribute('aria-pressed')==='true';
      const candidates=choices.filter(({m,issues,similar})=>
        (!similarOnly||similar) && (!filter.bank.value||bankName(m.pin.id)===filter.bank.value) &&
        (!filter.family.value||m.category===filter.family.value) &&
        (!filter.status.value || filter.status.value===(issues.length?'busy':'free')) &&
        terms.every(term=>m.entry.searchText.includes(term)));
      lab.querySelector('.hh-count').textContent=candidates.length+' 条 · '+candidates.filter(c=>c.issues.length===0).length+
        ' 条未发现冲突。相近功能优先，电气兼容性待核对。';
      list.innerHTML=candidates.map(({m,issues,similar})=>{
        const here=m.id===current.entryKey;
        return '<div class="hh-choice'+(issues.length?' hh-occupied':'')+'"><div><b>'+esc(m.entry.signal)+'</b>'+
          (similar?'<small>参考同类</small>':'')+'<span>'+esc(m.pin.id)+' · '+esc(m.position)+' · CFG '+esc(m.entry.cfg)+' · '+esc(voltage(m).summary)+'</span>'+
          (m.pin.reference?'<span>原厂参考网 · '+esc(m.pin.reference)+'</span>':'')+ioCaution(m.position)+
          (issues.length?'<span class="hh-alert">'+esc(issues.join('、'))+'</span>':'')+'</div>'+
          '<button data-hh-assign="'+esc(m.id)+'" '+(issues.length||here||locked?'disabled':'')+'>'+
          (here?'已选':issues.length?'冲突':'分配')+'</button></div>';
      }).join('') || '<p class="hint">没有匹配的信号。请调整筛选条件或核对原厂复用表。</p>';
      list.scrollTop=0;
    }
    if(list){
      filterList();
      lab.oninput=filterList;
    }
    function selectPin(number,focus=false) {
      if(!layout.some(p=>p.number===number))return;
      selected=number;
      render(root);
      const node=root.querySelector('.hh-pad[aria-pressed=true]');
      if(focus)node.focus({preventScroll:true});
      node.scrollIntoView({block:'nearest',inline:'nearest'});
    }
    lab.onkeydown=event=>{
      if(!event.target.matches('.hh-pad'))return;
      const num=Number(event.target.dataset.hhPin);
      const shift={ArrowLeft:-2,ArrowRight:2,ArrowUp:num%2?1:0,ArrowDown:num%2?0:-1}[event.key];
      if(shift===undefined)return;
      event.preventDefault();
      if(shift)selectPin(num+shift,true);
    };
    lab.onclick=event=>{
      const button=event.target.closest('button');
      if(!button||button.disabled)return;
      const {hhPin,hhAssign,hhAction}=button.dataset;
      if(hhPin)return selectPin(Number(hhPin),event.detail===0);
      if(hhAssign && !current.fixed) {
        const mode=lookup.get(hhAssign);
        if(!mode || occupation()(mode,selected).length)return render(root);
        headerAssignments[selected]=hhAssign;
        commitHeader();
        return;
      }
      switch(hhAction) {
        case 'match':
          match.setAttribute('aria-pressed',String(match.getAttribute('aria-pressed')!=='true'));
          filterList();break;
        case 'csv':csv(all);break;
        case 'png':png(all);break;
        case 'ball':locateBall(current.ball);break;
        case 'clear':delete headerAssignments[selected];commitHeader();break;
        case 'reset':
          if(confirm('清空所有排针分配？框图中的外设保持不变。')){
            headerAssignments={};
            commitHeader();
          }
      }
    };
  }
  return {render,review,rows};
})();
function renderHeaderLab(root) {headerLabUI.render(root)}
function headerReview() {return headerLabUI.review()}
function headerRows() {return headerLabUI.rows()}
