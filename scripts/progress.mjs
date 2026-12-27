import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";

export function progress(markdown) {
  const table=markdown.split("**Corte registrado:**")[0];
  const rows=[...table.matchAll(/^\| (\d{2}) \| ([^|]+) \| (Aceptado|En curso|Bloqueado|Pendiente)\b[^|]*\|\s*$/gm)]
    .map(([,id,title,status])=>({id,title:title.trim(),status}));
  if(rows.length!==20 || rows.some(({id},index)=>Number(id)!==index+1)) throw Error("Se esperan los 20 hitos, del 01 al 20, en orden y sin duplicados.");
  const byStatus=status=>rows.filter(row=>row.status===status).map(row=>row.id);
  const accepted=byStatus("Aceptado");
  const working=byStatus("En curso");
  const pending=byStatus("Pendiente");
  const blocked=byStatus("Bloqueado");
  const percent=100*accepted.length/rows.length;
  const counts=accepted.length+" de "+rows.length+" hitos aceptados ("+percent+" %), "+working.length+" en curso y "+pending.length+(pending.length===1?" pendiente":" pendientes")+
    (blocked.length?", "+blocked.length+" bloqueados":"");
  const cutoff=markdown.split("\n").find(line=>line.startsWith("**Corte registrado:**"))??"";
  if(!cutoff.startsWith("**Corte registrado:** "+counts+".")) throw Error("Actualizar corte. Se esperaba "+counts);
  const listed=[...cutoff.matchAll(/\b(\d{2}) \(/g)].map(m=>m[1]);
  if(listed.join()!==accepted.join()) throw Error("Los IDs aceptados no coinciden con el corte.");
  const queue=markdown.split("## Cola de incidencias\n")[1]?.split("\n## ")[0];
  if(!queue) throw Error("Falta la cola de incidencias.");
  const open=[...queue.matchAll(/^\| ([A-Z0-9-]+) \| (Abierta|En corrección) \|/gm)].map(m=>m[1]);
  if(!open.length && !queue.includes("Sin incidencias abiertas.")) throw Error("Revisar estado de la cola.");
  if(open.length && queue.includes("Sin incidencias abiertas.")) throw Error("Hay incidencias abiertas sin reflejar en el resumen.");
  return {total:rows.length,accepted,working,pending,blocked,percent,remaining:rows.length-accepted.length,open,counts};
}

export function controls(markdown) {
  const result=markdown.split(/^## /m).slice(1).map(section=>{
    const id=section.match(/^(\d{2}) · /)?.[1];
    const items=[...section.matchAll(/^- \[([ x])\] (.+)$/gm)];
    if(!id || !items.length || items.length!==section.split(/^-/m).length-1)
      throw Error("Revisar controles de salida del piloto.");
    const remaining=items.filter(([,state])=>state===" ").map(([, ,label])=>label);
    return {id,total:items.length,done:items.length-remaining.length,remaining};
  });
  if(result.map(row=>row.id).join()!=="02,15,19,20") throw Error("Faltan controles o hay hitos duplicados.");
  return result;
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const report=progress(readFileSync(new URL("../docs/avance.md",import.meta.url),"utf8"));
  report.controls=controls(readFileSync(new URL("../docs/cierre-piloto.md",import.meta.url),"utf8"));
  if(process.argv.includes("--json")) console.log(JSON.stringify(report,null,2));
  else {
    console.log(report.counts+". Faltan "+report.remaining+" hitos.");
    console.log("En curso",report.working.join(", "),"· Pendientes",report.pending.join(", "));
    console.log("Controles de salida por hito",report.controls.map(({id,done,total})=>id+" ("+done+"/"+total+")").join(" · "));
    console.log("Incidencias abiertas",report.open.length,report.open.join(", "));
  }
  if(process.argv.includes("--check") && (report.open.length || report.blocked.length)) process.exitCode=1;
}
