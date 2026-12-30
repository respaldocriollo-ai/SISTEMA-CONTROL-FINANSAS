import {journeys} from "./help-journeys.js";

const groups=[
  ["Primeros pasos","Getting started",["daily","catalog","family","project","shortcuts","suppliers","inventory"]],
  ["Mi jornada","My shift",["reception","notebook","entry","activity","close","cut","fees","supervision"]],
  ["Movimientos","Transactions",["history","transfers","reconcile","calendar","csv","inbox","deliveries","matches"]],
  ["Gráficas e informes","Charts and reports",["charts","small","statement","balance","consolidated","notices"]],
  ["Planes y deudas","Plans and debt",["budgets","savings","obligations","outlook","contracts","transactions","schedule","finance"]],
  ["Equipo y permisos","Team and permissions",["invite","familyInvite","team","supervisors","recover","platform"]],
  ["Impuestos","Taxes",["fiscal","fiscalProfile","fiscalPeriod","filings"]],
  ["Mi aplicación","My app",["install","offline","sync","telegram","trusted","diagnostics"]]
];
const groupOf=key=>groups.findIndex(([, , topics])=>topics.includes(key));
const paths={
  steps:"M5 3c3-2 6 4 5 8l-5 1C3 9 2 6 5 3ZM5 15l5-1c1 5-5 6-5 1ZM19 6c-3-2-6 4-5 8l5 1c2-3 3-6 0-9ZM19 18l-5-1c-1 5 5 6 5 1Z",
  drawer:"M5 3h14v4H5zM8 7v4m8-4v4M5 11h14l3 6v4H2v-4zM8 15h1m3 0h1m3 0h1M6 18h12",
  add:"M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20ZM7 12h10M12 7v10",
  minus:"M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20ZM7 12h10",
  note:"M5 3h14v18H5zM9 8h6m-6 4h6m-6 4h3",
  check:"M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20ZM7 12l3 3 7-7",
  book:"M12 6v15c-2-2-6-3-10-2V4c4-1 8 0 10 2 2-2 6-3 10-2v15c-4-1-8 0-10 2",
  chart:"M3 4v16h18M8 16v-4m5 4V5m5 11V9",
  lock:"M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3m-4 5v2",
  search:"M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6",
  next:"M9 5l7 7-7 7",back:"M15 5l-7 7 7 7",close:"M6 6l12 12M18 6 6 18"
};
export const node=(tag,text,cls)=>Object.assign(document.createElement(tag),{textContent:text??"",className:cls??""});
export function icon(name){
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
  const path=document.createElementNS(svg.namespaceURI,"path");
  svg.setAttribute("viewBox","0 0 24 24");
  svg.setAttribute("aria-hidden","true");
  path.setAttribute("d",paths[name]);
  svg.append(path);
  return svg;
}
export function action(title,fn,cls){
  return Object.assign(node("button",title,cls),{type:"button",onclick:fn});
}
const aliases={
  daily:"mostrar ocultar notas nota privado privacidad desplegar cobro detalle buscar nombre ver desglose hide show notes privacy details inicio mi jornada hoy pantalla principal panel resumen grafica efectivo esperado atenciones dashboard today shift overview home",
  first:"primeros pasos empezar inicio configurar como funciona first time start basics",
  catalog:"crear cuenta banco efectivo categorias crear rubros gastos ingresos pasos empiezo wallet cash account categories",
  expense:"agua electricidad luz internet pagar pague colegiatura pension matricula supermercado alquiler pago gasto egreso fijo factura hogar casa compra limpieza general servicios recibo utilities water bill pay rent electricity expense",
  income:"recibi venta sueldo abono cobrar nomina salario salary sale received",
  freeSupplies:"sin costo gratis control gratuito cortesia guantes insumo materiales registrar cita atencion inventario gratuito consumos free waiver materials follow up supplies",
  visit:"cobrar consulta servicio procedimiento pacientes cobro atencion nueva paid charge consultation patient",
  open:"abrir apertura caja dinero sueltos fondo comienzo iniciar turno gaveta drawer shift float opening",
  close:"cuadrar cerrar cierre caja entregar efectivo cuadre cuanto dejo fondo turno balance close drawer count",
  notes:"buscar nota consulta a quien pertenece ver movimiento libreta donde aparece atenciones cuaderno pago cobro detalle hoy visit payment note find",
  configure:"configurar caja separada profesional compartida usuario colaborador acceso crear apertura recepcion setup shared drawer",
  reception:"efectivo caja general compra limpieza detergente recibo entregar fondo apertura retiro abrir cerrar entrega suelto cash shared daily count",
  notebook:"buscar libreta listado ver cobro nota detalle atenciones consultas registrar hoy pagos movimientos cantidad conteo history visits notebook count today",
  entry:"registrar ingreso egreso importe valor monto metodo efectivo transferencia deposito tarjeta nota registro tardio pago mixto saldo favor amount split payment expense income",
  activity:"gratis gratuito costo cortesia sin cobrar anular corregir devolver reembolso cambiar metodo codigo reprogramar atencion cancel free refund",
  cut:"descargar pdf excel desglose reporte profesional ver graficas atenciones informe diario semanal mensual breakdown download report chart visits",
  charts:"pastel barras torta anillos dinamicas graficos graficas visualizar gastos ingresos balance grafica pie chart bars",
  invite:"invitar asistente auxiliar enfermera colaborador empleada empleado licenciada acceso team invite employee",
  familyInvite:"invitar esposo esposa familia hijo segundo titular administrador pareja principal spouse family owner",
  contracts:"credito prestamo prestamos tarjeta diferido diferidos letras cuotas pagadas pendientes saldo deuda inicial pago pagar anterior installment loan card balances",
  fees:"comisiones porcentaje doctora profesional descontar materiales anticipos pagar honorarios liquidar descuentos payroll commission rate",
  offline:"sin internet conexion desconectado apagon offline internet",
  trusted:"perdi celular robo telefono claves autenticador respaldo contrasena recuperar bloquear qr reset new phone",
  project:"negocio espacio crear proyecto empresa local sucursal business create project",
  telegram:"chatbot bot telegram vincular codigo qr chat",
  obligations:"pendiente vencimiento falta pagar cobrar deber cuotas deudas tarjeta unpaid debts due",
  suppliers:"proveedor proveedores datos banco comprar comparar precio barato material supplier vendor cost",
  calendar:"recordatorio pagos fijos agendar calendario nota agenda reminder bills calendar",
  history:"diario gastos ingresos historial movimientos buscar nota detalle recientes history latest",
  consolidated:"resumen familia total saldo ganancias proyectos riesgo monitor analisis summary family balance risk"
};
const normalize=text=>text.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const filler=new Set(("donde como cuando que puedo quiero registrar registro ver me mi el la los las un una en de del se al a hacer hace hago para es por favor saber hay mis este esta estan ir anotar anoto pongo poner he tengo necesito conseguir muestra puedes mostrar guardo guardar encuentro busco cuantas cuantos llevo do how i can where what to a the my is on in please find need want see are many have").split(" "));
const synonyms=new Map(Object.entries({abro:"abrir",cierro:"cerrar",invito:"invitar",creo:"crear",configuro:"configurar",empiezo:"empezar",anulo:"anular",descargo:"descargar",vinculo:"vincular"}));
function searchTerms(query){
  const terms=normalize(query).split(" ").filter(Boolean).map(term=>synonyms.get(term)??term);
  const keywords=terms.filter(term=>!filler.has(term));
  return keywords.length?keywords:terms;
}
function score(tokens,topic){
  let points=0;
  for(const token of tokens) {
    if(topic.title.includes(token))points+=5;
    else if(topic.alias.includes(token))points+=4;
    else if(topic.body.includes(token))points+=1;
    else return 0;
  }
  return points;
}

export function createGuideCenter({list,panel,status,label,search,locale,openSection,start}){
  const t=(es,en)=>locale()==="es"?es:en;
  label.prepend(icon("search"));
  const cards=node("div",null,"guide-choices");
  const controls=node("div",null,"guide-index");
  const exit=action("",()=>reset(true),"guide-back");
  const categories=node("select");
  controls.append(exit,categories);
  list.before(controls,cards);
  let catalog=[],index=false,sorted=false;
  function reset(focus=false){
    index=false;
    search.value="";
    categories.value="";
    for(const item of list.children)item.open=false;
    filter();
    if(focus) cards.querySelector("button:not([hidden])")?.focus();
  }
  function filter(){
    const query=search.value.trim();
    const expanded=!!query || index;
    list.hidden=controls.hidden=!expanded;
    categories.hidden=!!query;
    const tokens=searchTerms(query);
    let count=0;
    for(const item of catalog){
      item.score=query?score(tokens,item):1;
      const excludedGroup=categories.value!=="" && categories.value!==String(item.group);
      if(query)item.el.hidden=!item.score || item.key==="directory";
      else if(index)item.el.hidden=excludedGroup || !!item.featured;
      else item.el.hidden=item.featured===false;
      if(!item.el.hidden && (item.detail||query)) count++;
    }
    // Keep Tab order aligned with the ranking, then restore the original order.
    if(query||sorted){
      const ranked=[...catalog].sort((a,b)=>b.score-a.score);
      for(const item of ranked)(item.detail?list:cards).append(item.el);
      sorted=!!query;
    }
    cards.hidden=!cards.querySelector(":scope > button:not([hidden])");
    status.textContent=!query?"":count?(t("Resultados","Results")+" · "+count):
      t("Sin coincidencias. Prueba una palabra como «caja» o «cuenta».","No results. Try a word such as “cash” or “account”.");
  }
  search.addEventListener("input",filter);
  categories.addEventListener("change",filter);
  function reveal(key){
    const section=Array.from(list.children).find(el=>el.dataset.helpTopic===key);
    if(!section||panel.hidden||!openSection(panel))return;
    reset();
    index=true;
    filter();
    section.open=true;
    section.querySelector("summary").focus({preventScroll:true});
    section.scrollIntoView({block:"start"});
  }
  document.addEventListener("open-help-topic",e=>reveal(e.detail?.key));
  function render(context,keys,words,destinations){
    const {role}=context;
    const indexTopic=(el,key,title,body,detail=false,group=-1)=>{
      catalog.push({el,key,title:normalize(title),body:normalize(body),alias:normalize(aliases[key]??""),detail,group});
    };
    const oldCategory=categories.value;
    cards.replaceChildren();controls.hidden=true;
    catalog=[];
    search.placeholder=t("¿Qué quieres hacer?","What would you like to do?");
    exit.replaceChildren(icon("back"),t("Volver a tareas","Back to tasks"));
    categories.setAttribute("aria-label",t("Filtrar por tema","Filter by topic"));
    categories.replaceChildren(new Option(t("Todas las guías","All guides"),""));
    groups.forEach(([es,en,topics],i)=>{
      if(topics.some(k=>keys.includes(k)))categories.add(new Option(t(es,en),String(i)));
    });
    categories.value=Array.from(categories.options).some(o=>o.value===oldCategory)?oldCategory:"";
    function add(id,symbol,title,description,run,featured=true,topic=id){
      const el=action("",run,"guide-choice");
      el.dataset.journey=id;
      const copy=node("span");
      copy.append(node("strong",title),node("span",description));
      el.append(icon(symbol),copy,icon("next"));
      cards.append(el);
      indexTopic(el,id,title,description,false,groupOf(topic));
      catalog.at(-1).featured=featured;
      return el;
    }
    for(const journey of journeys(context,keys)){
      const {id,icon,title,subtitle,topic,steps,featured}=journey;
      add(id,icon,title,subtitle,e=>start(document.querySelector(destinations[topic]),e.currentTarget,title,steps,words,topic),featured,topic);
    }
    const pick=(key,symbol,detail)=>{
      if(!keys.includes(key))return;
      const [title,steps]=words[key];
      add(key,symbol,title,detail,e=>start(document.querySelector(destinations[key]),e.currentTarget,title,steps,words,key));
    };
    if(role==="supervisor") pick("supervision","drawer",t("Consulta los resultados de las cajas asignadas.","Check results for assigned accounts."));
    if(role==="platform"||!cards.children.length) pick("platform","steps",t("Gestiona los hogares invitados a Finansas.","Manage invited households."));
    if(role==="reader") pick("statement","note",t("Comprueba los saldos y movimientos.","Review balances and entries."));
    if(role!=="cashier")pick("charts","chart",t("Compara ingresos y gastos por rubro.","Compare income and expenses by category."));
    if(!cards.children.length || role==="platform" || role==="supervisor")
      pick("trusted","lock",t("Cuida tu ingreso a Finansas.","Protect your account."));
    const all=add("directory","book",t("Todas las guías","All guides"),t("Explora todas las guías y temas de ayuda.","Explore all walkthroughs and help topics."),()=>{
      index=true;filter();
      categories.focus({preventScroll:true});
      label.scrollIntoView({block:"start"});
    });
    all.setAttribute("aria-controls",list.id);
    for(const el of list.children){
      const key=el.dataset.helpTopic;
      const [title,steps]=words[key];
      indexTopic(el,key,title,steps.join(" "),true,groupOf(key));
    }
    filter();
  }
  return {render,reset,reveal,filter};
}
