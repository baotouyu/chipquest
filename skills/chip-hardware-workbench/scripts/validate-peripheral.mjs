// These group identifiers mirror identifyPeripheral() in the workbench template.
// Overrides are authoritative for chips with other signal naming conventions.
const groupPattern = /^(UART\d+|I2C\d+|SPI\d+|FSPI|PWM\d+|CAN\d+|(?:SDMMC\d+|EMMC|FLASH|LPDDR[34]|DDR[34]?)(?=_|$)|I2S\d+|PDM|SPDIF|ACODEC|AUDIOPWM|GMAC\d+|ETH\d+|QSGMII|HDMI_?TX|MIPI_CSI_RX|MIPI_DSI_TX\d+|LVDS_TX\d+|EDP|LCDC|EBC|VOP|CAM|CIF|ISP|USB[23](?:_(?:OTG|HOST)\d+)?|PCIE30X[12]|PCIE30|PCIE20|SATA\d*|MULTI_PHY\d*|SARADC|TSADC|CLK32K|REFCLK|XOUT24M|XIN24M)/;
const types = new Set(["I","O","B","I/O","A","AI","AO","AI/O","CI","CO","PI","PO","API","APO","G","AG"]);
const text = value => typeof value==="string" && value.trim().length>0;
const record = value => value!==null && typeof value==="object" && !Array.isArray(value);
function check(ok,reason) {
  if(!ok) throw new Error("Peripheral guide: "+reason);
}

function signalIndex({profile,pins,matrix}) {
  const byBall=new Map(pins.map(pin=>[pin.ball,pin]));
  const signals=new Map(), groups=new Set();
  for(const [position,raw,signalsAt,,,type] of matrix.sites) {
    if(raw==="NP")continue;
    const pin=byBall.get(position);
    const names=pin ? pin.modes.map(mode=>mode[1]) :
      signalsAt.length ? signalsAt : [raw.split("/").find(name=>name.startsWith("LPDDR4")) ?? raw.split("/")[0]];
    signals.set(position,new Set(names));
    for(const name of names) {
      const override=profile.signalOverrides?.[name]?.key;
      const group=groupPattern.exec(name)?.[1];
      if(override)groups.add(override);
      else if(pin?.id===name)groups.add("gpio");
      else if(group)groups.add(/^HDMI_?TX$/.test(group)?"HDMITX":/^X(IN|OUT)24M$/.test(group)?"clock24":group);
      else if(type==="G")groups.add("ground");
      else if(/^(PI|API|APO|PO)$/.test(type))groups.add("supply");
      else groups.add(/^nPOR/i.test(name)?"reset":name.split("_")[0]);
    }
  }
  return {signals,groups};
}

export function validatePeripheral(packet) {
  const {profile}=packet,book=profile.peripheralLab;
  if(book===undefined)return;
  check(record(book),"expected an object");
  const sources=new Map(profile.sources.map(item=>[item.id,item]));
  const {signals,groups}=signalIndex(packet);
  function reference(ref,label) {
    check(record(ref) && sources.has(ref.id),"unknown source in "+label);
    if(ref.page!==undefined)check(Number.isInteger(ref.page) && ref.page>0,"invalid page in "+label);
    if(ref.label!==undefined)check(text(ref.label),"empty locator in "+label);
    if(/\.pdf(?:$|[?#])/i.test(sources.get(ref.id).href))check(ref.page || text(ref.label),"missing PDF locator in "+label);
  }
  for(const section of ["topics","extra"]) {
    const items=book[section]===undefined?[]:book[section];
    check(Array.isArray(items),section+" must be an array");
    const titles=new Set();
    for(const [i,item] of items.entries()) {
      check(record(item) && text(item.title) && !titles.has(item.title),"missing or duplicate title in "+section+"["+i+"]");
      const {title,keys,refs}=item;
      titles.add(title);
      check(Array.isArray(keys) && keys.length===new Set(keys).size && (section==="topics" || keys.length),"invalid signal groups in "+title);
      for(const key of keys)check(text(key) && groups.has(key),"unknown signal group "+key+" in "+title);
      check(text(item.capability),"missing capability in "+title);
      for(const key of ["plan","circuit","power","pcb","software"]) {
        if(item[key]!==undefined)check(text(item[key]),"invalid "+key+" in "+title);
      }
      check(Array.isArray(refs) && refs.length,"missing references in "+title);
      for(const ref of refs)reference(ref,title);
    }
  }
  if(book.directionRef!==undefined)reference(book.directionRef,"directionRef");
  if(book.directions===undefined)return;
  check(record(book.directions),"directions must be keyed by package position");
  if(Object.keys(book.directions).length)check(book.directionRef,"missing directionRef");
  for(const [position,entries] of Object.entries(book.directions)) {
    check(signals.has(position) && record(entries),"invalid direction entry at "+position);
    for(const [signal,direction] of Object.entries(entries)) {
      check(signals.get(position).has(signal),"unknown signal "+signal+" at "+position);
      check(types.has(direction),"unknown direction for "+signal+" at "+position);
    }
  }
}
