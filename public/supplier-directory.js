import { currencyDigits } from "./currency-catalog.js";
import { loadAccountPages } from "./book-pages.js";

function el(tag,text="") {
  const result=document.createElement(tag);
  result.textContent=text;
  return result;
}
function section(title) {
  const block=el("details");
  block.append(el("summary",title));
  return block;
}
function control(parent,label,help,tag="input",limit=120) {
  const row=el("label"),field=el(tag);
  if(help)field.dataset.helpKey=help;
  field.autocomplete="off";
  if(tag!=="select")field.maxLength=limit;
  row.append(el("span",label),field);
  parent.append(row);
  return field;
}
function moneyInput(minor,digits) {
  const raw=String(minor).padStart(digits+1,"0");
  return digits?raw.slice(0,-digits)+"."+raw.slice(-digits):raw;
}
function minor(input,digits) {
  const m=/^(\d+)(?:[.,](\d+))?$/.exec(input.trim());
  if(!m || (m[2]?.length??0)>digits) return null;
  const value=Number(m[1]+(m[2]??"").padEnd(digits,"0"));
  return value<=1e12?value:null;
}
function optionExists(field,id) {
  return id && [...field.options].some(o=>o.value===id);
}

// The profile never enters the public supplier list or browser storage.
// Tear down every control on a book switch, including delayed results.
export function supplierDirectory({entry,panel,call,route,locale,formatAmount,reload,current}) {
  const directory=el("section"),editor=el("section"),tools=el("section");
  directory.className=editor.className="supplier-card";
  tools.className="supplier-tools";
  panel.querySelector("#supplier-add").after(directory,editor);
  entry.querySelector("#supplier-picker").after(tools);
  const t=(es,en)=>locale()==="es"?es:en;
  const date=value=>new Date(value).toLocaleDateString(locale());
  const base="supplier-directory";
  const msg=()=>t("Revisa los datos y actualiza antes de volver a intentarlo.","Check the details and refresh before retrying.");
  function action(title,parent,handler) {
    const button=el("button",title);
    button.type="button";
    button.onclick=async()=>{
      if(!parent.isConnected || button.disabled)return;
      button.disabled=true;
      try{await handler();}
      catch(e){
        if(parent.isConnected){
          const problem=el("p",e.status===409?t("Ya existe o cambió. Revisa el nombre y la versión.","Already exists or changed. Check the name and version."):msg());
          problem.setAttribute("role","alert");
          parent.append(problem);
        }
      }finally{button.disabled=false;}
    };
    return button;
  }
  function activate(node) {
    node.tabIndex=-1;
    node.focus();
    node.scrollIntoView({block:"start"});
  }
  const lookups=new WeakMap();
  async function inventory(field,suggested="",q="") {
    const version=(lookups.get(field)??0)+1;
    lookups.set(field,version);
    const data=await call(base+"/stock",{q,item:suggested});
    if(!field.isConnected || version!==lookups.get(field))return;
    const previous=field.value;
    field.replaceChildren(field.options[0]);
    for(const item of data.items){
      const option=new Option(item.name+" · "+item.unit+" ("+item.sku+")",item.id);
      option.dataset.unit=item.unit;
      option.dataset.product=item.name;
      field.add(option);
    }
    if(optionExists(field,previous))field.value=previous;
    else if(previous)field.onchange?.();
    if(data.more && !field.dataset.search){
      field.dataset.search="1";
      const filter=el("div");
      const search=control(filter,t("Nombre o código de inventario","Inventory name or SKU"));
      search.type="search";
      const submit=action(t("Filtrar productos","Filter items"),filter,()=>inventory(field,"",search.value));
      search.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();submit.click();}};
      filter.append(submit,el("p",t("Primeros 50 resultados.","First 50 matches.")));
      field.parentElement.before(filter);
    }
  }
  function linkPanel() {
    const link=section(t("Vincular proveedor familiar","Link family supplier"));
    directory.append(link);
    const query=control(link,t("Nombre en otro espacio","Name in another workspace"),"supplierLink");
    query.type="search";
    const list=el("div");
    let version=0;
    async function search(){
      const n=++version;
      const result=await call(base,{q:query.value});
      if(!link.isConnected||n!==version)return;
      list.replaceChildren();
      for(const supplier of result.available){
        const row=el("p",supplier.name+" · "+supplier.space+" ");
        row.append(action(t("Vincular aquí","Link here"),row,async()=>{
          await call(base+"/"+supplier.id,{},"POST",{action:"link",origin:supplier.origin});
          if(!link.isConnected)return;
          await reload("saved");
          row.remove();
        }));
        list.append(row);
      }
      if(!result.available.length)list.append(el("p",t("No quedan coincidencias para vincular.","No matches left to link.")));
      if(result.more)list.append(el("p",t("Primeros 50. Precisa el nombre.","First 50 results. Narrow your search.")));
    }
    const find=action(t("Buscar","Search"),link,search);
    link.append(find,list);
    link.ontoggle=()=>{if(link.open)find.click();};
  }

  async function show(supplier,notice="",search=null) {
    const card=el("div");
    const path=base+"/"+supplier.id;
    const loading=el("p",t("Abriendo ficha…","Opening profile…"));
    loading.setAttribute("role","status");
    editor.replaceChildren(card);
    card.append(el("h3",supplier.name),action(t("Cerrar ficha","Close profile"),card,()=>editor.replaceChildren()));
    card.append(loading);
    activate(card);
    const data=await call(path,{q:search??""});
    if(!card.isConnected)return;
    loading.remove();
    const currency=current().currency,digits=currencyDigits(currency);
    const amount=n=>formatAmount(String(n),locale(),currency);
    const saved=t("Guardado.","Saved.");
    const profile=section(t("Datos y cuentas","Details and bank accounts"));
    const quotes=section(t("Productos y servicios","Products and services"));
    card.append(el("p",notice),profile,quotes);
    profile.append(el("p",t("Todo es opcional. La ficha se comparte entre espacios vinculados. Renombrar y archivar solo afecta al espacio actual.",
      "All fields are optional. Linked workspaces share this profile. Renaming and archiving apply only here.")));
    const inputs={};
    profile.append(el("p",t("Historial de ediciones al final de esta sección.","See the edit history at the end of this section.")));
    for(const [k,title,max] of [
      ["taxId",t("RUC o identificación","Tax ID"),48],["contact",t("Contacto","Contact"),120],
      ["phone",t("Teléfono o WhatsApp","Phone or WhatsApp"),40],["email",t("Correo","Email"),180],
      ["city",t("Ciudad","City"),80],["address",t("Dirección y referencia","Address and directions"),240],
      ["terms",t("Plazos, descuentos y condiciones","Terms and discounts"),300],
      ["notes",t("Observaciones","Notes"),500]
    ]) {
      inputs[k]=control(profile,title,"supplier"+k[0].toUpperCase()+k.slice(1),max>200?"textarea":"input",max);
      inputs[k].value=data.profile[k]??"";
    }
    const phone=(data.profile.phone??"").replace(/[^\d+]/g,"");
    if(/^\+?\d{6,15}$/.test(phone)){
      const dial=el("a",t("Llamar al contacto","Call contact"));
      dial.href="tel:"+phone;
      profile.append(dial);
    }
    const banks=section(t("Cuentas de pago · solo titulares","Payment accounts · managers only"));
    banks.append(el("p",t("Banco, tipo, número y titular. Verifica antes de pagar. Nunca guardes claves ni PIN.",
      "Bank, account type, number and holder. Verify before paying. Never store passwords or PINs.")));
    for(const [i,k] of ["bank","bank2","bank3"].entries()){
      inputs[k]=control(banks,t("Cuenta ","Account ")+(i+1),"supplierBank","textarea",280);
      inputs[k].value=data.profile[k]??"";
    }
    profile.append(banks,action(t("Guardar ficha","Save profile"),profile,async()=>{
      const profile=Object.fromEntries(Object.entries(inputs).map(([key,input])=>[key,input.value]));
      await call(path,{},"POST",{action:"profile",revision:data.revision,profile});
      if(card.isConnected)await show(supplier,saved);
    }));
    if(data.history.length)profile.append(el("h4",t("Últimos cambios de ficha","Recent profile edits")));
    for(const h of data.history)profile.append(el("p","#"+h.revision+" · "+date(h.changedAt)+" · "+h.actor));

    quotes.append(el("p",t("Para comparar varios proveedores, usa el mismo nombre y unidad. Guardar un precio no registra una compra.",
      "To compare suppliers, use the same name and unit. Saving a price does not create a purchase.")));
    if(search!==null||data.more){
      const filter=control(quotes,t("Buscar precios locales","Search local prices"));
      filter.type="search";
      filter.value=search??"";
      quotes.append(action(t("Buscar por producto","Search by product"),quotes,()=>show(supplier,"",filter.value)));
    }
    const product=control(quotes,t("Producto o servicio","Product or service"),"quoteProduct","input",100);
    const unit=control(quotes,t("Unidad o presentación","Unit or package"),"quoteProduct","input",24);
    const price=control(quotes,t("Precio por unidad","Price per unit")+" · "+currency,"quotePrice");
    const shipping=control(quotes,t("Envío por pedido (opcional)","Shipping per order (optional)"),"quoteShipping");
    price.inputMode=shipping.inputMode="decimal";
    const rubro=control(quotes,t("Rubro sugerido","Suggested category"),"category","select");
    const item=control(quotes,t("Producto del inventario local","Local inventory item"),"quoteStock","select");
    for (const field of [item,rubro])field.add(new Option(t("Sin vincular","Not linked"),""));
    item.onchange=()=>{
      if(item.value){
        unit.value=item.selectedOptions[0].dataset.unit;
        if(!product.value)product.value=item.selectedOptions[0].dataset.product;
      }
    };
    const status=el("p");
    status.setAttribute("role","status");
    const save=action(t("Guardar precio","Save price"),quotes,async()=>{
      const p=minor(price.value,digits),s=minor(shipping.value||"0",digits);
      if(!p || s===null || !product.value.trim() || !unit.value.trim()){
        status.textContent=t("Revisa producto, unidad y precio.","Check product, unit and price.");
        return;
      }
      const key=JSON.stringify([product,unit].map(x=>x.value.trim().normalize("NFC").replace(/\s+/g," ").toLowerCase()));
      const previous=data.quotes.find(x=>x.productKey===key);
      await call(path,{},"POST",{action:"quote",revision:previous?.revision??0,product:product.value,
        unit:unit.value,price:p,shipping:s,currency,itemId:item.value||null,categoryId:rubro.value||null});
      if(card.isConnected)await show(supplier,saved);
    });
    quotes.append(save,status);
    let loaded=false;
    quotes.ontoggle=async()=>{
      if(!quotes.open||loaded)return;
      loaded=true;
      save.disabled=true;
      try{
        await inventory(item);
        if(!card.isConnected)return;
        const list=await loadAccountPages(route("accounts"));
        for(const a of list.accounts.filter(a=>a.kind==="expense"&&!a.archivedAt))rubro.add(new Option(a.name,a.id));
      }catch{status.textContent=msg();}
      finally{save.disabled=false;}
    };
    const seen=new Set();
    for(const q of data.quotes){
      const row=el("p",date(q.changedAt)+" · "+q.product+" · "+q.unit+" · "+amount(q.price)+" + "+amount(q.shipping));
      row.className="supplier-offer";
      if(!seen.has(q.productKey)){
        seen.add(q.productKey);
        row.append(action(t("Usar como base","Use as template"),row,()=>{
          product.value=q.product;unit.value=q.unit;
          price.value=moneyInput(q.price,digits);shipping.value=moneyInput(q.shipping,digits);
          item.value=q.itemId??"";rubro.value=q.categoryId??"";
          product.focus();
        }));
        if(!q.inactive)row.append(action(t("Retirar precio","Withdraw price"),row,async()=>{
          await call(path,{},"POST",{...q,itemId:null,categoryId:null,currency,action:"quote",inactive:true});
          if(card.isConnected)await show(supplier,saved);
        }));
      }
      if(q.inactive)row.append(t(" Retirado"," Withdrawn"));
      quotes.append(row);
    }
    if(data.more)quotes.append(el("p",t("Últimas 100 revisiones. Busca por producto para ver otras.","Most recent 100 revisions. Search for a product to see older entries.")));
    if(search!==null)quotes.open=true;
  }
  let resetPurchase=()=>{};
  function expenseTools(){
    const fields=entry.elements;
    const quick=section(t("Añadir proveedor rápido","Quick add supplier"));
    const name=control(quick,t("Nombre del proveedor","Supplier name"),"supplierName");
    const add=action(t("Guardar y elegir","Save and select"),quick,async()=>{
      if(!name.value.trim()){name.focus();return;}
      const created=await call("suppliers",{},"POST",{name:name.value});
      if(!quick.isConnected)return;
      await reload("saved");
      if(!quick.isConnected || !optionExists(fields.supplier,created.id))return;
      fields.supplier.value=created.id;
      fields.supplier.dispatchEvent(new Event("change",{bubbles:true}));
      quick.open=false;
      name.value="";
    });
    quick.append(add);
    const compare=section(t("Comparar precios","Compare prices"));
    const query=control(compare,t("Producto o servicio","Product or service"),"quoteProduct");
    query.type="search";
    const quantity=control(compare,t("Unidades para comparar","Units to compare"),"quoteQuantity","input",6);
    quantity.value="1";quantity.inputMode="numeric";
    const list=el("div");
    const stock=section(t("Compra con entrada a inventario","Purchase and receive stock"));
    stock.append(el("p",t("Solo si ya pagaste y recibiste el producto. No añadas otra entrada en Inventario.",
      "Use only for paid, received goods. Do not add another stock receipt.")));
    const item=control(stock,t("Producto recibido","Received item"),"purchaseItemId","select");
    item.add(new Option(t("Sin entrada de inventario","No stock receipt"),""));
    item.name="purchaseItemId";
    const units=control(stock,t("Cantidad recibida","Quantity received"),"purchaseQuantity","input",18);
    units.inputMode="decimal";units.name="purchaseQuantity";
    const receipt=el("p");
    receipt.setAttribute("role","status");
    const extras=el("div");
    const more=action(t("Añadir otro producto","Add another item"),stock,async()=>{
      if(!item.value || extras.childElementCount>=19)return;
      if(!extras.childElementCount){
        fields.amount.value="";
        if(generatedNote && fields.note.value===generatedNote)fields.note.value="";
      }
      const line=el("fieldset");
      line.dataset.stockLine="";
      const other=control(line,t("Otro producto","Another item"),"purchaseItemId","select");
      other.add(new Option(t("Elige un producto","Select product"),""));
      other.required=true;
      const count=control(line,t("Cantidad recibida","Quantity received"),"purchaseQuantity","input",18);
      count.inputMode="decimal";count.required=true;
      const remove=action(t("Quitar","Remove"),line,()=>{line.remove();item.onchange();});
      line.append(remove);
      extras.append(line);
      item.onchange();
      await inventory(other);
      other.focus();
    });
    stock.append(extras,more);
    item.onchange=()=>{
      if(!item.value)extras.replaceChildren();
      more.hidden=!item.value || extras.childElementCount>=19;
      units.required=!!item.value;
      units.disabled=!item.value;
      receipt.textContent=item.value ? (extras.childElementCount ?
        t("Comprueba el importe total de la compra. Productos del mismo rubro · ","Check the full purchase total. Items in this category · ")+(extras.childElementCount+1) :
        t("Añadirás existencias de ","Adding stock for ")+item.selectedOptions[0].textContent) : "";
    };
    let loading;
    function load(suggested){
      if(!loading || (suggested && !optionExists(item,suggested)))loading=inventory(item,suggested).catch(()=>{
        loading=undefined;
        receipt.textContent=msg();
      });
      return loading;
    }
    stock.ontoggle=()=>{if(stock.open)void load();};
    let generatedNote="";
    resetPurchase=()=>{
      if(fields.note.value===generatedNote)fields.note.value="";
      generatedNote="";
      item.value=units.value="";
      loading=undefined;
      stock.open=quick.open=compare.open=false;
      quantity.value="1";
      query.value=name.value="";
      list.replaceChildren();
      item.onchange();
    };
    const currency=current().currency;
    const print=n=>formatAmount(String(n),locale(),currency);
    async function search(){
      const unitsText=quantity.value;
      if(!/^[1-9]\d{0,5}$/.test(unitsText)){quantity.focus();return;}
      const term=query.value;
      const data=await call(base+"/offers",{q:term});
      if(!compare.isConnected || unitsText!==quantity.value || query.value!==term)return;
      list.replaceChildren();
      if(!data.offers.length)list.append(el("p",t("En Proveedores abre Ficha y precios para añadir productos.",
        "Open Profile and prices under Suppliers to add products.")));
      if(data.offers.length)list.append(el("p",t("Orden por total para la misma presentación. Se suma un envío por pedido. Comprueba la ciudad, la fecha y el precio final.",
        "Sorted by total for the same unit. Shipping is added once per order. Check the location, date and final price.")));
      const cost=q=>BigInt(q.price)*BigInt(unitsText)+BigInt(q.shipping);
      const options=data.offers.sort((a,b)=>a.productKey.localeCompare(b.productKey)||Number(cost(a)-cost(b)));
      if(data.more)list.append(el("p",t("Primeras 100 ofertas. Precisa el nombre para comparar.","First 100 offers. Narrow the search to compare.")));
      for(const q of options){
        const row=el("div");
        row.className="supplier-offer";
        row.append(el("strong",q.product+" · "+q.unit+" · "+q.seller),
          el("p",q.space+" · "+date(q.changedAt)+" · "+unitsText+" × "+print(q.price)+" + "+print(q.shipping)+" = "+print(cost(q))));
        row.append(action(t("Usar en el egreso","Use in expense"),row,async()=>{
          if(!optionExists(fields.supplier,q.supplierId) || cost(q)>1000000000000n){
            row.append(el("p",msg()));return;
          }
          if(fields.amount.value && minor(fields.amount.value,currencyDigits(currency))!==Number(cost(q)) &&
            !confirm(t("¿Reemplazar el importe escrito por el total de la oferta?","Replace the amount with this total?")))return;
          if(item.value && item.value!==q.itemId &&
            !confirm(t("¿Quitar la entrada de inventario seleccionada?","Clear the selected stock receipt?")))return;
          item.value=units.value="";
          item.onchange();
          fields.supplier.value=q.supplierId;
          if(optionExists(fields.category,q.categoryId))fields.category.value=q.categoryId;
          fields.amount.value=moneyInput(cost(q),currencyDigits(currency));
          if(!fields.note.value || fields.note.value===generatedNote){
            generatedNote=unitsText+" × "+q.product+" · "+q.unit;
            fields.note.value=generatedNote;
          }
          for(const f of [fields.supplier,fields.amount,fields.category])f.dispatchEvent(new Event("change",{bubbles:true}));
          compare.open=false;
          fields.amount.focus();
          if(q.itemId){
            await load(q.itemId);
            if(!row.isConnected || tools.hidden || fields.supplier.value!==q.supplierId || !optionExists(item,q.itemId))return;
            const option=[...item.options].find(o=>o.value===q.itemId);
            if(option.dataset.unit!==q.unit)return;
            stock.open=true;
            receipt.replaceChildren(action(t("Recibir en inventario · ","Receive into inventory · ")+unitsText+" × "+option.textContent,receipt,()=>{
              item.value=q.itemId;units.value=unitsText;item.onchange();
            }));
          }
        }));
        list.append(row);
      }
    }
    const lookup=action(t("Buscar ofertas","Find offers"),compare,search);
    for(const [input,trigger] of [[query,lookup],[quantity,lookup],[name,add]]){
      input.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();trigger.click();}};
      input.oninput=()=>list.replaceChildren();
    }
    compare.append(lookup,list);
    tools.append(quick,compare,stock,receipt);
    item.onchange();
  }
  entry.addEventListener("entry-saved",()=>resetPurchase());
  entry.elements.kind.addEventListener("change",()=>{if(entry.elements.kind.value!=="expense")resetPurchase();});
  panel.addEventListener("toggle",()=>{if(!panel.open)editor.replaceChildren();});
  return {
    render(editable,visible,reset){
      tools.hidden=!visible;
      directory.hidden=!editable;
      if(!visible && !reset && entry.elements.purchaseItemId?.value)resetPurchase();
      if(!reset)return;
      resetPurchase=()=>{};
      for(const node of [tools,editor,directory])node.replaceChildren();
      if(editable){linkPanel();expenseTools();}
    },
    dismiss(){editor.replaceChildren();},
    profile(supplier,actions){
      actions.lastElementChild.before(action(t("Ficha y precios","Profile and prices"),editor,()=>show(supplier)));
    }
  };
}
