const el=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});
const action=(text,onclick)=>Object.assign(el("button",text),{type:"button",onclick});
const date=day=>new Date(day+"T12:00:00Z");

export function feeCalendar(parent,services,t,money,filter){
  const days=new Map();
  for(const s of services){
    const day=days.get(s.day)??{count:0,gross:0n};
    day.count++;day.gross+=BigInt(s.gross);
    days.set(s.day,day);
  }
  const months=[...new Set(Array.from(days.keys(),d=>d.slice(0,7)))];
  let index=0,selected="";
  const format=(day,options)=>new Intl.DateTimeFormat(t("es-EC","en-US"),{timeZone:"UTC",...options}).format(date(day));
  const root=el("section"),toolbar=el("div"),title=el("strong"),grid=el("div"),info=el("p");
  root.className="fee-calendar";grid.className="fee-grid";
  const previous=action("‹",()=>move(-1)),next=action("›",()=>move(1));
  previous.setAttribute("aria-label",t("Mes anterior con cobros","Previous month with receipts"));
  next.setAttribute("aria-label",t("Mes siguiente con cobros","Next month with receipts"));
  toolbar.append(previous,title,next);
  const all=action(t("Ver todos los días","Show all days"),()=>show(""));
  root.append(toolbar,grid,info,all);parent.append(root);
  function show(day){
    selected=day;
    for(const b of grid.querySelectorAll("button"))b.setAttribute("aria-pressed",String(day===b.dataset.day));
    const data=days.get(day);
    info.textContent=data?format(day,{day:"numeric",month:"long"})+" · "+data.count+(data.count===1?t(" atención · "," service · "):t(" atenciones · "," services · "))+money(data.gross):
      t("Toca un día para ver sus atenciones. Se conserva la selección de los demás días.",
        "Choose a day to view visits. Your selection on other days is preserved.");
    all.hidden=!day;
    filter(day);
  }
  function move(delta){
    index+=delta;
    const month=months[index],first=date(month+"-01");
    title.textContent=format(month+"-01",{month:"long",year:"numeric"});
    previous.disabled=!index;next.disabled=index===months.length-1;
    previous.hidden=next.hidden=months.length===1;
    grid.replaceChildren();
    for(const name of t(["Lu","Ma","Mi","Ju","Vi","Sá","Do"],["Mo","Tu","We","Th","Fr","Sa","Su"]))grid.append(el("span",name));
    for(let i=0;i<(first.getUTCDay()+6)%7;i++)grid.append(el("span"));
    const last=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
    for(let d=1;d<=last;d++){
      const day=month+"-"+String(d).padStart(2,"0"),data=days.get(day);
      if(!data){grid.append(el("span",d));continue;}
      const btn=action(d,()=>show(selected===day?"":day));
      btn.dataset.day=day;
      btn.setAttribute("aria-label",day+" · "+data.count+(data.count===1?t(" atención"," visit"):t(" atenciones"," visits")));
      grid.append(btn);
    }
    show("");
  }
  move(0);
  return show;
}
