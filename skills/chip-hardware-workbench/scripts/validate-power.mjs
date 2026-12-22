// Power graph IDs are also keys for saved rail inputs and bench observations.
export function validatePower({profile,matrix}) {
  const model=profile?.powerLab;
  if(model===undefined)return;
  const check=(ok,message)=>{
    if(!ok)throw new Error("powerLab: "+message);
  };
  const positive=value=>Number.isFinite(value)&&value>0;
  const text=value=>typeof value==="string"&&value.trim().length>0;
  const unique=list=>Array.isArray(list)&&new Set(list).size===list.length;
  const sources=new Map(profile.sources.map(source=>[source.id,source.href]));
  const pads=new Set(matrix.sites.filter(site=>site[1]!=="NP").map(site=>site[0]));
  function checkRefs(refs,at) {
    check(unique(refs)&&refs.length,at+" needs unique source references.");
    for(const ref of refs) {
      const parts=text(ref)&&ref.split("/");
      const [id,page]=parts||[];
      check(parts&&parts.length<=2&&sources.has(id),at+" has an unknown reference "+ref);
      if(page!==undefined) {
        check(/^[1-9]\d*$/.test(page)&&Number.isSafeInteger(Number(page)),at+" has an invalid page "+ref);
        check(!sources.get(id).includes("#"),at+" cannot append a page to a URL with a fragment.");
      } else {
        check(!/\.pdf(?:\?|$)/i.test(sources.get(id)),at+" needs a page number for PDF "+id);
      }
    }
  }
  function records(kind,fields) {
    const items=model[kind]??[];
    check(Array.isArray(items),kind+" must be an array.");
    const ids=new Set();
    for(const [i,item] of items.entries()) {
      const at=kind+"["+i+"]";
      check(item&&text(item.id)&&!Object.hasOwn(Object.prototype,item.id)&&!ids.has(item.id),at+" has an invalid or duplicate id.");
      ids.add(item.id);
      for(const field of fields)check(text(item[field]),at+" needs "+field+".");
      checkRefs(item.refs,at);
      check(unique(item.pins??[]),at+" has a duplicate or invalid pin list.");
      for(const pin of item.pins??[])check(pads.has(pin),at+" has an unknown or NP package site "+pin);
    }
    return items;
  }
  check(model&&text(model.title)&&text(model.note),"A title and reference context are required.");
  if(model.powerRefs!==undefined)checkRefs(model.powerRefs,"powerRefs");
  const list=records("rails",["name","via","mode","slot","load","design"]);
  const rails=new Map(list.map(rail=>[rail.id,rail]));
  check(list.filter(rail=>rail.parent==="").length===1,"Expected exactly one root rail with an empty parent.");
  const usedPins=new Map();
  for(const rail of list) {
    const at="rail "+rail.id;
    check(rail.parent===""?rail.mode==="input":["buck","pass"].includes(rail.mode),at+" has an invalid conversion mode.");
    check(positive(rail.v),at+" requires a finite positive voltage.");
    check(rail.limit==null||positive(rail.limit),at+" needs a positive current limit in mA or null.");
    if(rail.range!=null) {
      const values=rail.range;
      check(Array.isArray(values)&&values.length>0&&values.length%2===0&&
        values.every((n,i)=>positive(n)&&(i%2===0||n>=values[i-1])),at+" needs ordered min/max voltage pairs.");
      check(values.some((n,i)=>i%2===0&&rail.v>=n&&rail.v<=values[i+1]),at+" nominal voltage falls outside the stated ranges.");
    }
    for(const pin of rail.pins??[]) {
      check(!usedPins.has(pin),pin+" is assigned to more than one rail, "+usedPins.get(pin)+" and "+rail.id);
      usedPins.set(pin,rail.id);
    }
    // Follow every path, including disconnected cycles that never reach the root.
    const visited=new Set();
    let cursor=rail;
    while(cursor.parent!=="") {
      check(!visited.has(cursor.id),at+" belongs to a cyclic power tree.");
      visited.add(cursor.id);
      check(rails.has(cursor.parent),at+" references missing parent "+cursor.parent);
      cursor=rails.get(cursor.parent);
    }
  }
  for(const rail of list)if(rail.parent) {
    check(rail.v<=rails.get(rail.parent).v,rail.id+" steps up its parent voltage. Only buck and pass-through rails are supported.");
  }
  for(const kind of ["up","down","boot"]) {
    for(const item of records(kind,["title","code","what","test","fix"])) {
      check(!item.when||kind==="boot"&&["normal","usb"].includes(item.when),kind+" has an unknown path at "+item.id);
    }
  }
}
