// Pair frequency with average ticket, not daily total (itself a multiple of count).
// One purchase is one observation, including when it has several tenders.
export function dailyPurchases(transactions) {
  const groups = new Map();
  for (const row of transactions) {
    if (row.kind !== "expense" || row.isReversed || row.isReversal || row.financeOperation === "refund") continue;
    const date = row.effectiveDate;
    const group = groups.get(date) ?? {date, count:0, total:0n};
    group.count++;
    group.total += BigInt(row.amountMinor);
    groups.set(date, group);
  }
  return [...groups.values()].sort((a,b)=>a.date.localeCompare(b.date)).map(day=>{
    const count = BigInt(day.count);
    return {...day, average:(day.total + count/2n)/count};
  });
}

const copy = {
  es:{title:"Frecuencia y gasto medio", y:"Importe medio por compra", x:"Compras por día",
    note:"Cada punto representa un día con compras. Se excluyen movimientos anulados, reversos y devoluciones. Los puntos pueden coincidir. Elige una fecha para ver sus importes.",
    few:"Para comparar hacen falta al menos tres días con compras y distintas cantidades de compras por día.",
    select:"Día de compra", total:"Total de compras"},
  en:{title:"Frequency and average spending", y:"Average amount per purchase", x:"Purchases per day",
    note:"Each dot represents a day with purchases. Voided transactions, reversals and refunds are excluded. Dots may overlap. Choose a date for exact amounts.",
    few:"To compare, you need at least three purchase days with varying purchase counts.",
    select:"Purchase date", total:"Total purchases"}
};

function element(tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}
function svg(tag, attributes) {
  const el = document.createElementNS("http://www.w3.org/2000/svg",tag);
  for (const [key,value] of Object.entries(attributes)) el.setAttribute(key,String(value));
  return el;
}

const rendered = new WeakMap();
export function renderPattern(host, report, language, display) {
  const last = rendered.get(host);
  if (last && last.report===report && last.language===language) return;
  rendered.delete(host);
  host.replaceChildren();
  host.hidden = true;
  if (!report) return;
  const days = dailyPurchases(report.transactions);
  if (!days.length) return;
  rendered.set(host,{report,language});
  const w = copy[language];
  const maxX = Math.max(...days.map(day=>day.count));
  const maxY = days.reduce((max,day)=>day.average>max?day.average:max,0n);
  host.hidden = false;
  host.append(element("h3", w.title), element("p",w.note));
  const choice = document.createElement("select");
  const dateFormat = new Intl.DateTimeFormat(language,{dateStyle:"medium",timeZone:"UTC"});
  days.forEach((day,i)=>choice.add(new Option(dateFormat.format(new Date(day.date)),String(i))));
  const label = element("label",w.select);
  label.append(choice);
  const output = element("output","");
  const points = [];
  function select(i) {
    choice.selectedIndex=i;
    const day = days[i];
    output.textContent = [w.x+" · "+day.count,w.y+" · "+display(String(day.average)),w.total+" · "+display(String(day.total))].join("   /   ");
    points.forEach((point,j)=>point.classList.toggle("selected",i===j));
  }
  if (days.length>=3 && days.some(day=>day.count!==maxX)) {
    const plot=svg("svg",{width:"100%",height:224,"aria-hidden":"true"});
    for (const y of [10,55,100,145,190]) plot.append(svg("line",{x1:"2%",x2:"98%",y1:y,y2:y,stroke:"var(--line)"}));
    const step=Math.ceil(maxX/5);
    for(let count=0;count<=maxX;count+=step){
      const x=(4+92*count/maxX)+"%";
      const tick=svg("text",{x,y:215,fill:"currentColor","text-anchor":"middle"});
      tick.textContent=String(count);
      plot.append(tick);
    }
    for (const [i,day] of days.entries()) {
      const point=svg("circle",{cx:(4+92*day.count/maxX)+"%",cy:190-Number(day.average*18000n/maxY)/100,r:5});
      point.addEventListener("click",()=>select(i));
      points.push(point);
      plot.append(point);
    }
    host.append(element("strong",w.y+" ↑ · "+display(String(maxY))),plot,element("div",w.x+" →"));
  } else {
    host.append(element("p",w.few));
  }
  host.append(label,output);
  choice.addEventListener("change",()=>select(choice.selectedIndex));
  select(days.length-1);
}
