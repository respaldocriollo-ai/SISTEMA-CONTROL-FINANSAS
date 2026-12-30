// Local, bounded classification. It can only suggest navigation or a read.
// Never derive amounts, notes, permission scopes or confirmations from keywords.
export function words(text:string) {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"")
    .replace(/[^a-z0-9]+/g," ").trim().replace(/([a-z])\1{2,}/g,"$1");
}

type Intent="menu"|"help"|"projects"|"expense"|"income"|"visit"|"shift"|"payments"|"summary"|"ambiguous"|"unknown";
type Period="today"|"week"|"month"|"yesterday"|"lastweek"|"lastmonth";
export function understand(text:string):{intent:Intent;period?:Period} {
  const s=words(text);
  const has=(pattern:RegExp)=>pattern.test(s);
  const choose=(intent:Intent)=>({intent});
  if(has(/\b(no|nunca|jamas|evita|sin|dont|never|not|cancelar|confirmar?|confirma|confirm|anular|borrar|eliminar|devolver|revertir|deshacer)\b/))return choose("unknown");
  if(has(/\b(menu|opciones|inicio|empezar|comenzar|botones|options|start|home)\b/))return choose("menu");
  const expense=has(/\b(gast(?:o|os|e|amos|ados?|ando|ar|aron|aste)|gatsos|gasots|gstos?|egresos?|compr(?:a|as|e|amos|ando|ar|ado)|salidas?|salio|salieron|pague|pagamos|pagar|desconte|desembolse|desembolsos?|expenses?|spent|spending|purchase[sd]?|buying|bought|paid)\b/);
  const sale=has(/\b(ventas?|vnetas?|vendio|vendi|vendimos|vendiendo|vender|vendido|ingresos?|entradas?|entro|entraron|entrado|ingresaron|ingresado|recibi|recibimos|me pagaron|nos pagaron|cobr(?:e|o|os|amos|ado|ar)|gan(?:e|amos|ado|ancias)|recaud\w*|sales?|selling|sold|income|received|earned)\b/);
  const visit=has(/\b(atenciones|atencion|procedimientos?|atendi|atendimos|atender|atendiendo|consulta(?:s)? medica(?:s)?|consultas|un[ao] consulta|visitas?|visits?|appointments?|pacientes?)\b/);
  const shift=has(/\b(turnos?|cuadre|cuadrar|arqueo|cierre de caja|shift|my register)\b/);
  const payments=has(/\b(metodos? de pago|formas? de pago|medios? de pago|pagos por|pagos de hoy|desglose de pagos|payment methods?|payments|por metodo|por forma)\b/);
  const query=has(/\b(cuant[ao]s?|q tanto|que tanto|como (?:va|voy|vamos|van|andan|estamos)|ver|mostrar\w*|muestra\w*|ensen\w*|revisar|consultar|saber|dime|dame|detalle|reporte[s]?|informes?|resumen(?:es)?|resum\w+|total\w*|balance[s]?|resultado[s]?|saldo[s]?|movimientos|estadisticas|historial|how (?:much|many)|show|list|check|reports?|summary|overview)\b/);
  const record=has(/\b(registr\w*|anot\w*|apunt\w*|agreg\w*|ingresar|poner|sumar|cargar|hacer|hice|hicimos|haciendo|realiz\w*|guardar|nuevo|nueva|add|new|log|record|making|made)\b/);
  const report=has(/\b(resumen(?:es)?|resumem|resumne|informes?|reportes?|totales?|balances?|resultados?|estadisticas|reports?|summary|overview)\b/);
  if(query && record && !report && has(/\b(como|donde|how|where)\b/))return choose("help");
  if(shift || (visit && query && !report))return choose("shift");
  if(payments && !record)return choose("payments");
  if(visit && expense)return choose("ambiguous");
  if(visit && !report)return choose("visit");
  const periods:Period[]=[];
  if(has(/\b(hoy|today|este dia|del dia)\b/))periods.push("today");
  if(has(/\b(ayer|yesterday)\b/))periods.push("yesterday");
  if(has(/\b(semana pasada|ultima semana|last week)\b/))periods.push("lastweek");
  else if(has(/\b(semana|semanal|week|weekly)\b/))periods.push("week");
  if(has(/\b(mes pasado|mes anterior|ultimo mes|last month)\b/))periods.push("lastmonth");
  else if(has(/\b(mes|mensual|month|monthly)\b/))periods.push("month");
  const period=periods.length===1 && !has(/\b(desde|hasta el dia|entre|excepto|manana|proxim\w*|siguiente|hace|anterior a|before|after|next|since|tomorrow|\d+)\b/)?periods[0]:undefined;
  const finances=has(/\b(lo gastado|lo ingresado|como (?:voy|vamos|estamos|nos fue)|como veo lo de|que tal nos fue|cuanto (?:ha |hemos |se ha )?(?:entrado|salido|ingresado|recaudado|cobrado|facturado)|en que se (?:nos |me )?fue|cuanto (?:llevo|llevamos|hay|tengo|tenemos)|estado de cuenta|como va mi dinero|me alcanza|cuanto quedo|cuanto me queda|cuanto nos queda|como cerro|cuanto se recibio)\b/);
  if(report || finances || (query && (expense || sale || has(/\b(dinero|plata|saldo|balance|queda|quedo|movimientos|finanzas|money)\b/))) ||
    (!record && has(/\b(gastos|egresos|ventas|ingresos|compras|movimientos|expenses|sales)\b/)))
    return {intent:"summary",period};
  if(period && has(/^(?:y |para |el |what about )?(?:hoy|ayer|esta semana|este mes|la semana pasada|semana pasada|mes pasado|el mes pasado|today|yesterday|this week|this month|last week|last month)$/))return {intent:"summary",period};
  if(expense && sale)return choose("ambiguous");
  if(expense)return choose("expense");
  if(sale)return choose("income");
  if(has(/\b(proyectos|espacios|projects|workspaces)\b/))return choose("projects");
  if(has(/\b(ayuda|ayudame|ejemplos|instrucciones|funciona|como uso|que (?:puedes|puedo) hacer|help|examples)\b/))return choose("help");
  if(has(/\b(hola+|holi|buen\w*|saludos|que tal|hey|hello|hi|thanks|gracias)\b/))return choose("menu");
  return choose("unknown");
}

// Only daily read requests. A number in the question is never a posting
// instruction or an amount filter. Ambiguous date ranges use the summary menu.
function incomeQuestion(s:string){
  if(/\b(gastos?|egresos?|expenses?|balance|resumen|summary|semana|mes|week|month|desde|hasta|entre|manana|hace|anoche|anteayer|last|tomorrow|since|between|registrar|registra|anotar|anota|guardar|guarda|agregar|nuevo|nueva|record|add|confirmar|cancelar|no|sin|revertir|anular|borrar|eliminar|devolver|turno|shift|metodos?|payments?|\d{4})\b/.test(s))return;
  const yesterday=/\b(ayer|yesterday)\b/.test(s);
  const today=/\b(hoy|today)\b/.test(s);
  if(today&&yesterday)return;
  const recorded=/\b(registrados?|registraron|registro|anotados?|anotaron|anoto|cargados?|cargaron|cargo|ingresados?|ingresaron|recorded|entered|logged)\b/.test(s);
  const question=/\b(de que|que eran|que son|que fue|que es|que entro|que ingresos|de donde|por que|detalle|detalla|desglose|explica|cuales|muestra\w*|dime|dame|quisiera saber|quiero saber|ver|saber|show|what|which|breakdown)\b/.test(s);
  const income=/\b(ingresos|income|entradas|cobros|ventas|sales)\b/.test(s)||
    (question&&/\b(ingreso|entro|entraron|recibi|recibimos|cobramos|puso|\d+)\b/.test(s));
  if(/^(?:ver |mostrar |dame |el )?(?:desglose|detalle|breakdown|view breakdown)(?: de ingresos| de los ingresos)?$/.test(s))
    return {mode:"both",day:"today"} as const;
  const follow=/^(?:y |de |en |para )?(?:la |el )?(?:cuenta|espacio|proyecto) (?:de )?\w/.test(s);
  if(!follow && !(income && (question||today||yesterday||recorded)) && !/^(registrados|recorded) (hoy|ayer|today|yesterday)$/.test(s))return;
  return {mode:recorded?"recorded":"both",day:yesterday?"yesterday":"today"} as const;
}

export type Direction="income"|"expense";
export type Inquiry={direction:Direction;period:Period;view:"lines"|"recorded"|"rank"};

// Keep fuzzy spelling on the read side only. Never rewrite a posting, method,
// amount, workspace alias, identity, draft reference or confirmation.
export function inquiry(text:string):Inquiry|undefined{
  const s=words(text).replace(/\b(ingreoss|ingrsos|ingesos|ingresoz|ingrezos|ingresosss|ingres0s|inrgesos)\b/g,"ingresos")
    .replace(/\b(gatsos|gasots|gstos|gastosss|gatoz|gastosz)\b/g,"gastos")
    .replace(/\b(desgloce|desgloseme|desglosame|desglosa|desglose)\b/g,"desglose")
    .replace(/\b(oy|hoi)\b/g,"hoy").replace(/\b(aller|ayer)\b/g,"ayer");
  if(/\b(como (?:registro|hago|puedo|anoto|agrego)|donde (?:registro|agrego)|no|nunca|sin|excepto|dont|not|confirm\w*|cancel\w*|anula\w*|revert\w*|borrar|cambiar|eliminar|registrar|registra|registres|anota|anotar|guardar|agrega\w*|add|record|nuevo|nueva|saldo a favor|turno|shift|formas de pago|metodos?|payments?|paciente\w*|atenciones|manana|proxim\w*|desde|hasta|entre|hace|anterior a|before|after|since|between|tomorrow|\d{4})\b/.test(s))return;
  const periods:Period[]=[];
  if(/\b(hoy|today|este dia)\b/.test(s))periods.push("today");
  if(/\b(ayer|yesterday)\b/.test(s))periods.push("yesterday");
  if(/\b(semana pasada|semana anterior|ultima semana|last week)\b/.test(s))periods.push("lastweek");
  else if(/\b(semana|semanal|week|weekly)\b/.test(s))periods.push("week");
  if(/\b(mes pasado|mes anterior|ultimo mes|last month)\b/.test(s))periods.push("lastmonth");
  else if(/\b(mes|mensual|month|monthly)\b/.test(s))periods.push("month");
  if(periods.length>1)return;
  const period=periods[0]??"today";
  const expense=/\b(gastos?|egresos?|compras|salidas|salio|salieron|se compro|se gasto|gastamos|gaste|gastado|pagamos|spent|expenses?|purchases?|spending|se (?:nos |me )?fue)\b/.test(s);
  const income=/\b(ingresos?|cobros|ganancias|ventas|entradas|entro|entraron|se vendio|se cobro|cobramos|vendimos|recibimos|recaudamos|income|sales|receipts|revenue|earned)\b/.test(s);
  if(expense && income)return;
  const rank=/\b(mayor\w*|mas gast\w*|gast\w* mas|mas ingres\w*|mas (?:dinero|ganamos|vendo|vendimos)|principal\w*|por rubro\w*|por categoria\w*|ranking|top|biggest|most|by category)\b/.test(s);
  const detail=/\b(detalle\w*|desglose|desglosar|breakdown|list|lista\w*|en que|de donde|de que|a donde|adonde|que eran|en donde|se fue|se nos fue|donde gast\w*|que se (?:vendio|cobro|compro|gasto)|que pagamos|que vendimos|que cobramos|que compramos|que entro|que salio|conceptos?|which|where|what did|what were)\b/.test(s);
  const recorded=/\b(registrados?|registraron|registro|anotados?|anotaron|anoto|cargados?|cargaron|recorded|entered|logged)\b/.test(s);
  const explicitList=/\b(ingresos|gastos|cobros|ventas|egresos|compras|expenses|income|sales)\b/.test(s) &&
    /\b(ver|muestr\w*|quiero saber|cuales|dame|ensena\w*|consulta|revisar|show)\b/.test(s) && !/\b(resumen|summary|balance|total)\b/.test(s);
  if((income||expense) && (rank||detail||recorded||explicitList) &&
    !(expense && !detail && !rank && !recorded && !periods.length)){
    if(recorded&&period!=="today"&&period!=="yesterday")return;
    return {direction:expense?"expense":"income",period,view:recorded?"recorded":rank?"rank":"lines"};
  }
  if(expense){
    if(/^(?:gastos|egresos|compras|expenses) (?:de )?(?:hoy|ayer|today|yesterday)$/.test(s))
      return {direction:"expense",period,view:"lines"};
    return;
  }
  const direct=incomeQuestion(s);
  if(direct)return {direction:"income",period:direct.day,view:direct.mode==="recorded"?"recorded":"lines"};
}

// Recognize a single explicit calendar date for a read, even when the
// original Telegram question is revisited several days later. Never infer a
// year, turn an amount into a date or reuse this replacement in a draft.
export function datedInquiry(text:string){
  const months=["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
  const pattern=/\b(?:(\d{4})-(\d{2})-(\d{2})|(\d{1,2})\/(\d{1,2})\/(\d{4})|(\d{1,2}) de ([a-z]+) (?:de |del )?(\d{4}))\b/gi;
  const matches=Array.from(text.matchAll(pattern));
  if(!matches.length)return;
  const [date]=matches;
  const rest=words(text.replace(date[0]," "));
  if(!/\b(ingresos|gastos|egresos|ventas|compras|cobros|registrados|anotados|income|expenses|sales|recorded)\b/.test(rest))return;
  if(matches.length>1 || /\b(ayer|hoy|semana|mes|today|yesterday|week|month|desde|hasta|entre|al|since|between|to)\b/.test(rest))return null;
  const year=date[1]||date[6]||date[9];
  const month=date[2]||date[5]||String(months.indexOf(date[8]?.toLowerCase())+1);
  const day=date[3]||date[4]||date[7];
  const iso=year+"-"+month.padStart(2,"0")+"-"+day.padStart(2,"0");
  const question=inquiry(rest+" hoy");
  return question?{...question,period:iso}:null;
}
