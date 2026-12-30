import {freeSupplies} from "./visit-supplies.js";
import {showSaved} from "./save-feedback.js";
import {openScreen} from "./screens.js";
import {visitAdjustments} from "./visit-adjustments.js";
import {apiFetch as fetch} from "./diagnostic-log.js";
import {createChangeCredit} from "./change-credit.js";
import {formatAmount,parseAmount} from "./journal.js";

const reasons={
  control:["Control incluido","Included follow-up"],staff:["Personal del equipo","Staff"],
  family:["Familiar","Family member"],courtesy:["Cortesía","Courtesy"],
  authorized:["Autorización profesional","Authorized waiver"],prepaid:["Pagada anteriormente","Already paid"]
};
function element(tag,text){
  const node=document.createElement(tag);
  if(text)node.textContent=text;
  return node;
}

export function deskEvents(panel,locale){
  const container=element("div");
  container.id="desk-events";
  panel.querySelector("summary").after(container);
  const setBook=createChangeCredit(locale);
  let revision=0,current,language;
  const t=(es,en)=>locale()==="es"?es:en;
  const reasonName=key=>reasons[key]?.[locale()==="es"?0:1]??"";
  document.addEventListener("open-free-visit",({detail})=>{
    const card=container.querySelector("#free-visit");
    if(!card || panel.hidden||!openScreen(panel))return;
    panel.open=card.open=true;
    const account=card.querySelector("select");
    if(detail?.accountId && account.value!==detail.accountId){
      account.value=detail.accountId;
      account.dispatchEvent(new Event("change"));
    }
    account.focus({preventScroll:true});
    card.scrollIntoView({block:"start"});
  });
  function open(book,cash=[],today="",accounts=[]){
    const version=++revision;
    current=[book,cash,today,accounts];
    language=locale();
    setBook(book);
    container.replaceChildren();
    const income=accounts.filter(a=>a.kind==="income");
    if(!book||panel.hidden||!income.length)return;
    const money=v=>formatAmount(v,locale(),book.currency);
    visitAdjustments(panel,container,book,cash,today,locale,controller.signal);
    for(const mode of ["visits","change"]){
      const visits=mode==="visits";
      const card=element("details");
      card.id=visits?"free-visit":"owed-change";
      const title=visits?t("Sin cobro hoy","No collection today"):t("Cambio por devolver","Change owed");
      const form=element("form"),rows=element("div"),status=element("p"),result=element("p");
      status.setAttribute("role","status");
      result.setAttribute("role","status");
      card.append(element("summary",title),form,status,result,rows);
      const field=(name,label,kind="text",limit=100)=>{
        const wrap=element("label"),input=element(kind==="select"?"select":"input");
        input.name=name;
        input.dataset.helpKey=({account:"visitCash",category:"visitCategory",changeRef:"findTicket"})[name]??name;
        if(kind!=="select"){input.type=kind;input.maxLength=limit;}
        wrap.append(element("span",label),input);
        form.append(wrap);
        return input;
      };
      const account=field("account",t("Caja o profesional","Cash account or professional"),"select");
      account.required=true;
      if(cash.length!==1)account.add(new Option(t("Elige una caja","Choose account"),""));
      for(const a of cash)account.add(new Option(a.name,a.id));
      let date,late,search,save,picker;
      if(visits){
        date=field("date",t("Fecha de atención","Service date"),"date");
        date.value=date.max=today;
        date.required=true;
        const category=field("category",t("Actividad","Service"),"select");
        for(const a of income)category.add(new Option(a.name,a.id));
        category.required=true;
        const why=field("visitReason",t("Motivo del importe cero","Reason for zero charge"),"select");
        why.required=true;
        why.add(new Option(t("Elige el motivo","Select reason"),""));
        for(const key in reasons)why.add(new Option(reasonName(key),key));
        form.append(element("p",money("0")+" · "+t("Suma una atención sin mover dinero. Omite nombres y datos clínicos.","Counts one visit without moving money. Omit patient and clinical data.")));
        const hint=element("p",t("Para un código RP- usa Corregir, devolver o reprogramar → Usar una atención ya pagada. Este formulario también permite pagos anteriores registrados fuera del sistema.",
          "For an RP- code open Correct, refund or reschedule → Use a prepaid visit. This form also accepts historical payments recorded elsewhere."));
        hint.hidden=true;why.onchange=()=>{hint.hidden=why.value!=="prepaid";};form.append(hint);
        field("visitRef",t("Comprobante (opcional)","Voucher (optional)"),"text",48);
        field("authorizedBy",t("Autorizó (opcional)","Authorized by (optional)"));
        const note=field("visitNote",t("Observaciones (opcional)","Notes (optional)"),"text",500);
        picker=freeSupplies(form,locale,book,account,category,date,note,"free-supplies");
        late=field("lateReason",t("Motivo del registro tardío","Reason for late entry"),"text",240);
        late.parentElement.hidden=true;
        save=element("button",t("Guardar atención sin cobro","Save visit without collection"));
      }else{
        form.append(element("p",t("Usa la referencia del vale. Para descontarlo de otra consulta, usa Ingreso → Efectivo → Cambio y saldo a favor.","Use the ticket reference. To apply it to another service choose Income → Cash → Change and credit.")));
        search=field("changeRef",t("Buscar vale (opcional)","Find ticket (optional)"),"text",32);
        save=element("button",t("Consultar saldos","View balances"));
      }
      form.append(save);
      container.append(card);
      let seq=0,pending,busy=false;
      const url=()=>"/api/v1/books/"+encodeURIComponent(book.id)+"/cash-activity?"+new URLSearchParams({
        familyId:book.familyId,accountId:account.value,date:date?.value||today,mode,reference:search?.value.trim().toUpperCase()??""
      });
      const fail=()=>t("No se pudo confirmar. Revisa la conexión, la fecha y los permisos.","Unable to confirm. Check connection, date and permissions.");
      async function send(body,done){
        if(busy)return;
        const path=url(),payload=JSON.stringify(body);
        if(pending?.path!==path||pending.payload!==payload)pending={path,payload,id:crypto.randomUUID()};
        busy=true;
        card.inert=true;
        status.textContent=t("Guardando…","Saving…");
        try{
          const response=await fetch(path,{method:"POST",headers:{"content-type":"application/json","idempotency-key":pending.id},body:payload});
          if(version!==revision)return;
          if(!response.ok){
            const info=await response.json().catch(()=>({}));
            if(info.code==="SUPPLY_CONFLICT"){
              status.textContent=t("Revisa los insumos.","Check supplies.");picker.conflict();return;
            }
            status.textContent=info.code==="TICKET_UNAVAILABLE"?t("Código ya utilizado, de otra caja o actividad, o día cerrado.","Used code, different account or service, or closed day."):response.status===409?t("El registro o saldo cambió. Verifica antes de repetir.","Record or balance changed. Check before retrying."):fail();
            return;
          }
          pending=null;
          done();
          if(response.status===201&&visits&&body.categoryId)showSaved(t("¡Atención registrada!","Visit recorded!"),
            (body.reason==="prepaid"?t("Pagada anteriormente · ","Previously paid · "):t("Sin cobro · ","No charge · "))+money(0));
          status.textContent=t("Guardado.","Saved.");
          document.querySelector("#entry")?.dispatchEvent(new CustomEvent("visit-changed",{
            detail:{source:card,stock:!!body.supplies?.length}
          }));
          await load();
        }catch{if(version===revision)status.textContent=fail();}
        finally{busy=false;card.inert=false;}
      }
      async function load(){
        const request=++seq;
        rows.replaceChildren();result.textContent="";
        if(!account.value || (date&&!date.value))return;
        try{
          const response=await fetch(url(),{cache:"no-store"});
          if(!response.ok)throw Error();
          const data=await response.json();
          if(request!==seq||version!==revision)return;
          const list=(visits?data.visits:data.tickets)??[];
          result.textContent=(visits?t("Sin cobro registrados","Recorded without collection"):t("Vales pendientes","Open tickets"))+
            " · "+list.filter(x=>!x.cancelledAt).length+(data.more?"+":"");
          for(const row of list){
            const block=element("section");
            rows.append(block);
            if(visits){
              block.append(element("strong",row.category+" · "+reasonName(row.reason)),
                element("p",[row.reference,row.authorizedBy,row.note,row.lateReason,row.recordedBy,
                  new Date(row.createdAt).toLocaleString(locale(),{timeZone:book.timeZone})].filter(Boolean).join(" · ")));
              if(row.materials?.length){
                const detail=element("details");
                detail.append(element("summary",t("Consumo de inventario","Inventory usage")+" · "+row.materials.length));
                for(const m of row.materials)detail.append(element("p",m.name+" · "+m.sku+" · "+
                  new Intl.NumberFormat(locale(),{maximumFractionDigits:3}).format(m.qty/1000)+" "+m.unit+" · "+money(m.cost)));
                detail.append(element("p",t("Costo histórico. La caja no se modifica.","Historical cost. No cash impact.")));
                block.append(detail);
              }
              if(row.cancelledAt)block.append(element("p",t("Anulada","Cancelled")+" · "+row.cancelReason));
              else if(["owner","administrator"].includes(book.role)){
                const cancel=element("button",t("Anular con motivo","Cancel with reason"));
                cancel.onclick=()=>{
                  const reason=window.prompt(t("Motivo de la anulación","Cancellation reason"))?.trim();
                  if(reason)void send({cancelId:row.id,cancelReason:reason},()=>{});
                };
                block.append(cancel);
              }
            }else{
              block.append(element("strong",row.reference+" · "+money(row.balance)+" · "+row.since));
              const wrap=element("label"),refund=element("input");
              refund.inputMode="decimal";refund.maxLength=19;refund.dataset.helpKey="refundChange";
              wrap.append(element("span",t("Efectivo a devolver","Cash to return")),refund);
              const submit=element("button",t("Registrar devolución","Record refund"));
              submit.onclick=()=>{
                const value=parseAmount(refund.value,book.currency);
                if(!value||BigInt(value)>BigInt(row.balance)){
                  status.textContent=t("Revisa el importe a devolver.","Check refund amount.");refund.focus();return;
                }
                if(confirm(t("¿Ya entregaste ","Did you return ")+money(value)+" · "+row.reference+"?"))
                  void send({reference:row.reference,amountMinor:value},()=>{});
              };
              block.append(wrap,submit);
            }
          }
        }catch{if(request===seq)result.textContent=fail();}
      }
      account.onchange=()=>{status.textContent="";void load();};
      if(date)date.onchange=()=>{
        late.required=date.value<today;
        late.parentElement.hidden=!late.required;
        void load();
      };
      if(visits)document.querySelector("#entry")?.addEventListener("visit-changed",({detail})=>{
        if(detail?.source!==card&&version===revision&&card.open)void load();
      },{signal:controller.signal});
      card.ontoggle=()=>{if(card.open)void load();};
      if(!visits)document.querySelector("#entry")?.addEventListener("ledger-changed",()=>{
        if(!busy&&version===revision&&card.open)void load();
      },{signal:controller.signal});
      form.onsubmit=event=>{
        event.preventDefault();
        if(!visits){void load();return;}
        const f=form.elements;
        const body={categoryId:f.category.value,reason:f.visitReason.value,reference:f.visitRef.value,
          authorizedBy:f.authorizedBy.value,note:f.visitNote.value,lateReason:late.required?late.value:""};
        if(!picker.append(body))return;
        void send(body,()=>{
          picker.reset();
          f.visitReason.value=f.visitRef.value=f.authorizedBy.value=f.visitNote.value=late.value="";
        });
      };
    }
    container.append(element("p",t("Conteo manual opcional · Incluye también las atenciones sin cobro en el total del día.","Optional manual count · Include unpaid visits in your daily total.")));
  }
  let controller;
  const reset=(...args)=>{controller?.abort();controller=new AbortController();open(...args);};
  return {open:reset,render(){if(current&&language!==locale())reset(...current);}};
}
