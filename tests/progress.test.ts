import {test} from "node:test";
import assert from "node:assert/strict";
const {progress}=await import("../scripts/progress.mjs" as string);

const board=Array.from({length:20},(_,i)=>"| "+String(i+1).padStart(2,"0")+" | Entrega | "+
  (i===0?"Aceptado":i===1?"En curso":"Pendiente")+" |").join("\n")+
  "\n**Corte registrado:** 1 de 20 hitos aceptados (5 %), 1 en curso y 18 pendientes. 01 (guía).\n## Cola de incidencias\nSin incidencias abiertas.\n";

test("recounts baseline, detects duplicated IDs and stale headline",()=>{
  assert.equal(progress(board).remaining,19);
  assert.equal(progress(board).percent,5);
  assert.throws(()=>progress(board.replace("| 07 |","| 06 |")),/20 hitos/);
  assert.throws(()=>progress(board.replace("5 %","10 %")),/Actualizar/);
  assert.throws(()=>progress(board.replace("01 (guía)","02 (guía)")),/IDs/);
});
test("open issue blocks the empty-queue declaration",()=>{
  const open="| TEAM-01 | En corrección | Verificar acceso |";
  assert.throws(()=>progress(board+open),/abiertas/);
  assert.deepEqual(progress(board.replace("Sin incidencias abiertas.",open)).open,["TEAM-01"]);
});

test("closure checklist is separate from the percentage and rejects malformed items",async()=>{
  const {controls}=await import("../scripts/progress.mjs" as string);
  const list=["02","15","19","20"].map(id=>"## "+id+" · Entrega\n- [x] Hecho\n- [ ] Pendiente\n").join("");
  assert.deepEqual(controls(list)[0],{id:"02",total:2,done:1,remaining:["Pendiente"]});
  assert.throws(()=>controls(list.replace("[x]","[?]")),/controles/);
  assert.throws(()=>controls(list.replace("15","02")),/duplicados/);
});
