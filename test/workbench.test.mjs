import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, rmSync, realpathSync, mkdirSync, cpSync, copyFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = fileURLToPath(new URL("../",import.meta.url));
const builder = join(root,"skills/chip-hardware-workbench/scripts/build-workbench.mjs");
const input = join(root,"doc/方案初稿/RK3568-workbench.json");
const read = file => readFileSync(file,"utf8").replaceAll("\r\n","\n");
const profile = html => JSON.parse(html.match(/id="workbench-profile">(.+?)<\/script>/)[1]);

function scratch(t){
  const dir = mkdtempSync(join(tmpdir(),"chipquest-test-"));
  const created=realpathSync(dir);
  t.after(()=>{
    assert.equal(realpathSync(dir),created);
    assert.equal(dirname(created),realpathSync(tmpdir()));
    rmSync(created,{recursive:true,force:true});
  });
  return dir;
}
function run(source,out,...flags){
  return spawnSync(process.execPath,[builder,source,out,...flags],{encoding:"utf8"});
}
test("portable HTML is reproducible without a local library or user settings", t=>{
  const dir=scratch(t),out=join(dir,"index.html");
  const dest=join(dir,"doc/方案初稿");
  mkdirSync(dest,{recursive:true});
  for(const file of readdirSync(dirname(input)).filter(name=>name.endsWith(".json"))){
    copyFileSync(join(dirname(input),file),join(dest,file));
  }
  const art="doc/参考文档/平台标识";
  cpSync(join(root,art),join(dir,art),{recursive:true});
  const fresh=run(join(dest,"RK3568-workbench.json"),out,"--portable");
  assert.equal(fresh.status,0,fresh.stderr);
  const html = read(out);
  assert.equal(html===read(join(root,"index.html")),true,"Rebuild index.html with npm run build");
  assert.doesNotMatch(html,/file:\/\/\/[a-z]:|[a-z]:[\\/]Users[\\/]/i);
  const p = profile(html);
  assert.equal(p.storageKey,"pineapple-brew-rk3568-board-plan-v1");
  assert.equal(p.catalogOnly,true);
  assert.ok(p.sources.length>=15 && p.sources.every(s=>s.catalogOnly || /^https:/.test(s.href)));
  assert.ok(p.workspace.platforms.every(v=>!v.logo||v.logoData.startsWith("data:image/png;base64,")));
  for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Function(m[1]);
});
function sample(dir){
  const file=join(dir,"sample.json");
  const packet = {
    profile:{chip:"Sample",slug:"sample",libraryRoot:"./",modules:[],
      package:{title:"Demo",spec:"1 pin",orientation:"top"},
      sources:[{id:"guide",title:"Manual",href:"manual.pdf"}]},
    pins:[],matrix:{rows:["A"],columns:[1],sites:[["A1","VSS",[]]]}
  };
  writeFileSync(file,JSON.stringify(packet));
  return {file,packet};
}
test("strict mode requires source files and local mode resolves the mapped library", t=>{
  const dir=scratch(t), {file}=sample(dir),out=join(dir,"work.html");
  assert.notEqual(run(file,out).status,0);
  const docs=scratch(t);
  writeFileSync(join(docs,"manual.pdf"),"sample");
  const result=run(file,out,"--library",docs);
  assert.equal(result.status,0,result.stderr);
  const p=profile(read(out));
  assert.ok(!p.sources[0].catalogOnly);
  assert.equal(resolve(dir,decodeURIComponent(p.sources[0].href)),join(docs,"manual.pdf"));
});
test("catalog mode keeps source boundaries and rejects incorrect platform references", t=>{
  const dir=scratch(t), {file,packet}=sample(dir),out=join(dir,"out.html");
  packet.profile.sources[0].href="../manual.pdf";
  writeFileSync(file,JSON.stringify(packet));
  assert.match(run(file,out,"--portable").stderr,/must be a file in/);
  packet.profile.sources[0].href="manual.pdf";
  packet.profile.workspace={id:"workshop",primary:"sample",chips:[{id:"sample",name:"Sample",platform:"unknown"}]};
  writeFileSync(file,JSON.stringify(packet));
  assert.match(run(file,out,"--portable").stderr,/Unknown platform/);
});
