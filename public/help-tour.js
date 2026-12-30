import {openScreen} from "./screens.js";
import {action,icon,node} from "./help-center.js";

// A cancelled open-screen event means that the router accepted the request.
// Isolated panels without a router can still use the same tours.
export function openSection(target) {
  if(!target?.isConnected || target.closest("[hidden]"))return false;
  if(!openScreen(target))return false;
  for(let n=target;n;n=n.parentElement)if(n.tagName==="DETAILS")n.open=true;
  return true;
}

// These are destinations for individual steps, never selectors for reading field values.
const points={
  daily:[".dh-refresh",".dh-balance, .dh-values",".dh-chart",".dh-movement",".dh-toggle",".dh-journal .dh-link"],
  catalog:["[name=name]","[name=kind]",null],project:["#project-create [name=name]","#project-create [name=currency]","#project-create-button"],
  entry:["[name=cash]","[name=mixed]","[name=amount]","[name=method]"],
  transfers:["[name=fromAccount]","[name=amount]"],reconcile:["[name=account]","#reconciliation-button"],
  close:[null,"[name=account]",null,"[name=counted]"],cut:["[name=account]","#cash-cut-day-filter","[data-review-date]","#cash-cut-export-scope","#cash-cut-downloads","#cash-cut-share"],
  charts:["[name=from]","#report-run",".chart-launch"],small:["#report-run","#small-limit"],
  suppliers:["[name=supplierName]","#supplier-list",null,"#supplier-list"],
  telegram:["[data-tg=revoke]","[data-tg=start]","[name=code]","[name=alias]"],
  familyInvite:["[name=role]","#invite-button","#pending-invitations"],
  invite:[null,"[name=role]","#invite-button","#pending-invitations","#family-members"],
  calendar:["#calendar-month","#calendar-add","#calendar-grid"],csv:["#import-template-button","#import-preview-button"],
  supervision:["[name=accountId]","[name=date]",null,"[data-supervisor-format]"],
  family:["[name=familyName]","[name=currency]"],install:["#stable-login-link","#install-button"],
  consolidated:["[name=from]","#consolidation-totals","#financial-monitor"],
  notebook:["[data-help-key=notebookDate]"],recover:["#devices","[name=username]"],
  budgets:["input[type=month]"],offline:["#offline-link"],sync:["#offline-link"]
};
export function createTour({locale,panel,status,destinations}){
  const t=(es,en)=>locale()==="es"?es:en;
  const guide=node("aside"),progress=document.getElementById("guide-progress");
  guide.id="guided-tour";
  guide.tabIndex=-1;
  guide.setAttribute("aria-labelledby","tour-heading");
  guide.setAttribute("aria-describedby","tour-description");
  let current,mark;
  function unmark(){mark?.removeAttribute("data-guide-current");mark=null;}
  function stop(){
    unmark();
    current=null;
    guide.remove();
    guide.replaceChildren();
    if(progress){progress.hidden=true;progress.replaceChildren();}
  }
  function exit(){
    const {source}=current;
    const fromHelp=panel.contains(source);
    if(fromHelp && !openSection(panel))return;
    stop();
    if(source.isConnected && !source.closest("[hidden]"))source.focus();
    else document.getElementById("screen-title")?.focus();
  }
  function fieldFor(target,selector){
    if(!selector)return;
    const field=target.querySelector(selector);
    return field&&!field.closest("[hidden]")?field:null;
  }
  function pointAt(target,selector){
    const field=fieldFor(target,selector);
    if(!field)return;
    unmark();
    for(let n=field.parentElement;n&&n!==target;n=n.parentElement)if(n.tagName==="DETAILS")n.open=true;
    mark=field.closest("label")||field;
    mark.dataset.guideCurrent="";
    mark.scrollIntoView({block:"center",inline:"nearest"});
    if(field.tabIndex>=0)field.focus({preventScroll:true});
  }
  function step(index){
    const {steps,title,words,key,target}=current;
    const item=steps[index],short=typeof item!=="string";
    const destination=short?item.target:key==="catalog"&&index===2?"entry":
      key==="suppliers"&&index===2?"entry":key==="catalog"&&index===3?"editCatalog":key;
    const nextTarget=destination?document.querySelector(destinations[destination]):target;
    if(!nextTarget || nextTarget.closest("[hidden]") || !openSection(nextTarget)){
      const message=t("Este paso requiere una sección que todavía no está disponible. Comprueba el espacio, los permisos y las cuentas o rubros creados.",
        "That section is not available yet. Check your workspace, permissions, accounts and categories.");
      if(!guide.isConnected){status.textContent=message;status.scrollIntoView({block:"center"});stop();}
      else guide.querySelector("[role=status]").textContent=message;
      return;
    }
    unmark();
    current.index=index;
    current.screen=document.body.dataset.screen;
    current.destination=nextTarget;
    if(progress){progress.hidden=true;progress.replaceChildren();}
    if(nextTarget.tagName==="DETAILS")nextTarget.querySelector(":scope > summary").after(guide);
    else if(progress && document.body.dataset.screen){progress.hidden=false;progress.append(guide);}
    else nextTarget.before(guide);
    guide.lang=locale();
    const position=t("Paso ","Step ")+(index+1)+t(" de "," of ")+steps.length;
    const heading=node("strong",short?position+" · "+title:title+" · "+(index+1)+" / "+steps.length);
    heading.id="tour-heading";
    const description=node("p",short?item.text:item);
    description.id="tour-description";
    const bar=node("div",null,"guide-bar");
    bar.setAttribute("aria-hidden","true");
    for(let i=0;i<steps.length;i++)bar.append(node("span",null,i<=index?"done":""));
    const close=action("",exit,"guide-close");
    close.setAttribute("aria-label",words.exit);
    close.append(icon("close"));
    const controls=node("div",null,"guide-controls");
    const prev=action(words.back,()=>step(index-1),"guide-back");
    prev.prepend(icon("back"));prev.disabled=!index;
    const last=index===steps.length-1;
    const next=action(last?words.finish:words.next,last?exit:()=>step(index+1));
    if(!last)next.append(icon("next"));
    controls.append(prev,next);
    const info=node("p");info.setAttribute("role","status");
    guide.replaceChildren(heading,close,bar,description,info,controls);
    const field=short?item.field:points[key]?.[index];
    if(field){
      const fieldNode=fieldFor(nextTarget,field);
      if(fieldNode){
        mark=fieldNode.closest("label")||fieldNode;
        mark.dataset.guideCurrent="";
      }
      if(fieldNode || ["reception","notebook"].includes(destination)){
        const jump=action(t("Ver aquí","Show me"),()=>{
          if(!fieldFor(nextTarget,field)){
            info.textContent=t("Completa el paso anterior o revisa el estado de la caja para que aparezca esta opción.",
              "Finish the previous step or check the drawer status to see this option.");
            return;
          }
          info.textContent="";
          pointAt(nextTarget,field);
        },"guide-jump");
        description.append(" ",jump);
      }
    }
    guide.focus({preventScroll:true});
    guide.scrollIntoView({block:"start"});
  }
  function start(target,source,title,steps,words,key){
    stop();
    if(!target||target.closest("[hidden]")){status.textContent=words.unavailable;status.scrollIntoView({block:"center"});return;}
    status.textContent="";
    key??=Object.keys(destinations).find(k=>words[k]?.[0]===title);
    current={target,source,title,steps,words,key,guideLocale:locale()};
    step(0);
  }
  guide.onkeydown=e=>{if(e.key==="Escape"&&current){e.preventDefault();exit();}};
  document.addEventListener("screen-changed",event=>{
    if(!current || !progress)return;
    if(event.detail.id===current.screen&&guide.isConnected){
      progress.hidden=!progress.contains(guide);
      return;
    }
    const resume=action(t("Continuar guía","Resume guide")+" · "+current.title,()=>step(current.index),"guide-back");
    const close=action("",stop,"guide-close");
    close.setAttribute("aria-label",current.words.exit);
    close.append(icon("close"));
    progress.replaceChildren(resume,close);
    progress.hidden=false;
  });
  return {start,stop,active:()=>current};
}
