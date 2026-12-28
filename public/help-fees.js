export function extendFees(words,{role,kind,es,visible}){
  if(kind!=="project" || !["owner","administrator"].includes(role) || !visible("#fees")) return;
  words.fees=es?["Calcular y comprobar honorarios",[
    "Abre Honorarios por profesional. Selecciona la caja del profesional y el mes. Pulsa Consultar. Si faltan rubros, créalos en el catálogo del proyecto.",
    "En Configurar acuerdo, reserva un rubro de gasto exclusivo para pagar honorarios. Elige un ingreso, escribe su porcentaje de 0 a 100 con hasta dos decimales y marca los Costos a descontar.",
    "Usa Añadir rubro para aplicar otro porcentaje, por ejemplo a laboratorio. Revisa el mes de inicio en Guardar desde y confirma. El acuerdo se aplica hasta que empiece el siguiente.",
    "Compara lo cobrado, los costos, la base y los honorarios de cada rubro. Revisa Fuera del acuerdo antes de pagar. Puedes descargar el cálculo en PDF o Excel.",
    "Cuando hagas el pago, registra el gasto una sola vez en esa caja con el rubro reservado y la fecha real. Vuelve a consultar el mes del pago para comprobar Pagado y la diferencia.",
  ]]:["Calculate and check professional fees",[
    "Open Professional fees. Select the professional’s cash account and month, then choose View. Create any missing categories in the project catalog.",
    "Under Configure agreement, reserve an expense category exclusively for fee payments. Select an income category, enter a percentage from 0 to 100 with up to two decimal places and select costs under Deduct costs.",
    "Use Add category for a different rate, for example on lab work. Check the month shown on Save from and confirm. The agreement applies until the next one starts.",
    "Compare receipts, costs, base and fees for each category. Check Outside agreement before paying. Download the calculation as PDF or Excel.",
    "When you pay, record the expense once in that account using the reserved category and actual payment date. View the payment month again to check Paid and the difference.",
  ]];
}

export const feeQuestions=[
  {key:"fees",
    es:["¿Qué pasa si cambio el porcentaje de un mes anterior?",
      "Al guardar se recalcula desde el mes elegido hasta el mes anterior al siguiente acuerdo. Si no hay otro acuerdo posterior, la nueva regla sigue vigente. Revisa los meses que ya pagaste."],
    en:["What happens if I change an earlier month’s percentage?",
      "Saving recalculates fees from the selected month through the month before the next agreement. If there is no later agreement, the new rule stays in effect. Check any months already paid."]},
  {key:"fees",
    es:["¿Cómo se calcula el porcentaje después de descontar materiales y envíos?",
      "Si cobraste 500 y registraste 60 de materiales y 40 de envíos, la base es 400. Al 30 % corresponden 120. Sin costos serían 150. La base mínima es cero. Se redondea cada rubro antes de sumar."],
    en:["How do materials and shipping affect the fee?",
      "If you collected 500 and recorded 60 for materials and 40 for shipping, the base is 400. At 30% the fee is 120. Without costs it would be 150. The minimum base is zero. Each category’s fee is rounded before adding the fees."]},
  {key:"fees",
    es:["¿Puedo descontar el mismo gasto de consultas y procedimientos?",
      "Cada rubro de costo se descuenta por completo de un solo ingreso del acuerdo. Si necesitas repartirlo, registra las partes en rubros separados sin duplicar el gasto. El pago de honorarios queda excluido de los costos."],
    en:["Can I deduct the same cost from consultations and procedures?",
      "Each cost category is deducted in full from one income category in the agreement. To split a cost, record the portions in separate categories without duplicating the expense. Fee payments are excluded from costs."]},
  {key:"fees",
    es:["¿Qué significa Fuera del acuerdo?",
      "Son rubros con movimientos de esa caja y mes que quedan fuera del cálculo. Si falta un ingreso como laboratorio, añádelo al acuerdo con su porcentaje y revisa el mes de inicio."],
    en:["What does Outside agreement mean?",
      "These categories have activity in this account and month but are excluded from the calculation. If income such as lab work is missing, add it to the agreement with its rate and check the start month."]},
  {key:"fees",
    es:["¿Guardar el acuerdo registra el pago? ¿Cómo interpreto la diferencia?",
      "Guardar solo calcula honorarios. Pagado suma los gastos del rubro reservado en esa caja y mes. Si corresponden 120 y registraste 90, quedan 30 pendientes. Si registraste 130, aparecen 10 pagados de más. Los saldos no se trasladan entre meses."],
    en:["Does saving the agreement record a payment? How do I read the difference?",
      "Saving only calculates fees. Paid totals expenses in the reserved category for that account and month. If fees are 120 and you recorded 90, 30 is due. If you recorded 130, the overpayment is 10. Balances do not carry over between months."]},
  {key:"fees",
    es:["¿Qué pasa si anulo un cobro, costo o pago en otro mes?",
      "Vuelve a consultar el mes original. El cálculo excluye el movimiento anulado y su reverso, incluso si la anulación fue posterior. Un cobro mixto vigente cuenta una sola vez por su importe total."],
    en:["What if I reverse a receipt, cost or payment in a later month?",
      "View the original month again. The calculation excludes both the reversed entry and its reversal, even when reversed later. A valid split payment counts once for its full amount."]},
];
