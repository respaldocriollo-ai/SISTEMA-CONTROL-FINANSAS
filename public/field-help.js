// Only static instructions reach the dialog. Do not copy field values or private account names.
const tips={
 username:["Tu identificador de acceso a Finansas. Usa el que elegiste al activar la cuenta.","Your Finansas login name, chosen when activating your account."],
 password:["Escribe la contraseña de tu cuenta. Mantenla en privado.","Enter your account password. Keep it private."],
 newPassword:["Crea una contraseña única de al menos 12 caracteres y guárdala en un lugar seguro.","Create a unique password with at least 12 characters and store it securely."],
 timeZone:["Elige la zona horaria local. Determina cuándo cambia el día para los registros.","Choose the local time zone. It determines the daily cutoff."],
 acceptCurrency:["Comprueba la moneda antes de aceptar. Todas las personas de este espacio registrarán en ella.","Check the currency before accepting. Everyone in this workspace uses it."],
 role:["Define qué podrá hacer la persona invitada. Para personal de caja elige el proyecto y limita sus permisos.","Choose what the invitee can do. For staff, choose the project and limit their permissions."],
 alias:["Nombre corto para identificar el espacio en Telegram. Usa minúsculas sin espacios, por ejemplo hogar.","A short name for this workspace in Telegram. Use lowercase without spaces, e.g. home."],
 count:["Total de atenciones de esa caja y fecha. Si corriges de 6 a 7 escribe 7.","Total visits for this account and date. To correct 6 to 7 enter 7."],
 detail:["Resume la actividad, por ejemplo 6 consultas. Omite nombres y datos médicos.","Summarize activity, e.g. 6 visits. Omit names and medical details."],
 openingBank:["Copia el saldo al inicio del período del extracto bancario.","Copy the statement balance at the beginning of the period."],
 closing:["Copia el saldo final del extracto para compararlo con los registros del período.","Copy the closing statement balance to compare with your records."],
 supplierName:["Nombre del proveedor para identificarlo en compras futuras.","Supplier name to identify future purchases."],
 body:["Escribe un recordatorio. Por ejemplo, pagar internet. Una nota no mueve dinero.","Enter a reminder such as Pay internet bill. A note does not move money."],
 month:["Elige mes y año para trabajar con ese período.","Choose the month and year for this period."],
 period:["Selecciona un intervalo predeterminado o indica las fechas que quieres incluir.","Select a preset range or specify the dates to include."],
 country:["País de registro fiscal del titular. Las opciones tributarias dependen del país.","Country of tax registration. Tax options depend on the country."],
 legalName:["Copia el nombre o razón social del registro fiscal.","Copy the legal name from the tax registration."],
 holder:["Elige el titular fiscal correspondiente a esta actividad.","Choose the tax entity for this activity."],
 taxIdentifier:["Identificación tributaria del titular. En Ecuador usa el RUC.","Tax identifier of the registered entity. Use the RUC in Ecuador."],
 establishment:["Código de establecimiento tal como figura en el comprobante, incluidos los ceros iniciales.","Branch code as printed on the document, including leading zeros."],
 pointOfSale:["Código de punto de emisión del comprobante. Conserva los ceros iniciales.","Issuing point code on the document. Keep leading zeros."],
 annualRate:["Tasa anual nominal en porcentaje. Para 12 % escribe 12.","Nominal annual rate as a percentage. Enter 12 for 12%."],
 months:["Duración en meses. Dos años son 24 meses.","Term in months. Two years is 24 months."],
 simulation:["Capital del préstamo que quieres simular, sin intereses.","Principal of the simulated loan, excluding interest."],
 amortization:["Cuota fija mantiene la cuota base estable. Capital fijo reparte el capital en partes iguales y la cuota disminuye.","Fixed payment keeps the base payment stable. Fixed principal divides principal evenly and payments decrease."],
 monthlyFee:["Comisión adicional de cada mes. Deja vacío si no aplica.","Extra charge each month. Leave blank if not applicable."],
 previewBalance:["Saldo anterior al movimiento que quieres simular. La simulación no guarda movimientos.","Balance before the simulated transaction. A simulation does not save entries."],
 target:["Meta de ahorro en dinero. Por ejemplo, 500 para emergencias.","Savings target, e.g. 500 for emergencies."],
 due:["Fecha en la que esperas alcanzar la meta.","Date when you expect to reach the goal."],
 valuedOn:["Día al que corresponde la valoración de la inversión.","Date of the investment valuation."],
 value:["Valor de la inversión en la fecha indicada. Usa el estado de cuenta.","Investment value on the specified date. Use your statement."],
 dueDate:["Último día acordado para pagar o cobrar.","Agreed payment or collection deadline."],
 contractId:["Vincula el vencimiento al préstamo o tarjeta correspondiente.","Link the due date to its loan or card."],
 budgetLimit:["Tope que planeas gastar en este rubro durante el mes. Guardarlo no crea gastos.","Maximum planned spending in this category for the month. Saving does not record an expense."],
 sku:["Código interno para distinguir el producto. Por ejemplo, PAP-01.","Internal product code, e.g. PAP-01."],
 unit:["Cómo cuentas las existencias. Por ejemplo, unidades, kilos o cajas.","How you count stock, e.g. units, kilograms or boxes."],
 minimum:["Nivel a partir del cual conviene reponer existencias.","Stock level at which you should consider restocking."],
 quantity:["Cantidad física en la unidad del producto. Si entraron 3 cajas escribe 3.","Physical quantity in the product unit. For three boxes enter 3."],
 changeReason:["Explica la causa del cambio para que quede constancia al revisar el historial.","Explain why you are making this change for future review."],
 name:["Usa un nombre corto que puedas reconocer en las listas y los informes.","Use a short, recognizable name for lists and reports."],
 search:["Escribe parte del nombre para acotar los resultados.","Type part of the name to narrow the results."],
 status:["Filtra por estado. Cambiar el filtro conserva los registros.","Filter by status. Changing the filter keeps records intact."],
 books:["Elige el hogar o proyecto donde guardarás la operación. Comprueba también la moneda.","Choose the household or project for this transaction. Check its currency too."],
 money:["Escribe solo el dinero de esta operación. Por ejemplo, 35,50. Si divides el pago, aquí va el total.","Enter the amount, for example 35.50. For split payments enter the full total here."],
 account:["Elige dónde está el dinero. Una misma cuenta, como Banco principal, sirve para recibir y pagar.","Choose where the money is held. The same account can receive money and pay expenses."],
 accountName:["Escribe un nombre breve. Para dinero usa Banco principal o Billetera. Para rubros usa Internet o Sueldo. No escribas números bancarios.","Use a short name. Try Main bank or Wallet for money, Internet or Salary for categories. Omit bank numbers."],
 accountKind:["Primero elige Cuenta de dinero para un banco, billetera o caja. Luego crea rubros de ingreso como Sueldo o de egreso como Luz. Crear un nombre no mueve dinero.","First choose a money account for a bank, wallet or register. Then add income categories like Salary or expense categories like Electricity. Creating a name moves no money."],
 project:["Crea otro proyecto solo para llevar sus cuentas por separado. Para comenzar en el hogar actual usa Primeros pasos.","Only create a project for separate books. Use Getting started to work in the current household."],
 kind:["Elige Ingreso si recibiste dinero o Egreso si pagaste. Para mover dinero entre tus cuentas usa Transferencias.","Select income for money received or expense for money paid. Use Transfers to move money between your own accounts."],
 method:["Indica cómo se pagó. Si pagaste por transferencia desde tu banco, selecciona ese banco en Cuenta y aquí Transferencia.","How was it paid? For a bank transfer choose the bank as the account and Transfer here."],
 category:["Elige el motivo económico. Por ejemplo, Alimentación para una compra de supermercado. La cuenta indica de dónde sale el dinero.","Choose the purpose, such as Food for groceries. The account identifies the source of the money."],
 date:["La fecha real de la operación. Si fue ayer, selecciona ayer y explica por qué la registras hoy.","Use the actual transaction date. For yesterday, select yesterday and explain the late entry."],
 reason:["Para una fecha anterior explica el retraso, por ejemplo «Sin internet». Hoy puedes dejarlo vacío. En un reverso explica el motivo.","For an earlier date explain the delay, e.g. Internet outage. Leave blank for today. Explain any reversal."],
 note:["Detalle para recordar la operación. Ejemplo «Compra semanal». Evita datos médicos y claves.","Add a reminder such as Weekly groceries. Omit medical details and passwords."],
 mixed:["Activa si una sola operación se pagó de dos formas. Para 35 en total y 20 por transferencia quedan 15 en el primer método.","Use for two methods in one transaction. For 35 total and a transfer of 20, the first method covers 15."],
 secondAmount:["Solo la parte del segundo método. Debe ser menor que el total. La diferencia se asigna al primero.","Only the second share, less than the total. The difference goes to the first method."],
 supplier:["Selecciona a quién pagaste si quieres agrupar los gastos por proveedor.","Choose whom you paid to group expenses by supplier."],
 attendanceRecord:["Marca si este ingreso representa una atención individual. Un pago dividido cuenta una sola vez.","Select for a single visit. A split payment counts only once."],
 contract:["Préstamo recibido si debes al banco, otorgado si te deben, tarjeta propia para tu tarjeta de crédito.","Borrowed if you owe the bank, lent if someone owes you, own card for your credit card."],
 contractName:["Usa un alias para distinguirlo. Ejemplo «Crédito auto». Omite números de tarjeta.","Give it a nickname such as Car loan. Omit card numbers."],
 counterparty:["Entidad o persona con quien tienes el acuerdo, por ejemplo el banco que te prestó.","Institution or person you have the agreement with, for example the lender."],
 principal:["En tarjetas escribe el cupo autorizado. En préstamos, el capital original. La deuda anterior se carga después en Movimientos.","For a card enter its credit limit. For a loan enter the original principal. Add previous debt later in Transactions."],
 startDate:["Fecha en que comenzó el contrato, aunque fuera antes de usar la aplicación.","Date the agreement started, even if before using the app."],
 cutDay:["Día del mes en que el banco cierra el período de compras.","Day of the month the bank closes the statement."],
 dueDay:["Día límite mensual para pagar según tu estado de cuenta.","Monthly payment deadline shown on the statement."],
 last4:["Solo los cuatro últimos dígitos si necesitas distinguir tarjetas. Nunca introduzcas PIN ni código de seguridad.","Only the last four digits to distinguish cards. Never enter a PIN or security code."],
 planName:["Identifica este diferido o préstamo, por ejemplo Refrigeradora. Crea un plan separado para cada compra diferida.","Name this installment plan or loan. Use a separate plan for each financed purchase."],
 openingDate:["Fecha a la que corresponde el saldo pendiente. Excluye pagos que ya estén reflejados en ese saldo.","Date of the opening balance. Do not repeat payments already reflected in it."],
 debt:["Usa el saldo pendiente del diferido o el capital pendiente del préstamo según la entidad. Evita sumar intereses futuros o restar todas las cuotas al capital original.","Use the remaining plan balance or outstanding loan principal from the lender. Exclude future interest. Do not subtract all past payments from principal."],
 principalMinor:["Parte que reduce el capital del préstamo. Para un pago de tarjeta, indica el monto que abonas. Consulta el desglose del banco.","The share repaying loan principal. For a card payment enter the amount being paid. Check the bank breakdown."],
 remaining:["Cuántas letras quedan, incluida la siguiente. De 48 cuotas con 25 pagadas quedan 23.","Installments left, including the next one. With 25 of 48 paid, enter 23."],
 paid:["Letras completas ya pagadas antes de empezar. Con 25 pagadas, la siguiente es la 26.","Full installments already paid before starting. After 25, the next is 26."],
 total:["Número de letras del acuerdo original. Debe coincidir con las pagadas más las pendientes.","Original installment count. It must equal paid plus remaining."],
 paidMinor:["Suma histórica pagada según el extracto, incluidos los costos pagados. Es un dato de referencia.","Total previously paid per your statement, including costs paid. For reference."],
 originalMinor:["Precio original de esta compra, aunque ya hayas abonado algunas cuotas.","Original amount of this purchase, even if installments have already been paid."],
 firstDue:["Fecha de la próxima letra pendiente según tu banco.","Date of the next unpaid installment per your bank."],
 installmentMinor:["Valor de una cuota mensual según el banco. Verifica el importe real antes de pagar.","Monthly installment per your bank. Verify the actual amount before paying."],
 planId:["Elige el diferido o préstamo al que se aplicará el pago. Comprueba el saldo antes de confirmar.","Select the plan this payment applies to. Check its balance before confirming."],
 interestMinor:["Solo intereses de la operación según el banco. Separa la parte de capital.","Only interest for this transaction per your bank. Keep principal separate."],
 feeMinor:["Comisión cobrada por la entidad en esta operación.","Fee charged by the institution for this transaction."],
 obligationId:["Elige la cuota pendiente que vas a cubrir total o parcialmente.","Select the installment being paid in full or in part."],
 reference:["Una referencia corta del comprobante. Omite credenciales y datos de tarjeta.","Short receipt reference. Omit credentials and card details."],
 opening:["Efectivo al iniciar la jornada, antes de los cobros y gastos del día.","Cash at the start of the day, before receipts and expenses."],
 counted:["Cuenta las monedas y billetes al cierre. Excluye transferencias y tarjetas.","Count coins and bills at close. Exclude transfers and cards."],
 from:["Inicio del período que quieres consultar, incluido ese día.","First day to include in the report."],
 to:["Último día incluido en el informe.","Last day to include in the report."],
 currency:["Moneda de todos los registros del espacio. Confírmala antes de crear el espacio porque queda fija.","Currency for all entries in this workspace. Check it before creation as it stays fixed."],
 homeName:["Nombre del espacio donde controlarás las finanzas del hogar. Ejemplo «Casa».","Name for your household books, e.g. Home."],
 familyName:["Nombre para reconocer a tu grupo familiar. Dentro podrás crear proyectos separados.","Name of the household group in which you can create projects."],
 code:["Escribe el código actual de tu aplicación de autenticación. No lo compartas.","Enter the current code from your authenticator. Do not share it."],
 trust:["Solo en tu equipo personal. El navegador podrá recordar la verificación hasta seis meses.","Only on your personal device. This browser can remember verification for up to six months."],
 deviceName:["Elige un nombre que reconozcas si necesitas bloquearlo. Ejemplo «Mi tablet».","A name to recognize the device if you need to block it, e.g. My tablet."],
 backup:["Usa un código de respaldo guardado al configurar tu autenticador. Es de un solo uso.","Use a single-use backup code saved during authenticator setup."],
};
function keyFor(input){
  const name=input.name;
  if(input.id==="books")return "books";
  if(input.closest("#account-create"))return name==="kind"?"accountKind":"accountName";
  if(input.closest("#project-create")&&name==="name")return "project";
  if(input.closest("#project-rename")&&name==="name")return "homeName";
  if(input.closest(".contract-create"))return ({kind:"contract",name:"contractName"})[name]||name;
  if(input.form?.elements.namedItem("planName")){
    if(name==="principalMinor")return "debt";
    if(name==="effectiveDate")return "openingDate";
  }
  if(input.autocomplete==="new-password")return "newPassword";
  if(input.closest("#legal-entity-create")&&name==="name")return "legalName";
  if(input.closest("#budgets")&&input.inputMode==="decimal")return "budgetLimit";
  if(input.closest("#reconciliation-form")&&name==="opening")return "openingBank";
  if(input.closest("#loan-schedule"))return ({principal:"simulation",method:"amortization",fee:"monthlyFee",firstDueDate:"firstDue"})[name]||name;
  if(input.closest("#finance-preview"))return ({opening:"previewBalance",principal:"money",fee:"feeMinor",interest:"interestMinor",limit:"principal"})[name];
  if(name==="reason"&&!input.closest("#entry,#finance-events,#transfer-form,#closure-form"))return "changeReason";
  if(name==="kind"&&!input.closest("#entry"))return;
  if(name==="username"&&input.tagName==="SELECT")return;
  if(name==="method"&&!input.closest("#entry,#finance-events,#transfer-form,#closure-form"))return;
  if(name==="principal"||name==="opening"&&!input.closest("#closure-form"))return;
  if(input.closest("#finance-events")&&name==="principalMinor"&&input.form?.elements.namedItem("purchaseId"))return "money";
  return ({zone:"timeZone",accountId:"account",legalEntityId:"holder",state:"status",periodStart:"from",periodEnd:"to",day:"date",cash:"account",cashId:"account",secondAccount:"account",fromAccount:"account",toAccount:"account",secondMethod:"method",amount:"money",effectiveDate:"date",purchaseId:"category",feeId:"category",interestId:"category",firstDueDate:"firstDue"})[name]||name;
}
export function fieldHelp(locale){
  const modal=document.createElement("dialog"), title=document.createElement("h2"),copy=document.createElement("p"),close=document.createElement("button");
  modal.id="field-explanation";title.id="field-title";copy.id="field-description";
  modal.setAttribute("aria-labelledby",title.id);
  modal.setAttribute("aria-describedby",copy.id);
  close.type="button";close.onclick=()=>modal.close();
  modal.append(title,copy,close);
  document.body.append(modal);
  const select="label > :is(input:not([type=hidden]),select,textarea)";
  function attach(input){
    const label=input.parentElement;
    if(input.readOnly||input.closest("#category-template-list"))return;
    const tip=tips[keyFor(input)]??({
      date:["Selecciona la fecha en el calendario. Comprueba día, mes y año.","Choose the date on the calendar. Check the day, month and year."],
      month:tips.month,
      search:tips.search,
      "select-one":["Abre la lista y elige la opción para este formulario. Verifica tu selección antes de continuar.","Open the list and select the option for this form. Check your selection before continuing."],
      checkbox:["Marca para incluir esta opción. Déjala sin marcar si no corresponde.","Check to include this option. Leave unchecked if it does not apply."],
    })[input.type];
    if(!Array.isArray(tip)||label.querySelector(".field-hint"))return;
    const link=document.createElement("a");
    link.className="field-hint";link.href="#field-explanation";link.setAttribute("role","button");
    link.setAttribute("aria-haspopup","dialog");
    link.setAttribute("aria-label",locale()==="es"?"Ayuda del campo":"Field help");
    link.onkeydown=e=>{if(e.key===" "){e.preventDefault();link.click();}};
    link.onclick=e=>{
      e.preventDefault();e.stopPropagation();
      const es=locale()==="es";
      title.textContent=label.querySelector(":scope > span")?.textContent||label.firstChild?.nodeValue?.trim()|| (es?"Ayuda del campo":"Field help");
      copy.textContent=tips[keyFor(input)]?.[es?0:1]??tip[es?0:1];
      close.textContent=es?"Entendido":"Got it";
      modal.showModal();
    };
    label.classList.add("field-help-label");label.append(link);
  }
  function scan(node){
    if(node.nodeType!==1||node.matches("option,.field-hint"))return;
    if(node.matches(select))attach(node);
    node.querySelectorAll(select).forEach(attach);
  }
  scan(document.body);
  new MutationObserver(changes=>{
    for(const change of changes)for(const node of change.addedNodes)scan(node);
  }).observe(document.querySelector("main"),{childList:true,subtree:true});
  document.getElementById("locale").addEventListener("change",()=>{
    modal.close();
    for(const a of document.querySelectorAll(".field-hint"))a.setAttribute("aria-label",locale()==="es"?"Ayuda del campo":"Field help");
  });
}
