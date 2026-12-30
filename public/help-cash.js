// Keep titles, anchors and numbered walkthroughs shared with the main guide.
// Copy step arrays so switching language or role never alters the base dictionary.
export function extendCash(words, {role, kind, es, rights}) {
  const t = (spanish, english) => es ? spanish : english;
  function add(key, ...steps) {
    const [title, original] = words[key];
    words[key] = [title, [...original, ...steps]];
  }
  if (role === "supervisor") {
    add("supervision", t(
      "Si no hay cierre guardado, falta confirmar el efectivo contado. Un campo vacío no equivale a cero. Si aparecen movimientos posteriores al cierre, consulta con la persona responsable antes de entregar el informe.",
      "A missing close means counted cash is unconfirmed. A blank field does not mean zero. If there are entries after closing, check with the person in charge before sharing the report."
    ));
    return;
  }
  const cashier = role === "cashier";
  if (cashier ? !rights?.cash : !["owner", "administrator"].includes(role)) return;
  const income = !cashier || rights.income;
  if(kind==="project") words.notebook=[t("Movimientos de caja · encontrar un cobro y su nota","Cash movements · find a payment and its note"),[
    t("En Registros → Movimientos de caja, elige el día y la profesional. Despliega la caja para ver hora, rubro, importe, método y nota. En Buscar y filtrar, escribe una referencia como Turno A-042. Evita nombres y datos clínicos.",
      "In Records → Cash movements, choose a day and professional. Expand the account to see time, category, amount, payment method and note. Search by a reference such as A-042. Avoid names and clinical information."),
    ...(cashier?[t("Ves tus registros confirmados y autorizados. Si algo falta, sincroniza y pulsa Actualizar antes de volver a cobrar. Los cortes pueden incluir operaciones de otros turnos.",
      "You see your own confirmed, authorized entries. Sync and refresh before repeating a payment. Reports may include other shifts.")]:[]),
    ...(income?[t("Pulsa Nueva atención y elige la profesional. Al ver Atención registrada, pulsa Ver en la libreta. Un pago mixto cuenta una vez. Otro ingreso no suma una atención.",
      "Choose New visit and the professional. After Visit recorded, tap View in notebook. A split payment counts once. Other income does not count as a visit.")]:[]),
    ...(!cashier||rights.expense?[t("Para detergente u otros gastos compartidos, pulsa Gasto general. Comprueba la cuenta general. Nuevo egreso permite elegir una cuenta específica. El efectivo se cuenta una sola vez en Recepción.",
      "For shared expenses such as detergent use General expense. Verify the general account. New expense lets you choose a specific account. Count cash only once in Reception.")]:[]),
    t("En Análisis → Cortes por caja, selecciona caja y período y pulsa Consultar cortes. Si ves un aviso de cambios, pulsa Consultar cortes de nuevo. Las gráficas muestran atenciones y pagos. El conteo manual es opcional. Abre el detalle de atenciones para revisar el servicio, la nota y el pago antes de descargar el corte. Si falta, verás Sin nota registrada. Compartir PDF envía el mismo documento.",
      "In Analysis → Cash reports select account and period and load the report. If you see a change notice, run the report again. Charts show visits and payments. Manual count is optional. Open the visit details to check the service, note and payment before downloading the report. Missing notes say No note recorded. Share PDF sends that same document.")
  ]];
  if(kind==="project") words.reception=[
    cashier?t("Mi turno · abrir, registrar y cerrar","My shift · open, record and close"):
      t("Preparar la caja compartida","Set up a shared drawer"),
    [
      t("Si varias cuentas comparten el mismo cajón, cuenta el dinero una sola vez al abrir y al cerrar. Ejemplo en efectivo: 25 de apertura + 30 de consulta − 5 de limpieza dejan 50 en el cajón. La apertura no es un ingreso.",
        "If several accounts share one drawer, count the money once at opening and once at closing. With 25 at opening, a 30 cash visit and 5 spent on cleaning, expect 50 in the drawer. Opening cash is not income."),
      ...cashier?[]:[
        t("En Cuentas y rubros crea una cuenta de dinero llamada Recepción general y rubros de egreso como Limpieza. Conserva una cuenta por profesional. Si una ya existe, úsala.",
          "In Accounts and categories create a dedicated Reception money account and expense categories such as Cleaning. Keep one account per professional. Reuse existing accounts."),
        t("En Configurar recepción elige la cuenta general. Marca solo las cajas que usan ese mismo cajón. Excluye los bancos. Guarda una vez. Podrás cambiar la selección entre jornadas.",
          "Under Set up reception, choose the general account and check only accounts sharing that physical drawer. Exclude banks. Save once. Change the selection between days."),
        t("En Accesos de caja asigna esas cuentas y los rubros permitidos. Hazlo entre turnos. Si falta una sola caja, el colaborador no verá el saldo conjunto.",
          "Between shifts assign all those accounts and permitted categories under Cashier access. Without every account the combined balance stays private.")],
      t("En Registros abre Recepción. Verifica el día y cuenta los billetes y monedas antes de cobrar. Si falta la configuración o un permiso, avisa al titular.",
        "Open Reception under Records. Check the date and count notes and coins before collecting. Ask the manager if setup or access is missing."),
      t("Si coincide el fondo previsto, confirma sin volver a escribir. Si quedaron 25 y recibiste 50 antes de abrir, pulsa El efectivo es diferente y escribe 75. En la primera apertura escribe todo, incluso si son 0.",
        "Confirm a matching float without typing it again. If 25 remained and you received 50 before opening, tap Cash is different and enter 75. On first opening enter the full count, including zero."),
      t("Si el total cambió, elige el motivo. Usa Otro motivo para explicar una situación distinta. Confirma el total. El dinero que ya contaste al abrir no se registra otra vez en Recibir fondo.",
        "If the count changed, choose a reason. Explain any other situation under Other reason. Confirm the total. Never use Receive float for money already counted at opening."),
      ...income?[t("Pulsa Cobrar atención. Elige al profesional, el rubro y cómo te pagaron. Si te dan 15 en efectivo y 20 por transferencia, registra 35 con Pago mixto. Para una cortesía usa Sin costo en Registrar.",
        "Choose Record visit. Select the professional, service and method. For 15 cash and 20 by transfer record 35 with Split payment. Use Free visit for a waiver.")]:[],
      ...(!cashier||rights.expense)?[t("¿Pagaste limpieza para todos? En Recepción pulsa Gasto general. Comprueba la cuenta general, selecciona Limpieza, indica cuánto y cómo pagaste y guarda una vez. Solo un pago en efectivo reduce el cajón.",
        "Paid for shared cleaning? Choose General expense. Check the dedicated account, select Cleaning, amount and method and save once. Only a cash expense reduces the drawer.")]:[],
      ...(!cashier||rights.expense)?[cashier?
        t("Si guardaste un gasto en otra caja por error, avisa al titular antes de cerrar. Indica hora, importe, caja usada y caja correcta. Evita repetirlo o transferir efectivo.",
          "If you recorded an expense in the wrong account, tell the manager the time, amount and both accounts before closing. Do not repeat the expense or transfer cash."):
        t("¿Un gasto común quedó en la caja de un profesional? Para un egreso simple de hoy, ve a Inicio → Últimos movimientos → Revertir asiento. Indica el motivo y pulsa Guardar reverso. Solo al ver Asiento revertido, usa Recepción → Gasto general con igual fecha, rubro, importe y método. Comprueba que el efectivo esperado vuelva al valor inicial. Esto no aplica a atenciones.",
          "Shared expense charged to a professional? For a simple expense today, go to Home → Recent transactions → Reverse entry. Give a reason and save the reversal. Only after seeing Entry reversed, use Reception → General expense with the same date, category, amount and method. Verify expected cash returns to the starting figure. This does not apply to visits.")]:[],
      t("En Mover efectivo elige Entregar dinero si retiran billetes o Recibir fondo si traen más suelto después de abrir. Escribe el importe y quién entrega o recibe. Evita duplicarlo como gasto o ingreso. Si recibes un turno abierto, usa Recibir turno.",
        "Use Hand over cash for withdrawals or Receive float for extra change. Enter amount and recipient or source. Do not duplicate these as expenses or income. Use Take over shift for a handoff."),
      t("Sincroniza todos los equipos. En Inicio o Recepción pulsa Cerrar caja. Comprueba el día y el efectivo esperado. Antes de retirar dinero, cuenta billetes y monedas, incluido el cambio por devolver. Escribe lo contado y explica cualquier diferencia.",
        "Sync every device. In Home or Reception tap Close drawer. Check the date and expected cash. Count notes and coins, including change owed, before handing over cash. Enter the actual count and explain any difference."),
      t("Elige Dejar todo en caja, Entregar todo o Dejar un fondo. Si cuentas 325 y dejas 40, verás 285 para entregar. Pulsa Confirmar · Cerrar caja una vez. Verifica Caja cerrada y guarda el PDF o Excel. Si dice Pendiente de revisión, el titular aún debe revisar la entrega. No la registres otra vez.",
        "Leave all cash, hand over all or leave a float. Count 325 and leave 40 to see a handover of 285. Tap Confirm · Close drawer once. Check for Drawer closed and save the PDF or Excel file. Awaiting review means the manager still needs to check the handover. Do not post it again."),
      ...cashier?[t("En Registro del día verás quién revisó cada valor y sus notas. Si hay desacuerdo, cuenta con el titular antes de volver a abrir.",
        "Daily record shows who reviewed each amount and their notes. Resolve discrepancies with the manager before reopening.")]:[
        t("Entra al proyecto y pulsa Revisar en Recepción. En apertura compruebas el conteo. Confirma retiros, entregas y cobros de cierre solo si recibiste el dinero. Si lo recibe otra persona, deja la revisión pendiente.",
          "Open the project and select Review in Reception. At opening check the count. Confirm withdrawals and handovers only if you received the cash. Otherwise leave the review for the recipient."),
        t("Si dejaste otra cantidad al cierre, elige Dejé otro fondo y escribe lo que quedó. Si no recibiste el efectivo, registra el desacuerdo. Explica el motivo. La revisión es definitiva y no cambia jornadas abiertas.",
          "If you left a different amount, choose I left another float and enter what stayed. Dispute a missing handover. Explain why. Reviews are final and do not change opened days.")],
      t("Para revisar otro día, cambia Día de caja. Si se fue la luz, sincroniza y completa el día pendiente antes de abrir el siguiente. Explica el retraso. Los cortes por profesional se consultan aparte.",
        "Change Business day to review history. After an outage sync and finish the pending day before opening the next. Explain the delay. View each professional’s report separately.")
    ]
  ];
  if (income || rights.expense) {
    words.entry = [words.entry[0], [
      t("Elige la cuenta que recibió o pagó el dinero, el rubro y el método de pago. Escribe el monto total, revisa la fecha y pulsa Registrar. La nota es opcional. Si la fecha es anterior, indica por qué lo registras hoy.",
        "Choose the account, category and payment method. Enter the total, check the date and save. The note is optional. Explain late entries."),
      cashier ? t("Si pagan con dos métodos, activa Pago mixto. Para 35 en total, elige Efectivo y luego Transferencia por 20. Comprueba que aparezcan 15 en efectivo y 20 por transferencia. Guarda una sola vez.",
        "Choose Split payment for two methods. For a total of 35, choose Cash, then a bank transfer of 20. Check that 15 is cash and 20 is by transfer. Save once.") : t("Solo si dividiste el pago, pulsa Añadir un segundo pago antes de registrar. Para un total de 35, elige efectivo primero y transferencia por 20 en la segunda cuenta. Quedan 15 en efectivo.",
        "For split payments only, before saving, choose cash, enter a total of 35 and choose Add a second payment. Select the second account and bank transfer and enter 20. That leaves 15 in cash. Check both amounts and the date before saving. Give a reason for a backdated entry.")
    ]];
  }
  if(cashier && income){
    words.entry[1].unshift(t("Primer turno · Confirma el proyecto y selecciona Caja o profesional. Usa Atención cobrada para cada consulta pagada. Para un control gratuito pulsa Sin costo. El signo ? explica cada campo.",
      "First shift · Check your project and select the cash account. Use Paid visit for each payment or Free visit for a waiver. Tap ? for each field."));
  }
  if(income&&kind==="project"){
    words.entry[1].splice(cashier?1:0,0,t(
      "En una atención cobrada escribe el importe real de la promoción. Antes de guardar revisa caja, rubro y fecha. Abre Insumos usados, busca el modelo exacto y comprueba la cantidad. Se descuenta del inventario. La caja recibe todo lo cobrado. Si dejas un borrador y usas un código de otra atención, vuelve a Registrar movimiento para terminar el primero antes de salir de la aplicación. Para un control gratuito usa Sin cobro hoy y selecciona allí los insumos.",
      "On a paid visit enter the actual promotional amount. Check the account, category and date. Open Supplies used, choose the exact model and check quantity. This reduces stock. The drawer receives the full payment. If you redeem a different visit while drafting a sale, return to Record transaction to finish it before leaving the app. For a free follow-up choose No collection today and select supplies there."));
    if(!cashier||rights.expense)add("entry",t(
      "Si pagas una moto de la gaveta, registra aparte un egreso general con su importe, método y referencia. Un material ya comprado no se vuelve a pagar al usarlo.",
      "For a delivery paid from the drawer, record a separate general expense with amount, method and reference. Do not pay for stock again when using it."));
    if(!cashier)add("inventory",t(
      "Elige el proyecto. En Registros → Inventario → Crear producto o Editar producto escribe el Mínimo, por ejemplo 3 cajas. Al llegar a 3 o menos, Inicio avisa a los titulares. Elige Ver lista de reposición. Al reponer por encima del mínimo se retira el aviso.",
      "Choose your project. Under Records → Inventory → Create or Edit product, set Minimum, e.g. 3 boxes. At 3 or fewer, managers see a Home alert. Open View restock list. Restocking above the minimum clears it."),t(
      "La fecha de agotamiento se estima con las salidas de hasta 30 días. Se necesita una semana de historial y uso en dos fechas. Las compras, devoluciones y ajustes de conteo no son consumo.",
      "Stockout dates use up to 30 days of withdrawals, with one week of history and usage on two dates. Purchases, returns and adjustments are excluded."),t(
      "Crea un producto por modelo. Registra la compra pagada como egreso general con entrada a inventario. En Uso en atenciones escribe el costo de una unidad y pulsa Habilitar en caja. Actualizar costo conserva lo ya registrado. Retirar de atenciones conserva el historial.",
      "Create one product per model. Record paid purchases as general expenses with stock received. Enter a unit cost under Use in visits and enable it. Updating costs or withdrawing the model preserves earlier uses."),t(
      "Si anulas un cobro, verifica si realmente se usó el material. Solo si vuelve al almacén registra una entrada con el motivo. Cambiar el método de pago no consume otra unidad.",
      "When reversing payment, check if the item was actually used. Only record a receipt with a reason if it returns to stock. Changing payment method consumes no extra units."));
  }
  if(income) add("entry",
    t("Si cuesta 30 y recibes 40, escribe 30 en Importe y elige Efectivo. En Cambio y saldo a favor selecciona Dejar a favor, escribe 40 y un código nuevo. Entrega el código al cliente. La caja recibe 40 y queda debiendo 10.",
      "For a 30 service paid with 40, enter 30 and select Cash. Open Change and credit, hold as credit, enter 40 and a new ticket code. Give the code to the customer. Cash rises by 40, with 10 owed."),
    t("Para canjear un vale en la misma caja, registra el precio completo del nuevo servicio. Elige Efectivo → Cambio y saldo a favor → Usar saldo anterior. Escribe cuánto vas a aplicar y el código. Cobra solo la diferencia.",
      "Redeem in the same account. Enter the full service price, choose Cash → Change and credit → Apply prior credit, enter the amount to apply and code. Collect only the difference.")
  );
  words.activity = [words.activity[0], [
    ...(income ? [
    t("¿Cambió un cobro de hoy? Antes del cierre, abre Corregir, devolver o reprogramar. Elige la caja y pulsa Ver cobros. Verifica hora, rubro, importe, método y si se emitió factura, incluso fuera de Finansas.",
      "Did a payment change today? Before closing, open Correct, refund or reschedule. Choose the account and view payments. Verify time, service, amount, method and any invoice, including external ones."),
    t("Sin factura, elige Cambiar método de pago si ya verificaste el nuevo pago y devolviste el anterior. Si se retiró y reintegraste todo por los mismos medios, elige Anular y devolver todo. Escribe el motivo y confirma. El sistema no mueve dinero en el banco.",
      "Without an invoice, change the method after verifying the new payment and returning the old one. If the person left and you returned everything by the original methods, cancel and refund in full. Enter the reason and confirm. This does not move funds at the bank."),
    t("Si conserva el pago, elige Reprogramar sin devolver. Con factura es la única opción. Añade el motivo sin datos clínicos y, si la sabes, la nueva fecha. Escribe una anotación, por ejemplo Turno A-042. Se guarda junto al código en Códigos de consulta.",
      "If keeping the payment, reschedule without refund. This is the only option for an invoiced visit. Enter a reason without medical details and the new date if known. Enter a label such as Booking A-042. It is saved in Visit codes."),
    t("Cuando regrese, abre Códigos de consulta. Busca la anotación, verifica a quién corresponde y pulsa Usar este código. Verifica el rubro y selecciona solo los insumos usados ahora. Registra solo cuando se atendió. Se cuenta una vez a cero. Evita duplicarla como cortesía. En el conteo manual incluye solo atenciones realizadas.",
      "On return, open Visit codes. Look up the label, verify the booking and select Use this code. Choose only the supplies used now. Record it only when provided. It counts once with zero collected. Avoid recording a courtesy as well. Include only completed visits in the manual count."),
    t("Sin cobro hoy · Selecciona caja, fecha, actividad y motivo. Para el personal o familiares usa su opción. En Insumos usados elige el modelo y la cantidad. Añade un comprobante u observación si corresponde y guarda una vez. Comprueba Sin cobro registrados.",
      "No collection today · Select account, date, service and reason. Choose Staff or Family member as applicable. Open Supplies used to select the model and quantity. Optionally enter a voucher or note, save once and check Recorded without collection."),
    t("Para devolver dinero abre Cambio por devolver. Elige la caja, busca la referencia y comprueba el vale. Tras entregar el efectivo, escribe cuánto entregaste y confirma. El saldo pendiente se reduce sin registrar un gasto.",
      "To refund cash open Change owed. Choose the account, find and check the ticket. Return cash, enter how much you returned and confirm. The balance falls without posting an expense.")] : []),
    t("Elige la caja del profesional y la fecha. Escribe el total de atenciones del día. Usa una descripción general sin datos de pacientes. Guarda por separado el total de cada profesional.",
      "Choose the professional’s account and date. Enter the full visit count for the day. Use a general description without patient details. Save each professional’s total separately."),
    t("Si registraste 6 y faltó una atención, guarda 7 en esa misma caja y fecha. Explica la corrección o el registro tardío. Se conserva el historial y el conteo no modifica los saldos.",
      "If you entered 6 and missed a visit, save 7 for that account and date. Explain corrections or late entries. The history is preserved and the count does not change balances."),
    ...(income ? [t("Para detallar los pagos, registra un ingreso por atención y márcalo como atención profesional. Si el pago es mixto, usa la misma caja para ambas partes y métodos distintos.",
      "For itemized payments, record one income entry per visit and mark it as a professional visit. For split payments, keep both parts in the same account and use different methods.")] : [])
  ]];
  if(!cashier&&kind==="project")words.activity[1].push(t(
    "En Sin cobro hoy elige caja y fecha. Abre Consumo de inventario debajo del registro para ver modelos, cantidades y costos históricos. Una cortesía no genera honorarios. Un código reprogramado aporta esos materiales al cobro original.",
    "In No collection today, select the account and date. Open Inventory usage below the visit for quantities and historical costs. A courtesy earns no fee. Redeemed ticket materials belong to the original payment."));
  if(!cashier)words.activity[1].push(
    t("Si no vuelve, en Códigos de consulta abre el pendiente y pulsa Cerrar sin atención. Para mantener el dinero elige Descartar sin devolución. Explica y confirma. El código sale de pendientes sin contar un servicio.",
      "If the person never returns, open the code and select Close without visit. Choose Dismiss without refund to keep the funds. Explain and confirm. No visit is counted."),
    t("Si devolviste todo, selecciona Registrar devolución. Verifica los métodos originales y el ajuste con tu facturador. Registra fecha real, referencia y motivo. No repitas el egreso. Si ya se descartó, busca el cobro original por fecha y pulsa Devolver un pago descartado.",
      "If fully refunded, choose Record refund. Verify original methods and any invoice adjustment. Record actual date, reference and reason. Avoid another expense. For a dismissed code, find the original payment by date and choose Refund a dismissed payment."));
  else if(income)words.activity[1].push(t("Si no regresó o pide devolución, avisa al titular. Usar este código es solo para una atención realizada.",
    "If the person never returns or requests a refund, contact a manager. Only use a code for a completed visit."));
  words.close = [kind==="project"?t("Corte individual o de turno","Individual account or shift close"):words.close[0], [
    ...(kind==="project"?[t("¿Un solo cajón para varios profesionales? Usa Recepción para abrir y cerrar ese dinero. Aquí solo se hacen cortes independientes. No repitas el fondo en cada caja.",
      "One drawer for several professionals? Open and close that money in Reception. Use this section only for separate counts. Never repeat the shared float.")]:[]),
    t("Para el precuadre, verifica que se hayan sincronizado los registros pendientes. Elige la fecha y la caja individual en Corte individual. Consulta el cierre guardado antes de registrar otro.",
      "Before counting, make sure pending entries have synced. Choose the date and individual account in Individual close. Check for a saved close before recording another."),
    cashier ? t("Mis capturas corresponde a tus registros. Confirma con el responsable qué efectivo recibiste al iniciar el turno. Evita sumar tu turno al cierre del día.",
      "My transactions covers your own entries. Confirm the opening cash you received with the person in charge. Avoid adding your shift to the daily close.") :
      t("Distingue el cierre de cada turno del cierre diario de la caja. Sumarlos puede contar dos veces las mismas operaciones.",
        "Distinguish shift closes from the daily account close. Adding them together can count the same transactions twice."),
    t("Anota por separado el efectivo inicial y los billetes y monedas al cierre. De un pago de 35 con 20 por transferencia, solo 15 entran al efectivo. Revisa también las salidas y los traslados de efectivo.",
      "Enter opening cash separately from the notes and coins counted at closing. Of a payment of 35 including a bank transfer of 20, only 15 goes into cash. Check cash expenses and internal cash transfers too."),
    t("Incluye los billetes que quedaron por falta de suelto. La caja ya tiene en cuenta los vales emitidos, devueltos o utilizados. No ajustes el conteo para compensarlos.",
      "Count held change in the drawer. The expected balance already reflects issued, returned and redeemed credits. Do not adjust the count for them."),
    t("Si esperabas 60 y contaste 58, registra 58. La diferencia es −2. Documenta la incidencia y explica los cierres tardíos. Guarda el cierre y vuelve a consultarlo antes de compartir un comprobante.",
      "If you expected 60 and counted 58, enter 58. The difference is −2. Document the discrepancy and explain late closes. Save the close and review it before sharing a receipt.")
  ]];
  if (cashier || kind !== "project") return;
  add("team", t(
    "Coordina el cierre del turno antes de cambiar permisos. Al modificar el acceso empieza un turno nuevo y la persona debe volver a autorizar los gastos por Telegram si los usa. Comprueba las cajas y los rubros de ingreso o egreso que necesita cada persona.",
    "Coordinate the shift close before changing permissions. Changing access starts a new shift. Anyone using Telegram expenses must authorize them again. Check which accounts and income or expense categories each person needs."
  ));
  add("team", t("En Accesos de caja busca a la persona y pulsa Editar permisos. Marca la caja nueva y conserva las anteriores que necesite. El filtro solo oculta opciones. Revisa la selección completa antes de Guardar cambios.",
    "In cashier access choose Edit permissions. Check the new account and keep the others needed. Filters only hide options. Review the full selection before saving."));
  add("invite", t(
    "Comparte el enlace en privado con una sola persona. Cada colaborador configura su contraseña y autenticador. Si enviaste el enlace por error, cancélalo mientras siga pendiente. Si ya se usó, revisa Accesos de caja.",
    "Share the link privately with one person. Each cashier sets up their own password and authenticator. Cancel a misdirected link while it is pending. If already used, review Cashier access."
  ));
  if (role === "owner") add("supervisors", t(
    "Selecciona de 1 a 20 cajas activas por proyecto. Si una invitación tiene cajas equivocadas, cancélala en Enlaces pendientes y genera otra. Si ya se aceptó, usa Editar cajas y guarda las cajas correctas.",
    "Select 1 to 20 active cash accounts per project. If the wrong accounts were selected, cancel the pending invitation and issue another. If already accepted, edit the assigned accounts and save the correct selection."
  ));
}

export const cashQuestions = [
  {key:"reception",
    es:["¿Dónde está Cerrar caja?","Con el turno abierto, pulsa Cerrar caja en Inicio o en Registros → Recepción. El signo ? explica los pasos. Cuenta el efectivo, elige cuánto dejas y confirma una vez. Comprueba que diga Caja cerrada."],
    en:["Where is Close drawer?","With an open shift choose Close drawer on Home or in Records → Reception. Tap ? for instructions. Count cash, choose what to leave and confirm once. Check for Drawer closed."]},
  {key:"reception",
    es:["¿Cómo sé si se guardó?","Al abrir o cerrar verás un aviso breve. Verifica el estado en Recepción. Para un cobro o gasto, comprueba Movimientos de caja antes de repetir. Pendiente de confirmación significa que sigue en este equipo. Sincroniza antes del cierre."],
    en:["How do I know it was saved?","Look for a short confirmation when opening or closing. Check the status in Reception. Check Cash movements before repeating a payment or expense. Awaiting confirmation means it is still on this device. Sync before closing."]},
  {key:"reception",income:true,
    es:["¿Cobré una atención en otra caja por error?","No se puede cambiar la caja de una atención guardada. Avisa al titular antes de cerrar. Indica hora, importe y las dos cajas. No vuelvas a cobrar ni marques una devolución si no devolviste dinero."],
    en:["Did I record a visit in the wrong account?","You cannot switch a saved visit to another account. Tell your manager the time, amount and both accounts before closing. Do not charge again or mark a refund if you kept the payment."]},
  {key:"notebook",income:true,
    es:["¿Dónde veo la nota del cobro?","En Inicio toca el movimiento para ver su nota. Para otro día, ve a Registros → Movimientos de caja y usa Buscar y filtrar. Para evitar duplicados comprueba el registro antes de volver a cobrar."],
    en:["Where can I see the payment note?","Tap the entry on Home to read its note. For another day, open Records → Cash movements, choose the date and use Search and filter. Check before charging again."]},
  {key:"reception",income:true,
    es:["¿Se retiró después de pagar?","En Revisar cobros comprueba la factura y escribe el motivo. Si no hay factura y ya devolviste todo, anula. Si guardas el pago, reprograma con una anotación. Al regresar búscala en Códigos de consulta y confirma el uso una vez atendida la persona."],
    en:["Left after paying?","Review payments, check for an invoice and enter the reason. Without an invoice, cancel after returning all funds. If keeping the payment, reschedule and add a label. Find it in Visit codes on return and confirm after the visit."]},
  {key:"reception",
    es:["¿Cómo dejo 40 para mañana?","Al cerrar cuenta todo. En Al terminar el día selecciona Dejar un fondo y escribe 40. Entrega lo que indica el resumen. El titular revisa el reparto. Al abrir cuenta el dinero y confirma si coincide."],
    en:["How do I leave 40 for tomorrow?","Count all cash at close. Choose Leave a float and enter 40. Hand over the displayed amount for manager review. At opening count cash and confirm if it matches."]},
  {key:"reception",
    es:["¿Dónde pongo el suelto que quedó ayer?","En Registros → Recepción comprueba el fondo previsto. Confirma si coincide. Si cambió, pulsa El efectivo es diferente y escribe el total. Si había 25 y hoy añadieron 50 antes de abrir, escribe 75."],
    en:["Where does yesterday’s change go?","Open Records → Reception. Count the cash left and confirm one opening for the whole drawer. Do not add it as income."]},
  {key:"reception",
    es:["¿Retirar dinero es un gasto?","Para entregar dinero al titular usa Entregar dinero. El titular confirma al recibirlo. Un pago de limpieza sí se registra como Gasto general si tienes permiso."],
    en:["Is a withdrawal an expense?","Use Hand over cash for a manager withdrawal. The recipient confirms receipt. Use General expense for cleaning if permitted."]},
  {key:"reception",
    es:["¿Tengo que cerrar cada caja otra vez?","Para el dinero compartido basta un solo cierre en Recepción. Los cortes por profesional muestran la actividad. No repitas el fondo ni sumes esos cortes al conteo físico."],
    en:["Do I close every drawer again?","Close shared cash once in Reception. Professional reports show activity. Do not repeat the float or add those reports to the physical count."]},
  {key:"activity",income:true,
    es:["¿Cómo registro un control sin costo?", "En Atenciones → Sin cobro hoy selecciona Control incluido, Personal del equipo, Familiar u otro motivo. Si utilizaste materiales, añádelos en Insumos usados y guarda una vez. No se retira efectivo."],
    en:["How do I log a free follow-up?", "In Visits → No collection today choose Included follow-up, Staff, Family member or another reason. Add materials under Supplies used and save once. This does not take cash from the drawer."]},
  {key:"entry",income:true,
    es:["¿Qué hago si no tengo suelto?", "Registra el precio real como ingreso en efectivo. Abre Cambio y saldo a favor, elige Dejar a favor y escribe el total recibido y la referencia. Para devolverlo ve a Registros → Atenciones → Cambio por devolver."],
    en:["What if I have no change?", "Record the actual price as cash income. Open Change and credit, hold the balance and enter cash received and a ticket reference. Return it under Records → Visits → Change owed."]},
  {key:"suppliers",roles:["owner","administrator"],
    es:["¿Puedo usar el mismo proveedor en dos proyectos?", "Abre el segundo proyecto y usa Proveedores → Vincular proveedor familiar. Revisa los precios locales y el producto de inventario antes de guardar."],
    en:["Can I reuse suppliers across projects?", "In your second project link a family supplier. Check local prices and the inventory item before saving."]},
  {
    key:"entry",
    es:["¿Qué importe escribo si el pago es mixto?", "Escribe 35 como total y 20 como segundo pago. El primer pago queda en 15. Comprueba que ambos sumen 35 y guarda un solo movimiento."],
    en:["Which amount do I enter for a split payment?", "Enter 35 as the total and 20 as the second payment. The first payment is 15. Check that both add up to 35 and save a single transaction."]
  },
  {
    key:"close",
    es:["¿Cómo hago un precuadre antes de cerrar?", "Espera la sincronización de los pendientes. Al efectivo inicial suma los ingresos en efectivo y las entradas por traslados internos. Resta los gastos en efectivo y los traslados salientes. Incluye el cambio retenido y resta lo devuelto o aplicado. Compara con los billetes y monedas."],
    en:["How do I check cash before closing?", "Wait for pending entries to sync. Add cash receipts and incoming internal cash transfers to opening cash. Subtract cash expenses and outgoing internal transfers. Include credit held, less returns and redemptions. Compare with the notes and coins."]
  },
  {
    key:"supervisors", roles:["owner"],
    es:["¿Cómo amplío la supervisión a otro proyecto?", "Abre el proyecto de destino y selecciona Asignar a supervisor existente. Usa el nombre de usuario de supervisión de esta familia y selecciona las cajas autorizadas en ese proyecto."],
    en:["How do I extend supervision to another project?", "Open the target project and assign an existing supervisor. Use the supervisor username from this household and choose the authorized accounts in that project."]
  },
  {
    key:"supervision", roles:["supervisor"],
    es:["¿Qué hago si veo movimientos posteriores al cierre?", "Confirma la fecha y la caja. Avisa al responsable para que revise esos registros frente al cierre guardado. Espera su aclaración antes de compartir el corte."],
    en:["What if entries appear after closing?", "Check the date and account. Ask the person in charge to compare those entries with the saved close. Wait for clarification before sharing the report."]
  }
];
