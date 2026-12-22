// Layout and drawing are shared by the interactive plan and its offline PNG.
const canvasWidth=940, cardWidth=264, cardHeight=56, planLimit=60;
const baseHeight=660, rowPitch=70, edgeMargin=24;
const maxPlanHeight=baseHeight+(planLimit/2-9)*rowPitch;
let canvasHeight=baseHeight;
const planInk="#2c2949";
const planColors={
  memory:["#e0f7ef","#a0decc","#268775"],
  network:["#e1f1ff","#a9d3f2","#4379b4"],
  usb:["#eae5ff","#c7b6f3","#7560b9"],
  display:["#ffe9db","#ffc6a2","#c36a44"],
  control:["#f9e5ef","#efb7d2","#af557c"],
  power:["#fff2c9","#f4d389","#a67325"],
  general:["#efedf8","#cccae0","#665888"],
  conflict:["#ffdddc","#ff9d8f","#b5323e"]
};
const moduleStyles=[
  [/DDR|SDRAM|\bRAM\b/i,"memory","ram",0],
  [/EMMC|FLASH|FSPI/i,"memory","chip",1],
  [/SDMMC|microSD|TF 卡/i,"memory","sd",2],
  [/RJ45|以太|千兆|GMAC|ETH\d/i,"network","lan",3],
  [/WI-?FI|无线|蓝牙|WLAN|SDIO/i,"network","wifi",4],
  [/UART|串口|调试/i,"network","terminal",5],
  [/供电|电源|RK80\d|PMIC|USB-C 5/i,"power","bolt",15],
  [/OTG|烧录/i,"usb","usb",6],
  [/USB3|USB 3/i,"usb","usb",7],
  [/USB/i,"usb","usb",8],
  [/HDMI|LCD|EDP|LVDS/i,"display","screen",9],
  [/DSI|显示/i,"display","panel",10],
  [/CSI|摄像|CAM|CIF/i,"display","camera",11],
  [/音频|I2S|PDM|SPDIF|AUDIO/i,"display","audio",12],
  [/扩展|GPIO|排针/i,"control","pins",13],
  [/复位|RESET|MASKROM|按键/i,"control","key",14],
  [/RTC|电池/i,"power","battery",16],
  [/FAN|风扇/i,"power","fan",17]
];
function blockStyle(block) {
  const name=block.title+" "+block.links.map(link=>link.key).join(" ");
  const [,kind,iconName,order]=moduleStyles.find(([pattern])=>pattern.test(name)) ?? [null,"general","chip",18];
  return {kind,iconName,order};
}
const blockWidth=block=>block.compact ? 175 : cardWidth;
const blockHeight=block=>block.compact ? 66 : cardHeight;

const chipWidth=172, chipHeight=184, chipMargin=6;
// A null position tracks the centre as the board grows. Manual positions use diagram units.
let chipPosition=null;
function chipBox() {
  const {x,y}=chipPosition ?? {x:(canvasWidth-chipWidth)/2,y:Math.round((canvasHeight-chipHeight)/2)};
  return {x,y,width:chipWidth,height:chipHeight};
}
function boundChip(x,y,height=canvasHeight) {
  return {x:Math.max(chipMargin,coord(x,canvasWidth-chipWidth-chipMargin)),
    y:Math.max(chipMargin,coord(y,height-chipHeight-chipMargin))};
}
function readChipPosition(position) {
  if(position==null)return null;
  if(!Number.isFinite(position.x) || !Number.isFinite(position.y))throw new Error("主控位置无效。");
  return boundChip(position.x,position.y,maxPlanHeight);
}

function gridPosition(index,count=planBlocks.length) {
  const slots=Math.ceil(count/2);
  const right=index>=slots;
  const rows=right ? count-slots : slots;
  const offset=right ? index-slots : index;
  const height=Math.max(baseHeight,baseHeight+(slots-9)*rowPitch);
  return {x:right ? canvasWidth-cardWidth-edgeMargin : edgeMargin,
    y:Math.round((height-cardHeight-(rows-1)*rowPitch)/2)+offset*rowPitch};
}

function arrangeBlocks(blocks) {
  const sorted=blocks.map(block=>({block,order:blockStyle(block).order})).sort((a,b)=>a.order-b.order);
  sorted.forEach(({block},index)=>{
    delete block.compact;
    Object.assign(block,gridPosition(index,blocks.length));
  });
  return blocks;
}
function legacySlot(block,index) {
  const row=Math.floor(index/4);
  const oldY=row<6 ? [15,119,223,391,495,583][row] : 675+(row-6)*90;
  return block.x===[16,207,557,748][index%4] && block.y===oldY;
}
function nextPosition() {
  const near=(a,b)=>Math.abs(a-b)<cardHeight+7;
  for(let row=0;row<planLimit/2;row++) {
    for(const x of [edgeMargin,canvasWidth-cardWidth-edgeMargin]) {
      const y=22+row*rowPitch;
      if(!planBlocks.some(block=>x<block.x+blockWidth(block)+4 && x+cardWidth+4>block.x && near(block.y,y))) return {x,y};
    }
  }
  return {x:edgeMargin,y:maxPlanHeight-cardHeight-12};
}

const blockIcons=new Map();
function blockIcon(name) {
  if(blockIcons.has(name))return blockIcons.get(name);
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=24;
  const {rect:r,box:b,line:l,plus}=pixelTools(canvas);
  const ink=planInk,paper="#fff9df",gold="#ffca5d",green="#3ba48e",mint="#8befb9",blue="#63b9f3",
    deep="#464576",metal="#bac2dd",orange="#ee8552",red="#f57882",purple="#b495ed";
  const pcb=(x,y,w,h)=>b(x,y,w,h,green,ink,mint,"#277269");
  const socket=(x,y,w,h,c)=>b(x,y,w,h,c,ink,paper,deep);
  switch(name){
    case "ram":
      pcb(1,5,22,14);
      for(let i=0;i<3;i++)socket(3+i*6,8,5,7,deep);
      for(let i=0;i<9;i++)r(3+i*2,17,1,2,gold);
      break;
    case "sd":
      socket(5,2,15,20,blue);r(5,2,3,3,ink);r(5,2,2,2,"#e0f7ef");
      for(let i=0;i<4;i++)r(9+i*2,4,1,5,gold);
      r(7,12,11,6,paper);r(8,14,6,1,deep);r(8,16,8,1,deep);break;
    case "lan":
      socket(2,4,20,16,metal);r(5,8,14,8,ink);r(9,15,6,3,ink);
      for(let x=6;x<=18;x+=2)r(x,9,1,3,gold);
      r(4,6,4,1,green);r(16,6,4,1,orange);break;
    case "wifi":
      for(let i=0;i<3;i++){
        const start=2+i*3,y=3+5*i;
        l(start,y+3,start+3,y,ink,2);l(19-i*3,y+3,16-i*3,y,ink,2);
        r(start+3,y,14-i*6,3,ink);r(start+3,y+1,14-i*6,1,blue);
      }
      socket(10,18,5,4,blue);break;
    case "terminal":
    case "screen":
    case "panel":
      if(name==="screen"){r(10,16,4,4,ink);r(6,20,12,2,ink)}
      if(name==="panel"){r(8,16,8,6,ink);r(9,17,6,4,gold)}
      socket(1,3,22,15,name==="terminal"?purple:orange);
      r(4,6,16,9,ink);
      if(name==="terminal"){
        l(6,8,8,10,mint);l(8,10,6,12,mint);r(11,12,6,1,mint);
      } else {
        r(5,7,14,7,blue);r(5,12,14,2,"#4986c0");
        l(7,11,10,8,paper);l(9,11,12,8,paper);r(15,8,2,2,gold);
      }break;
    case "camera":
      r(8,4,9,4,ink);socket(2,6,20,14,orange);r(5,8,3,2,paper);
      b(9,8,9,9,blue,ink,paper,deep);r(12,11,3,3,ink);r(11,10,2,2,paper);break;
    case "audio":
      l(3,13,3,8,ink,3);l(3,8,8,3,ink,3);r(8,3,8,3,ink);
      l(14,3,19,8,ink,3);r(19,8,3,7,ink);
      socket(1,11,8,10,red);socket(15,11,8,10,red);break;
    case "usb":
      socket(6,1,12,10,metal);r(9,4,2,3,ink);r(13,4,2,3,ink);
      socket(4,9,16,12,purple);r(10,20,4,3,ink);
      r(11,11,2,7,paper);r(8,14,7,2,paper);r(8,12,1,3,paper);break;
    case "bolt":
      for(let i=0;i<9;i++){
        r(10-Math.floor(i/2),2+i,7,1,ink);r(11-Math.floor(i/2),3+i,5,1,gold);
        r(11-Math.floor(i/2),13+i,6,1,ink);r(12-Math.floor(i/2),12+i,4,1,gold);
      }
      r(5,10,14,4,ink);r(6,11,12,2,gold);break;
    case "fan":
      socket(2,2,20,20,metal);
      for(let i=0;i<4;i++){
        const c=canvas.getContext("2d");c.save();c.translate(12,12);c.rotate(i*Math.PI/2);
        r(-1,-7,5,5,deep);r(1,-6,4,3,"#8278b1");r(-2,-4,3,3,ink);c.restore();
      }
      socket(10,10,4,4,gold);break;
    case "battery":
      r(8,2,8,4,ink);socket(5,5,14,17,green);r(8,7,8,12,ink);
      for(let j=0;j<3;j++)r(9,10+j*3,6,2,mint);
      break;
    case "pins":
      socket(1,5,22,15,deep);
      for(let i=0;i<5;i++)for(let j=0;j<2;j++)socket(3+i*4,6+j*6,4,5,gold);
      break;
    case "key":
      pcb(2,10,20,10);socket(4,7,16,10,metal);socket(7,4,10,9,red);break;
    default:
      for(let i=0;i<5;i++) {
        r(5+i*3,2,2,20,ink);r(2,5+i*3,20,2,ink);
        r(5+i*3,3,1,18,gold);r(3,5+i*3,18,1,gold);
      }
      socket(4,4,16,16,deep);r(7,7,2,2,paper);r(9,14,7,1,metal);
  }
  blockIcons.set(name,canvas);
  return canvas;
}

function boxFor(block) {
  return {x:block.x,y:block.y,width:blockWidth(block),height:blockHeight(block)};
}
function insideShape(point,box) {
  return point.x>box.x && point.x<box.x+box.width && point.y>box.y && point.y<box.y+box.height;
}
function hitsShape(a,b,box) {
  return Math.max(a.x,b.x)>box.x && Math.min(a.x,b.x)<box.x+box.width &&
    Math.max(a.y,b.y)>box.y && Math.min(a.y,b.y)<box.y+box.height;
}
// Path through the available horizontal and vertical gaps when a card has been moved.
function detour(start,end,boxes) {
  if(boxes.some(box=>insideShape(start,box)||insideShape(end,box)))return null;
  const axis=(points,limit)=>[...new Set(points.filter(value=>value>=0 && value<=limit))].sort((a,b)=>a-b);
  const xs=axis([start.x,end.x,...boxes.flatMap(box=>[box.x,box.x+box.width])],canvasWidth);
  const ys=axis([start.y,end.y,...boxes.flatMap(box=>[box.y,box.y+box.height])],canvasHeight);
  const width=xs.length;
  const key=point=>ys.indexOf(point.y)*width+xs.indexOf(point.x);
  const pointAt=index=>({x:xs[index%width],y:ys[Math.floor(index/width)]});
  const origin=key(start),goal=key(end);
  const queue=[origin],prev=new Map([[origin,null]]);
  for(let i=0;i<queue.length;i++){
    const current=queue[i];
    if(current===goal) {
      const path=[];
      for(let n=goal;n!==null;n=prev.get(n)){
        const point=pointAt(n);
        if(path.length>1 && ((path[0].x===point.x && path[1].x===point.x) ||
            (path[0].y===point.y && path[1].y===point.y)))path.shift();
        path.unshift(point);
      }
      return path;
    }
    const a=pointAt(current);
    for(const step of [1,-1,width,-width]){
      const next=current+step;
      if(next<0 || next>=width*ys.length || prev.has(next))continue;
      const b=pointAt(next);
      if(a.x!==b.x && a.y!==b.y)continue;
      if(boxes.some(box=>hitsShape(a,b,box)))continue;
      queue.push(next);
      prev.set(next,current);
    }
  }
  return null;
}
function diagramWires() {
  const core=chipBox();
  const nodes=new Map(planBlocks.map(block=>[block.id,boxFor(block)]));
  const sides=new Map();
  const links=planBlocks.map(block=>{
    const box=nodes.get(block.id);
    const source=nodes.get(block.parent)??core;
    const right=box.x+box.width/2>source.x+source.width/2;
    const side=(block.parent??"chip")+(right?"-R":"-L");
    const wire={block,box,source,right,side};
    if(!sides.has(side))sides.set(side,[]);
    sides.get(side).push(wire);
    return wire;
  });
  for(const wires of sides.values())wires.sort((a,b)=>a.box.y-b.box.y);
  const walls=[...nodes.values(),core].map(box=>({
    x:box.x-5,y:box.y-5,width:box.width+10,height:box.height+10,box
  }));
  return links.map(wire=>{
    const {block,box,source,right,side}=wire;
    const group=sides.get(side),index=group.indexOf(wire),count=group.length;
    const mid=(count-1)/2;
    const step=Math.min(18,(source.height-24)/Math.max(1,count-1));
    const pinY=source.y+source.height/2+(index-mid)*step;
    const sign=right?1:-1;
    const start={x:right?source.x+source.width:source.x,y:pinY};
    const end={x:right?box.x:box.x+box.width,y:box.y+box.height/2};
    const yDistance=Math.abs(start.y-end.y);
    const lane=Math.abs(index-mid)/Math.max(1,mid);
    const turn=start.x+(end.x-start.x)*(.8-.59*lane);
    const path=[start,{x:turn,y:start.y},{x:turn,y:end.y},end];
    const blocked=walls.some(wall=>wall.box!==source && wall.box!==box &&
      path.some((point,i)=>i>0 && hitsShape(path[i-1],point,wall)));
    if(blocked || sign*(end.x-start.x)<24) {
      const exit={x:start.x+sign*7,y:start.y},enter={x:end.x-sign*7,y:end.y};
      const around=detour(exit,enter,walls);
      if(around)return {block,points:[start,...around,end]};
    }
    return {block,points:yDistance<1 ? [start,end] : path};
  });
}
function roundedBox(ctx,x,y,width,height,radius,fill,stroke,lineWidth=2) {
  ctx.beginPath();
  ctx.roundRect(x,y,width,height,radius);
  ctx.fillStyle=fill;ctx.fill();
  if(stroke) {
    ctx.strokeStyle=stroke;ctx.lineWidth=lineWidth;ctx.stroke();
  }
}
function drawWire(ctx,points,color,pending,active) {
  ctx.save();
  ctx.lineJoin="round";
  ctx.beginPath();
  ctx.moveTo(points[0].x,points[0].y);
  for(let i=1;i<points.length-1;i++){
    const a=points[i-1],v=points[i],b=points[i+1];
    const cut=Math.min(8,Math.hypot(a.x-v.x,a.y-v.y)*.42,Math.hypot(b.x-v.x,b.y-v.y)*.42);
    ctx.lineTo(v.x+Math.sign(a.x-v.x)*cut,v.y+Math.sign(a.y-v.y)*cut);
    ctx.lineTo(v.x+Math.sign(b.x-v.x)*cut,v.y+Math.sign(b.y-v.y)*cut);
  }
  ctx.lineTo(points.at(-1).x,points.at(-1).y);
  ctx.lineWidth=active?8:5;ctx.strokeStyle=active?"#e6dcff":"#f6f4ff";ctx.stroke();
  ctx.strokeStyle=color;
  ctx.lineWidth=active?3.5:2.2;
  if(pending)ctx.setLineDash([6,4]);
  ctx.stroke();
  ctx.restore();
}
function pinPad(ctx,x,y,color) {
  roundedBox(ctx,x-3.5,y-3.5,7,7,2,"#fff9e8",color,2);
}
function drawChip(ctx,{x,y,width,height}) {
  ctx.save();
  ctx.translate(x,y);
  const gold="#ffca61";
  // The package and the four corner pads use the same geometry on screen and in PNG.
  roundedBox(ctx,0,5,width,height,14,"#c2bbd8");
  roundedBox(ctx,0,0,width,height,14,"#343054",planInk,3);
  roundedBox(ctx,5,5,width-10,height-10,9,"#514775","#786ba1",1.5);
  for(let i=0;i<9;i++){
    for(const u of [0,width-12]) roundedBox(ctx,u,16+i*18,12,7,1,gold,planInk,1.5);
    for(const v of [-4,height-8]) roundedBox(ctx,18+16*i,v,7,12,1,gold,planInk,1.5);
  }
  roundedBox(ctx,14,14,width-28,height-28,8,"#2d294c","#1b1837",2);
  roundedBox(ctx,19,19,width-38,height-38,6,"#3e385e","#665887",1);
  ctx.fillStyle=gold;ctx.fillRect(25,26,6,6);
  for(let i=0;i<3;i++){
    ctx.fillStyle=["#8b79bc","#9d86e1","#b39aed"][i];
    ctx.fillRect(width-32-i*7,28,4,4);
  }
  ctx.imageSmoothingEnabled=false;
  ctx.drawImage(blockIcon("chip"),width/2-21,37,42,42);
  ctx.textAlign="center";
  ctx.fillStyle="#fff6df";ctx.font="bold 28px Consolas, monospace";
  ctx.fillText(profile.chip,width/2,105,width-43);
  ctx.fillStyle="#c6b9e7";ctx.font="bold 13px Consolas, monospace";
  ctx.fillText("SOC",width/2,127);
  ctx.fillStyle="#79729a";ctx.fillRect(49,140,74,1);
  for(let i=0;i<5;i++){
    ctx.fillStyle=i===0?"#73e1b8":"#736894";
    ctx.fillRect(width/2-21+i*10,149,5,4);
  }
  ctx.restore();
}

// Keep the package above the HTML labels as well as the wire layer during a drag.
function placeChip() {
  const box=chipBox();
  const handle=planUi.chip;
  if(!handle.querySelector("canvas")) {
    const sprite=document.createElement("canvas");
    sprite.setAttribute("aria-hidden","true");
    sprite.width=2*(box.width+2*chipMargin);
    sprite.height=2*(box.height+2*chipMargin);
    const ctx=sprite.getContext("2d");
    ctx.scale(2,2);
    drawChip(ctx,{...box,x:chipMargin,y:chipMargin});
    Object.assign(sprite.style,{inset:-chipMargin+"px",width:sprite.width/2+"px",height:sprite.height/2+"px"});
    handle.append(sprite);
    handle.style.width=box.width+"px";
    handle.style.height=box.height+"px";
  }
  handle.style.left=box.x+"px";
  handle.style.top=box.y+"px";
  planUi.center.disabled=chipPosition===null;
}

function nodeLabels(block) {
  const subtitle=planSubtitle(block);
  const label=block.title;
  return {label,subtitle};
}
function drawBlock(ctx,block,state,active,exporting) {
  const {x,y,width,height}=boxFor(block);
  const {kind,iconName}=blockStyle(block);
  const [pale,strong,tint]=planColors[state==="conflict"?"conflict":kind];
  const mid=y+height/2;
  if(active) roundedBox(ctx,x-5,y-5,width+10,height+12,12,"#c8b6fc","#8760da",1.6);
  roundedBox(ctx,x,y+3,width,height,9,planInk);
  roundedBox(ctx,x,y,width,height,9,state==="conflict"?pale:"#fffdf8",state==="conflict"?tint:planInk,2.2);
  if(!block.compact) {
    roundedBox(ctx,x+8,mid-19,39,38,6,pale,strong,1.5);
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(blockIcon(iconName),x+11,mid-16,32,32);
  }
  const dotX=x+width-17;
  const color=state==="conflict"?"#b73346":state==="pending"?"#c38631":"#288166";
  roundedBox(ctx,dotX-5,mid-5,10,10,3,state==="pending"?"#fff2ce":color,color,1.7);
  if(exporting) {
    const left=x+(block.compact?10:56), max=x+width-30-left;
    const {label,subtitle}=nodeLabels(block);
    ctx.textAlign="left";
    ctx.fillStyle=planInk;ctx.font="bold 17px Microsoft YaHei UI, sans-serif";
    ctx.fillText(label,left,mid-3,max);
    ctx.fillStyle="#57506e";ctx.font="14px Microsoft YaHei UI, sans-serif";
    ctx.fillText(subtitle,left,mid+17,max);
  }
}
function renderDiagram(ctx,analysis,exporting=false) {
  const selectedId=exporting?null:planSelected;
  ctx.save();
  ctx.fillStyle="#f7f5ff";ctx.fillRect(0,0,canvasWidth,canvasHeight);
  ctx.fillStyle="#d9d3eb";
  for(let x=8;x<canvasWidth;x+=16)for(let y=8;y<canvasHeight;y+=16)ctx.fillRect(x,y,1.5,1.5);
  const wires=diagramWires();
  const ports=[];
  wires.sort((a,b)=>Number(a.block.id===selectedId)-Number(b.block.id===selectedId));
  for (const {block,points} of wires){
    const active=block.id===selectedId;
    const color=analysis.affected.has(block.id)?"#ba3547":active?"#7245c0":planColors[blockStyle(block).kind][2];
    drawWire(ctx,points,color,needsAssignment(block),active);
    ports.push({point:points.at(-1),color});
    if(block.parent)ports.push({point:points[0],color});
  }
  for(const {block} of wires){
    const state=analysis.affected.has(block.id)?"conflict":needsAssignment(block)?"pending":"bound";
    drawBlock(ctx,block,state,block.id===selectedId,exporting);
  }
  for(const {point,color} of ports)pinPad(ctx,point.x,point.y,color);
  if(exporting)drawChip(ctx,chipBox());
  ctx.restore();
}

function redrawPlanWires(analysis=analyzePlan()) {
  placeChip();
  const ctx=planUi.lines.getContext("2d");
  ctx.setTransform(2,0,0,2,0,0);
  renderDiagram(ctx,analysis);
}
function exportDiagram() {
  const image=document.createElement("canvas");
  const top=62;
  image.width=canvasWidth*2;
  image.height=(canvasHeight+top)*2;
  const ctx=image.getContext("2d");
  ctx.scale(2,2);
  ctx.fillStyle=planInk;ctx.fillRect(0,0,canvasWidth,top);
  ctx.font="bold 20px Microsoft YaHei UI, sans-serif";ctx.fillStyle="#fff7dc";
  ctx.fillText([profile.board,profile.chip,"板级功能框图"].filter(Boolean).join(" · "),24,39,540);
  ctx.font="15px Microsoft YaHei UI, sans-serif";
  for(const [index,[label,tint]] of [["已分配","#7fe1b7"],["待分配","#ffcd71"],["冲突","#ff8a91"]].entries()){
    const x=canvasWidth-278+index*95;
    roundedBox(ctx,x,27,10,10,2,tint);
    ctx.fillStyle="#fff7dc";ctx.fillText(label,x+17,39);
  }
  ctx.translate(0,top);
  renderDiagram(ctx,analyzePlan(),true);
  image.toBlob(blob=>{if (blob) downloadPlan(profile.slug+"-block-diagram.png",blob);},"image/png");
}
