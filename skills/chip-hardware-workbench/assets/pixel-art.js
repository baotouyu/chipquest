// All artwork is drawn on a low-resolution grid so the offline page needs no image requests.
function pixelTools(canvas) {
  const ctx=canvas.getContext("2d");
  ctx.imageSmoothingEnabled=false;
  function rect(x,y,w,h,color) {
    ctx.fillStyle=color;
    ctx.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));
  }
  function line(x,y,u,v,color,size=1) {
    const steps=Math.max(Math.abs(x-u),Math.abs(y-v),1);
    for (let i=0;i<=steps;i++) rect(x+(u-x)*i/steps,y+(v-y)*i/steps,size,size,color);
  }
  function box(x,y,w,h,fill,edge,light,shadow) {
    rect(x+1,y,w-2,h,edge);
    rect(x,y+1,w,h-2,edge);
    rect(x+1,y+1,w-2,h-2,fill);
    rect(x+2,y+1,w-4,1,light);
    rect(x+1,y+2,1,h-4,light);
    rect(x+2,y+h-2,w-4,1,shadow);
    rect(x+w-2,y+2,1,h-4,shadow);
  }
  const plus=(x,y,c)=>{rect(x-1,y,3,1,c);rect(x,y-1,1,3,c)};
  return {ctx,rect,line,box,plus};
}

function workshopScene(canvas) {
  const {rect:r,box:b,line:l,plus,ctx}=pixelTools(canvas);
  const ink="#201e40", deep="#171932", lilac="#a795df", cream="#fff1b7";
  let seed=74;
  function random(n) {
    seed=seed*16807%2147483647;
    return Math.floor(n*seed/2147483647);
  }
  r(0,0,538,116,"#292644");
  // The sky, sun, distant roofs and antennae are visible through the workshop window.
  const sky=["#564999","#6758b2","#7766cc","#9174d5","#a87bda","#bc85d8","#d98bd1","#ee92be","#fca499","#ffbd85","#ffd38d"];
  for(let i=0;i<sky.length;i++) r(175,i*7,363,7,sky[i]);
  for(let i=0;i<42;i++){
    const x=180+random(350), y=2+random(33);
    if(i%11===0) plus(x,y,"#ffe9bc");
    else r(x,y,1,1,i%3?cream:"#baa9ed");
  }
  for(let y=-14;y<=14;y++){
    const dx=Math.round(Math.sqrt(196-y*y));
    r(323-dx,41+y,dx*2+1,1,y<5?"#fff1ad":"#ffda91");
  }
  function cloud(x,y,len,top,bottom) {
    r(x,y,len,2,top); r(x+4,y+2,len-10,1,bottom);
    r(x+10,y-2,len-23,2,top); r(x+14,y-4,Math.floor(len*.31),2,top);
    r(x+17,y-5,Math.floor(len*.15),1,top);
    r(x+1,y+4,12,1,bottom);r(x+len+3,y,7,1,top);
  }
  cloud(246,28,49,"#d896e0","#b174d0");
  cloud(342,20,51,"#c092ea","#a682d9");
  cloud(285,45,34,"#ffc7a0","#f999ad");
  cloud(318,51,48,"#ffcb92","#f69b9b");
  cloud(408,28,45,"#f499cb","#db89ce");
  cloud(206,39,57,"#ffaac3","#dd83c0");
  for(let x=174;x<538;x++) {
    const y=Math.round(57+6*Math.sin(x/24)+3*Math.sin(x/9)+1.2*Math.cos(x/4));
    r(x,y,1,78-y,"#a270af");
  }
  for (let x=178;x<538;) {
    const w=4+random(11),y=51+random(17);
    r(x,y,w,83-y,"#665395");
    r(x+1,y,w-1,1,"#9366a4");
    if (random(3)===0) {r(x+3,y-8,1,8,"#665395");r(x+3,y-9,1,1,"#ffbf86")}
    for(let j=x+2;j<x+w-1;j+=3) for(let k=y+3;k<74;k+=4) {
      r(j,k,1,2,random(3)?"#ac81be":"#ffc98a");
    }
    x+=w+1;
  }
  for(let x=178;x<538;){
    const w=7+random(10),y=60+random(13);
    r(x,y,w,84-y,"#443d73"); r(x+1,y+1,w-1,1,"#634b8e");
    for(let j=x+2;j<x+w-1;j+=3) if(random(2))r(j,y+4,2,2,"#ffac90");
    x+=w+1;
  }
  for(const x of [224,277,368,449,506]){
    r(x,0,4,82,ink);r(x+4,0,1,82,"#83548b");r(x,0,1,82,"#4b4578");
  }
  r(180,74,356,6,ink);r(180,74,356,1,"#aa6d8c");
  r(180,80,358,11,"#403464");r(180,80,358,1,"#b3739d");
  for(let i=0;i<4;i++)r(180,83+i*2,350,1,"#352e56");
  // Bench top and edge.
  r(164,87,374,29,"#a05b63");r(164,87,374,2,"#ffb77b");
  r(164,90,374,16,"#c98070");r(164,107,374,9,"#713d57");
  r(164,106,374,2,"#ffc488");r(164,109,374,2,"#8c505e");r(164,113,374,3,"#462c50");
  for(let i=0;i<66;i++) r(175+random(350),90+random(16),3+random(28),1,random(2)?"#ac6567":"#eb9c79");
  // Planters and foreground shelves.
  function plant(x,y,s) {
    const leaf=["#244760","#286572","#368675","#52b78c","#8ee494"];
    r(x-s-2,y,s*2+4,2,"#7e4d60");
    b(x-s,y-s-2,s*2,s+3,"#cd645a",ink,"#ffd481","#984558");
    b(x-s-1,y-s-4,2*s+2,5,"#f0835b",ink,"#ffc37b","#ac4a51");
    for(const [dx,dy] of [[-7,-5],[8,-6],[-5,-10],[6,-11],[1,-12],[-9,-2],[9,-1],[1,-6]]) {
      const u=x+Math.round(dx*s/6),v=y-s-3+Math.round(dy*s/6);
      l(x,y-s-4,u,v,ink,3);
      l(x,y-s-5,u,v,leaf[1],2);
      r(u-1,v-1,5,4,ink);r(u,v,4,3,leaf[2+random(2)]);r(u+1,v-1,3,1,leaf[4]);
    }
  }
  r(463,0,75,88,"#2d254d");r(465,2,73,42,"#403261");
  [0,32,62].forEach(y=>{r(460,y,78,4,ink);r(460,y,78,1,"#ad6582");r(461,y+1,77,1,"#68436e")});
  for(const [x,h,w,c] of [[468,19,6,"#7266ad"],[474,25,5,"#e08c65"],[480,23,7,"#5b98a2"],[488,18,6,"#aca1dd"],[497,24,5,"#8961aa"]]){
    b(x,32-h,w,h,c,ink,"#ffc798","#433562");r(x+1,28,w-2,1,cream);
  }
  plant(519,31,6);
  for(let i=0;i<3;i++){
    b(470+i*19,43,18,19,"#755882",ink,"#ab7897","#493864");r(475+i*19,48,8,4,"#dfb58e");r(477+i*19,49,4,1,ink);
  }
  for (let i=0;i<3;i++){
    const x=257+i*2,y=82-i*5;
    b(x,y,34-i*4,6,["#6760a9","#984c62","#3d8086"][i],ink,"#e8a580","#694864");
    r(x+4,y+2,27-i*4,2,"#efbc84");
  }
  plant(275,72,7);
  // Coiled leads and equipment, shaded like a 16-bit console background.
  for(const [x,y,w] of [[315,82,33],[440,83,34],[468,91,25]]){
    r(x,y,w,2,deep);r(x-2,y+1,2,6,deep);r(x-1,y+7,w+5,2,deep);r(x+w+3,y+8,2,4,deep);
  }
  r(335,90,98,6,"#864d5f");
  b(353,82,53,10,"#777194",deep,"#e9ba96","#4f456f");
  b(346,87,65,6,"#c38979",deep,"#ffd592","#825369");
  b(348,22,79,64,"#ae7781",deep,"#ffdb9a","#663e61");
  b(339,21,79,65,"#f2bb87",deep,"#ffedbb","#bf7762");
  r(342,26,2,51,"#ffdf9c");
  for(let i=0;i<4;i++) r(420,33+i*4,5,2,"#5d3c5b");
  b(345,26,66,48,"#705367",ink,"#a26d68","#ffdd9e");
  b(348,29,60,41,"#20354b",deep,"#345071","#504166");
  r(351,32,54,34,"#264459");r(353,33,50,30,"#24505b");
  for(let i=0;i<15;i++)r(352,34+i*2,52,1,"#294959");
  // Tiny smiling terminal mascot.
  const face="#8ff5bc";
  for (const x of [365,385]){
    r(x+1,42,5,9,face);r(x,44,7,6,face);r(x+2,43,2,2,"#f2ffe1");
  }
  r(374,54,2,2,face);r(382,54,2,2,face);r(376,56,6,2,face);
  r(360,52,5,2,"#eb999b");r(392,52,5,2,"#eb999b");
  plus(399,38,face);plus(358,59,"#70c8ae");r(352,33,10,1,"#5d9292");r(352,34,1,6,"#5d9292");
  for(let j=0;j<7;j++)r(349+j*3,77,1,4,"#865168");
  b(396,76,12,6,"#93616a",ink,"#d28974","#72445e");r(399,78,5,2,face);
  // Keyboard.
  r(329,101,90,3,"#965360");
  for(let i=0;i<10;i++){
    const x=338-Math.floor(i*.5);
    r(x,92+i,71+i,1,ink);
    if(i>0 && i<9)r(x+1,92+i,69+i,1,i>=8?"#956079":"#e1a784");
  }
  for(let y=0;y<3;y++) for(let x=0;x<14;x++) {
    if(y===2 && x>=4 && x<10) continue;
    r(340+x*5-y,93+y*2,4,2,ink);
    r(340+x*5-y,93+y*2,4,1,x===13?"#f2895e":"#fff2c4");
  }
  r(358,97,29,2,"#524167");r(358,97,29,1,cream);
  // Scope, probe, iron stand.
  b(432,62,32,29,"#7485ab",deep,"#b1d0d5","#484b7e");
  b(435,65,25,14,"#19374c",deep,"#38466c","#92afc6");
  for(let i=0;i<2;i++) {
    const x=437+10*i;
    l(x,74,x+3,74,face);l(x+3,74,x+3,69,face);l(x+3,69,x+8,69,face);l(x+8,69,x+8,74,face);
  }
  for(let i=0;i<3;i++)b(436+i*8,82,5,5,"#f5c484",ink,"#fff8b7","#ae6870");
  b(470,87,36,7,"#434066",ink,"#9c86b2","#473b66");
  l(479,84,484,75,ink,4);l(479,84,484,75,lilac,2);
  l(470,88,495,67,ink,4);l(470,88,495,67,"#a3bad5",2);
  l(483,75,497,63,ink,6);l(484,75,498,63,"#f59c55",4);
  l(485,75,498,64,cream);l(498,64,507,67,ink,2);
  l(507,67,507,85,ink,2);l(508,85,531,85,ink,2);
  plant(523,93,8);
  // A small dev board with plated through-holes, leads, and chip.
  b(428,96,43,10,"#277066",ink,"#7acc96","#285362");
  for(let x=432;x<470;x+=4)r(x,98,2,1,"#fed778");
  r(440,98,14,6,ink);r(442,99,10,3,"#504160");r(455,101,5,2,"#dfb673");r(427,98,6,5,"#abb9cb");
  b(300,87,10,11,"#b47f77",ink,"#f3a785","#874b5f");
  b(289,80,16,20,"#f5be72",ink,"#fff0bb","#e77c54");
  r(292,81,10,2,"#653852");plus(296,91,"#fff3b4");
  l(294,76,292,73,"#fed7ba");l(292,73,296,69,"#fed7ba");
  l(299,75,301,72,"#ffe5bd");l(301,72,300,70,"#ffe5bd");
  // Fade the scenery into the text side of the panel.
  const gradient=ctx.createLinearGradient(152,0,282,0);
  gradient.addColorStop(0,"#292644");gradient.addColorStop(.42,"#292644f2");gradient.addColorStop(1,"#29264400");
  ctx.fillStyle=gradient;ctx.fillRect(0,0,282,116);
  for(let i=0;i<44;i++) {
    const x=random(230), y=random(116);
    if(x<184 && y>9 && y<109)continue;
    r(x,y,1,1,i%3?"#625584":"#9482b3");
  }
  plus(202,23,"#f1ac7c");plus(232,67,"#fcddad");plus(184,13,"#8061ad");
}

let blinkTimer;
function animateTerminal(canvas) {
  clearTimeout(blinkTimer);
  if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  const {ctx,rect}=pixelTools(canvas);
  const eyes=ctx.getImageData(364,42,29,9);
  function blink() {
    if(!canvas.isConnected || activeView!=="overview")return;
    if(!document.hidden) {
      for(const x of [364,384]){
        rect(x,42,9,9,"#24505b");
        for(let y=42;y<=50;y+=2)rect(x,y,9,1,"#294959");
        rect(x+1,48,7,2,"#8ff5bc");
      }
    }
    blinkTimer=setTimeout(()=>{
      ctx.putImageData(eyes,364,42);
      blinkTimer=setTimeout(blink,5350);
    },135);
  }
  blinkTimer=setTimeout(blink,3200);
}

function sprite(name,size=26) {
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=24;
  const {rect:r,line:l,box:b,plus}=pixelTools(canvas);
  const ink="#282544", paper="#fff4cb", teal="#54ceb3", green="#217a76", gold="#ffbe51", amber="#bb6635";
  const purple="#a38cee", blue="#599ed9", shade="#584c8f", coral="#f57d71";
  function chip(x,y,w,main,side) {
    for(let i=2;i<w-1;i+=3) {
      for(const [u,v,dx,dy] of [[x+i,y-2,2,3],[x+i,y+w-1,2,3],[x-2,y+i,3,2],[x+w-1,y+i,3,2]]) {
        r(u,v,dx,dy,ink);r(u,v,dx-1,dy-1,gold);
      }
    }
    b(x,y,w,w,main,ink,paper,side);
  }
  switch(name) {
    case "pine":
      for(const [x,y,u,v] of [[10,9,3,5],[10,9,6,1],[11,9,12,0],[12,9,18,2],[13,9,20,5]]){
        l(x,y,u,v,ink,3);l(x+1,y,u+1,v+1,teal);
      }
      r(5,8,14,14,ink);r(4,10,16,10,ink);r(7,7,10,16,ink);
      r(6,9,12,12,gold);r(5,11,14,8,gold);r(8,8,8,14,gold);
      r(16,10,2,10,"#f3903d");r(7,20,10,1,amber);r(8,21,8,1,amber);
      r(7,10,2,2,paper);r(10,9,4,1,paper);
      r(8,13,2,3,ink);r(14,13,2,3,ink);r(11,17,2,1,ink);
      r(6,16,2,1,coral);r(16,16,2,1,coral);break;
    case "home":
      l(2,11,11,2,ink,2);l(12,2,21,11,ink,2);
      r(4,11,16,10,ink);r(6,11,12,8,paper);
      for(let j=0;j<7;j++)r(11-j,5+j,2+2*j,1,coral);
      r(10,14,4,7,ink);break;
    case "map":
      chip(4,4,16,teal,green);
      b(7,7,10,10,"#424263",ink,"#7771a1","#353153");r(9,9,2,2,paper);r(16,16,2,2,paper);break;
    case "peripheral":
      for(let i=0;i<3;i++){
        const y=i*6+5;
        l(5,y,11,y,ink,2);l(11,y,14,y-3,ink,2);l(14,y-3,19,y-3,ink,2);
        b(1,y-2,6,6,teal,ink,paper,green);b(17,y-4,6,6,gold,ink,paper,amber);
      }
      b(9,8,6,7,purple,ink,paper,shade);break;
    case "list":
      b(1,8,22,13,"#716595",ink,"#d0b5ed","#514573");
      for(let j=0;j<2;j++) for(let i=0;i<4;i++){
        const x=3+i*5,y=3+j*7;
        r(x,y,4,8,ink);r(x+1,y+1,2,6,gold);r(x+1,y+1,1,5,paper);
      }
      r(4,19,2,1,gold);break;
    case "planner":
      l(11,4,11,13,ink,2);l(5,12,18,12,ink,2);r(5,12,2,6,ink);r(17,12,2,6,ink);
      b(6,1,12,9,purple,ink,paper,shade);b(0,15,11,8,teal,ink,paper,green);b(13,15,11,8,gold,ink,paper,amber);break;
    case "power":
      for(let y=0;y<18;y++){
        const x=y<9?11-Math.floor(y*.7):11+Math.floor((17-y)*.7);
        r(x-2,y+3,6,1,ink);r(x-1,y+3,4,1,gold);
      }
      r(4,11,16,3,ink);r(5,11,14,1,gold);break;
    case "timing":
      b(3,4,18,17,blue,ink,paper,shade);r(6,7,12,11,paper);r(11,8,2,6,ink);r(12,12,4,2,ink);r(9,2,6,2,ink);break;
    case "boot":
      b(3,3,18,18,teal,ink,paper,green);
      for(let i=0;i<6;i++)r(9+i,6+i,1,12-2*i,ink);
      break;
    case "book":case "guidance":
      b(4,3,16,19,purple,ink,paper,shade);r(7,4,1,14,ink);r(7,18,11,2,paper);r(10,7,7,3,paper);r(13,17,3,6,coral);break;
    case "folder":
      b(2,4,10,10,gold,ink,paper,amber);b(1,7,22,14,gold,ink,paper,amber);
      r(4,10,16,2,paper);b(2,11,21,10,gold,ink,paper,amber);break;
    case "find":
      b(3,2,14,14,blue,ink,"#b1edff","#5286c2");r(6,5,8,8,paper);r(7,6,5,3,"#addff4");l(14,14,20,20,ink,4);l(16,15,21,20,coral,2);break;
    default:
      b(5,2,15,20,paper,ink,"#ffffff","#dfc9a7");
      r(8,6,8,2,ink);r(8,10,6,1,ink);r(8,13,8,1,ink);
      r(3,15,12,5,ink);r(4,16,10,3,name==="xlsx"?teal:name==="pdf"?coral:blue);
  }
  return '<img class="sprite" alt="" width="'+size+'" height="'+size+'" src="'+canvas.toDataURL()+'">';
}

function pixelWord(canvas,word) {
  const chars={
    "0":"0e11131519110e","1":"040c040404040e","2":"1e01010e10101f","3":"1e01010e01011e",
    "4":"02060a121f0202","5":"1f10101e01011e","6":"0f10101e11110e","7":"1f010204080808",
    "8":"0e11110e11110e","9":"0e11110f01011e",
    "A":"0e11111f111111","B":"1e11111e11111e","C":"0f10101010100f","D":"1e11111111111e",
    "E":"1f10101e10101f","F":"1f10101e101010","G":"0f10101711110f","H":"1111111f111111",
    "I":"0e04040404040e","J":"0702020212120c","K":"11121418141211","L":"1010101010101f",
    "M":"111b1515111111","N":"11191513111111","O":"0e11111111110e","P":"1e11111e101010",
    "Q":"0e11111115120d","R":"1e11111e141211","S":"0f10100e01011e","T":"1f040404040404",
    "U":"1111111111110e","V":"11111111110a04","W":"11111115151b11","X":"11110a040a1111",
    "Y":"11110a04040404","Z":"1f01020408101f","-":"0000001f000000"," ":"00000000000000"
  };
  const keys=[...word.toUpperCase()];
  if (keys.length>13 || keys.some(c=>!chars[c])) {
    canvas.replaceWith(document.createTextNode(word));
    return;
  }
  canvas.width=keys.length*12-2;canvas.height=15;
  const {rect}=pixelTools(canvas);
  for (const offset of [1,0]) keys.forEach((key,i)=>{
    for(let y=0;y<7;y++) {
      const bits=parseInt(chars[key].slice(2*y,2*y+2),16);
      for(let x=0;x<5;x++) if ((bits>>(4-x))&1) {
        rect(i*12+x*2,y*2+offset,2,2,offset?"#d08b69":i<2?"#ffcf72":"#fff6dc");
      }
    }
  });
}
