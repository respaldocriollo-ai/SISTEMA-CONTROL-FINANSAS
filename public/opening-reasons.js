// Shared by the form and the Worker. Reasons explain custody only, never post a transaction.
export const openingReasons = [
  {id:"owner_fund", sign:1, es:"Fondo del propietario", en:"Extra float from owner"},
  {id:"owner_withdrawal", sign:-1, es:"Retiro del propietario", en:"Owner withdrawal"},
  {id:"deposit", sign:-1, es:"Depósito bancario", en:"Bank deposit"},
  {id:"transfer", sign:0, es:"Traslado entre cajas", en:"Transfer between drawers"},
  {id:"surplus", sign:1, es:"Sobrante de efectivo", en:"Cash surplus"},
  {id:"shortage", sign:-1, es:"Faltante de efectivo", en:"Cash shortage"},
  {id:"other", sign:0, es:"Otro motivo", en:"Other reason"},
];

export function reasonsForDifference(difference) {
  const sign=Math.sign(difference);
  return sign ? openingReasons.filter(option=>!option.sign || option.sign===sign) : [];
}
