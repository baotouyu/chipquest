// Check data separately from the browser-only reader. All pins refer to the package map.
export function validateNetlist({profile,matrix}) {
  const cfg=profile.netlistLab;
  if(!cfg)return;
  const check=(ok,msg)=>{if(!ok)throw new Error("netlistLab: "+msg);};
  const text=v=>typeof v==="string" && !!v.trim();
  const sources=new Set(profile.sources.map(s=>s.id));
  const pins=new Set(matrix.sites.filter(s=>s[1]!=="NP").map(s=>s[0]));
  const refs=list=>check(Array.isArray(list)&&list.length&&list.every(r=>sources.has(r.id)&&
    (r.page===undefined?text(r.label):Number.isInteger(r.page)&&r.page>0)),"missing reference or source locator");
  check(text(cfg.ref),"expected a reference designator");
  refs(cfg.refs);
  const rails=new Set();
  for(const v of cfg.voltages){
    check(Number.isFinite(v.v)&&v.v>=0&&v.names.length,"invalid nominal voltage");
    for(const name of v.names){
      check(text(name)&&!rails.has(name.trim().toUpperCase()),"duplicate rail name: "+name);
      rails.add(name.trim().toUpperCase());
    }
  }
  for(const [key,extra] of Object.entries(cfg.additionalSupplies??{})){
    check(profile.ioLab?.domains?.[key]&&Array.isArray(extra)&&extra.every(pin=>pins.has(pin)),"invalid IO supply "+key);
  }
  for(const r of cfg.rules){
    check(pins.has(r.pin)&&text(r.note)&&text(r.name)&&text(r.group),"unknown rule pin or missing description "+r.pin);
    refs(r.refs);
    if(r.kind==="strap")check(pins.has(r.supply)&&r.levels&&Object.keys(r.levels).length&&
      Object.entries(r.levels).every(([k,v])=>Number.isFinite(Number(k))&&Number.isFinite(v)),"invalid strap "+r.pin);
    else if(r.kind==="range")check(Number.isFinite(r.min)&&Number.isFinite(r.max)&&r.min<=r.max,"invalid range "+r.pin);
    else if(r.kind==="pull")check(text(r.target)&&rails.has(r.target.toUpperCase())&&Number.isFinite(r.ohms)&&r.ohms>0,"invalid pull "+r.pin);
    else check(r.kind==="manual","unknown rule type "+r.kind);
  }
  check(Array.isArray(cfg.sample)&&cfg.sample.length&&cfg.sample.some(row=>row[0]===cfg.ref)&&text(cfg.sampleNote),"missing demo");
  for(const row of cfg.sample){
    check(Array.isArray(row)&&[3,4].includes(row.length)&&row.every(text)&&
      (row[0]!==cfg.ref||pins.has(row[1])),"invalid demo entry");
  }
}
