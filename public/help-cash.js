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
  if (income || rights.expense) {
    words.entry = [words.entry[0], [
      t("Elige la cuenta que recibió o pagó el dinero, el rubro y el método de pago. Escribe el monto total, revisa la fecha y pulsa Registrar. La nota es opcional. Si la fecha es anterior, indica por qué lo registras hoy.",
        "Choose the account, category and payment method. Enter the total, check the date and save. The note is optional. Explain late entries."),
      t("Solo si dividiste el pago, pulsa Añadir un segundo pago antes de registrar. Para un total de 35, elige efectivo primero y transferencia por 20 en la segunda cuenta. Quedan 15 en efectivo.",
        "For split payments only, before saving, choose cash, enter a total of 35 and choose Add a second payment. Select the second account and bank transfer and enter 20. That leaves 15 in cash. Check both amounts and the date before saving. Give a reason for a backdated entry.")
    ]];
  }
  words.activity = [words.activity[0], [
    t("Elige la caja del profesional y la fecha. Escribe el total de atenciones del día. Usa una descripción general sin datos de pacientes. Guarda por separado el total de cada profesional.",
      "Choose the professional’s account and date. Enter the full visit count for the day. Use a general description without patient details. Save each professional’s total separately."),
    t("Si registraste 6 y faltó una atención, guarda 7 en esa misma caja y fecha. Explica la corrección o el registro tardío. Se conserva el historial y el conteo no modifica los saldos.",
      "If you entered 6 and missed a visit, save 7 for that account and date. Explain corrections or late entries. The history is preserved and the count does not change balances."),
    ...(income ? [t("Para detallar los pagos, registra un ingreso por atención y márcalo como atención profesional. Si el pago es mixto, usa la misma caja para ambas partes y métodos distintos.",
      "For itemized payments, record one income entry per visit and mark it as a professional visit. For split payments, keep both parts in the same account and use different methods.")] : [])
  ]];
  words.close = [words.close[0], [
    t("Para el precuadre, verifica que se hayan sincronizado los registros pendientes. Elige la fecha y la caja individual en Cierre de caja. Consulta el cierre guardado antes de registrar otro.",
      "Before counting, make sure pending entries have synced. Choose the date and individual account in Cash close. Check for a saved close before recording another."),
    cashier ? t("Mis capturas corresponde a tus registros. Confirma con el responsable qué efectivo recibiste al iniciar el turno. Evita sumar tu turno al cierre del día.",
      "My transactions covers your own entries. Confirm the opening cash you received with the person in charge. Avoid adding your shift to the daily close.") :
      t("Distingue el cierre de cada turno del cierre diario de la caja. Sumarlos puede contar dos veces las mismas operaciones.",
        "Distinguish shift closes from the daily account close. Adding them together can count the same transactions twice."),
    t("Anota por separado el efectivo inicial y los billetes y monedas al cierre. De un pago de 35 con 20 por transferencia, solo 15 entran al efectivo. Revisa también las salidas y los traslados de efectivo.",
      "Enter opening cash separately from the notes and coins counted at closing. Of a payment of 35 including a bank transfer of 20, only 15 goes into cash. Check cash expenses and internal cash transfers too."),
    t("Si esperabas 60 y contaste 58, registra 58. La diferencia es −2. Documenta la incidencia y explica los cierres tardíos. Guarda el cierre y vuelve a consultarlo antes de compartir un comprobante.",
      "If you expected 60 and counted 58, enter 58. The difference is −2. Document the discrepancy and explain late closes. Save the close and review it before sharing a receipt.")
  ]];
  if (cashier || kind !== "project") return;
  add("team", t(
    "Coordina el cierre del turno antes de cambiar permisos. Al modificar el acceso empieza un turno nuevo y la persona debe volver a autorizar los gastos por Telegram si los usa. Comprueba las cajas y los rubros de ingreso o egreso que necesita cada persona.",
    "Coordinate the shift close before changing permissions. Changing access starts a new shift. Anyone using Telegram expenses must authorize them again. Check which accounts and income or expense categories each person needs."
  ));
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
  {
    key:"entry",
    es:["¿Qué importe escribo si el pago es mixto?", "Escribe 35 como total y 20 como segundo pago. El primer pago queda en 15. Comprueba que ambos sumen 35 y guarda un solo movimiento."],
    en:["Which amount do I enter for a split payment?", "Enter 35 as the total and 20 as the second payment. The first payment is 15. Check that both add up to 35 and save a single transaction."]
  },
  {
    key:"close",
    es:["¿Cómo hago un precuadre antes de cerrar?", "Espera la sincronización de los pendientes. Al efectivo inicial suma los ingresos en efectivo y las entradas por traslados internos. Resta los gastos en efectivo y los traslados salientes. Compara el resultado con los billetes y monedas."],
    en:["How do I check cash before closing?", "Wait for pending entries to sync. Add cash receipts and incoming internal cash transfers to opening cash. Subtract cash expenses and outgoing internal transfers. Compare the result with the notes and coins."]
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
