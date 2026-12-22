// Match schematic tasks to existing project sources and power rails at build time.
export function validateAssist({profile}) {
  const model=profile.assistLab;
  if(model===undefined)return;
  const check=(ok,name)=>{if(!ok)throw new Error("Schematic assistant: "+name)};
  const text=value=>typeof value==="string"&&value.trim().length>0;
  const ids=new Set(),topics=new Map((profile.peripheralLab?.topics??[]).map(t=>[t.title,t]));
  const sources=new Map(profile.sources.map(s=>[s.id,s]));
  const rails=new Set((profile.powerLab?.rails??[]).map(r=>r.id));
  function identify(id){
    check(text(id)&&/^[a-z][a-z0-9_-]*$/i.test(id)&&!Object.hasOwn(Object.prototype,id)&&!ids.has(id),"invalid or duplicate ID "+id);
    ids.add(id);
  }
  function item(rule){
    identify(rule.id);
    check(text(rule.title)&&text(rule.detail)&&Array.isArray(rule.refs)&&rule.refs.length,"missing description or references for "+rule.id);
    for(const ref of rule.refs){
      check(text(ref),"invalid reference for "+rule.id);
      const [key,page,...extra]=ref.split("/");
      const source=sources.get(key);
      check(source&&!extra.length,"unknown source "+ref);
      const pdf=/\.pdf($|#)/i.test(source.href);
      check(pdf?/^[1-9][0-9]*$/.test(page):page===undefined,"invalid locator "+ref);
    }
  }
  check(Array.isArray(model?.sections)&&model.sections.length,"missing topics");
  const used=new Set();
  for(const section of model.sections){
    identify(section.id);
    const topic=topics.get(section.topic);
    check(topic&&!used.has(section.topic),"invalid topic "+section.topic);
    used.add(section.topic);
    check(Array.isArray(section.checks)&&section.checks.length,"empty task list for "+section.id);
    check(Array.isArray(section.rails)&&section.rails.every(id=>rails.has(id)),"unknown rail for "+section.id);
    if(section.matchKeys!==undefined)check(Array.isArray(section.matchKeys)&&section.matchKeys.every(k=>topic.keys.includes(k)),"unknown controller for "+section.id);
    for(const rule of section.checks)item(rule);
  }
  check(Array.isArray(model.measures??[]),"invalid measurement list");
  for(const rule of model.measures??[]){
    item(rule);
    check(text(rule.unit)&&["gte","gt","lte","lt"].includes(rule.op)&&Number.isFinite(rule.threshold),"invalid measurement "+rule.id);
  }
}
