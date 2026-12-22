import { readFile, realpath, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { validatePower } from "./validate-power.mjs";
import { validatePeripheral } from "./validate-peripheral.mjs";

const assert = (condition, label) => {
  if (!condition) throw new Error(label);
};
const text = value => typeof value === "string" && Boolean(value.trim());
const unique = values => new Set(values).size === values.length;
const asJson = value => JSON.stringify(value).replace(/[<>&]/g, character =>
  ({ "<":"\\u003c", ">":"\\u003e", "&":"\\u0026" })[character]);

function validateReferences(refs, sources, required = false) {
  assert(Array.isArray(refs) && (!required || refs.length > 0), "A populated design item needs a source reference.");
  for (const ref of refs) {
    assert(ref && sources.has(ref.id), "Unknown source id.");
    assert(!ref.page || Number.isInteger(ref.page) && ref.page > 0, "PDF page indexes start at 1.");
    if (required) assert(ref.page || text(ref.label), "Add a page, section, or table locator to each design reference.");
  }
}

function validateModules(profile, sources) {
  assert(Array.isArray(profile.modules) && unique(profile.modules.map(module => module.id)), "Module IDs must be unique.");
  for (const module of profile.modules) {
    assert(text(module.id) && text(module.title) && ["sequence","tree","table"].includes(module.kind), "Each module needs an ID, title and supported kind.");
    validateReferences(module.refs ?? [], sources);
    const items = module.items ?? [];
    assert(Array.isArray(items), "Module items must be an array.");
    if (module.kind === "tree") {
      const nodes = new Map(items.map(item => [item.id, item]));
      assert(nodes.size === items.length, "Power tree IDs must be unique.");
      for (const item of items) {
        assert(text(item.id), "Each power node needs an ID.");
        let current = item;
        const visited = new Set();
        while (current.parent) {
          assert(nodes.has(current.parent) && !visited.has(current.id), "Invalid or cyclic power-tree connection.");
          visited.add(current.id);
          current = nodes.get(current.parent);
        }
      }
    }
    for (const item of items) {
      validateReferences(item.refs ?? [], sources, true);
      if (module.kind === "table") {
        assert(Array.isArray(item.cells) && item.cells.length === (module.columns?.length ?? 2), "Table rows must match the data columns.");
      } else {
        assert(text(item.label), "Each flow or tree item needs a label.");
      }
    }
  }
}

function validatePacket(packet) {
  const { profile, pins, matrix } = packet;
  assert(profile && text(profile.chip) && /^[a-z0-9-]+$/.test(profile.slug ?? ""), "A chip name and lowercase profile slug are required.");
  assert(profile.package && ["title","spec","orientation"].every(key => text(profile.package[key])), "Describe the package and drawing orientation.");
  assert(Array.isArray(profile.sources) && unique(profile.sources.map(source => source.id)), "Source IDs must be unique.");
  const sources = new Set(profile.sources.map(source => source.id));
  for (const source of profile.sources) {
    assert(text(source.id) && text(source.title) && text(source.href), "Each source needs an ID, title and link.");
    assert(!/[\u0000-\u001f]/.test(source.href) && !/^[\\/]{2}/.test(source.href) &&
      (!/^[^/]+:/.test(source.href) || /^https?:\/\//i.test(source.href)), "Use a local relative path or HTTP(S) source link.");
  }
  validateReferences(profile.pinSources ?? [], sources);
  validateModules(profile, sources);
  assert(matrix && [matrix.rows,matrix.columns].every(axis => Array.isArray(axis) && axis.length && unique(axis)), "Package axes must be nonempty and unique.");
  const positions = matrix.rows.flatMap(row => matrix.columns.map(column => String(row)+column));
  assert(unique(positions), "Combined axes produce repeated package positions.");
  assert(Array.isArray(matrix.sites) && matrix.sites.length === positions.length, "Package matrix is incomplete.");
  const sites = new Map(matrix.sites.map(site => [site[0], site]));
  for (const position of positions) {
    const site = sites.get(position);
    assert(site && text(site[1]) && Array.isArray(site[2]) && site[2].every(text), "Missing package site or signal array at "+position);
  }
  assert(Array.isArray(pins) && unique(pins.map(pin => pin.id)) && unique(pins.map(pin => pin.ball)), "GPIO IDs and package positions must be unique.");
  for (const pin of pins) {
    assert(text(pin.id) && sites.has(pin.ball) && sites.get(pin.ball)[1] !== "NP", "GPIO is mapped to a missing package pin.");
    assert(Array.isArray(pin.modes) && Array.isArray(pin.uses), "Each GPIO needs modes and uses arrays.");
    for (const mode of pin.modes) {
      assert(Array.isArray(mode) && (Number.isInteger(mode[0]) || text(mode[0])), "Invalid GPIO mux value at "+pin.id);
      assert(text(mode[1]) && typeof mode[2] === "string", "Invalid GPIO signal or description at "+pin.id);
    }
    for (const use of pin.uses) {
      assert(Array.isArray(use) && pin.modes.some(mode => mode[0]===use[0] && mode[1]===use[1]), "Board assignment does not exist in chip mux table at "+pin.id);
    }
  }
  return { profile, pins, matrix:{...matrix,sites:positions.map(position=>sites.get(position))} };
}

const options = process.argv.slice(4);
const portable = options[0] === "--portable";
const library = options[0] === "--library" ? options[1] : null;
const within = rel => rel && !isAbsolute(rel) && rel !== ".." && !rel.startsWith(".."+sep);

// An optional local library covers both the project file and sources from sidecars.
async function checkLibrary(profile,input,output) {
  if(profile.libraryRoot===undefined)return;
  const base=pathToFileURL(resolve(input));
  const local=(href,id)=>{
    assert(text(href) && !/^(?:[\/\\]|[a-z][\w+.-]*:)/i.test(href.trim()),"Expected a relative library path for "+id);
    const url=new URL(href,base);
    assert(url.protocol==="file:" && !url.host && !url.search,"Expected a local file for "+id);
    return fileURLToPath(url);
  };
  const declared=local(profile.libraryRoot,"libraryRoot");
  const root=library?resolve(library):declared;
  assert((await stat(root)).isDirectory(),"Invalid library folder "+root);
  const physical=await realpath(root);
  const link=path=>{
    const rel=relative(dirname(resolve(output)),path);
    if(isAbsolute(rel))return pathToFileURL(path).href;
    return rel.split(sep).map(encodeURIComponent).join("/")||".";
  };
  for(const source of profile.sources){
    const subpath=relative(declared,local(source.href,source.id));
    assert(within(subpath),"Source "+source.id+" must be a file in "+profile.libraryRoot);
    const file=resolve(root,subpath);
    if(portable){
      source.catalogOnly=true;
      source.href=link(file)+new URL(source.href,base).hash;
      continue;
    }
    delete source.catalogOnly;
    const rel=relative(physical,await realpath(file));
    assert(within(rel) && (await stat(file)).isFile(),
      "Source "+source.id+" must be a file in "+profile.libraryRoot);
    source.href=link(file)+new URL(source.href,base).hash;
  }
  profile.libraryRoot=link(root)+"/";
  if(portable)profile.catalogOnly=true;
  else delete profile.catalogOnly;
}

const labExtensions=[
  ["resourceLab","resources","validateResources"],["assistLab","assist","validateAssist"],
  ["pcbLab","pcb","validatePcb"],["netlistLab","netlist","validateNetlist"]
];

// Every installed chip goes through the same sidecar, source and package checks.
async function loadPacket(input,output) {
  assert(relative(input,output)!=="","Cannot overwrite a chip project with the generated page.");
  const data=JSON.parse((await readFile(input,"utf8")).replace(/^\uFEFF/,""));
  const profile=data.profile;
  for (const [key,name] of Object.entries(profile?.labFiles ?? {})) {
    assert(["ioLab","headerLab","powerLab","peripheralLab","resourceLab","assistLab","pcbLab","netlistLab"].includes(key) && /^[^/:\\]+\.json$/i.test(name),"Expected a lab JSON file next to the project.");
    const {sources=[],...content}=JSON.parse((await readFile(resolve(input,"..",name),"utf8")).replace(/^\uFEFF/,""));
    profile[key]=content;
    for (const source of sources) {
      const existing=profile.sources.find(s=>s.id===source.id);
      assert(!existing || existing.href===source.href,"Conflicting document source "+source.id);
      if(!existing)profile.sources.push(source);
    }
  }
  // A generated page contains the resolved modules and can travel without JSON sidecars.
  if(profile)delete profile.labFiles;
  const packet = validatePacket(data);
  Object.defineProperty(packet,"brandRoot",{value:profile.libraryRoot});
  await checkLibrary(profile,input,output);
  validatePower(packet);
  validatePeripheral(packet);
  for(const [key,name,fn] of labExtensions){
    if(!profile[key])continue;
    const validator=await import("./validate-"+name+".mjs");
    await validator[fn](packet);
  }
  if(profile.ioLab){
    const sourceIds=new Set(profile.sources.map(s=>s.id));
    validateReferences(profile.ioLab.refs,sourceIds,true);
    const populated=new Set(packet.matrix.sites.filter(s=>s[1]!=="NP").map(s=>s[0]));
    for(const [id,d] of Object.entries(profile.ioLab.domains)){
      assert(text(id) && Array.isArray(d.allowed) && unique(d.allowed) &&
        d.allowed.every(v=>text(v)&&/^\d+(\.\d+)?$/.test(v)&&Number(v)>0),"Invalid IO voltage options at "+id);
      assert(d.allowed.length || text(d.note),"Explain unknown IO levels for "+id);
      assert(!d.ball || populated.has(d.ball),"Invalid supply ball for "+id);
    }
    for(const pin of packet.pins){
      const info=profile.ioLab.balls[pin.ball];
      const key=info?.domain;
      assert(key && Array.isArray(profile.ioLab.domains[key]?.allowed),"Missing I/O domain for "+pin.id);
      if(info.note || info.refs)validateReferences(info.refs,sourceIds,true);
    }
  }
  if(profile.headerLab) {
    validateReferences(profile.headerLab.refs,new Set(profile.sources.map(s=>s.id)),true);
    const list=profile.headerLab.pins;
    assert(Array.isArray(list) && list.length===40 && list.every((p,i)=>p.number===i+1),"Expected 40 header positions in physical order.");
    assert(list.every(p=>text(p.reference)&&!(p.reserved&&p.fixed)),"Check fixed and reserved header assignments.");
  }
  const tasks=profile.reviewItems??[];
  assert(Array.isArray(tasks)&&unique(tasks.map(t=>t.id)),"Expected unique review task IDs.");
  for(const item of tasks){
    assert(text(item.id)&&!Object.hasOwn(Object.prototype,item.id)&&text(item.title)&&text(item.detail),"Review tasks need an ID, title and detail.");
    validateReferences(item.refs,new Set(profile.sources.map(s=>s.id)),true);
  }
  return packet;
}

// Resolve marks relative to the checked library, not the generated HTML or the skill directory.
async function loadBrandMark(logo,profile,input) {
  assert(profile.libraryRoot && text(logo) && !isAbsolute(logo) && /^[^:\\?#]+\.png$/i.test(logo),
    "A logo must be a PNG path relative to libraryRoot.");
  const root=await realpath(fileURLToPath(new URL(profile.libraryRoot,pathToFileURL(resolve(input)))));
  const file=await realpath(resolve(root,logo)),rel=relative(root,file);
  assert(rel && !isAbsolute(rel) && rel!==".." && !rel.startsWith(".."+sep),"Logo outside the document library.");
  const meta=await stat(file);
  assert(meta.isFile() && meta.size<=524288,"Use a platform PNG up to 512 KiB.");
  const bytes=await readFile(file);
  assert(bytes.subarray(0,8).toString("hex")==="89504e470d0a1a0a","Invalid platform PNG "+logo);
  return "data:image/png;base64,"+bytes.toString("base64");
}

// Only the top-level project owns the catalog. Missing files are never treated
// as placeholders: leave the file field out intentionally for a future chip.
async function loadCatalog(profile,input,output,brandRoot) {
  const packets=Object.create(null);
  const catalog=profile.workspace;
  if(catalog===undefined)return packets;
  const validId=value=>text(value) && /^[a-z0-9-]+$/.test(value) &&
    value!=="prototype" && !Object.hasOwn(Object.prototype,value);
  assert(validId(catalog?.id) && validId(catalog.primary),"Invalid workspace ID or primary chip ID.");
  const {id,primary,chips}=catalog;
  const brands=catalog.platforms??[];
  assert(Array.isArray(brands)&&brands.every(v=>validId(v?.id)&&text(v.name)&&v.name===v.name.trim()&&
    (v.label===undefined||text(v.label))&&(v.website===undefined||text(v.website)&&new URL(v.website).protocol==="https:")),
    "Platforms require an ID, name and optional HTTPS website.");
  assert(unique(brands.map(v=>v.id))&&unique(brands.map(v=>v.name.toLowerCase())),"Duplicate platform ID or name.");
  const platforms=await Promise.all(brands.map(async({id,name,label,logo,website})=>({
    id,name,label,website,logo,logoData:logo===undefined?undefined:await loadBrandMark(logo,{libraryRoot:brandRoot},input)
  })));
  assert(Array.isArray(chips) && chips.every(chip=>validId(chip?.id) && text(chip.name) && chip.name===chip.name.trim()),
    "Each workspace chip needs a lowercase ID and chip name.");
  assert(unique(chips.map(chip=>chip.id)) && unique(chips.map(chip=>chip.name.toLowerCase())),
    "Workspace chip IDs and names must be unique.");
  for(const chip of chips)assert(chip.platform===undefined||platforms.some(v=>v.id===chip.platform),
    "Unknown platform for "+chip.name);
  const mainChip=chips.find(chip=>chip.id===primary);
  assert(mainChip?.name===profile.chip && mainChip.file===undefined,
    "The primary workspace chip must match profile.chip and omit file.");
  for(const chip of chips){
    if(chip.file===undefined)continue;
    assert(text(chip.file) && /^[^/:\\\u0000-\u001f]+\.json$/i.test(chip.file),
      "Expected a chip JSON file next to the project for "+chip.id);
    try{
      const child=await loadPacket(resolve(dirname(input),chip.file),output);
      assert(child.profile.chip===chip.name,"Expected profile.chip to be "+chip.name);
      delete child.profile.workspace;
      packets[chip.id]=child;
    }catch(error){
      throw new Error("Workspace chip "+chip.id+" ("+chip.file+"): "+error.message);
    }
  }
  profile.workspace={id,primary,platforms,chips:chips.map(({id,name,platform})=>({id,name,platform}))};
  return packets;
}

async function main() {
  const [input, output] = process.argv.slice(2);
  if (!input || !output || resolve(input)===resolve(output)) throw new Error("Usage: node build-workbench.mjs <project.json> <workbench.html> [--portable | --library <local-folder>]");
  assert(!options.length || portable && options.length===1 || library && options.length===2,"Use --portable or --library <local-folder>.");
  const packet=await loadPacket(input,output);
  const chips=await loadCatalog(packet.profile,input,output,packet.brandRoot);
  const packets=[packet,...Object.values(chips)];
  assert(unique(packets.map(({profile:p})=>p.slug)) &&
    unique(packets.map(({profile:p})=>p.storageKey??p.slug+"-board-plan-v1")),
    "Each chip needs its own profile slug and plan storage key.");
  const extensions=labExtensions.filter(([key])=>packets.some(chip=>chip.profile[key]));
  let html = await readFile(new URL("../assets/workbench.template.html",import.meta.url),"utf8");
  const assets = [
    ["WORKSHOP_THEME","workshop.css"],["PIXEL_ART","pixel-art.js"],
    ["WORKSPACE_THEME","workspace.css"],["WORKSPACE_APP","workspace.js"],
    ["WORKSHOP_APP","workshop.js"],["PLAN_DIAGRAM","diagram.js"],
    ["LAB_THEME","design-lab.css"],["DESIGN_LAB","design-lab.js"],["MUX_LAB","mux-lab.js"],
    ["HEADER_THEME","header-lab.css"],["HEADER_LAB","header-lab.js"],
    ["POWER_THEME","power-lab.css"],["POWER_LAB","power-lab.js"],
    ["PERIPHERAL_THEME","peripheral-lab.css"],["PERIPHERAL_LAB","peripheral-lab.js"],
    ["QUEST_THEME","quest.css"],["VERSIONS_LAB","versions.js"],
    ...extensions.flatMap(([,name])=>[[name.toUpperCase()+"_THEME",name+"-lab.css"],[name.toUpperCase()+"_LAB",name+"-lab.js"]])
  ];
  const sources = await Promise.all(assets.map(([,name]) => readFile(new URL("../assets/"+name,import.meta.url),"utf8")));
  for (const [index,[marker]] of assets.entries()) {
    const slot = "/* "+marker+" */";
    assert(html.includes(slot),"Missing template slot "+marker);
    html = html.replace(slot,()=>sources[index]);
  }
  for (const [id, value] of [["workbench-profile",packet.profile],["pin-data",packet.pins],["ball-data",packet.matrix],["chip-packets",chips]]) {
    const token = "<!-- DATA:"+id+" -->";
    assert(html.includes(token),"Missing template token "+id);
    html = html.replace(token,()=>'<script type="application/json" id="'+id+'">'+asJson(value)+'</script>');
  }
  await writeFile(output,html,"utf8");
  console.log("Generated "+resolve(output)+" with "+packet.pins.length+" GPIOs and "+packet.matrix.sites.length+" package positions.");
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
