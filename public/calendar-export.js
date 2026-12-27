import {save} from "./report-export.js";

const labels={
  es:{
    title:"Exportar mes (.ics)",choose:"Fechas para mi calendario",download:"Descargar calendario",
    obligation:"Obligaciones abiertas",due:"Vencimientos anotados pendientes",reminder:"Recordatorios pendientes",note:"Fechas de notas",
    alarm:"Solicitar una alerta el día anterior si el calendario la admite",
    privacy:"El archivo muestra fechas, tipos y cantidades de registros. Omite textos, nombres e importes. Revisa con quién compartes el calendario.",
    hint:"Se crea un evento de día completo por fecha seleccionada. Importa el archivo una sola vez para evitar duplicados. No se sincroniza.",
    empty:"No hay fechas que coincidan con la selección.",count:"Días para exportar",fail:"No se pudo comprobar el mes completo. Vuelve a cargarlo.",
    summary:"Revisar agenda de Finansas",
  },
  en:{
    title:"Export month (.ics)",choose:"Dates for my calendar",download:"Download calendar",
    obligation:"Open obligations",due:"Pending due date notes",reminder:"Pending reminders",note:"Dates with notes",
    alarm:"Request an alert the previous day if your calendar supports it",
    privacy:"The file shows dates, types and item counts. It omits free text, names and amounts. Check who can see your calendar.",
    hint:"One all-day event per selected date. Import only once to avoid duplicates. This file does not sync.",
    empty:"No dates match your selection.",count:"Days to export",fail:"The full month could not be verified. Reload the month.",
    summary:"Review Finansas calendar",
  },
};
const types=["obligation","due","reminder","note"];
function check(ok){if(!ok) throw new Error("INVALID_CALENDAR_EXPORT");}

// Use the complete monthly arrays. pending and hasMore refer to a separate
// cross-month preview and must never be used to infer which dates to export.
function project(data,book,month,options){
  check(["owner","administrator","reader"].includes(book?.role) && data?.month===month &&
    typeof month==="string" && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month) &&
    typeof book.currency==="string" && data.currency===book.currency && data.nextOffset==null && data.nextCursor==null &&
    !data.truncated && Array.isArray(data.dues) && data.dues.length<=31 && Array.isArray(data.notes) && data.notes.length<=200);
  const result=new Map(),seenDates=new Set(),ids=new Set();
  function add(day,type,n){
    check(typeof day==="string" && /^\d{4}-\d{2}-\d{2}$/.test(day) && day.startsWith(month+"-") &&
      Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0,10)===day);
    if(options[type]!==true || n===0) return;
    if(!result.has(day)) result.set(day,{});
    const entry=result.get(day);
    entry[type]=(entry[type]??0)+n;
  }
  for(const row of data.dues){
    check(Number.isSafeInteger(row?.count) && row.count>0 && !seenDates.has(row.date));
    seenDates.add(row.date);
    add(row.date,"obligation",row.count);
  }
  for(const row of data.notes){
    check(["due","reminder","note"].includes(row?.kind) && typeof row.id==="string" && row.id && !ids.has(row.id) &&
      (row.completedAt===null || Number.isSafeInteger(row.completedAt) && row.completedAt>=0));
    ids.add(row.id);
    add(row.date,row.kind,row.completedAt===null?1:0);
  }
  return [...result.entries()].sort(([a],[b])=>a.localeCompare(b));
}

// RFC 5545 content lines use CRLF, 75 octets and a leading space on continuations.
const encoder=new TextEncoder();
function fold(value){
  let size=0,result="";
  for(const c of value){
    const length=encoder.encode(c).length;
    if(size+length>75){result+="\r\n ";size=1;}
    result+=c;
    size+=length;
  }
  return result;
}

export function calendarFile(data,book,month,language,options){
  check(["es","en"].includes(language));
  const days=project(data,book,month,options);
  check(days.length);
  const w=labels[language];
  const stamp=new Date().toISOString().replace(/[-:]/g,"").replace(/\.\d+Z$/,"Z");
  const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Finansas//Monthly calendar//EN","CALSCALE:GREGORIAN"];
  for(const [date,counts] of days){
    const sums=types.filter(type=>counts[type]).map(type=>w[type]+": "+counts[type]);
    // Civil DATE without DTEND is one day, even on leap day or 9999-12-31.
    lines.push("BEGIN:VEVENT","UID:"+crypto.randomUUID()+"@finansas.invalid","DTSTAMP:"+stamp,
      "DTSTART;VALUE=DATE:"+date.replaceAll("-",""),"CLASS:PRIVATE","TRANSP:TRANSPARENT",
      "SUMMARY:"+w.summary,"DESCRIPTION:"+sums.join("\\n"));
    if(options.alarm===true) lines.push("BEGIN:VALARM","ACTION:DISPLAY","TRIGGER:-PT15H","DESCRIPTION:"+w.summary,"END:VALARM");
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return new Blob([lines.map(fold).join("\r\n")+"\r\n"],{type:"text/calendar;charset=utf-8"});
}

export function createCalendarExport(panel,month,locale,context){
  const section=document.createElement("div");
  section.id="calendar-export";
  panel.querySelector("#calendar-pending").after(section);
  let rendered,language,refreshControls;
  return function refresh(){
    const {data,book,busy}=context();
    if(!data || busy || data.month!==month.value || !["owner","administrator","reader"].includes(book?.role)){
      section.replaceChildren();
      refreshControls=rendered=undefined;
      return;
    }
    if(rendered===data && language===locale()){
      refreshControls();
      return;
    }
    rendered=data;
    language=locale();
    const w=labels[language];
    section.replaceChildren();
    function append(parent,tag,text=""){
      const el=document.createElement(tag);
      if(tag==="button") el.type="button";
      el.textContent=text;
      parent.append(el);
      return el;
    }
    const toggle=append(section,"button",w.title);
    const choices=append(section,"fieldset");
    choices.id="calendar-export-options";
    choices.hidden=true;
    toggle.setAttribute("aria-controls",choices.id);
    toggle.setAttribute("aria-expanded","false");
    append(choices,"legend",w.choose+" · "+data.month);
    append(choices,"p",w.privacy);
    const inputs={};
    for(const key of [...types,"alarm"]){
      const label=append(choices,"label");
      label.className="checkbox";
      const input=inputs[key]=append(label,"input");
      input.type="checkbox";
      input.checked=!["note","alarm"].includes(key);
      input.dataset.ics=key;
      label.append(w[key]);
    }
    append(choices,"p",w.hint);
    const status=append(choices,"p");
    status.setAttribute("role","status");
    const download=append(choices,"button",w.download);
    const selected=()=>Object.fromEntries(Object.entries(inputs).map(([key,input])=>[key,input.checked]));
    const live=()=>{
      const view=context();
      return view.data===data && view.book===book && !view.busy && panel.open && month.value===data.month &&
        !panel.closest("[hidden]") && section.contains(download);
    };
    function update(){
      download.disabled=true;
      if(!live() || choices.hidden) return;
      try{
        const count=project(data,book,month.value,selected()).length;
        status.textContent=count?w.count+": "+count:w.empty;
        download.disabled=!count;
      }catch{status.textContent=w.fail;}
    }
    refreshControls=update;
    function show(open){
      choices.hidden=!open;
      toggle.setAttribute("aria-expanded",String(open));
      update();
    }
    toggle.addEventListener("click",()=>show(choices.hidden));
    choices.addEventListener("change",update);
    choices.addEventListener("keydown",event=>{
      if(event.key==="Escape"){show(false);toggle.focus();}
    });
    download.addEventListener("click",()=>{
      if(!live() || choices.hidden) return;
      try{
        const file=calendarFile(data,book,month.value,locale(),selected());
        save(file,"finansas-"+month.value+".ics");
      }catch{status.textContent=w.fail;}
    });
  };
}
