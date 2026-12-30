import {apiFetch} from "./diagnostic-log.js";
import {parseMilli} from "./quantity.js";

const el=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});
const button=(title,onclick)=>Object.assign(el("button",title),{type:"button",onclick});

// Share the same price-free picker across charges, free visits, redemptions and the encrypted register.
export function freeSupplies(form,locale,book,cash,category,date,note,id){
  const route=(path,params)=>"/api/v1/books/"+encodeURIComponent(book.id)+"/"+path+"?"+
    new URLSearchParams({familyId:book.familyId,...params});
  const picker=createVisitSupplies(form,locale,route,{id,fields:{cash,category,date,note},free:true});
  picker.render(book);
  return picker;
}

export function createVisitSupplies(form,locale,route,options={}){
  const f=options.fields??form.elements,box=el("details"),heading=el("summary"),intro=el("p"),chosen=el("div");
  const label=el("label"),title=el("span"),search=el("input"),toolbar=el("div"),results=el("div"),notice=el("p");
  const t=(es,en)=>locale()==="es"?es:en;
  const lines=new Map();
  let scope="",request=0,language,book;
  box.id=options.id??"visit-supplies";box.className="visit-supplies";box.hidden=true;
  notice.setAttribute("role","status");
  search.type="search";search.maxLength=150;search.dataset.helpKey="supplySearch";
  label.append(title,search);
  const find=button("",()=>{notice.textContent="";void load();});
  toolbar.append(label,find);
  box.append(heading,intro,chosen,toolbar,notice,results);
  f.note.parentElement.before(box);
  function context(){
    return [f.cash.value,f.category.value,f.date.value].join("/");
  }
  function reset(){
    request++;find.disabled=false;lines.clear();chosen.replaceChildren();results.replaceChildren();
    notice.textContent=search.value="";box.open=false;scope="";
    heading.textContent=t("Insumos usados · opcional","Supplies used · optional");
  }
  function render(current){
    const visible=current?.kind==="project"&&["cashier","owner","administrator"].includes(current.role)
      && (options.free || f.kind.value==="free" || (f.kind.value==="income" && f.attendanceRecord.checked));
    if(book?.id!==current?.id||book?.familyId!==current?.familyId||!visible)reset();
    book=current;
    box.hidden=!visible;
    if(!visible)return;
    if(language!==locale()){
      language=locale();
      intro.textContent=options.local?t("Elige los materiales utilizados. Disponible indica lo guardado en el equipo menos tus pendientes. Se verifica al sincronizar.",
        "Pick materials used. Available stock reflects this device’s copy minus pending uses. Verified at sync."):
        options.free?t("Elige solo lo utilizado ahora. Se descontará del inventario sin mover dinero en caja.",
          "Choose only what you used now. Stock will decrease without a cash transaction."):t("Elige lo que se usó en esta atención. Al guardar se descontará del inventario. El importe de arriba es lo que cobraste.",
        "Pick what was used for this visit. Saving deducts stock. Enter the amount collected above.");
      title.textContent=t("Buscar por nombre o código","Find by name or code");
      find.textContent=t("Buscar","Search");
      draw();
      if(box.open)void load();
    }
    if(scope && context()!==scope){
      const previous=lines.size,open=box.open;
      reset();
      if(previous||open){
        box.open=true;
        if(previous)notice.textContent=t("Cambiaste de caja, rubro o fecha. Vuelve a elegir los insumos.","Account, category or date changed. Pick supplies again.");
        if(open)void load();
      }
    }
  }
  const display=n=>new Intl.NumberFormat(locale(),{maximumFractionDigits:3}).format(Number(n)/1000);
  function draw(){
    heading.textContent=lines.size?t("Insumos usados","Supplies used")+" · "+lines.size:t("Insumos usados · opcional","Supplies used · optional");
    chosen.replaceChildren();
    for(const [id,line] of lines){
      const {item}=line;
      const card=el("article"),holder=el("label"),qty=el("input");
      card.append(el("strong",item.name+" · "+item.sku));
      qty.inputMode="decimal";qty.maxLength=15;qty.value=line.value;qty.dataset.helpKey="supplyQty";
      qty.oninput=()=>{line.value=qty.value;qty.setCustomValidity("");};
      line.input=qty;
      holder.append(el("span",t("Cantidad","Quantity")+" · "+item.unit),qty);
      card.append(holder,button(t("Quitar","Remove"),()=>{
        lines.delete(id);draw();notice.textContent="";void load();
      }));
      chosen.append(card);
    }
  }
  async function load(offset=0){
    const ticket=++request;
    scope=context();
    if(!offset)results.replaceChildren();
    if(!f.cash.value||!f.category.value||!f.date.value){
      notice.textContent=t("Elige caja, rubro y fecha antes de buscar.","Choose account, category and date first.");return;
    }
    find.disabled=true;
    try{
      const params={mode:"service",cashId:f.cash.value,categoryId:f.category.value,date:f.date.value,search:search.value,offset};
      let data;
      if(options.local){
        data=options.local(params);
        if(!data){
          notice.textContent=t("Falta el catálogo en este equipo. Abre la caja local con internet para actualizarlo.",
            "Catalog missing on this device. Open the local register online to refresh it.");return;
        }
      }else{
        const res=await apiFetch(route("inventory",params),{cache:"no-store"});
        if(!res.ok)throw Error();
        data=await res.json();
      }
      if(request!==ticket||scope!==context())return;
      if(!data.items.length)notice.textContent=t("Sin resultados para esa fecha. Verifica el nombre o pide al titular que habilite el insumo en Inventario.",
        "No matches for that date. Check the name or ask a manager to enable the supply in Inventory.");
      for(const item of data.items){
        const pick=button(item.name+" · "+item.sku,()=>{
          if(lines.size>=12){notice.textContent=t("Máximo 12 modelos por atención.","Up to 12 models per visit.");return;}
          lines.set(item.id,{item,value:"1"});
          pick.disabled=true;notice.textContent="";draw();
          lines.get(item.id).input.focus({preventScroll:true});
          chosen.scrollIntoView({block:"nearest"});
        });
        pick.disabled=lines.has(item.id)||item.stockMilli==="0";
        pick.append(el("span",t("Disponible","Available")+" · "+display(item.stockMilli)+" "+item.unit));
        results.append(pick);
      }
      if(data.nextOffset!=null){
        const more=button(t("Más modelos","More models"),()=>{more.remove();void load(data.nextOffset);});
        results.append(more);
      }
    }catch{
      if(ticket===request)notice.textContent=t("No se pudo consultar el inventario. Revisa la conexión y pulsa Buscar.","Inventory unavailable. Check the connection and try Search.");
    }finally{if(ticket===request)find.disabled=false;}
  }
  box.ontoggle=()=>{if(box.open){find.disabled=false;void load();}};
  search.oninput=()=>{request++;results.replaceChildren();notice.textContent="";find.disabled=false;};
  box.addEventListener("keydown",e=>{
    if(e.key==="Enter"&&e.target.tagName==="INPUT"){e.preventDefault();if(e.target===search)void load();}
  });
  form.addEventListener("change",e=>{if([f.category,f.cash,f.date].includes(e.target))render(book);});
  form.addEventListener("entry-saved",reset);
  function append(data){
    if(!lines.size)return true;
    if((!options.free&&!data.attendanceRecord)||context()!==scope){reset();return false;}
    data.supplies=[];
    for(const {item,value,input} of lines.values()){
      const quantityMilli=parseMilli(value,"out");
      const current=options.local?options.local({date:f.date.value,itemId:item.id})?.items[0]:item;
      if(!current||current.version!==item.version){
        box.open=true;
        notice.textContent=t("El catálogo cambió. Quita este insumo y vuelve a elegirlo.","Catalog changed. Remove this item and select it again.");
        notice.scrollIntoView({block:"center"});
        return false;
      }
      if(!quantityMilli||Number(quantityMilli)>Number(current.stockMilli)){
        box.open=true;
        input.setCustomValidity(t("Revisa la cantidad. Disponible","Check quantity. Available")+" · "+display(current.stockMilli)+" "+item.unit);
        input.reportValidity();return false;
      }
      data.supplies.push({itemId:item.id,version:item.version,quantityMilli});
    }
    return true;
  }
  function conflict(){
    box.open=true;
    notice.textContent=t("La atención no se guardó. Quita el insumo y búscalo otra vez para actualizar sus datos y existencias.",
      "Visit not saved. Remove the supply and search again for updated details and stock.");
    notice.scrollIntoView({block:"center"});
  }
  return {render,reset,append,conflict,refresh(){
    if(box.open&&!box.hidden)void load();
    for(const line of lines.values())line.input.setCustomValidity("");
  }};
}
