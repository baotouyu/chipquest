// Bind vendor package rows to actual balls. Limits used for skew must be in mil.
export function validatePcb({profile,matrix}){
  const lab=profile.pcbLab;
  if(lab===undefined)return;
  function assert(ok,msg){if(!ok)throw new Error("PCB: "+msg);}
  const ids=new Set(profile.sources.map(s=>s.id));
  const text=s=>typeof s==="string" && !!s.trim();
  const named=s=>text(s) && /^[a-z0-9_-]+$/i.test(s) && !Object.hasOwn(Object.prototype,s);
  const finite=x=>Number.isFinite(x)&&x>=0;
  function refs(group){
    assert(Array.isArray(group)&&group.length&&group.every(r=>r&&ids.has(r.id)&&
      (r.page===undefined||Number.isInteger(r.page)&&r.page>0)&&(r.page||text(r.label))),"missing reference or locator");
  }
  const {stack,rules,groups}=lab;
  assert(stack&&text(stack.title)&&text(stack.note)&&Array.isArray(stack.layers)&&stack.layers.length&&
    Array.isArray(stack.cautions)&&stack.cautions.every(text),"invalid layer stack");
  refs(stack.refs);
  for(const [name,type,role,ref,cu,gap] of stack.layers)
    assert(text(name)&&["signal","ground","power"].includes(type)&&text(role)&&typeof ref==="string"&&finite(cu)&&cu>0&&finite(gap),"invalid layer "+name);
  const limits=new Map();
  assert(Array.isArray(rules)&&rules.length,"missing rule groups");
  for(const {id,title,category,metrics,note,refs:docs,keys} of rules){
    assert(keys==null||Array.isArray(keys)&&keys.every(text)&&new Set(keys).size===keys.length,"invalid route aliases for "+id);
    assert(named(id)&&!limits.has(id)&&text(title)&&text(category)&&text(note)&&metrics&&Object.keys(metrics).length,"invalid rule "+id);
    refs(docs);
    for(const [key,m] of Object.entries(metrics)){
      assert(named(key)&&Array.isArray(m)&&text(m[0])&&["<","≤",">","≥","±10%"].includes(m[1])&&finite(m[2])&&text(m[3])
        &&(m[4]===undefined||text(m[4])),"invalid metric "+id+"/"+key);
    }
    limits.set(id,metrics);
  }
  const signals=new Map(matrix.sites.filter(s=>s[1]!=="NP").map(s=>[s[0],new Set([...s[1].split("/"),...s[2]])]));
  const rows=new Set();
  refs(lab.lengthRefs);
  for(const [ball,[row,mil,net]] of Object.entries(lab.package)){
    assert(named(ball)&&signals.has(ball)&&Number.isInteger(row)&&row>0&&!rows.has(row)&&finite(mil)&&text(net)
      &&net.split("/").some(n=>n!=="-"&&signals.get(ball).has(n)),"bad package row "+row+" at "+ball);
    rows.add(row);
  }
  const available=new Map(),keys=new Set();
  assert(Array.isArray(groups),"invalid groups");
  for(const g of groups){
    assert(named(g.id)&&!keys.has(g.id)&&text(g.title)&&text(g.note)&&["memory","pair"].includes(g.mode)
      &&limits.has(g.rule)&&Array.isArray(g.pins)&&g.pins.length&&Array.isArray(g.checks),"invalid group "+g.id);
    keys.add(g.id);
    for(const [ball,name] of g.pins){
      assert(!available.has(ball)&&Object.hasOwn(lab.package,ball)&&signals.get(ball)?.has(name)
        &&lab.package[ball][2].split("/").includes(name),"unknown or repeated net "+ball+"/"+name);
      available.set(ball,g.rule);
    }
  }
  for(const g of groups)for(const [key,left,right] of g.checks){
    const m=limits.get(g.rule)[key];
    assert(m&&m[3]==="mil"&&["<","≤"].includes(m[1])&&Array.isArray(left)&&left.length&&Array.isArray(right)&&right.length
      &&new Set([...left,...right]).size===left.length+right.length&&left.every(b=>g.pins.some(p=>p[0]===b))
      &&[...left,...right].every(b=>available.get(b)===g.rule),"invalid length check "+g.id+"/"+key);
  }
}
