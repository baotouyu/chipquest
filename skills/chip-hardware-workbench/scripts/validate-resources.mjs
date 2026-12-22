export function validateResources({profile,pins,matrix}){
  const data=profile.resourceLab;
  if(!data)return;
  const sources=new Set(profile.sources.map(s=>s.id));
  const signals=new Set([...pins.flatMap(p=>p.modes.map(m=>m[1])),...matrix.sites.flatMap(s=>s[2])]);
  const check=(ok,msg)=>{if(!ok)throw new Error("Resource map: "+msg)};
  const refs=item=>check(item.refs?.length && item.refs.every(r=>sources.has(r.id) &&
    (r.page?Number.isInteger(r.page)&&r.page>0:!!r.label)), "missing source for "+(item.id||item.name||item.title||item.mode));
  refs(data);
  check(data.blocks.length&&new Set(data.blocks.map(b=>b.id)).size===data.blocks.length,"duplicate or empty block");
  const keys=new Set(data.blocks.flatMap(b=>b.keys));
  for(const b of data.blocks){
    check(b.title&&b.detail&&Array.isArray(b.keys)&&/^[\w-]+$/.test(b.id),b.id);refs(b);
  }
  for(const [s,r] of Object.entries(data.routeSignals??{}))check(signals.has(s)&&r,"unknown route "+s);
  const roles=new Set([...signals].map(s=>s.replace(/_(?:M\d+|ORG)$/,"")));
  for(const [key,r] of Object.entries(data.requirements)){
    check(keys.has(key)&&r.signals.length&&r.signals.every(s=>roles.has(s)),"invalid signal set "+key);refs(r);
  }
  for(const c of data.channels){
    check(c.uses.length>1&&c.uses.every(x=>keys.has(x.key)&&(!x.signals||x.signals.every(s=>signals.has(s)))),"invalid resource "+c.name);refs(c);
  }
  for(const r of data.recipes){
    check(r.title&&r.choices.length&&r.choices.every(list=>list.length&&list.every(s=>keys.has(s))),"invalid plan "+r.title);refs(r);
  }
  for(const t of data.triggerPairs??[]){refs(t);check(keys.has(t.key)&&t.signals.every(s=>signals.has(s)),t.key)}
}
