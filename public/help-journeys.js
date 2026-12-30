// The inline question mark and the Help walkthrough explain the same operation.
export function drawerCloseSteps(es) {
  const t=(a,b)=>es?a:b;
  return [
    t("Sincroniza los equipos. En Inicio o Recepción pulsa Cerrar caja. Comprueba el día y el saldo actualizado del cajón compartido.",
      "Sync every device. Tap Close drawer on Home or in Reception. Check the date and refreshed cash balance for the shared drawer."),
    t("Antes de retirar dinero, cuenta billetes y monedas, incluido el cambio por devolver. Excluye tarjetas y transferencias. Escribe el total real y explica cualquier diferencia.",
      "Before taking money out, count notes and coins, including change owed. Exclude cards and transfers. Enter the actual count and explain any difference."),
    t("Elige Dejar todo en caja, Entregar todo o Dejar un fondo. Si cuentas 100 y dejas 20, entregas 80. No registres esa entrega otra vez.",
      "Choose Leave all cash, Hand over all cash or Leave a float. If you count 100 and leave 20, you hand over 80. Do not record that handover again."),
    t("Revisa el reparto, pulsa Confirmar · Cerrar caja y acepta el aviso una vez. Si ves Caja cerrada, ya terminaste. Pendiente de revisión significa que falta la revisión del titular.",
      "Check the split, tap Confirm · Close drawer and accept once. Drawer closed means you are done. Awaiting review means the manager still needs to check the handover.")
  ];
}

// Short paths are entry points into the same authorized forms as the detailed guides.
// A step only navigates or highlights a control. It never fills or submits it.
export function journeys({role,kind,rights,es},keys) {
  const t=(a,b)=>es?a:b;
  const manager=["owner","administrator"].includes(role);
  const cashier=role==="cashier";
  const project=kind==="project";
  const canReceive=manager || (cashier && rights?.income);
  const canSpend=manager || (cashier && rights?.expense);
  const guides=[];
  function add(topic,id,icon,title,subtitle,steps,featured=true){
    if(keys.includes(topic))guides.push({topic,id,icon,title,subtitle,steps,featured});
  }
  const first=t("Primeros pasos","Getting started");
  const basics=t("Conoce lo básico para empezar a usar Finansas.","Learn the basics of Finansas.");
  const step=(target,field,es,en)=>({target,field,text:t(es,en)});
  if(manager) {
    add("catalog","first","steps",first,basics,[
      step("catalog","[name=name]","Crea una cuenta por banco o billetera. Escribe un nombre, por ejemplo Banco principal.","Add a money account for each bank or wallet. Give it a name like Main bank."),
      step("catalog","[name=kind]","Elige Cuenta de dinero y pulsa Crear cuenta o rubro. La misma cuenta sirve para pagar y cobrar. Si ya existe, continúa.","Choose Money account and save. Use it for both payments and receipts. If it exists, continue."),
      step("catalog","[name=kind]","Ahora crea un rubro. Para Internet elige Rubro de egreso. Para Sueldo elige Rubro de ingreso. Guarda solo los que falten.","Add a category. Choose Expense for Internet or Income for Salary. Save only the missing categories."),
      step("entry","[name=kind]","Elige Ingreso o Egreso, cuenta, método y rubro. Escribe el importe, comprueba la fecha y registra una vez. Pulsa ? para ver ejemplos.","Choose income or expense, account, payment method and category. Enter the amount, check the date and save once. Tap ? for examples.")
    ]);
    if(project) add("reception","configure","drawer",t("Preparar la recepción","Set up reception"),t("Reúne varias cuentas en un solo cajón.","Share a drawer across professionals."),[
      step("catalog","[name=kind]","Crea una Cuenta de dinero para gastos generales y una por profesional. Reutiliza las que ya existan.","Create a money account for shared expenses and one per professional. Reuse existing accounts."),
      step("catalog","[name=kind]","Crea los rubros que falten, por ejemplo Consulta como ingreso y Limpieza como egreso.","Add missing categories such as Visit for income and Cleaning for expenses."),
      step("reception","[name=drawerGeneral]","Entre jornadas abre Configurar recepción. Elige la cuenta general, marca las cuentas del mismo cajón y guarda. Excluye los bancos.","Between shifts open Set up reception. Choose the general account, select accounts sharing the drawer and save. Exclude bank accounts."),
      step("team",null,"En Accesos de caja comprueba que cada asistente tenga todas las cuentas de ese cajón y los rubros que le correspondan.","In Cashier access check that each cashier has all accounts sharing that drawer and the categories they need.")
    ]);
  }
  if(cashier) {
    add("reception","first","steps",first,basics,[
      step("reception","[name=drawerDate]","Comprueba el día y el estado de la caja. Si falta una cuenta o un permiso, avisa al titular.","Check the day and drawer status. Ask the owner about missing accounts or permissions."),
      step("reception",".drawer-total","Si ves Caja abierta, comprueba el efectivo esperado y continúa. Si falta abrir, cuenta todo el efectivo y confirma la apertura una sola vez.","If open, check the expected cash. Otherwise count all cash and confirm opening once."),
      ...(canReceive||canSpend?[step("reception",".drawer-total ~ .drawer-actions",
        [canReceive&&"Usa Cobrar atención para cada servicio.",canSpend&&"Usa Gasto general para compras compartidas."].filter(Boolean).join(" "),
        [canReceive&&"Use Record visit for each service.",canSpend&&"Use General expense for shared purchases."].filter(Boolean).join(" "))]:[]),
      step("notebook",null,"Comprueba tus registros en la libreta. Para terminar, vuelve a Recepción y cierra el cajón una sola vez.","Check your entries in the notebook. To finish, return to Reception and close the drawer once.")
    ]);
  }
  if (project) add("reception","open","drawer",t("Abrir la caja","Open the drawer"),t("Prepara tu jornada con la apertura de caja.","Start your day with an opening count."),[
    step("reception","[name=drawerDate]","Verifica la fecha. Si ya dice Caja abierta, no repitas la apertura. Confirma que sea tu turno.","Check the date. If the drawer is already open, do not open it again. Make sure it is your shift."),
    step("reception","form:has([data-help-key=drawerOpening])","Cuenta todo el efectivo. Si coincide con el fondo previsto, no tienes que escribir nada. Para la primera apertura indica el total, incluso si son 0.","Count all cash. If it matches the planned float, skip typing the count. At first opening enter the full amount, even if it is 0."),
    step("reception","form:has([data-help-key=drawerOpening])","Solo si el fondo cambió, pulsa El efectivo es diferente. Si quedaron 25 y recibiste 50, escribe 75 y elige por qué cambió.","Only if the float changed, choose Cash is different. If 25 remained and you received 50, enter 75 and select the reason."),
    step("reception",null,"Comprueba el total y confirma la apertura una vez. Busca Caja abierta. El fondo inicial no se anota como un ingreso.","Check the total and confirm opening once. Look for Drawer open. Do not post opening cash as income.")
  ],cashier);
  if(canReceive && project) add("entry","visit","add",t("Registrar una atención","Record a visit"),t("Anota un cobro por un servicio o consulta.","Record a payment for a service or visit."),[
    step("entry","[name=cash]",cashier?"Elige la caja de la profesional y comprueba que esté marcada Atención cobrada.":"Elige Ingreso, la caja de la profesional y marca la atención profesional.",cashier?"Choose the professional’s cash account and make sure Paid visit is checked.":"Choose Income, the professional’s account and mark this as a visit."),
    step("entry","[name=category]","Selecciona el rubro del servicio, por ejemplo Consulta.","Select a service category, for example Visit."),
    step("entry","[name=amount]","En Importe escribe el precio total. Para 15 en efectivo y 20 por transferencia escribe 35 y divide el pago en la misma caja.","Enter the full amount. For 15 cash and 20 by transfer, enter 35 and split the payment in the same account."),
    step("entry","#entry-button","Revisa método y fecha. En Insumos usados elige modelo y cantidad si corresponde. No se resta efectivo. Usa una referencia en Nota. Guarda una vez y verifica Atención registrada.","Check method and date. If needed select a model and quantity in Supplies used. No cash is taken. Enter a reference in Note, save once and check for Visit recorded.")
  ]);
  if(canReceive&&project)add("activity","freeSupplies","add",t("Atención sin cobro con insumos","Free visit with supplies"),
    t("Registra un control o cortesía sin mover dinero.","Record a free follow-up or courtesy without changing cash."),[
    step("activity","#free-visit [name=account]","Abre Sin cobro hoy. Elige caja, fecha y actividad. Para una atención ya pagada con código RP- usa Códigos de consulta con internet.","Open No collection today. Choose account, date and service. For an RP- prepaid visit, use Visit codes online."),
    step("activity","#free-visit [name=visitReason]","Selecciona el motivo, por ejemplo Control incluido. Si corresponde, anota quién autorizó la atención.","Select a reason such as Included follow-up. If applicable, enter who authorized it."),
    step("activity","#free-supplies input[type=search]","En Insumos usados busca el modelo, toca el código correcto y verifica la cantidad. Si no usaste materiales, sigue al próximo paso.","In Supplies used, search for the model, choose the right code and verify quantity. Skip if no supplies were used."),
    step("activity","#free-visit form > button","Añade una observación y guarda una sola vez. Verifica el aviso y el listado. El inventario disminuye sin crear un egreso.","Add a note and save once. Check the confirmation and list. Stock decreases without posting an expense.")
  ],false);
  if(project) add("notebook","notes","note",t("Ver un cobro y su nota","Find a payment and its note"),t("Consulta el detalle y la nota de un cobro registrado.","Review the payment details and note."),[
    ...(keys.includes("daily")?[step("daily",".dh-movement","Para un cobro de hoy, toca la fila y lee la nota. Mostrar notas permite comparar varias. Para otro día, pulsa Siguiente.","Tap a payment on Home to read the note. Show notes previews several entries. For another day, tap Next.")]:[]),
    step("notebook","[data-help-key=notebookDate]","Selecciona el día del movimiento y la caja o profesional. También puedes consultar todas las autorizadas.","Choose the day and professional or view all authorized accounts."),
    step("notebook","[type=search]","Despliega Buscar y filtrar. Escribe una referencia de la nota, el importe o el rubro. Si faltan resultados, carga más al final.","Open Search and filter. Type a note reference, amount or category. Load more at the bottom if needed."),
    step("notebook",".nb-list",cashier?"Comprueba hora, importe, método y nota. Solo ves tus registros confirmados con permiso vigente. Sincroniza y actualiza antes de repetir un cobro.":"Comprueba la hora, el importe, el método y la nota. Si falta un cobro, sincroniza y vuelve a consultar antes de repetirlo.",
      cashier?"Check time, amount, method and note. You only see your own authorized confirmed entries. Sync and refresh before repeating a charge.":"Check time, amount, method and note. Sync and refresh before repeating a charge.")
  ],cashier);
  if(project) {
    const fields=["[data-close-drawer], .drawer-closing h3",".drawer-closing [name=drawerCount]",
      ".drawer-closing [name=drawerPlan]",".drawer-closing [type=submit], .drawer-total h3[data-closed]"];
    add("reception","close","check",t("Cerrar el día","Close the day"),
      t("Cerrar caja, dejar un fondo y entregar el efectivo del cajón compartido.",
        "Close drawer, leave a float and hand over cash from the shared drawer."),
      drawerCloseSteps(es).map((text,i)=>({target:"reception",field:fields[i],text})));
  }
  if(canSpend)add("entry","expense","minus",t("Registrar un gasto","Record an expense"),t("Anota un pago de agua, luz o internet.","Record a water, power or internet bill."),[
    step("entry",cashier?"[data-cash-action=expense]":"[name=kind]","Elige Egreso para un pago realizado. Si aún no has pagado, no registres una salida.","Select Expense for an actual payment. If unpaid, do not record an expense yet."),
    step("entry","[name=cash]","Selecciona la cuenta de donde salió el dinero y cómo pagaste. Si fue en efectivo, elige la cuenta del efectivo.","Select the account you paid from and how you paid. For cash, choose the cash account."),
    step("entry","[name=category]","Elige el rubro, por ejemplo Luz. Escribe el valor en Importe. Si falta el rubro, pide a quien administra que lo cree en Cuentas y rubros.","Select a category, for example Electricity. Enter the amount. If the category is missing, ask an administrator to add it in Accounts and categories."),
    step("entry","#entry-button","Comprueba la fecha del pago. Para un día anterior explica el retraso. Añade una nota opcional y registra una sola vez.","Check the payment date. Explain any late entry. Add an optional note and save only once.")
  ],!project||!canReceive);
  if(canReceive&&!project)add("entry","income","add",t("Registrar un ingreso","Record income"),t("Anota un sueldo, una venta u otro cobro.","Add a salary, sale or other receipt."),[
    step("entry","[name=kind]","Elige Ingreso para dinero que ya recibiste. Para pasar dinero entre cuentas propias usa Transferencias.","Choose Income for money already received. Use Transfers to move money between your own accounts."),
    step("entry","[name=cash]","Elige la cuenta que recibió el dinero, el método y el rubro, por ejemplo Sueldo.","Choose the receiving account, method and category, for example Salary."),
    step("entry","[name=amount]","Escribe el importe, comprueba la fecha y añade una nota si te ayuda a reconocer el pago. Guarda una vez.","Enter the amount, verify the date and add an optional note to identify the payment. Save once.")
  ]);
  return guides;
}
