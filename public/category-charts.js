import {renderPattern} from "./spending-pattern.js";
// Use only an already validated report. Its detail identifies a category by
// name and kind, so two accounts with the same label share one visual group.
const copy = {
  es: {
    income:"Ingresos por rubro", expense:"Egresos por rubro", empty:"Sin movimientos de este tipo.",
    signed:"Los ajustes negativos se muestran a la izquierda del cero. No se calculan porcentajes.",
    zero:"Los movimientos de estos rubros se compensan entre sí.",
    more:"Compara los rubros por importe. La barra más larga representa el mayor valor.",
    open:"Selecciona un rubro para ver sus movimientos.", reversal:"Reverso", refund:"Devolución"
  },
  en: {
    income:"Income by category", expense:"Expenses by category", empty:"No entries of this type.",
    signed:"Negative adjustments appear to the left of zero. Percentages are omitted.",
    zero:"The entries in these categories cancel each other out.",
    more:"Compare amounts by category. The longest bar shows the largest amount.",
    open:"Select a category to see its entries.", reversal:"Reversal", refund:"Refund"
  }
};

function element(tag, text, cls) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function svg(tag, attrs) {
  const node = document.createElementNS("http://www.w3.org/2000/svg",tag);
  for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,String(value));
  return node;
}
const abs = n => n < 0n ? -n : n;
const percent = (n,total) => total ? Number((n*1000000n+total/2n)/total)/10000 : 0;

function sectionFor(report,kind,locale,display) {
  const words = copy[locale] ?? copy.es;
  const panel = element("section",null,"category-panel");
  panel.setAttribute("aria-label",words[kind]);
  const groups = new Map();
  for (const row of report.transactions) {
    if (row.kind !== kind) continue;
    const group = groups.get(row.categoryName) ?? {name:row.categoryName,amount:0n,rows:[]};
    group.amount += BigInt(row.signedMinor);
    group.rows.push(row);
    groups.set(group.name,group);
  }
  if (!groups.size) {
    panel.append(element("p",words.empty));
    return panel;
  }
  const sorted = [...groups.values()].sort((a,b)=>abs(a.amount)===abs(b.amount)
    ? a.name.localeCompare(b.name,locale) : abs(a.amount)>abs(b.amount) ? -1 : 1);
  const max = abs(sorted[0].amount);
  const total = BigInt(report[kind+"Minor"]);
  const signed = sorted.some(g=>g.amount<0n);
  const positive = sorted.filter(g=>g.amount>0n).length;
  const ring = !signed && positive>=2 && positive<=6;
  const share = new Intl.NumberFormat(locale,{style:"percent",maximumFractionDigits:1});
  const date = new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeZone:"UTC"});
  const header = element("div",null,"category-head");
  const donut = svg("svg",{viewBox:"0 0 120 120","aria-hidden":"true"});
  const graphic = element("div",null,"category-graphic");
  if (ring) graphic.append(donut);
  header.append(graphic);
  const info = element("div");
  graphic.append(element("span",locale==="es"?"Total del período":"Period total"),element("strong",display(String(total))));
  const explanation = signed ? words.signed : !max ? words.zero : positive>6 ? words.more : "";
  if (explanation) info.append(element("p",explanation));
  info.append(element("p",words.open));
  header.append(info);
  const list = element("div",null,"category-list");
  panel.append(header,list);
  let cumulative = 0n;
  for (const [index,group] of sorted.entries()) {
    const details = element("details",null,"category-group");
    const summary = element("summary");
    const label = element("span",group.name,"category-name");
    const value = element("span",display(String(group.amount)),"category-amount");
    const tone = "category-tone-"+(ring ? index%6 : 0);
    if (!signed && total>0n) {
      const pct = percent(group.amount,total);
      const text = group.amount>0n && pct<0.05 ? "<"+share.format(.001)
        : group.amount<total && pct>=99.95 ? ">"+share.format(.999) : share.format(pct/100);
      value.append(element("span",text));
    }
    const dot=element("i",null,tone);
    dot.setAttribute("aria-hidden","true");
    label.prepend(dot);
    summary.append(label,value);
    if (max && !ring) {
      const track = svg("svg",{width:"100%",height:9,"aria-hidden":"true",class:"category-track"});
      const width = percent(abs(group.amount),max)/(signed ? 2 : 1);
      track.append(svg("rect",{x:(signed ? (group.amount<0n ? 50-width : 50) : 0)+"%",width:width+"%",
        height:9,rx:4,class:group.amount<0n ? "category-negative" : tone}));
      if (signed) track.append(svg("rect",{x:"50%",width:1,height:9,fill:"currentColor"}));
      summary.append(track);
    }
    details.append(summary);
    if (ring && group.amount) {
      const start = percent(cumulative,total);
      cumulative += group.amount;
      const span = percent(cumulative,total)-start;
      const length = span-Math.min(.65,span*.08);
      const arc = svg("circle",{cx:60,cy:60,r:48,fill:"none","stroke-width":18,pathLength:100,
        class:tone,transform:"rotate(-90 60 60)","stroke-dasharray":length+" "+(100-length),"stroke-dashoffset":-start});
      const gradientId="ring-finish-"+index;
      const gradient=svg("linearGradient",{id:gradientId,x1:"0%",y1:"0%",x2:"100%",y2:"100%",class:tone});
      gradient.append(svg("stop",{offset:"0%","stop-color":"currentColor"}),
        svg("stop",{offset:"100%","stop-color":"color-mix(in srgb, currentColor 76%, white)"}));
      donut.append(gradient);
      arc.setAttribute("stroke","url(#"+gradientId+")");
      if (matchMedia("(prefers-reduced-motion: no-preference)").matches && arc.animate) {
        arc.animate([{strokeDasharray:"0 100"},{strokeDasharray:arc.getAttribute("stroke-dasharray")}],
          {duration:350+span*3,delay:start*4,easing:"cubic-bezier(.22,.7,.28,1)",fill:"backwards"});
      }
      arc.append(svg("title",{}));
      arc.firstChild.textContent = group.name+" · "+value.firstChild.textContent;
      const highlight=()=>arc.classList.add("hovered");
      const reset=()=>arc.classList.remove("hovered");
      summary.addEventListener("pointerenter",highlight);
      summary.addEventListener("pointerleave",reset);
      summary.addEventListener("focus",highlight);
      summary.addEventListener("blur",reset);
      arc.addEventListener("click",()=>{
        details.open = !details.open;
        summary.focus();
      });
      details.addEventListener("toggle",()=>arc.classList.toggle("chosen",details.open));
      donut.append(arc);
    }
    // Populate details lazily, without copying notes or third-party names.
    details.addEventListener("toggle",()=>{
      if (!details.open) return;
      for (const other of list.querySelectorAll("details[open]")) if (other!==details) other.open=false;
      if (details.childElementCount>1) return;
      const items = element("ul");
      for (const row of group.rows) {
        const item = element("li");
        const markers = [date.format(new Date(row.effectiveDate))];
        if (row.isReversal) markers.push(words.reversal);
        if (row.financeOperation==="refund") markers.push(words.refund);
        item.append(element("span",markers.join(" · ")),element("strong",display(row.signedMinor)));
        items.append(item);
      }
      details.append(items);
    });
    list.append(details);
  }
  return panel;
}

const previous = new WeakMap();
export function renderCategoryCharts(host,report,locale,display) {
  if (!host) return;
  const last = previous.get(host);
  if (last && last.report===report && last.locale===locale) return;
  const old=host.querySelector("dialog");
  const reopen=old?.open && last?.report===report;
  const selected=last?.selected;
  old?.close();
  previous.delete(host);
  host.hidden=true;
  host.replaceChildren();
  if (!report?.transactions?.length) return;
  const es=locale==="es";
  const launch=element("button",es?"Ver gráficos":"View charts","chart-launch");
  const dialog=element("dialog",null,"analysis-view");
  const heading=element("h2",es?"Análisis por rubro":"Category analysis");
  heading.id="analysis-title";
  dialog.setAttribute("aria-labelledby",heading.id);
  const close=element("button",es?"Cerrar":"Close","chart-close");
  const top=element("div",null,"analysis-top");
  const range=new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeZone:"UTC"});
  const period=element("p",range.formatRange(new Date(report.from),new Date(report.to))+"  ·  "+report.currency);
  top.append(heading,close,period);
  const controls=element("div",null,"analysis-controls");
  controls.setAttribute("role","group");
  controls.setAttribute("aria-label",es?"Gráfico":"Chart");
  const view=element("div",null,"analysis-content");
  const state={report,locale,selected:selected && reopen ? selected : (report.transactions.some(t=>t.kind==="expense") ? "expense":"income")};
  previous.set(host,state);
  const modes=["expense","income","frequency"];
  const labels=es?["Egresos","Ingresos","Frecuencia"]:["Expenses","Income","Frequency"];
  function show(mode) {
    state.selected=mode;
    for(const button of controls.children) button.setAttribute("aria-pressed",String(button.value===mode));
    if (mode==="frequency") {
      const pattern=element("section");
      pattern.id="spending-pattern";
      renderPattern(pattern,report,locale,display);
      view.replaceChildren(pattern.hidden?element("p",es?"Sin compras vigentes en este período.":"No active purchases for this period."):pattern);
    } else view.replaceChildren(sectionFor(report,mode,locale,display));
  }
  modes.forEach((mode,i)=>{
    const button=element("button",labels[i]);
    button.type="button";
    button.value=mode;
    button.addEventListener("click",()=>show(mode));
    controls.append(button);
  });
  launch.type=close.type="button";
  launch.setAttribute("aria-haspopup","dialog");
  close.addEventListener("click",()=>dialog.close());
  launch.addEventListener("click",()=>{
    show(state.selected);
    dialog.showModal();
    dialog.scrollTop=0;
  });
  dialog.append(top,controls,view);
  host.append(launch,dialog);
  host.hidden=false;
  if(reopen) launch.click();
}
