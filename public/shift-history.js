import {openScreen} from "./screens.js";
import {closureActions} from "./closure-export.js";
const labels={
  es:{title:"Turnos del personal",day:"Fecha del turno",search:"Consultar turnos",previous:"Anterior",next:"Siguiente",
    detail:"Ver cierre",empty:"No hay turnos cerrados ese día.",error:"No se pudo comprobar el cierre. Revisa la fecha y tu acceso.",
    loading:"Consultando…",late:"Cierre tardío",onTime:"Cierre a tiempo",back:"Volver al listado",actor:"Registrado por",at:"Fecha real",note:"Nota",reason:"Motivo",
    shift:"Turno",book:"Proyecto completo",account:"Caja",opening:"Efectivo inicial"},
  en:{title:"Staff shifts",day:"Shift date",search:"Find shifts",previous:"Previous",next:"Next",
    detail:"View close",empty:"No shifts closed on this date.",error:"Could not verify the close. Check the date and your access.",
    loading:"Loading…",late:"Late close",onTime:"On time",back:"Back to shifts",actor:"Recorded by",at:"Recorded on",note:"Note",reason:"Reason",
    shift:"Shift",book:"Whole project",account:"Cash account",opening:"Opening cash"}
};
const node=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});
const button=(text,action)=>Object.assign(node("button",text),{type:"button",onclick:action});
function time(ts,language,zone){
  return new Intl.DateTimeFormat(language,{timeZone:zone,dateStyle:"medium",timeStyle:"short"}).format(new Date(ts));
}
export function closeMetadata(closure,language,zone){
  if(!closure) return [];
  const w=labels[language];
  return [[w.actor,closure.closedByUsername],[w.at,closure.closedAt?time(closure.closedAt,language,zone):null],
    [w.reason,closure.lateReason],[w.note,closure.note]].filter(([,value])=>value)
    .flatMap(([key,value])=>[node("dt",key),node("dd",value)]);
}

export function createShifts(parent,get,formatAmount,copy){
  const box=node("details"),heading=node("summary"),form=node("form"),label=node("label"),date=node("input"),
    run=node("button"),status=node("p"),body=node("div");
  box.id="shift-history";
  date.type="date";
  date.required=true;
  date.name="shiftDate";
  run.type="submit";
  status.setAttribute("role","status");
  form.append(label,run);
  box.append(heading,form,status,body);
  parent.append(box);
  let book,w,language,version=0;
  function clear(){
    version++;
    body.replaceChildren();
    status.textContent="";
    run.disabled=false;
  }
  async function read(params,render){
    clear();
    if(box.hidden || !book || !date.reportValidity()) return;
    const turn=version,day=date.value;
    run.disabled=true;
    status.textContent=w.loading;
    try{
      const result=await get("cash-closure",{date:day,...params});
      if(turn!==version || date.value!==day) return;
      status.textContent="";
      render(result,day);
    }catch{
      if(turn===version){body.replaceChildren();status.textContent=w.error;}
    }finally{if(turn===version) run.disabled=false;}
  }
  function inspect(target,offset){
    const {closureScope:kind,accountId,accountName,closureId}=target;
    if(!["account","book","shift"].includes(kind) || !closureId || kind==="account" && !accountId) return;
    const filter=kind==="shift"?{shiftId:closureId}:kind==="account"?{accountId}:{};
    return read(filter,({closure},day)=>{
      if(closure?.id!==closureId || closure.date!==day || closure.currency!==book.currency ||
        kind==="account" && closure.accountId!==accountId) throw Error();
      const dl=node("dl");
      dl.append(...closeMetadata(closure,language,book.timeZone));
      for(const [key,name] of [["opening","openingCashMinor"],["expected","expectedCashMinor"],["counted","countedCashMinor"],
        ["difference","differenceMinor"],["internalCash","internalCashNetMinor"],["transfer","transferNetMinor"],
        ["deposit","depositNetMinor"],["credit_card","creditCardNetMinor"],["debit_card","debitCardNetMinor"],
        ["card","cardNetMinor"],["other","otherNetMinor"]]){
        if(closure[name]!=null) dl.append(node("dt",w[key]??copy[language][key]),node("dd",formatAmount(closure[name],language,book.currency)));
      }
      body.append(node("h4",[accountName??w[kind],day].join(" · ")),dl);
      if(!closure.isComplete) body.append(node("p",copy[language].incomplete));
      if(closure.laterEntries) body.append(node("p",copy[language].laterEntries));
      body.append(...closureActions(closure,book,language,kind));
      if(kind==="shift") body.append(button(w.back,()=>load(offset)));
    });
  }
  function load(offset=0){
    return read({shifts:1,offset},(result,day)=>{
      if(result.date!==day || !Array.isArray(result.shifts)) throw Error();
      if(!result.shifts.length) status.textContent=w.empty;
      for(const shift of result.shifts){
        const row=node("article");
        row.append(node("strong",shift.closedByUsername),
          node("p",[shift.late?w.late:w.onTime,time(shift.closedAt,language,book.timeZone)].join(" · ")),
          button(w.detail,()=>inspect({closureScope:"shift",closureId:shift.id},offset)));
        body.append(row);
      }
      if(offset) body.append(button(w.previous,()=>load(Math.max(0,offset-20))));
      if(result.nextOffset!=null) body.append(button(w.next,()=>load(result.nextOffset)));
    });
  }
  date.oninput=clear;
  form.onsubmit=e=>{e.preventDefault();void load();};
  box.addEventListener("toggle",()=>{if(!box.open) clear();});
  return {
    render(next,locale,today){
      if(next===book && language===locale) return;
      clear();
      if(next!==book){box.open=false;date.value=today??"";}
      book=next;
      language=locale;
      w=labels[language];
      box.hidden=!["owner","administrator"].includes(book?.role);
      heading.textContent=w.title;
      label.replaceChildren(w.day,date);
      run.textContent=w.search;
    },
    action(notice){
      return button(w.detail,()=>{
        if(box.hidden || !openScreen(parent)) return;
        parent.open=box.open=true;
        date.value=notice.effectiveDate;
        heading.focus();
        void inspect(notice,0);
      });
    }
  };
}
