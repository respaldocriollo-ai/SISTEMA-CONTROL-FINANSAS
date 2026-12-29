// Use the same live account list as the journal. Never infer readiness from browser storage.
export function firstRun(locale,visit) {
  const get=id=>document.getElementById(id);
  const panel=get("first-run"), create=get("account-create"), entry=get("entry");
  const el=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text});
  let current,active,language;
  const button=(label,action)=>{
    const node=el("button",label);
    node.type="button";
    node.onclick=action;
    return node;
  };
  function add(kind){
    if(!current)return;
    active=current.book;
    visit(create);
    if(!create.elements.name.value.trim())create.elements.kind.value=kind;
    create.elements.name.focus({preventScroll:true});
  }
  function register(kind){
    if(!current||entry.hidden)return;
    visit(entry);
    if(entry.elements.kind.value===kind)return;
    if(entry.elements.amount.value||entry.elements.note.value||entry.elements.mixed.checked||
       entry.elements.reason.value||entry.elements.attendanceRecord.checked){
      entry.elements.kind.focus();
      return;
    }
    entry.elements.kind.value=kind;
    entry.elements.kind.dispatchEvent(new Event("change",{bubbles:true}));
  }
  function render(){
    if(!current || language===locale())return;
    language=locale();
    const t=(es,en)=>language==="es"?es:en;
    const {book,types}=current;
    const cash=types.has("cash"),ready=cash&&(types.has("income")||types.has("expense"));
    panel.replaceChildren(el("summary",t("Primeros pasos","Getting started")+" · "+book.name));
    const box=el("div","");
    panel.append(box);
    const step=(title,copy,...buttons)=>{
      const block=el("section","");
      block.append(el("strong",title),el("p",copy),...buttons);
      box.append(block);
    };
    step(t("1. Crea tu cuenta de dinero","1. Add a money account"),
      cash?t("Ya tienes una cuenta. Usa la misma para recibir y pagar.","Your account can both receive and pay money."):
      t("¿Dónde está el dinero? Escribe un nombre como Efectivo o Banco principal. El tipo ya estará seleccionado. Pulsa Crear cuenta o rubro.","Where is your money? Enter a name like Wallet or Main bank. The type is preselected. Select Create account or category."),
      button(cash?t("Añadir otra cuenta","Add another account"):t("Crear mi primera cuenta","Create my first account"),()=>add("cash")));
    if(cash){
      const options=[];
      for(const [kind,title] of [["expense",t("Crear rubro de gasto","Add expense category")],["income",t("Crear rubro de ingreso","Add income category")]]){
        if(!types.has(kind))options.push(button(title,()=>add(kind)));
      }
      step(t("2. Elige los rubros","2. Choose categories"),
        t("Un rubro explica para qué pagas o de dónde recibes dinero. Por ejemplo, Internet o Sueldo. Usa los existentes o añade los que falten.","Categories describe what you pay for or where income comes from. Try Internet or Salary. Reuse existing ones or add missing ones."),
        ...options,button(t("Elegir sugerencias","Choose suggestions"),()=>{active=book;visit(get("category-template-panel"));}));
    }
    if(ready){
      const buttons=[];
      if(types.has("expense"))buttons.push(button(t("Registrar gasto","Record expense"),()=>register("expense")));
      if(types.has("income"))buttons.push(button(t("Registrar ingreso","Record income"),()=>register("income")));
      step(t("3. Registra un movimiento","3. Record a transaction"),
        t("Elige cuenta, método de pago y rubro. Escribe el monto y la fecha. Revisa los datos y pulsa Registrar. Si ya hay un borrador, revisa el tipo antes de continuar.","Select account, payment method and category. Enter amount and date. Check the details and save. If a draft exists, check its type first."),...buttons);
    }
    box.append(el("p",t("Para consultar un campo, toca el signo ?. Para volver aquí, abre Menú → Inicio → Mis espacios.","Tap ? for field help. To return, open Menu → Home → My workspaces.")));
  }
  return {
    reset(){current=active=language=undefined;panel.open=false;panel.hidden=true;panel.replaceChildren();},
    loaded(book,accounts,hasEntries){
      if(!["owner","administrator"].includes(book.role))return;
      const types=new Set(accounts.map(a=>a.kind));
      current={book,types};
      panel.hidden=false;
      panel.open=!hasEntries||!types.has("cash")||(!types.has("income")&&!types.has("expense"));
      render();
    },
    guiding:book=>!!book&&active===book,
    resume(book){
      if(!current||current.book.familyId!==book.familyId||current.book.id!==book.id)return;
      visit(panel);
    },
    render
  };
}
