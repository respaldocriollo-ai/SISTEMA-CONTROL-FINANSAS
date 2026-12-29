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
  const sale=has(/\b(ventas?|vnetas?|vendio|vendi|vendimos|vendiendo|vender|vendido|ingresos?|entradas?|entro|entraron|recibi|recibimos|me pagaron|nos pagaron|cobr(?:e|o|os|amos|ado|ar)|gan(?:e|amos|ado|ancias)|recaud\w*|sales?|selling|sold|income|received|earned)\b/);
  const visit=has(/\b(atenciones|atencion|procedimientos?|atendi|atendimos|atender|atendiendo|consulta(?:s)? medica(?:s)?|consultas|un[ao] consulta|visitas?|visits?|appointments?|pacientes?)\b/);
  const shift=has(/\b(turnos?|cuadre|cuadrar|arqueo|cierre de caja|shift|my register)\b/);
  const payments=has(/\b(metodos? de pago|formas? de pago|medios? de pago|pagos por|desglose de pagos|payment methods?|payments|por metodo|por forma)\b/);
  const query=has(/\b(cuant[ao]s?|q tanto|que tanto|como (?:va|vamos|van|andan|estamos)|ver|mostrar\w*|muestra\w*|ensen\w*|revisar|consultar|saber|dime|dame|detalle|reporte[s]?|informes?|resumen(?:es)?|resum\w+|total\w*|balance[s]?|resultado[s]?|saldo[s]?|movimientos|estadisticas|historial|how (?:much|many)|show|list|check|reports?|summary|overview)\b/);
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
  const finances=has(/\b(lo gastado|lo ingresado|como (?:vamos|estamos|nos fue)|en que se (?:nos |me )?fue|cuanto (?:llevo|llevamos|hay|tengo|tenemos)|estado de cuenta)\b/);
  if(report || finances || (query && (expense || sale || has(/\b(dinero|plata|saldo|balance|queda|quedo|movimientos|finanzas|money)\b/))) ||
    (!record && has(/\b(gastos|egresos|ventas|ingresos|compras|movimientos|expenses|sales)\b/)))
    return {intent:"summary",period};
  if(period && has(/^(?:y |para |el |what about )?(?:hoy|ayer|esta semana|este mes|la semana pasada|semana pasada|mes pasado|el mes pasado|today|yesterday|this week|this month|last week|last month)$/))return {intent:"summary",period};
  if(expense && sale)return choose("ambiguous");
  if(expense)return choose("expense");
  if(sale)return choose("income");
  if(has(/\b(proyectos|espacios|projects|workspaces)\b/))return choose("projects");
  if(has(/\b(ayuda|ayudame|ejemplos|instrucciones|funciona|help|examples)\b/))return choose("help");
  if(has(/\b(hola+|holi|buen\w*|saludos|que tal|hey|hello|hi|thanks|gracias)\b/))return choose("menu");
  return choose("unknown");
}
