// Visibility of a screen and the user's permission to access it are independent.
// Only the owning module sets hidden. Neither history nor a shortcut grants access.
const home="workspace-title";
const get=id=>document.getElementById(id);
// Feature widgets also run standalone in tests, where the original disclosure
// remains usable without a router.
export function openScreen(target){
  return !document.body.dataset.screen ||
    !document.dispatchEvent(new CustomEvent("open-screen",{cancelable:true,detail:{target}}));
}
export function createScreens(rows,highlight,words,closeMenu) {
  const workspace=get("workspace"), book=get("books"), bar=get("screen-bar"), title=get("screen-title");
  const routes=new Map(rows.map(({target})=>[target.id,target]));
  const actions=[...get("home-actions").querySelectorAll("[data-open]")];
  const catalog="catalog-panel", manage="manage-panel";
  for(const [id,el] of routes)el.dataset.route=id;
  for(const [part,route] of Object.entries({
    "account-create":catalog,"category-template-panel":catalog,"entry-status":"entry",
    "more-entries":"entries","journal-title":"entries","retry":"diagnostic-log","status":"diagnostic-log"
  }))get(part).dataset.route=route;
  for(const button of actions) button.onclick=()=>visit(get(button.dataset.open));
  let current=home,scope,depth=0;
  function visible(target){
    return target?.isConnected && !target.closest("[hidden]");
  }
  function routeOf(target) {
    return target.closest("[data-route]")?.dataset.route || home;
  }
  function display(el,show){
    el.classList.toggle("screen-away",!show);
  }
  function label(){
    const text=words();
    if(title.textContent!==text[current])title.textContent=text[current];
    if(bar.hidden!==(current===home))bar.hidden=current===home;
    for(const button of actions) {
      const id=button.dataset.open;
      if(button.textContent!==text[id])button.textContent=text[id];
      const shown=visible(get(id)) && (id!=="new-family" || !book.options.length);
      if(button.hidden===shown)button.hidden=!shown;
    }
  }

  function paint(){
    document.body.dataset.screen=current;
    // Details outside the selected module must not be reachable by scrolling,
    // tabbing or assistive technology. Keep sibling panels mounted for drafts.
    for(const [id,el] of routes) {
      if(id===home)continue;
      const active=id===current || (current===catalog&&id===manage);
      display(el,active);
      if(el.tagName==="DETAILS" && !active && el.open) el.open=false;
    }
    for(const part of document.querySelectorAll("#workspace [data-route], #status, #retry")){
      const id=part.dataset.route;
      if(!routes.has(part.id))display(part,current===id);
    }
    for(const el of get(manage).children){
      if(["manage-status","guided-tour"].includes(el.id)||el.hasAttribute("data-context-guide"))continue;
      display(el,current===catalog ? routeOf(el)===catalog : current===manage && routeOf(el)===manage);
    }
    const panel=routes.get(current);
    if(current===catalog)get(manage).open=true;
    if(panel.tagName==="DETAILS"&&!panel.open)panel.open=true;
    label();
    highlight(current);
  }

  function sync(){
    if(workspace.hidden){
      scope=undefined;
      depth=0;
      current=home;
      get("diagnostic-log").classList.remove("screen-away");
      delete document.body.dataset.screen;
      return;
    }
    if(!book.disabled) previousBook=book.value;
    if(!scope){
      scope=crypto.randomUUID();
      current=home;
      depth=0;
      paint();
      // Keep any invocation URL untouched. State contains no book, user or form data.
      if(!location.hash) history.replaceState({scope,screen:home,depth},"");
      return;
    }
    if(!book.disabled && !visible(routes.get(current)))return reset();
    label();
  }

  const entry=get("entry");
  function pending(){
    const f=entry.elements;
    return !!(f.amount.value||f.note.value||f.reason.value||f.secondAmount.value||
      f.tender?.value||f.changeRef?.value||f.purchaseItemId?.value||f.supplier?.value||f.mixed.checked||
      entry.querySelector("#visit-supplies article"));
  }
  function confirmLeave(){
    return current!=="entry" || !pending() || confirm(document.documentElement.lang==="es"
      ?"Este movimiento aún no se ha guardado. ¿Salir y dejar el borrador en Registrar movimiento?"
      :"This transaction has not been saved. Leave the draft in Record transaction?");
  }
  function visit(target,{record=true,check=true,focus=true}={}){
    if(!scope||!visible(target))return false;
    const id=routeOf(target);
    if(!visible(routes.get(id)))return false;
    const changed=id!==current;
    if(changed && check && !confirmLeave())return false;
    closeMenu();
    if(changed && record && !location.hash) {
      history.pushState({scope,screen:id,depth:++depth},"");
    }
    current=id;
    paint();
    for(let p=target;p&&p!==workspace;p=p.parentElement){
      if(p.tagName==="DETAILS"&&!p.open)p.open=true;
    }
    if(focus){
      const heading=current===home?get(home):title;
      heading.tabIndex=-1;
      heading.focus({preventScroll:true});
      window.scrollTo({top:0,behavior:"instant"});
      if(target!==routes.get(id)&&target.getClientRects().length)target.scrollIntoView({block:"start",behavior:"instant"});
    }
    if(changed || id===home)document.dispatchEvent(new CustomEvent("screen-changed",{detail:{id}}));
    return true;
  }
  function reset(){
    if(!scope)return;
    scope=crypto.randomUUID();
    depth=0;
    if(!location.hash)history.replaceState({scope,screen:home,depth},"");
    visit(get(home),{record:false,check:false});
  }
  function back(){
    if(depth>0 && history.state?.scope===scope) history.back();
    else visit(get(home),{record:false});
  }
  window.addEventListener("popstate",event=>{
    if(!scope||workspace.hidden||location.hash)return;
    const state=event.state;
    if(state?.scope!==scope || !visible(routes.get(state.screen)))return reset();
    if(current!==state.screen&&!confirmLeave()){
      history.pushState({scope,screen:current,depth:state.depth+1},"");
      depth=state.depth+1;
      return;
    }
    depth=state.depth;
    visit(routes.get(state.screen),{record:false,check:false});
  });
  get("screen-back").onclick=back;
  get("screen-home").onclick=()=>visit(get(home));
  document.addEventListener("open-screen",event=>{
    if(visit(event.detail?.target))event.preventDefault();
  });
  // A top-level summary acts as a return control. Nested disclosures stay local.
  workspace.addEventListener("click",event=>{
    const summary=event.target.closest("summary");
    if(!summary || event.target.closest("a,button,input,select"))return;
    const panel=summary.parentElement;
    if(!routes.has(panel.id))return;
    event.preventDefault();
    visit(panel.id===current && panel.open ? get(home) : panel);
  });
  // Changing the workspace resets the live journal form. Keep its draft if cancelled.
  let previousBook;
  book.addEventListener("focus",()=>{previousBook=book.value;});
  book.addEventListener("change",event=>{
    if(pending()&&!confirm(document.documentElement.lang==="es"?
      "Hay un movimiento sin guardar. ¿Cambiar de espacio y descartar el borrador?":
      "There is an unsaved transaction. Switch workspaces and discard it?")){
      book.value=previousBook;
      event.stopImmediatePropagation();
    }else previousBook=book.value;
  },true);
  get("logout-button").addEventListener("click",event=>{
    if(pending()&&!confirm(document.documentElement.lang==="es"?
      "Hay un movimiento sin guardar. ¿Cerrar sesión y descartar el borrador?":
      "There is an unsaved transaction. Sign out and discard it?"))event.stopImmediatePropagation();
  },true);
  return {visit,sync,reset};
}
