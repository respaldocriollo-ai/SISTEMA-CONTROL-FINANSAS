// Offline combinatorial regression suite. No messages, database or external AI.
import assert from "node:assert/strict";
import {inquiry} from "../src/integrations/telegram-intent.ts";
import {telegramStep} from "../src/integrations/telegram.ts";

const now=Date.parse("2026-01-05T02:57:00Z");
const link={id:"link",userId:"u",chatId:123,linkedAt:now-60000,expiresAt:null,revokedAt:null,scopeVersion:1,language:"es"};
const book={id:"one",userId:"u",familyId:"f",alias:"ejemplo",name:"Tienda Norte",timeZone:"America/Guayaquil",currency:"USD",archivedAt:null,
  role:"administrator",grantId:null,canIncome:true,canExpense:true,canReport:true,accounts:[]};
const context={link,now,webhookVerified:true,books:[book,{...book,id:"two",alias:"otro",name:"Tienda Sur"}]};
const day={today:"2026-01-04",yesterday:"2026-01-03",week:"2025-12-29",lastweek:"2025-12-22",month:"2026-01-01",lastmonth:"2025-12-01"};
const dates=[["hoy","today"],["ayer","yesterday"],["esta semana","week"],["la semana pasada","lastweek"],["este mes","month"],
  ["el mes pasado","lastmonth"],["la semana anterior","lastweek"],["el mes anterior","lastmonth"],["hoi","today"],["del día de ayer","yesterday"]];
const openings=["Hola","Buenas","Buenos días","Buenas tardes","Oye","Porfa","Por favor","Disculpa","Hola bot","Hola, una pregunta"];
const requests=["muéstrame","me enseñas","quisiera revisar","necesito ver","dame","quiero ver","me puedes mostrar","déjame ver","me das","podrías mostrarme"];
const forms=["el desglose de","el detalle de","la lista de","los detalles de","un listado de","un desgloce de","el ranking de","el top de","las principales categorías de","el detalle por rubro de"];
const subjects=["ingresos","ventas","cobros","entradas","ingresoz","gastos","egresos","compras","salidas","gatsos"];
const spaces=["de ejemplo","en ejemplo","del espacio ejemplo","del proyecto ejemplo","en Tienda Norte","de Tienda Norte","de la cuenta ejemplo","de la cuenta de ejemplo","para ejemplo","en el proyecto Tienda Norte"];
let samples=0,errors=0,transitions=0;
for(const intro of openings)for(const ask of requests)for(const [i,form] of forms.entries())
  for(const [j,topic] of subjects.entries())for(const [date,period] of dates)for(const space of spaces){
    const text=intro+", ¿"+ask+" "+form+" "+topic+" "+space+" "+date+"?";
    const expected=j<5?"income":"expense",view=i<6?"lines":"rank";
    const result=inquiry(text);
    samples++;
    if(result?.direction!==expected||result.period!==period||result.view!==view){
      if(errors++<4)console.error(text,expected,period,view,result);
    }
    if(samples%997===0){
      transitions++;
      const reply=telegramStep(context,null,{update_id:1,message:{message_id:1,date:now/1000,text,
        chat:{id:123,type:"private"},from:{id:123,is_bot:false}}});
      const a=reply.action;
      if(a?.kind!=="summary"||a.bookId!=="one"||a.from!==day[period]||a.direction!==expected||
        a.detail!==(view==="lines"?"both":"rank")||reply.state?.draft){
        if(errors++<4)console.error(text,"transition",reply.code);
      }
    }
  }
console.log({samples,transitions,errors});
assert.equal(samples,1000000);
assert.equal(errors,0);

// Exercise the full state machine with a cashier profile. These questions
// must navigate or explain, never propose a financial change or a family read.
const staff={...context,books:[{...book,role:"cashier",grantId:"g",canReport:false,canShift:true}]};
const cases=[
  ["cómo abro la caja",/cuenta todo/i],["dónde hago la apertura",/Abrir caja/],
  ["cómo hago el cierre de caja",/Cerrar caja/],["qué hago si no cuadra la caja",/Revisa fondo/],
  ["cómo puedo entregar dinero",/Entregar dinero/],["cómo recibo el turno",/Recibir turno/],
  ["qué hago si no hay suelto",/Cambio y saldo/],["cómo registro una cortesía",/Sin costo/],
  ["cómo se hace un pago mixto",/35 efectivo/],["cómo registro un gasto general",/cuenta general/],
  ["cómo puedo corregir un pago",/Ver cobros/],["cómo reprogramar",/Códigos de consulta/],
  ["cuántas atenciones llevo",/Mi turno/],["cuánto cobré ayer",/otras fechas/],
  ["cómo descargo el PDF",/Recepción/],["qué hago si se fue la luz",/sincroniza/i],
  ["dónde veo mis entregas",/recepción/],["qué quedó de ayer",/Cuenta todo/],
  ["cuánto dinero hay en caja",/efectivo físico/],["cómo recibo más suelto",/Recibir fondo/],
];
const endings=["","por favor","gracias","porfa","me ayudas","si puedes","bot","explícame","paso a paso","cómo hago"];
let guides=0;
for(const intro of openings)for(const [phrase,pattern] of cases)for(const end of endings){
  const text=intro+", ¿"+phrase+"? "+end;
  const r=telegramStep(staff,null,{update_id:1,message:{message_id:1,date:now/1000,text,
    chat:{id:123,type:"private"},from:{id:123,is_bot:false}}});
  assert.match(r.reply,pattern,text);
  assert.equal(r.action,undefined,text);
  assert.equal(r.state?.draft,undefined,text);
  assert.doesNotMatch(JSON.stringify(r.buttons),/resumen|detalle|egresos|pagos/,text);
  guides++;
}
console.log({guides});
