import { names, portrait } from "./portraits.js";

const strings = {
  es: ["Abrir mi guía","Cerrar","Elegir personaje","Mover","Ocultar hasta reactivar desde Ayuda","Mostrar mi guía","Preguntas frecuentes","Recorridos disponibles","¿Por qué faltan opciones?","Tu acceso de caja solo incluye las cajas y rubros autorizados. Si falta alguno, pide a quien administra el proyecto que revise tu acceso.","Cada espacio muestra las acciones permitidas para tu perfil. Comprueba el espacio activo.","¿Dónde empiezo?","Elige una tarea para ver instrucciones paso a paso. Puedes salir del recorrido en cualquier momento.","Revisa el campo marcado antes de continuar.","Completa el importe en la moneda del proyecto. Para pago mixto, escribe el total y luego la parte del segundo método.","Selecciona una fecha válida. Si registras un día anterior, incluye el motivo.","¿Cómo identifico un pago mixto?","En Registrar movimiento, activa el segundo pago. Su importe debe ser menor que el total. El resto corresponde al primer método.","Izquierda abajo","Izquierda arriba","Derecha arriba","Derecha abajo","Volver al campo","¿Qué puedo hacer aquí?","Abre una sección para consultar sus instrucciones o elige un recorrido."],
  en: ["Open my guide","Close","Choose a character","Move","Hide until enabled in Help","Show my guide","Frequently asked questions","Available tours","Why are some options missing?","Your cashier access includes only authorized accounts and categories. Ask the project manager to review missing access.","Each workspace shows actions allowed for your role. Check the active workspace.","Where do I start?","Choose a task for step-by-step instructions. You may exit at any time.","Check the marked field before continuing.","Enter the amount in the project currency. For split payments, enter the total and the second share.","Select a valid date. Include a reason for past entries.","How do I identify a split payment?","Enable the second payment in Record transaction. Its share must be less than the total. The remainder goes to the first method.","Bottom left","Top left","Top right","Bottom right","Return to field","What can I do here?","Open a section to see instructions or choose a tour."],
};

function element(tag, text) {
  return Object.assign(document.createElement(tag), {textContent:text ?? ""});
}
function button(label, action) {
  return Object.assign(element("button",label),{type:"button", onclick:action});
}
function remember(key,value) {
  try { localStorage.setItem("finansas.guide."+key,String(value)); } catch {}
}
function preference(key, limit) {
  try {
    const value = Number(localStorage.getItem("finansas.guide."+key));
    if (Number.isInteger(value) && value>=0 && value<limit) return value;
  } catch {}
  return 0;
}
export function companion(locale, destinations, start) {
  const workspace = document.querySelector("#workspace");
  const root = element("div");
  root.id = "companion";
  const panel = element("aside");
  panel.id = "companion-panel";
  panel.hidden = true;
  panel.tabIndex = -1;
  const avatar = button("",()=>panel.hidden ? show() : close());
  avatar.id = "companion-toggle";
  avatar.setAttribute("aria-controls",panel.id);
  const reset = button("",()=>{
    remember("hidden",0);
    root.hidden = false;
    reset.hidden = true;
    show();
  });
  reset.id = "companion-reset";
  document.querySelector("#workspace-help").append(reset);
  root.append(avatar,panel);
  workspace.append(root);
  const explanations = {
    split:["La parte del segundo pago debe ser mayor que cero y menor que el total.","The second payment must be positive and less than the total."],
    method:["Selecciona otro método para el segundo pago en esta caja.","Choose another method for the second payment in this account."],
    attendance:["Registra ambos pagos de la atención en la misma caja del profesional.","Keep both payments in the same professional’s account."],
    late:["Indica por qué estás registrando este movimiento después de su fecha.","Explain why you are recording this transaction after its date."],
    amount:["Usa un importe positivo con los decimales de la moneda del proyecto.","Use a positive amount with the decimal places allowed by the project currency."]
  };
  let issue;
  workspace.addEventListener("guide-error",event=>{
    if(!Object.hasOwn(explanations,event.detail)) return;
    issue=event.detail;
    invalid=event.target;
    locate(invalid);
    refresh();
    if(!panel.hidden) show();
  });
  let selected = preference("avatar",8), corner = preference("corner",4);
  let words, keys=[], role, context, invalid;
  const text = () => strings[locale()];
  const target = key => document.querySelector(destinations[key]);
  const available = key => keys.includes(key) && target(key) && !target(key).closest("[hidden]");
  function refresh() {
    root.dataset.corner = String(corner);
    avatar.replaceChildren(portrait(selected),Object.assign(element("span",locale()==="es"?"Mi guía":"My guide"),{className:"companion-label"}));
    avatar.title = text()[0]+" · "+names[selected];
    avatar.setAttribute("aria-label",avatar.title);
    avatar.setAttribute("aria-expanded",String(!panel.hidden));
    avatar.classList.toggle("attention",Boolean(invalid));
  }
  function close(focus=true) {
    panel.hidden = true;
    panel.replaceChildren();
    refresh();
    if (focus) avatar.focus({preventScroll:true});
  }
  function locate(node) {
    if (!workspace.contains(node) || root.contains(node)) return;
    context = keys.find(key=>target(key)?.contains(node));
  }
  for (const type of ["focusin","click"]) workspace.addEventListener(type,event=>locate(event.target));
  workspace.addEventListener("invalid",event=>{
    if (invalid && !invalid.validity.valid && invalid.isConnected) return;
    issue=null;
    invalid = event.target;
    locate(invalid);
    refresh();
  },true);
  workspace.addEventListener("input",event=>{
    if(invalid && ((event.target===invalid && invalid.validity.valid) ||
      (issue && event.target.form===invalid.form))) {
      issue=invalid=null; refresh();
      if(!panel.hidden) close(false);
    }
  });
  root.addEventListener("keydown",event=>{
    if(event.key==="Escape" && !panel.hidden) {event.stopPropagation();close();}
  });
  function show() {
    const t = text();
    const allowed = keys.filter(available);
    const current = allowed.includes(context) ? context : null;
    panel.hidden = false;
    panel.setAttribute("aria-label",t[0]);
    const header = element("div");
    header.append(portrait(selected),element("strong",names[selected]),button(t[1],()=>close()));
    panel.replaceChildren(header);
    if (invalid && (!invalid.isConnected || invalid.closest("[hidden]") || (!issue && invalid.validity.valid))) issue=invalid=null;
    if (invalid) {
      panel.append(element("p",issue ? explanations[issue][locale()==="es"?0:1] : t[invalid.inputMode==="decimal"?14:invalid.type==="date"?15:13]),
        button(t[22],()=>{close(false); invalid?.focus();}));
    }
    function tour(key,label) {
      return button(label,()=>{
        if (!available(key)) return show();
        close(false);
        const section = target(key);
        for(let p=section.parentElement;p;p=p.parentElement) if(p.tagName==="DETAILS") p.open=true;
        start(section,avatar,...words[key],words);
      });
    }
    if(current) panel.append(element("strong",words[current][0]),element("p",words[current][1][0]),tour(current,words.guide));
    else panel.append(element("strong",t[23]),element("p",t[24]));
    const faq = element("details");
    faq.append(element("summary",t[6]));
    for(const [q,a] of [[8,role==="cashier"?9:10],[11,12],...(allowed.includes("entry")?[[16,17]]:[])]) {
      const item = element("details");
      item.append(element("summary",t[q]),element("p",t[a]));
      faq.append(item);
    }
    const tours=element("details");
    tours.append(element("summary",t[7]));
    for (const key of allowed) tours.append(tour(key,words[key][0]));
    const settings=element("details");
    settings.append(element("summary",t[2]));
    const choices=element("div");
    choices.className="characters";
    names.forEach((name,i)=>{
      const option=button(name,()=>{
        selected=i;remember("avatar",i);refresh();
        header.firstChild.replaceWith(portrait(i));
        header.children[1].textContent=name;
        for(const b of choices.children) b.setAttribute("aria-pressed",String(b===option));
      });
      option.prepend(portrait(i));
      option.setAttribute("aria-pressed",String(i===selected));
      choices.append(option);
    });
    settings.append(choices);
    const label=element("label",t[3]);
    const position=element("select");
    for(let i=0;i<4;i++) position.add(new Option(t[18+i],String(i)));
    position.value=String(corner);
    position.onchange=()=>{corner=Number(position.value);remember("corner",corner);refresh();};
    label.append(position);
    panel.append(faq,tours,settings,label,button(t[4],()=>{
      close(false);root.hidden=true;remember("hidden",1);reset.hidden=false;
      document.querySelector("#workspace-help > summary").focus();
    }));
    refresh();
    panel.scrollTop=0;
    panel.focus({preventScroll:true});
  }
  return (copy,topics,access)=>{
    words=copy;keys=topics;role=access;issue=invalid=context=null;
    root.hidden=!role || Boolean(preference("hidden",2));
    reset.textContent=text()[5];
    reset.hidden=!root.hidden;
    close(false);
  };
}
