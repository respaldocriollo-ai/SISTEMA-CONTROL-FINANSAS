// Short-lived acknowledgement only. Keep the full receipt in the current screen.
let current, timer;
export function clearFeedback(){
  clearTimeout(timer);
  current?.remove();
  current=undefined;
}

export function showSaved(title,detail,thanks=false){
  clearFeedback();
  if(document.hidden)return;
  const box=document.createElement("div"),icon=document.createElement("span");
  const text=document.createElement("div"),heading=document.createElement("strong");
  const dismiss=document.createElement("button");
  box.className="save-feedback"+(thanks?" save-thanks":"");
  icon.setAttribute("aria-hidden","true");
  icon.textContent=thanks?"😊":"✓";
  text.setAttribute("role","status");
  text.setAttribute("aria-atomic","true");
  dismiss.type="button";
  dismiss.textContent="×";
  dismiss.setAttribute("aria-label",document.documentElement.lang.startsWith("en")?"Dismiss message":"Cerrar aviso");
  dismiss.onclick=clearFeedback;
  box.append(icon,text,dismiss);
  current=box;
  document.body.append(box);
  heading.textContent=title;
  text.append(heading,document.createTextNode(detail));
  timer=setTimeout(clearFeedback,thanks?7000:4500);
}

if(typeof document!=="undefined"){
  document.addEventListener("submit",clearFeedback,true);
  document.addEventListener("input",clearFeedback,true);
  document.addEventListener("screen-changed",clearFeedback);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)clearFeedback();});
  window.addEventListener("pagehide",clearFeedback);
}
