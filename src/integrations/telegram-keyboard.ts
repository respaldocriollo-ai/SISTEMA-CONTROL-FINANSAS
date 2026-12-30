import type {TelegramStep} from "./telegram.ts";
import {words} from "./telegram-intent.ts";

const actions = [
  ["/egresos","/egresos","Gastos de hoy","Today's expenses"],
  ["/detalle","/detalle","Ingresos de hoy","Today's income"],
  ["/registrados","/registrados","Registrados hoy","Recorded today"],
  ["/resumen","/summary","Ver resumen","View summary"],
  ["/gasto","/expense","Registrar compra o gasto","Record purchase or expense"],
  ["/ingreso","/income","Registrar venta o ingreso","Record sale or income"],
  ["/atencion","/visit","Registrar atención","Record visit"],
  ["/recepcion","/drawer","Mi recepción de hoy","My drawer today"],
  ["/turno","/shift","Mi turno","My shift"],
  ["/pagos","/payments","Ver métodos de pago","View payment methods"],
  ["/proyectos","/projects","Mis espacios","My workspaces"],
  ["/cancelar","/cancel","Cancelar","Cancel"],
] as const;

const dates:Record<string,[string,string]>={
  hoy:["Hoy","Today"],semana:["Esta semana","This week"],mes:["Este mes","This month"],
  ayer:["Ayer","Yesterday"],lastweek:["Semana pasada","Last week"],lastmonth:["Mes pasado","Last month"]
};

export function shortcut(text:string) {
  const match=actions.find(([, ,es,en])=>text===es || text===en);
  return match?.[0];
}

export type MenuItem={label:string;command:string;name?:string};
export function selectedButton(menu:MenuItem[]|undefined,text:string){
  const exact=menu?.find(item=>item.label===text);
  if(exact)return exact.command;
  // Only accept a unique typed name for navigation. A number must never
  // resolve to a choice, and a confirmation must match its exact reference.
  if(!menu || text.startsWith("/") || /^\d/.test(text))return;
  const value=words(text);
  if(!value)return;
  const named=menu.filter(item=>item.name && words(item.name)===value);
  if(named.length===1)return named[0].command;
}

// The webhook returns a native Telegram reply keyboard. Only the last set of
// contextual labels is valid, scoped to the same link, permissions and TTL.
export function keyboard(step:TelegramStep,es:boolean) {
  const state=step.state;
  const menu:MenuItem[]=[];
  const labels=(step.buttons??[]).map((cmd,i)=>{
    const action=actions.find(([a,b])=>cmd===a || cmd===b);
    if(action)return action[es?2:3];
    if(cmd==="/ayuda" || cmd==="/help")return es?"Ayuda":"Help";
    const choice=step.choices?.[i];
    let label:string;
    if(choice) {
      const brief=Array.from(choice.name).slice(0,54).join("");
      label=choice.kind+" "+choice.index+" · "+brief+(brief===choice.name?"":"…");
    } else if(/^\/(confirmar|confirm) /.test(cmd)){
      label=(es?"Confirmar · ":"Confirm · ")+cmd.split(" ")[1];
    } else if(/^\/(mas|more) /.test(cmd))label=es?"Ver más":"More";
    else if(step.code==="draft")label=es?"Cambiar importe o método":"Change amount or method";
    else if(cmd.startsWith("/")){
      const value=cmd.split(" ").at(-1)!;
      const day=({today:"hoy",week:"semana",month:"mes",yesterday:"ayer"} as Record<string,string>)[value]??value;
      label=dates[day][es?0:1];
    } else return cmd;
    menu.push({label,command:cmd,...(choice?{name:choice.name}:{})});
    return label;
  });
  // Reuse only the path. Never reuse the previous amount or confirmation.
  const action=step.action;
  if(action && (action.kind==="expense" || action.kind==="income")){
    const visit=action.body.attendanceRecord;
    const verb=action.kind==="expense"?"/gasto":visit?"/atencion":"/ingreso";
    const label=es?(visit?"Otra atención aquí":action.kind==="expense"?"Otro gasto aquí":"Otro ingreso aquí"):
      (visit?"Another visit here":action.kind==="expense"?"Another expense here":"Another sale here");
    menu.push({label,command:[verb,action.projectAlias,action.accountAlias,action.categoryAlias].join(" ")});
    labels.push(label);
  }
  if(state && menu.length)state.menu=menu;
  const home=es?"Menú":"Menu";
  if(!labels.length)labels.push(home,es?"Ayuda":"Help");
  else if(step.code!=="help")labels.push(home);
  const rows:string[][]=[];
  for(const label of labels) {
    const row=rows.at(-1);
    if(row?.length===1 && row[0].length+label.length<=26)row.push(label);
    else rows.push([label]);
  }
  return {keyboard:rows.map(row=>row.map(text=>({text}))),resize_keyboard:true,one_time_keyboard:false,is_persistent:true};
}
