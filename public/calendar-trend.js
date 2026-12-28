// Daily results returned by monthlyFlows already include the applicable finance
// postings. Do not add financing cash, obligations, notes or the journal page.
export function runningTotals(data, dates, today) {
  if (data.truncated || data.nextOffset!=null || data.nextCursor!=null ||
      !Array.isArray(data.days) || data.days.length>dates.length) return null;
  const rows=new Map();
  for (const row of data.days) {
    if (!dates.includes(row?.date) || rows.has(row.date) ||
        ![row.incomeMinor,row.expenseMinor].every(value=>typeof value==="string" && /^-?\d{1,21}$/.test(value))) return null;
    rows.set(row.date,row);
  }
  let income=0n,expense=0n;
  return dates.filter(date=>date<=today).map(date=>{
    const row=rows.get(date);
    income+=BigInt(row?.incomeMinor??0);
    expense+=BigInt(row?.expenseMinor??0);
    return {date,income,expense};
  });
}

function svgNode(name, attrs) {
  const node=document.createElementNS("http://www.w3.org/2000/svg",name);
  for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,String(value));
  return node;
}
function tag(name,label) {
  const node=document.createElement(name);
  node.textContent=label;
  return node;
}

export function renderTrend(panel,data,book,dates,today,lang,formatAmount) {
  panel.hidden=true;
  panel.replaceChildren();
  if (!["owner","administrator","reader"].includes(book?.role) || data?.currency!==book.currency ||
      data.month!==dates[0].slice(0,7)) return;
  const series=runningTotals(data,dates,today);
  if (!series?.length || !series.some(d=>d.income || d.expense)) return;
  const es=lang==="es";
  const money=n=>formatAmount(String(n),lang,book.currency);
  const dateFormat=new Intl.DateTimeFormat(lang,{dateStyle:"long",timeZone:"UTC"});
  const dateLabel=i=>dateFormat.format(new Date(series[i].date));
  const last=series.length-1;
  const title=tag("h3",es?"Acumulado del mes":"Month to date");
  const label=tag("label",es?"Explorar hasta el día":"Explore through day");
  const slider=document.createElement("input");
  slider.id="trend-day";
  slider.type="range";
  slider.min="1";
  slider.max=String(last+1);
  label.htmlFor=slider.id;
  const result=tag("div","");
  result.className="trend-values";
  const day=tag("strong","");
  const income=tag("span",""),expense=tag("span","");
  result.append(day,income,expense);
  panel.append(title,result);
  let low=0n, high=0n;
  for (const {income,expense} of series) for (const n of [income,expense]) {
    if (n<low) low=n;
    if (n>high) high=n;
  }
  const x=i=>i*1000/(last||1);
  // Only coordinates are rounded. The legend always uses exact minor units.
  const y=n=>10+Number((high-n)*160000n/(high-low))/1000;
  const svg=svgNode("svg",{viewBox:"0 0 1000 180",preserveAspectRatio:"none","aria-hidden":true});
  const line=(a,b,c,d,stroke)=>svgNode("line",{x1:a,y1:b,x2:c,y2:d,stroke,"vector-effect":"non-scaling-stroke"});
  for (const pos of [10,90,170]) svg.append(line(0,pos,1000,pos,"var(--line)"));
  svg.append(line(0,y(0n),1000,y(0n),"var(--outline)"));
  for (const key of ["income","expense"]) {
    // Step at each posting date instead of implying continuous accrual.
    const d="M0 "+y(series[0][key])+series.slice(1).map((row,i)=>"H"+x(i+1)+"V"+y(row[key])).join("");
    svg.append(svgNode("path",{d,fill:"none",stroke:key==="income"?"var(--accent)":"var(--warning)",
      "stroke-width":3,"stroke-dasharray":key==="income"?"none":"7 5","vector-effect":"non-scaling-stroke"}));
  }
  const marker=line(0,0,0,180,"var(--text)");
  marker.setAttribute("stroke-width","1.5");
  marker.setAttribute("stroke-dasharray","2 3");
  const points=["var(--accent)","var(--warning)"].map(stroke=>svgNode("path",{
    stroke,"stroke-linecap":"round","stroke-width":9,"vector-effect":"non-scaling-stroke"
  }));
  svg.append(marker,...points);
  function update(i) {
    slider.value=String(i+1);
    day.textContent=dateLabel(i);
    income.textContent=(es?"Ingresos · ":"Income · ")+money(series[i].income);
    expense.textContent=(es?"Egresos · ":"Expenses · ")+money(series[i].expense);
    slider.setAttribute("aria-valuetext",[day.textContent,income.textContent,expense.textContent].join(", "));
    marker.setAttribute("x1",x(i));
    marker.setAttribute("x2",x(i));
    points[0].setAttribute("d","M"+x(i)+" "+y(series[i].income)+"h0");
    points[1].setAttribute("d","M"+x(i)+" "+y(series[i].expense)+"h0");
  }
  update(last);
  if (last) {
    const ticks=tag("div","");
    ticks.className="trend-ticks";
    ticks.append(tag("span",es?"Día 1":"Day 1"),tag("span",String(last+1)));
    slider.addEventListener("input",()=>update(Number(slider.value)-1));
    svg.addEventListener("click",event=>{
      if(slider.disabled) return;
      const rect=svg.getBoundingClientRect();
      update(Math.max(0,Math.min(last,Math.round(last*(event.clientX-rect.left)/rect.width))));
    });
    panel.append(tag("small",money(high)),svg,tag("small",money(low)),label,slider,ticks);
  }
  panel.hidden=false;
}
