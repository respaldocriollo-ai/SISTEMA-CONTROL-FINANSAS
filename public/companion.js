import {openScreen} from "./screens.js";
import {feeQuestions} from "./help-fees.js";
import {accessQuestions} from "./help-access.js";
import {cashQuestions} from "./help-cash.js";
import { names, portrait } from "./portraits.js";

const strings = {
  es: ["Abrir mi guía","Cerrar","Elegir personaje","Mover","Ocultar hasta reactivar desde Ayuda","Mostrar mi guía","Preguntas frecuentes","Recorridos disponibles","¿Por qué faltan opciones?","Tu acceso de caja solo incluye las cajas y rubros autorizados. Si falta alguno, pide a quien administra el proyecto que revise tu acceso.","Cada espacio muestra las acciones permitidas para tu perfil. Comprueba el espacio activo.","¿Dónde empiezo?","Elige una tarea para ver instrucciones paso a paso. Puedes salir del recorrido en cualquier momento.","Revisa el campo marcado antes de continuar.","Completa el importe en la moneda del proyecto. Para pago mixto, escribe el total y luego la parte del segundo método.","Selecciona una fecha válida. Si registras un día anterior, incluye el motivo.","¿Cómo identifico un pago mixto?","En Registrar movimiento, activa el segundo pago. Su importe debe ser menor que el total. El resto corresponde al primer método.","Izquierda abajo","Izquierda arriba","Derecha arriba","Derecha abajo","Volver al campo","¿Qué puedo hacer aquí?","Abre una sección para consultar sus instrucciones o elige un recorrido."],
  en: ["Open my guide","Close","Choose a character","Move","Hide until enabled in Help","Show my guide","Frequently asked questions","Available tours","Why are some options missing?","Your cashier access includes only authorized accounts and categories. Ask the project manager to review missing access.","Each workspace shows actions allowed for your role. Check the active workspace.","Where do I start?","Choose a task for step-by-step instructions. You may exit at any time.","Check the marked field before continuing.","Enter the amount in the project currency. For split payments, enter the total and the second share.","Select a valid date. Include a reason for past entries.","How do I identify a split payment?","Enable the second payment in Record transaction. Its share must be less than the total. The remainder goes to the first method.","Bottom left","Top left","Top right","Bottom right","Return to field","What can I do here?","Open a section to see instructions or choose a tour."],
};

// Gate the question, its answer and its tour together. No project data is copied into help.
const cashierQuestions = [
  {key:"supervision",
    es:["¿Por qué el efectivo esperado no coincide con los cobros?","El cierre suma apertura, efectivo neto, cambio pendiente del día y traslados internos netos. Tarjetas, depósitos y transferencias bancarias no son billetes. Consulta al titular si el cierre cambió."],
    en:["Why does expected cash differ from collections?","Opening cash, net receipts, net change credits and internal cash transfers determine the close. Cards, deposits and bank transfers are not physical cash. Ask the owner if the close changed."]},
  {key:"supervision",
    es:["¿Por qué falta un turno?","Un turno conjunto de varias cajas no puede atribuirse a una sola. Consulta el cierre individual o avisa al titular."],
    en:["Why is a shift missing?","A combined shift for several accounts cannot be attributed to one. Review the individual close or ask the owner."]},
  {key:"supervisors",
    es:["¿Puedo dar acceso a dos supervisores?","Sí. Cada uno necesita su propia cuenta. Invítalos por separado y selecciona únicamente las cajas que cada uno debe consultar."],
    en:["Can two supervisors have access?","Yes. Invite each separately with their own account and choose the accounts each needs to review."]},
  {
    key:"cut",when:"#cash-cut-day-controls",context:"discrepancy",
    es:["¿Cómo encuentro un faltante o un sobrante?","En Filtrar descuadres elige Solo faltantes si hay menos efectivo del esperado o Solo sobrantes si hay más. El filtro compara cierres guardados. Un día sin cierre queda fuera de ambos."],
    en:["How do I find a shortage or surplus?","In Filter discrepancies, choose Shortages only for less cash than expected or Surpluses only for more. The filter compares saved closes. Days without a close are excluded from both."],
  },
  {
    key:"cut",when:"#cash-cut-day-controls",context:"review",
    es:["¿Qué cambia al revisar una jornada?","Revisar jornada enfoca los detalles disponibles de esa fecha. Comprueba el efectivo y los medios de pago. Finalizar revisión vuelve al detalle de la selección. No se modifica el cierre ni se eligen días para exportar."],
    en:["What changes when I review a day?","Review day focuses on available details for that date. Compare cash and payment methods. Finish review restores the selected details. It does not edit the close or choose export dates."],
  },
  {
    key:"cut",when:"#cash-cut-downloads",context:"selection",
    es:["¿El filtro limita las fechas que envío?","No. Pueden quedar marcadas fechas ocultas. Vuelve a Todas las fechas. En Días a exportar elige Días que marque, comprueba las casillas y revisa el número de días incluidos antes de enviar."],
    en:["Does filtering limit the dates I send?","No. Hidden dates can remain selected. Return to All dates. Under Days to export choose Days I select, check the boxes and verify the number of included days before sending."],
  },
  {
    key:"cut",when:"#cash-cut-downloads",context:"privacy",
    es:["¿Qué PDF puedo compartir con el profesional?","Compartir reporte de actividades genera una copia con caja, fechas, conteos, importes y métodos de pago de atenciones, sin cuadre ni referencias internas. Si no se puede compartir, se descarga esa copia. Confirma el destinatario. Descargar PDF y Descargar Excel son informes internos más amplios."],
    en:["Which PDF can I share with the professional?","Share activity report creates a copy with the account, dates, visit counts, amounts and payment methods, without cash reconciliation or internal references. If sharing is unavailable, that copy downloads instead. Verify the recipient. Download PDF and Download Excel are more detailed internal reports."],
  },
  {
    key:"activity",
    es:["¿Cómo separo las atenciones de cada profesional?","Elige la caja de la primera persona y la fecha. Guarda su total del día. Cambia de caja para la segunda persona y registra su propio total. Evita nombres y datos clínicos de pacientes."],
    en:["How do I separate visits by professional?","Choose the first professional’s account and date. Save their daily count. Switch accounts to record the other professional’s count separately. Leave out patient names and clinical information."],
  },
  {
    key:"entry", income:true,
    es:["¿Cómo aparece el pago de cada atención?","Registra un ingreso por atención en la caja del profesional. En el panel de caja usa Atención cobrada. Si ves el formulario de ingresos, marca la atención profesional. Elige el método de pago. Para un pago mixto, conserva ambos importes en la misma caja."],
    en:["How do I show each visit’s payment?","Record one income transaction per visit in the professional’s account. Choose Paid visit or mark the income as a professional visit. Choose the payment method. For split payments, keep both amounts in the same account."],
  },
  {
    key:"activity",
    es:["¿El conteo modifica el dinero de caja?","El conteo solo registra cuántas atenciones hubo. Si necesitas corregirlo, guarda el total correcto de esa fecha y explica el motivo. El historial conserva la revisión anterior."],
    en:["Does the visit count change the cash balance?","The count records only the number of visits. To correct it, save the right total for that day and explain why. The earlier revision stays in the history."],
  },
  {
    key:"close",
    es:["¿Qué incluyo al contar el efectivo?","Cuenta los billetes y monedas que quedaron en caja. Introduce por separado el efectivo inicial. No sumes las transferencias, depósitos ni pagos con tarjeta al efectivo contado."],
    en:["What counts as cash at closing?","Count the notes and coins left in the cash drawer. Enter the opening cash separately. Keep transfers, deposits and card payments out of the counted cash."],
  },
  {
    key:"close",
    es:["¿Cómo cierro la caja de ayer?","Elige la caja y la fecha real del cierre. Consulta si ya existe un cierre guardado. Si falta, introduce el efectivo inicial, el contado y el motivo del retraso antes de guardar."],
    en:["How do I close yesterday’s cash account?","Select the account and the actual closing date. Check whether a close is already on file. If missing, enter opening cash, counted cash and the reason for the delay before saving."],
  },
  {
    key:"cut",
    es:["¿Cómo preparo un PDF diario o un Excel mensual?","Selecciona la caja del profesional. Elige un día, un mes o un intervalo de hasta 366 días. Consulta los cortes y elige qué días exportar. Revisa la caja y las fechas antes de descargar o compartir el archivo."],
    en:["How do I prepare a daily PDF or monthly Excel file?","Select the professional’s account. Choose one day, a month or a range of up to 366 days. View the closes and select which dates to export. Check the account and dates before downloading or sharing."],
  },
  {
    key:"cut",
    es:["¿Qué significa «Movimientos posteriores»?","Se registraron operaciones después del cierre. El informe conserva los importes del cierre guardado. Revisa la diferencia antes de compartir el corte."],
    en:["What does “Later transactions” mean?","Transactions were recorded after the close. The report keeps amounts from the saved close. Review any differences before sharing it."],
  },
];

const moneyQuestions = [
  {
    key:"shortcuts",
    es:["¿Por qué desaparece un acceso rápido al cambiar de espacio?","Los accesos rápidos solo muestran módulos disponibles en el espacio activo. La selección se guarda en este navegador y no concede permisos."],
    en:["Why does a quick link disappear when I switch workspaces?","Quick links show only modules available in the active workspace. Your choices are saved in this browser and never grant access."],
  },
  {
    key:"invite",
    es:["¿Cómo invito a una asistente sin mostrarle el hogar?","Selecciona el proyecto y elige Caja de este proyecto. Marca solo las cajas y rubros necesarios. Comparte el enlace en privado y pide que guarde el acceso estable al terminar."],
    en:["How can I invite an assistant without sharing household records?","Select the project and choose Cash desk for this project. Allow only the necessary accounts and categories. Share the invitation privately and ask them to save the permanent sign-in page."],
  },
  {
    key:"team",
    es:["¿Qué hago si el colaborador ya tiene un usuario?","Abre Accesos de caja en su proyecto. Revisa el usuario y autoriza las cajas y rubros que necesite. Revisa por separado cualquier permiso familiar que ya tuviera."],
    en:["What if a team member already has an account?","Open Cashier access in their project. Verify their username and authorize only the accounts and categories they need. Review any existing household access separately."],
  },
  {
    key:"inbox",
    es:["¿Cómo corrijo un CSV de comprobantes con varias filas inválidas?","Descarga las incidencias y corrige cada fila señalada en el original. La primera fila es el encabezado. Vuelve a revisar el archivo completo antes de guardar."],
    en:["How do I fix multiple invoice CSV errors?","Download the issues and fix each indicated row in the original file. The first row is the header. Review the whole file again before saving."],
  },
  {
    key:"contracts",
    es:["¿Por qué el contrato no cambia mi caja?","El contrato guarda las condiciones pactadas. El capital y el cupo son límites. Si ya estás pagando, pide a quien administra el espacio que registre en Movimientos el saldo inicial de cada diferido o préstamo en curso. Esto reconoce la deuda sin duplicar los gastos."],
    en:["Why didn’t the contract change cash?","The contract stores agreed terms. Principal and credit limit are ceilings. For existing debt, ask a workspace manager to add each plan or loan opening balance in Transactions. This records the debt without duplicating expenses."],
  },
  {
    key:"finance",
    es:["¿La simulación afecta a mi saldo?","Puedes probar una compra o una cuota sin modificar tus cuentas. El escenario se borra al cambiar de espacio."],
    en:["Does a simulation affect my balance?","You can try a purchase or installment without changing your accounts. Switching workspaces clears the scenario."],
  },
  {
    key:"transactions",
    es:["¿El pago de la tarjeta vuelve a contar como gasto?","Añadir diferido anterior guarda solo la deuda. Consulta las cuotas en Inicio → Balance del período → Compromisos. Registrar pago realizado reduce la deuda y el dinero disponible cuando confirmas. No repitas el gasto."],
    en:["Does a card payment count as another expense?","Add existing card plan saves only the debt. Review installments in Home → Period balance → Commitments. Record completed payment reduces debt and cash when confirmed. Do not repeat the expense."],
  },
  {
    key:"transactions", write:true,
    es:["¿Cómo empiezo con un crédito que ya estoy pagando?","En Movimientos, selecciona Registrar préstamo en curso. Copia del banco el capital pendiente y la primera cuota sin pagar. Si pagaste 25 de 48, escribe 23 pendientes y 25 pagadas. La siguiente será la 26. No repitas el desembolso."],
    en:["How can I add an existing loan?","Under Transactions select Add existing loan balance. Copy the principal and first unpaid due date. If 25 of 48 have been paid, enter 23 remaining and 25 paid. Next is number 26. Do not repeat the disbursement."],
  },
  {
    key:"transactions", write:true,
    es:["¿Cómo hago un abono parcial?","Selecciona Registrar pago realizado o Cobro. Si aparecen cuotas, elige solo una. Por ejemplo, un abono de 95 sobre una cuota de 110 deja 15 pendientes. Revisa el desglose y confirma una sola vez."],
    en:["How do I make a partial payment?","Select Record completed payment or Collection. If installments appear, choose just one. A payment of 95 on an installment of 110 leaves 15 outstanding. Review the breakdown and confirm only once."],
  },
  {
    key:"obligations",
    es:["¿Cómo compruebo cuánto falta pagar?","Filtra las obligaciones pendientes por pagar. Revisa el vencimiento y el saldo actual. Una cuota prevista y el saldo total del contrato pueden ser diferentes."],
    en:["How do I check how much is left to pay?","Filter open payables. Check the due date and remaining balance. A planned installment may differ from the total contract balance."],
  },
  {
    key:"calendar",
    es:["¿Qué significa el rombo del calendario?","Ese día tiene vencimientos abiertos. Pulsa la fecha para distinguir lo pendiente de los movimientos registrados. Marcar un recordatorio como atendido no paga la cuota."],
    en:["What does the calendar diamond mean?","That day has open due dates. Select the date to compare outstanding amounts and posted transactions. Completing a reminder does not pay an installment."],
  },
  {
    key:"fiscalProfile",
    es:["¿Qué pasa si desactivo el perfil fiscal?","Se conserva el historial y puedes seguir consultando la revisión mensual. Para gestionar declaraciones necesitas activar el perfil y revisar sus obligaciones."],
    en:["What if I disable the tax profile?","History and monthly reviews remain available. To manage returns, enable the profile and review its obligations."],
  },
  {
    key:"fiscalPeriod",
    es:["¿Qué meses incluye un semestre?","El mes de referencia selecciona enero a junio o julio a diciembre del mismo año. Cada proyecto se cuenta una vez y cada moneda tiene su propio total."],
    en:["Which months are in a half year?","The reference month selects January through June or July through December of the same year. Each project counts once and each currency has its own total."],
  },
  {
    key:"filings",
    es:["¿Marcar una declaración como pagada descuenta dinero?","Solo actualiza el control interno. Comprueba el pago real en el diario antes de registrar un egreso. Evita duplicar un pago ya registrado."],
    en:["Does marking a return as paid deduct money?","It only updates the internal record. Check the actual payment in the journal before recording an expense. Avoid posting it twice."],
  },
  {
    key:"deliveries",
    es:["¿Por qué sigue pendiente un lote que ya guardé?","Guardar en la bandeja y marcar como importado son pasos distintos. Reabre las entregas y confirma el lote cuando todos los eventos coincidan."],
    en:["Why is a saved batch still pending?","Saving to the inbox and marking it imported are separate steps. Reopen deliveries and confirm the batch when all events match."],
  },
  {
    key:"matches",
    es:["¿Por qué no aparece el asiento de un cobro mixto?","Busca el día del cobro. Comprueba el total y la parte de cada método. Revisa si el asiento ya está vinculado o revertido antes de registrar otro."],
    en:["Why is my split payment entry missing?","Search by payment date. Check the total and the share for each method. Check whether the entry is already linked or reversed before posting another."],
  },
  {
    key:"fiscal",
    es:["¿Este Excel presenta mi declaración al SRI?","Es una revisión interna por titular y mes. Compara documentos y diario sin sumar ambos importes. Revisa el archivo con tu contador antes de declarar."],
    en:["Does this workbook file my SRI tax return?","It is an internal review by entity and month. Compare documents and journal without adding the amounts together. Review the file with your accountant before filing."],
  },
];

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
  let hidden=Boolean(preference("hidden",2)), large=Boolean(preference("large",2));
  const reset = button("",()=>{
    hidden=false;
    remember("hidden",0);
    root.hidden = false;
    reset.hidden = true;
    show();
  });
  reset.id = "companion-reset";
  document.querySelector("#workspace-help").append(reset);
  const hint=element("span");
  hint.className="companion-announcement";
  hint.setAttribute("role","status");
  root.append(avatar,panel,hint);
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
    const t = text();
    avatar.title = (panel.hidden?t[0]:t[1])+" · "+names[selected];
    const reminder = invalid ? t[13] : "";
    if (hint.textContent!==reminder) hint.textContent=reminder;
    avatar.setAttribute("aria-label",[avatar.title,reminder].filter(Boolean).join(". "));
    avatar.setAttribute("aria-expanded",String(!panel.hidden));
    avatar.classList.toggle("attention",Boolean(invalid));
  }
  function close(focus=true) {
    panel.hidden = true;
    panel.replaceChildren();
    refresh();
    if (focus) avatar.focus({preventScroll:true});
  }
  // Track only the control type, never a selected date, name, amount or report.
  let cutContext;
  function locate(node) {
    if (!workspace.contains(node) || root.contains(node)) return;
    // A nested payment panel should take priority over its enclosing inbox.
    cutContext=node.closest("#cash-cut-day-filter")?"discrepancy":
      node.closest("[data-review-date],#cash-cut-review-clear,#cash-cut-attendance-panel,#cash-cut-finance-panel")?"review":
      node.closest("#cash-cut-export-scope,.cut-date-choice")?"selection":
      node.closest("#cash-cut-share,[data-cut-format]")?"privacy":undefined;
    context = undefined;
    for(let current=node;current && current!==workspace;current=current.parentElement){
      if(!current.id) continue;
      context=keys.find(key=>destinations[key]==="#"+current.id);
      if(context) break;
    }
  }
  for (const type of ["focusin","click"]) workspace.addEventListener(type,event=>locate(event.target));
  document.addEventListener("screen-changed",()=>{
    cutContext=context=undefined;
    if(!panel.hidden)close(false);
  });
  workspace.addEventListener("invalid",event=>{
    if (invalid && !invalid.validity?.valid && invalid.isConnected) return;
    issue=null;
    invalid = event.target;
    locate(invalid);
    refresh();
  },true);
  workspace.addEventListener("input",event=>{
    if(invalid && !root.contains(event.target) && ((event.target===invalid && invalid.validity?.valid) ||
      (issue && event.target.form===invalid.form))) {
      issue=invalid=null; refresh();
      if(!panel.hidden) close(false);
    }
  });
  function leave(event) {
    if (!panel.hidden && !root.contains(event.target)) close(false);
  }
  document.addEventListener("pointerdown",leave,true);
  document.addEventListener("focusin",leave,true);
  root.addEventListener("keydown",event=>{
    if (panel.hidden) return;
    const first = panel.querySelector("button");
    const leaving = event.key==="Tab" && (event.shiftKey
      ? event.target===panel || event.target===first : event.target===panel.lastElementChild);
    if (event.key==="Escape" || leaving) {
      event.stopPropagation();
      event.preventDefault();
      close();
    }
  });
  function show() {
    const t = text();
    const allowed = keys.filter(available);
    const screen=document.body.dataset.screen;
    const screenTopic=screen==="workspace-title"?"daily":screen==="catalog-panel"?"catalog":allowed.find(key=>destinations[key]==="#"+screen);
    const current = allowed.includes(context) ? context : allowed.includes(screenTopic) ? screenTopic : null;
    panel.hidden = false;
    panel.setAttribute("aria-label",locale()==="es"?"Mi guía":"My guide");
    const header = element("div");
    header.className="companion-heading";
    header.append(portrait(selected),element("strong",names[selected]),button(t[1],()=>close()));
    const spanish=locale()==="es";
    const resize=button(spanish?"Letra grande":"Large text",()=>{
      large=!large;
      remember("large",Number(large));
      applySize();
    });
    resize.className="companion-size";
    function applySize() {
      panel.classList.toggle("large-text",large);
      resize.setAttribute("aria-pressed",String(large));
    }
    applySize();
    panel.replaceChildren(header,resize);
    if (invalid && (!invalid.isConnected || invalid.closest("[hidden]") || invalid.disabled ||
      (!issue && invalid.validity.valid))) issue=invalid=null;
    if (invalid) {
      const fieldHelp=invalid.closest("#finance-events") ?
        (locale()==="es"?"Revisa la fecha, los importes y la selección de cuenta. En fechas anteriores o reversos escribe el motivo.":"Check date, amounts and account selection. Include a reason for earlier dates or reversals.") :
        t[invalid.closest("#entry") && invalid.inputMode==="decimal"?14:invalid.closest("#entry") && invalid.type==="date"?15:13];
      panel.append(element("p",issue ? explanations[issue][locale()==="es"?0:1] : fieldHelp),
        button(t[22],()=>{
          const field = invalid;
          close(false);
          if (!field?.isConnected || field.closest("[hidden]") || !openScreen(field)) return;
          for(let p=field.parentElement;p;p=p.parentElement) if(p.tagName==="DETAILS") p.open=true;
          field.focus({preventScroll:true});
          field.scrollIntoView({block:"center",inline:"nearest"});
        }));
    }
    function tour(key,label) {
      return button(label,()=>{
        if (!available(key)) return show();
        close(false);
        const section = target(key);
        start(section,avatar,...words[key],words,key);
      });
    }
    const applicable=question=>{
      if(!question.when) return true;
      const control=target(question.key)?.querySelector(question.when);
      return control && !control.closest("[hidden]");
    };
    const tip=current==="cut" && cutContext && cashierQuestions.find(question=>question.context===cutContext && applicable(question));
    if(current) panel.append(element("strong",words[current][0]),element("p",tip?tip[locale()][1]:words[current][1][0]),tour(current,words.guide));
    else panel.append(element("strong",t[23]),element("p",t[24]));
    const goToHelp=button(spanish?"Buscar una guía":"Find a guide",()=>{
      close(false);
      const help=document.getElementById("workspace-help");
      if(help.hidden || !openScreen(help))return;
      help.open=true;
      document.querySelector("#help-search input").focus();
    });
    const faq = element("details");
    faq.append(element("summary",t[6]));
    for(const [q,a] of [[8,role==="cashier"?9:10],[11,12],...(allowed.includes("entry")?[[16,17]]:[])]) {
      const item = element("details");
      item.append(element("summary",t[q]),element("p",t[a]));
      faq.append(item);
    }
    const income = document.querySelector('#entry [name=kind] option[value="income"]:enabled');
    const questions=[...cashierQuestions,...moneyQuestions,...feeQuestions,...accessQuestions,...cashQuestions];
    // Put the current task first, preserving the order within a topic.
    questions.sort((a,b)=>Number(b.key===current)-Number(a.key===current));
    for(const question of questions) {
      if(question.roles && !question.roles.includes(role))continue;
      if(question.write && !words.canPostFinance) continue;
      if (!allowed.includes(question.key) || !applicable(question) || (question.income && !income)) continue;
      const [q,a] = question[locale()];
      const item=element("details");
      item.dataset.companionTopic=question.key;
      item.append(element("summary",q),element("p",a),tour(question.key,words.guide+" · "+words[question.key][0]));
      faq.append(item);
    }
    // Search only rendered, permitted help. Keep the query in this panel only.
    const filter=element("label",spanish?"Buscar en preguntas y respuestas":"Search questions and answers");
    const search=element("input");
    search.type="search";
    search.autocomplete="off";
    search.maxLength=100;
    search.spellcheck=false;
    filter.append(search);
    const status=element("span");
    status.setAttribute("role","status");
    faq.firstChild.after(filter,status);
    // Keep the filter and its results together even when opened near the bottom.
    faq.addEventListener("toggle",()=>{
      if(faq.open && faq.isConnected) faq.firstChild.scrollIntoView({block:"start",inline:"nearest"});
    });
    const normalize=value=>value.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().trim();
    const entries=Array.from(faq.querySelectorAll("details"),item=>({
      item,content:normalize(item.querySelector("summary").textContent+" "+item.querySelector("p").textContent)
    }));
    search.addEventListener("input",()=>{
      const term=normalize(search.value);
      let count=0;
      for(const {item,content} of entries) {
        item.hidden=!content.includes(term);
        if(!item.hidden) count++;
      }
      status.textContent=!term ? "" : count ? (spanish?"Coincidencias: ":"Matches: ")+count :
        (spanish?"Sin resultados. Prueba otra palabra.":"No matches. Try another word.");
    });
    const tours=element("details");
    tours.append(element("summary",t[7]));
    for (const key of allowed) tours.append(tour(key,words[key][0]));
    const settings=element("details");
    settings.append(element("summary",t[2]));
    const choices=element("div");
    choices.className="characters";
    choices.setAttribute("role","group");
    choices.setAttribute("aria-label",t[2]);
    choices.addEventListener("keydown",event=>{
      const i = [...choices.children].indexOf(event.target);
      if (i<0 || event.altKey || event.ctrlKey || event.metaKey) return;
      const columns = getComputedStyle(choices).gridTemplateColumns.split(" ").length;
      const next = {ArrowLeft:i-1,ArrowRight:i+1,ArrowUp:i-columns,ArrowDown:i+columns,
        Home:0,End:names.length-1};
      if (!Object.hasOwn(next,event.key)) return;
      event.preventDefault();
      choices.children[Math.min(names.length-1,Math.max(0,next[event.key]))].focus();
    });
    names.forEach((name,i)=>{
      const option=button(name,()=>{
        selected=i;remember("avatar",i);refresh();
        header.firstChild.replaceWith(portrait(i));
        header.children[1].textContent=name;
        for(const b of choices.children) b.setAttribute("aria-pressed",String(b===option));
      });
      option.replaceChildren(portrait(i),element("span",name));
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
    panel.append(goToHelp,faq,tours,settings,label,button(t[4],()=>{
      close(false);root.hidden=hidden=true;remember("hidden",1);reset.hidden=false;
      const fallback=document.getElementById("nav-toggle")||document.querySelector("#workspace-help > summary");
      fallback.focus({preventScroll:true});
    }));
    refresh();
    panel.scrollTop=0;
    header.querySelector("button").focus({preventScroll:true});
  }
  return (copy,topics,access)=>{
    words=copy;keys=topics;role=access;issue=invalid=context=cutContext=null;
    // A panel may finish loading after focus has reached its heading.
    if(role) locate(document.activeElement);
    root.hidden=!role || hidden;
    reset.textContent=text()[5];
    reset.hidden=!role || !hidden;
    close(false);
  };
}
