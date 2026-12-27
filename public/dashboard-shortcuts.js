// Store module keys only. Access comes from the selected book and current navigation.
const storageKey="finansas.ui.shortcuts";
const defaults=["money-calendar","cash-cut","budgets"];
const copy={
  es:{
    title:"Accesos rápidos",edit:"Personalizar",position:"Acceso",empty:"Sin acceso rápido",
    instructions:"Elige hasta tres módulos y su orden. Este navegador comparte la selección entre sesiones y solo muestra los módulos disponibles en cada espacio.",
    save:"Guardar",cancel:"Cancelar",reset:"Usar sugeridos",repeat:"Elige módulos distintos o deja un espacio libre.",
    saved:"Accesos guardados.",temporary:"No se pudo guardar en este navegador. La selección durará hasta recargar.",
  },
  en:{
    title:"Quick links",edit:"Customize",position:"Link",empty:"No shortcut",
    instructions:"Choose up to three modules in order. This browser shares your choices across sessions and shows only the modules available in each workspace.",
    save:"Save",cancel:"Cancel",reset:"Use suggestions",repeat:"Choose different modules or leave a position empty.",
    saved:"Shortcuts saved.",temporary:"Unable to save in this browser. Your selection will last until you reload.",
  },
};

function element(tag,parent){
  const item=document.createElement(tag);
  parent.append(item);
  if(tag==="button") item.type="button";
  return item;
}

export function createDashboardShortcuts(groups,visit,groupIcon){
  const modules=groups.flatMap(([group,ids])=>ids.map(id=>({group,id,target:document.getElementById(id)})))
    .filter(({id,target})=>target && !["workspace-title","entry","entries","logout-button"].includes(id));
  const overview=document.getElementById("overview");
  const panel=document.createElement("section");
  panel.id="dashboard-shortcuts";
  panel.hidden=true;
  panel.setAttribute("aria-labelledby","shortcuts-title");
  document.getElementById("recent-panel").before(panel);
  const heading=element("div",panel),title=element("h3",heading),edit=element("button",heading);
  heading.className="overview-heading";
  title.id="shortcuts-title";
  const links=element("div",panel),editor=element("div",panel);
  links.className="shortcut-links";
  editor.id="shortcut-editor";
  editor.hidden=true;
  edit.setAttribute("aria-controls",editor.id);
  edit.setAttribute("aria-expanded","false");
  const help=element("p",editor);
  help.id="shortcut-instructions";
  const slots=element("div",editor);
  slots.className="shortcut-slots";
  const selects=defaults.map(()=>{
    const label=element("label",slots);
    element("span",label);
    const select=element("select",label);
    select.setAttribute("aria-describedby",help.id);
    return select;
  });
  const actions=element("div",editor);
  actions.className="shortcut-actions";
  const save=element("button",actions),reset=element("button",actions),cancel=element("button",actions);
  const status=element("p",panel);
  status.setAttribute("role","status");
  let allowed=false,chosen=defaults,signature,words,w,available=[];
  try{
    const saved=JSON.parse(localStorage.getItem(storageKey));
    if(Array.isArray(saved) && saved.length<=3 && new Set(saved).size===saved.length &&
      saved.every(key=>modules.some(m=>m.id===key))) chosen=saved;
  }catch{ /* Storage may be disabled on this device. */ }

  function canUse(item){
    return allowed && !item.target.closest("[hidden]") && !overview.closest("[hidden]");
  }
  function drawLinks(){
    links.replaceChildren();
    for(const id of chosen){
      const item=available.find(m=>m.id===id);
      if(!item) continue;
      const button=element("button",links);
      button.dataset.shortcut=id;
      button.setAttribute("aria-controls",id);
      button.append(groupIcon(defaults.includes(id)?id:item.group),words[id]);
      button.addEventListener("click",()=>{if(canUse(item)) visit(item.target);});
    }
  }
  function populate(values){
    selects.forEach((select,i)=>{
      select.previousElementSibling.textContent=w.position+" "+(i+1);
      select.replaceChildren(new Option(w.empty,""));
      for(const [key] of groups){
        const group=document.createElement("optgroup");
        group.label=words[key];
        for(const item of available) if(item.group===key) group.append(new Option(words[item.id],item.id));
        if(group.children.length) select.append(group);
      }
      select.value=available.some(m=>m.id===values[i])?values[i]:"";
    });
  }
  function editing(open,focus=true){
    editor.hidden=!open;
    links.hidden=open;
    edit.setAttribute("aria-expanded",String(open));
    status.textContent="";
    if(open) populate(chosen);
    else for(const select of selects) select.replaceChildren();
    if(focus) (open?selects[0]:edit).focus();
  }
  edit.addEventListener("click",()=>editing(editor.hidden));
  cancel.addEventListener("click",()=>editing(false));
  panel.addEventListener("keydown",event=>{
    if(event.key==="Escape" && !editor.hidden){event.preventDefault();editing(false);}
  });
  reset.addEventListener("click",()=>{
    populate(defaults);
    status.textContent="";
    selects[0].focus();
  });
  editor.addEventListener("change",()=>{status.textContent="";});
  save.addEventListener("click",()=>{
    if(!allowed || editor.hidden || panel.hidden) return;
    const next=[];
    for(const select of selects){
      const id=select.value;
      if(!id || !available.some(m=>m.id===id && canUse(m))) continue;
      if(next.includes(id)){
        status.textContent=w.repeat;
        select.focus();
        return;
      }
      next.push(id);
    }
    chosen=next;
    drawLinks();
    editing(false);
    try{
      localStorage.setItem(storageKey,JSON.stringify(next));
      status.textContent=w.saved;
    }catch{status.textContent=w.temporary;}
  });

  function sync(language,labels){
    if(!language) return;
    const current=allowed?modules.filter(canUse):[];
    const key=language+":"+current.map(m=>m.id).join(",");
    if(key===signature) return;
    signature=key;
    words=labels;
    w=copy[language];
    available=current;
    if(panel.hidden!==!current.length) panel.hidden=!current.length;
    if(panel.hidden){
      links.replaceChildren();
      editing(false,false);
      return;
    }
    title.textContent=w.title;
    edit.textContent=w.edit;
    help.textContent=w.instructions;
    save.textContent=w.save;
    reset.textContent=w.reset;
    cancel.textContent=w.cancel;
    status.textContent="";
    if(!editor.hidden) populate(selects.map(select=>select.value));
    drawLinks();
  }
  return {sync,selectBook(book){
    allowed=["owner","administrator"].includes(book?.role);
    signature=undefined;
    editing(false,false);
    links.replaceChildren();
    panel.hidden=true;
  }};
}
