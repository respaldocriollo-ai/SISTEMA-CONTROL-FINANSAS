// Only static instructions reach the dialog. Do not copy field values or private account names.
const tips={
 localKind:["Elige Ingreso para cobros, Egreso para pagos o Sin cobro para una atención gratuita del proyecto. Para códigos de atención ya pagada usa la aplicación en línea.","Choose Income for receipts, Expense for payments or No charge for a free project visit. Redeem prepaid codes online."],
 localReason:["Selecciona el motivo de la atención gratuita. Si ya se cobró con un código RP-, úsalo al volver la conexión.","Choose why the visit was free. For prepaid RP- codes, redeem once online."],
 servicePrice:["Costo de una unidad para calcular honorarios. Por ejemplo, 4 unidades compradas en 50 cuestan 12,50 cada una. Si cambia el precio, actualízalo antes del siguiente uso. Se conserva cada consumo anterior.","Unit cost for fees. Four units for 50 cost 12.50 each. Update before the next use. Earlier uses keep their cost."],
 supplySearch:["Busca un modelo habilitado en el proyecto para la fecha de atención. Elige el código exacto. Sin red, verás la copia de este equipo. Si falta, consulta al titular.","Search by model or code enabled for the visit date. Offline, you see this device’s copy. Ask a manager about missing models."],
 supplyQty:["Un dispositivo es 1. Admite hasta tres decimales según la unidad. Con internet se descuenta al guardar. Sin red queda pendiente hasta sincronizar. La caja no cambia.","One device is 1. Up to three decimal places. Stock decreases on save, or at sync when offline. Cash is unaffected."],
 applyMaterial:["Marcado descuenta este costo antes del porcentaje. Para excluirlo, desmarca y explica el motivo. El uso físico no cambia.","Checked costs reduce the base before commission. Uncheck and explain exclusions. Physical use stays recorded."],
 sharedLabel:["Describe un gasto operativo del período, por ejemplo gel. No repitas una compra o un material ya descontado en otra línea.","Describe a shared cost such as gel. Do not repeat an already deducted item."],
 sharedAmount:["Anota el costo total una sola vez. Se reparte por el saldo de cada atención seleccionada después de los costos individuales. No genera salida de dinero.","Enter the full amount once. It is allocated by each selected service’s base after individual costs. No cash leaves the drawer."],
 notebookDate:["Día efectivo del movimiento en el proyecto. Cambia la fecha para revisar jornadas anteriores.","Project transaction date. Change it to review earlier days."],
 notebookAccount:["Filtra los registros por profesional o cuenta general. La gaveta compartida mantiene una sola apertura y un solo cierre.","Filter by professional or general account. The shared drawer has one opening and one close."],
 notebookKind:["Los totales corresponden a los registros visibles con estos filtros. Un pago mixto cuenta una sola atención.","Totals follow the filters. Split payments count as one visit."],
 notebookSearch:["Busca en las notas, rubros, cajas, importes y métodos cargados. Si hay resultados parciales, carga más al final. Borra la búsqueda para ver todo.","Search loaded notes, categories, accounts, amounts and methods. Load more if results are partial. Clear search to see all."],
 deductionLabel:["Describe el material, insumo o envío descontado. Puede salir en el comprobante. Evita datos privados.","Describe the deduction. It may appear on the statement. Avoid private data."],
 deductionAmount:["Se resta antes de calcular la comisión. No genera otro egreso ni descuenta existencias.","Deducted before applying the rate. No new expense or stock change."],
 feeSource:["Elige un gasto de este proyecto en las fechas consultadas. Ajusta la parte que corresponde a esta atención.","Pick an expense in this project and period. Enter the portion for this service."],
 feeSelect:["Solo se cierran las atenciones seleccionadas. Las demás siguen pendientes.","Only selected services close. Others remain open."],
 feeRate:["Usa el porcentaje acordado. Explica el motivo si lo cambias para esta atención.","Use the agreed percentage. Explain any change for this service."],
 feeReason:["Detalla el servicio y los ajustes sin nombres de pacientes. El desglose se comparte en PDF y Excel.","Describe services and adjustments without patient names. Details are shared in PDF and Excel."],
 feeMemo:["Indica la referencia de pago y, si registras tarde, explica el retraso. El egreso aparece en el diario.","Enter the payout reference and explain late entries. The expense appears in the journal."],
 feePayment:["Pago cubre deuda aprobada. Anticipo conserva el excedente. Vincular reconoce un gasto ya registrado.","Payment covers approved amounts. Advance carries surplus forward. Link uses an existing expense."],
 feeExisting:["Verifica fecha, importe y referencia del egreso en el rubro reservado y la misma caja. No se vuelve a pagar.","Verify date, amount and expense reference in the reserved category for this account. No new payment."],
 visitResolution:["Descartar mantiene el ingreso y no cuenta una atención. Devolver registra una salida completa. Solo para titulares y administradores familiares.","Dismissal retains income without recording a visit. Refund records a full outflow. Family owners and managers only."],
 visitProof:["Anota el número del recibo de devolución o la referencia del ajuste del facturador si se emitió factura. Omite datos personales.","Enter the refund receipt number or the billing adjustment reference for an invoice. Omit personal data."],
 visitRefundDay:["Usa el día en que realmente entregaste el dinero. Puede ser posterior al cobro. No se permiten días ya cerrados ni fechas futuras.","Use the actual refund date, even if later than the payment. Closed and future days are not allowed."],
 visitConfirmed:["Comprueba el importe, la fecha y el motivo. La aplicación solo registra la operación. No genera pagos ni cambios fiscales.","Verify amount, date and reason. This only records the operation. It does not make payments or fiscal changes."],
 visitCloseReason:["Explica por qué se descarta o devuelve el pago. Para una devolución tardía explica también la demora.","Explain why the code is being dismissed or refunded. For a late entry, explain the delay too."],
 visitSearch:["Abre los pendientes de todas tus cajas. Busca con parte de la anotación o del código. Deja en blanco para ver todos.","Search pending visits across your accounts by part of a label or code. Leave blank for all."],
 visitLabel:["Se guarda junto al código. Usa el número de turno o una referencia interna que puedas cotejar con tu agenda. Será visible para quienes tengan acceso a esta caja y rubro.","Saved with the code. Use a booking reference you can check in your calendar. People assigned this account and category can see it."],
 visitTask:["Elige Revisar cobros para corregir un pago de hoy o ver su historial. Para una atención reprogramada elige Usar una atención ya pagada.","Review today's charges or their history. For a rescheduled appointment choose Use a prepaid visit."],
 serviceCode:["Escribe el código RP- completo de la misma caja. Sirve para una sola atención del mismo rubro. No escribas nombres ni cédulas.","Enter the complete RP- code from this account. It covers one visit of the same type. Omit names and IDs."],
 visitInvoice:["Verifica la factura también en el sistema externo. Si existe, selecciona Sí. La aplicación no anula facturas ni devuelve dinero por ti.","Check your external billing system too. Select Yes for an issued invoice. The app does not cancel invoices or transfer money."],
 visitOperation:["Cambiar método conserva el importe. Anular registra una devolución total ya realizada. Reprogramar conserva el pago para otra fecha.","Changing method retains the total. Cancel records a completed full refund. Reschedule keeps the payment for later."],
 visitMethod:["Elige cómo quedó pagada la atención. Verifica que se acreditó la transferencia antes de devolver el efectivo.","Select the final payment method. Verify that the transfer cleared before returning cash."],
 visitSecond:["Solo si pagó con dos métodos. Elige uno distinto al primero.","Only for split payments. Choose a different method."],
 visitPart:["Indica solo el segundo importe. El resto se asigna al primer método.","Enter only the second amount. The rest goes to the first method."],
 visitScheduled:["Es una fecha de referencia. Coordina la cita en tu agenda. Si falta definirla, déjala vacía. El código seguirá vigente.","Reference date only. Arrange the appointment separately. Leave blank if unknown. The code will remain valid."],
 visitExplanation:["Explica qué ocurrió y qué se hizo con el dinero. Usa una referencia interna y evita datos clínicos.","Explain what happened and where the money went. Use an internal reference and avoid clinical data."],
 drawerOpening:["Escribe el total de billetes y monedas al empezar. Si quedaron 25 y te entregaron 50 antes de abrir, cuenta todo y escribe 75. El cierre anterior solo sirve para comparar.","Enter all notes and coins at opening. If 25 remained and you received 50 before opening, count everything and enter 75. The last close is for comparison only."],
 drawerPlan:["Decide qué pasa con el efectivo después de contarlo. Dejar todo conserva el total. Entregar todo deja cero. Para dividirlo elige Dejar un fondo.","Choose what happens after counting cash. Leave all keeps the count. Hand over all leaves zero. To split it choose Leave a float."],
 drawerReserve:["Escribe solo lo que debe quedar para abrir, por ejemplo 40 de 325. Se calculan 285 para entregar. Evita repetir esa entrega como retiro.","Enter only what stays for opening, e.g. 40 out of 325. The handover is 285. Do not record another withdrawal."],
 drawerDecision:["Confirma solo lo que verificaste. Para un cierre con otro reparto indica el fondo real. Si no recibiste el dinero, registra el desacuerdo. El original se conserva.","Confirm only what you verified. For another closing split enter the actual float. If cash was not received, report a dispute. The original is kept."],
 drawerActual:["Al cierre escribe cuánto quedó en el cajón. En una entrega parcial durante el turno, escribe cuánto recibiste. Revisa el cálculo antes de guardar.","For a close enter what stayed in the drawer. For a partial shift handover enter what you received. Check the calculation before saving."],
 drawerReviewNote:["Explica cualquier desacuerdo o diferencia. La persona con acceso a la recepción podrá leer la nota. Evita datos privados de clientes.","Explain any dispute or difference. Staff with drawer access can read the note. Avoid private customer data."],
 drawerReason:["Elige qué cambió desde el cierre. Si desconoces la causa, indica sobrante o faltante. Otro motivo requiere una explicación. Esto no crea una venta ni un gasto.","Choose what changed since closing. If unknown, select surplus or shortage. Other requires an explanation. This does not create income or an expense."],
 drawerDate:["Día en que se manejó el efectivo. Abre primero el día pendiente más antiguo. Para consultar un cierre, elige su fecha.","Day the cash was handled. Start with the oldest outstanding day. Select a past date to review its receipt."],
 drawerGeneral:["Cuenta de dinero dedicada a gastos compartidos, por ejemplo Recepción general. Evita elegir un profesional o un banco.","Dedicated money account for shared expenses. Avoid choosing an individual professional or a bank."],
 drawerAccount:["Marca esta caja solo si sus cobros en efectivo van al mismo cajón. No marques cuentas bancarias.","Select only if cash from this account goes into the same drawer. Exclude bank accounts."],
 drawerAction:["Recibir fondo añade suelto. Entregar dinero descuenta lo retirado. Recibir turno verifica el conteo sin sumarlo otra vez. Cerrar caja guarda el corte definitivo.","Receive float adds change. Hand over cash deducts a withdrawal. Take over shift checks cash without adding it again. Close drawer saves a final receipt."],
 drawerCount:["Al abrir, recibir turno o cerrar, escribe el total de billetes y monedas. Para entregas y fondos escribe solo lo que salió o entró. Sin tarjetas ni transferencias.","For counts use all notes and coins. For handovers or extra float enter only the amount moved. Exclude cards and transfers."],
 drawerNote:["Si hay diferencia o retraso, explica qué ocurrió. Para un retiro indica quién recibe. No incluyas nombres de pacientes ni datos clínicos.","Explain discrepancies or delays. For withdrawals identify the recipient. Omit patient names and medical details."],
 deskScope:["El filtro solo cambia la lista visible. Para asignar otra caja, márcala, revisa todas las opciones marcadas y guarda los cambios.","Filtering only changes the visible list. Check the new account, review all selections and save changes."],
 visitCash:["Elige la caja de quien prestó el servicio. Para devolver un saldo usa la caja que emitió el vale.","Choose the professional’s account. Refund credit from the account that issued the ticket."],
 visitCategory:["Elige qué servicio se prestó, como Consulta o Procedimiento. Indica por separado por qué no se cobró.","Choose the service, such as a consultation or procedure. Explain separately why no money was collected."],
 findTicket:["Copia la referencia del vale que te muestran. Deja en blanco para consultar los saldos pendientes de esta caja.","Copy the ticket reference. Leave blank to list pending credits for this account."],
 supplierLink:["Busca el nombre asignado en el hogar u otro proyecto. Al vincularlo compartes la ficha, pero cada espacio conserva sus propias existencias.","Search for a name in this household or another project. Linking shares the profile. Stock stays separate."],
 supplierTaxId:["Identificación fiscal que aparece en la factura del proveedor. Déjala en blanco si no la tienes.","Optional supplier tax identifier from an invoice."],
 supplierContact:["Persona o área a la que puedes pedir una cotización. El contacto es opcional.","Optional person or department for quotes."],
 supplierPhone:["Teléfono del proveedor con prefijo internacional. Después de guardar podrás llamar desde la ficha.","Supplier phone with country code. After saving, use the profile to call."],
 supplierEmail:["Correo de contacto para pedidos o consultas. Esta ficha no envía mensajes.","Contact email for orders or inquiries. This profile does not send messages."],
 supplierCity:["Ciudad donde se retira el pedido o desde la que se envía. Útil para comparar entregas.","City for pickup or dispatch. Use it to compare delivery options."],
 supplierAddress:["Incluye las calles o una referencia para ubicar el local del proveedor.","Enter streets or a landmark to find the supplier."],
 supplierTerms:["Anota el plazo de pago, pedido mínimo o descuentos. No se crean vencimientos automáticamente.","Enter payment terms, minimum order or discounts. This does not schedule payments."],
 supplierNotes:["Indicaciones útiles, como horario de entrega. La ficha es compartida. Evita claves y datos personales.","Shared notes, such as delivery hours. Avoid passwords and private personal data."],
 quoteShipping:["Costo por todo el pedido. Se suma una sola vez, aunque compares varias unidades.","Delivery for the entire order. Added once, regardless of quantity."],
 quoteQuantity:["Número entero de unidades que planeas comprar. Sirve para comparar el precio con envío. Todavía no afecta al inventario.","Whole units you plan to buy. Used for price comparison with shipping. No stock is received yet."],
 quoteStock:["Vincula la oferta al producto de este proyecto. Confirma que coincidan la presentación y la unidad. Guardar un precio no aumenta existencias.","Match the offer to a local item of the same pack size and unit. Saving prices does not add stock."],
 supplierProfile:["Basta el nombre. Los titulares pueden completar los demás datos después. Evita información de pacientes.","Only a name is required. Managers can complete the rest later. Omit patient information."],
 supplierBank:["Verifica banco, beneficiario y cuenta directamente con el proveedor. Nunca guardes claves, PIN o códigos.","Confirm bank, beneficiary and account with the supplier. Never enter passwords, PINs or codes."],
 quoteProduct:["Para comparar, usa el mismo producto, presentación y unidad. Una caja de 100 no equivale a una de 50.","Compare the same product, pack size and unit. A pack of 100 differs from a pack of 50."],
 quotePrice:["Precio de una unidad de esa presentación. Suma el envío una vez por pedido y comprueba la vigencia.","Price per unit of this pack size. Add delivery once per order and check the date."],
 purchaseItemId:["Elige el artículo recibido para aumentar existencias en este espacio. Déjalo vacío si no gestionas inventario.","Select the received item to add stock here. Leave empty if you do not track inventory."],
 purchaseQuantity:["Cantidad recibida en la unidad del inventario. Admite tres decimales. El importe del egreso es el total pagado.","Received inventory units, up to three decimal places. The expense amount is the full price paid."],
 visitReason:["Elige Familiar o Personal para una cortesía de ese tipo. Si el pago ya se registró, elige Pagada anteriormente para evitar duplicarlo.","Choose family or staff for that waiver. Choose Already paid when the payment has already been recorded."],
 visitRef:["Código del comprobante o autorización. Puedes dejarlo vacío. Evita nombres de pacientes, cédulas y datos clínicos.","Optional voucher or authorization code. Omit patient names, IDs and clinical data."],
 authorizedBy:["Profesional o responsable que autorizó la excepción. Es opcional y no valida una firma.","Professional or manager who approved the exception. Optional, does not verify a signature."],
 visitNote:["Explica la excepción en palabras breves. Por ejemplo, control incluido. No añadas información clínica.","Briefly describe the exception, for example included follow-up. Omit clinical information."],
 lateReason:["Si la fecha es anterior, explica por qué lo registras hoy. Por ejemplo, corte de luz.","For an earlier date explain the delay, such as a power outage."],
 changeMode:["Si cobras 30 y recibes 40, elige Dejar a favor para guardar 10. En otra visita elige Usar saldo anterior para descontarlo.","If the price is 30 and you receive 40, hold 10 as credit. Apply prior credit on a later visit."],
 tender:["Al dejar cambio, escribe todo el efectivo recibido. Al usar un vale, escribe solo el saldo que vas a descontar.","When holding change enter all cash received. When redeeming a ticket enter only the credit being used."],
 changeRef:["Crea un código único por caja, por ejemplo VALE-042. Entrégalo al cliente y compruébalo antes de entregar o descontar saldo. Evita datos personales.","Create a unique code per account, such as TKT-042. Give it to the customer and verify it before refunding or applying credit. Omit personal information."],
 refundChange:["Registra únicamente el efectivo que ya entregaste. Puedes devolver una parte. El resto seguirá pendiente.","Only record cash you handed back. You can refund part and keep the rest outstanding."],
 scheduleLoan:["Si acabas de recibir todo el capital, activa esta opción para generar las fechas con el desembolso. Si ya pagaste cuotas, usa Registrar préstamo en curso.","For a new full loan, schedule dates with the disbursement. If you have already paid installments use Add existing loan balance."],
 loanDate:["Fecha en que recibiste el crédito. Puede ser anterior al alta en Finansas. No vuelve a registrar el desembolso.","When you first received the loan. It may predate setup and does not repeat the disbursement."],
 loanDueDay:["Día del mes que figura en el contrato. Si el banco cobra el 31, escribe 31 aunque la primera cuota venza el 28 de febrero.","Contractual day of month. Enter 31 for a payment normally due on the 31st even if the first one falls on February 28."],
 loanRate:["Tasa nominal anual, no mensual. Para 12 % escribe 12. Si la desconoces deja vacío. Con una tasa se estima el interés mensual sobre el saldo.","Nominal annual rate. Enter 12 for 12%. Leave blank if unknown. Monthly interest is estimated on the remaining balance."],
 monthlyInsurance:["Seguro fijo incluido en la cuota, por ejemplo desgravamen. No lo sumes de nuevo al valor mensual.","Fixed insurance included in the installment. Do not add it on top of the monthly amount."],
 monthlyAdmin:["Gastos fijos mensuales incluidos en la cuota, sin contar el seguro ni los intereses.","Monthly costs included in the payment, excluding insurance and interest."],
 loanAction:["Cuota es el pago habitual. Un abono a capital reduce el plazo o la cuota según el banco. Liquidación cancela todo el capital pendiente.","Choose installment for a regular payment, extra principal to shorten the term or reduce payments, or payoff for the entire principal."],
 revisedMinor:["Después de un abono a capital, copia el nuevo valor mensual confirmado por tu banco. No es el importe del abono.","Enter the new monthly payment confirmed by the bank after your extra principal payment."],
 insuranceMinor:["Parte del recibo que corresponde al seguro. Se suma una sola vez a comisiones y se contabiliza en el mismo rubro de gastos.","Insurance on this receipt. Included once with fees in the same expense category."],
 loanMethod:["Cómo entregaste el dinero al banco. Confirma solo después de pagar. Si aún debes las cuotas, usa Registrar préstamo en curso.","How you paid the lender. Confirm only after payment. For outstanding debt use Add existing loan balance."],
 purchaseDate:["El día en que hiciste la compra, por ejemplo el 20 de diciembre. Puede ser anterior al alta de la tarjeta. Si no lo conoces, deja este campo vacío y selecciona el vencimiento del extracto.","When you made the purchase, even before adding this card. If unknown, leave blank and choose the due date from your statement."],
 cardFirstDue:["Fecha límite de la primera cuota que aún debes. Puede estar vencida. Corrige la sugerencia según tu extracto. Los meses siguientes usan el día límite de la tarjeta.","First unpaid installment deadline. It can be overdue. Adjust the suggestion to match your statement. Later months use the card due day."],
 cardMethod:["Elige cómo pagaste al banco. Revisar no descuenta dinero. Confirmar registra la salida de dinero de la cuenta seleccionada. Para una cuota pendiente vuelve a Añadir diferido anterior.","How you paid the bank. Reviewing does not debit the account. Confirming records the cash outflow. Use Add existing card plan for unpaid installments."],
 statementMinor:["Total pendiente al cierre del extracto de la tarjeta. El pago que programas no puede superar este saldo.","Total outstanding on the card statement. The planned payment cannot exceed this balance."],
 minimumMinor:["Pago mínimo que exige el banco en el extracto. Pagar menos del total puede generar intereses.","Minimum payment on the bank statement. Paying less than the full balance can incur interest."],
 planned:["Dinero que tienes previsto pagar o cobrar en este vencimiento. Para una tarjeta, entre el mínimo y el saldo al corte.","Amount you plan to pay or collect on this date. For a card, between the minimum and the statement balance."],
 reserve:["Importe que deseas conservar después de pagar tus obligaciones. Es una simulación.","Amount you want left after paying your bills. This is a simulation."],
 collection:["Porcentaje de cobros pendientes que esperas recibir. La simulación no los registra como ingresos.","Share of receivables you expect to collect. The simulation does not record income."],
 horizon:["Elige cuántos días hacia adelante incluir al calcular los pagos previstos.","Choose how many days ahead to include in projected payments."],
 small:["Tope por compra para detectar gastos pequeños frecuentes. Prueba con 5 para incluir gastos de hasta 5.","Per-purchase limit for spotting frequent small expenses. Try 5 to include expenses of up to 5."],
 reduction:["Prueba qué porcentaje podrías recortar del rubro para estimar tu ahorro. No cambia los gastos registrados.","Try a percentage cut in this category to estimate savings. Recorded expenses remain unchanged."],
 cashPick:["Elige la caja donde se cobran las actividades del profesional cuyo acuerdo quieres consultar.","Choose the account used to collect this professional's fees."],
 costCategory:["Elige el rubro que representa el ingreso al que se aplica el porcentaje.","Choose the income category this percentage applies to."],
 payout:["Reserva un rubro de egreso exclusivo para pagar honorarios. Así se puede distinguir lo pagado de lo pendiente.","Use a dedicated expense category for professional payouts to track paid and outstanding fees."],
 appearance:["Cambia los colores de la pantalla sin cambiar tus registros.","Change screen colors without changing your entries."],
 locale:["Elige el idioma de los menús y de la ayuda. La moneda se mantiene.","Choose the language of menus and help. Your currency stays the same."],
 textSize:["Amplía las letras si te cuesta leer el texto en este dispositivo.","Enlarge the text if it is hard to read on this device."],
 importFile:["Selecciona el archivo CSV con el historial de movimientos de esta cuenta. Revisa las filas antes de confirmar.","Choose the CSV transaction history for this account. Review rows before confirming."],
 file:["Selecciona un archivo de facturación JSON o CSV. Revisa el titular, período y totales antes de importar.","Select a JSON or CSV billing file. Check the entity, period and totals before importing."],
 reviewed:["Marca solo después de comprobar que los datos del archivo corresponden al espacio y titular elegidos.","Check only after verifying the file belongs to the selected workspace and entity."],
 filterCut:["Filtra las jornadas con diferencias entre el efectivo esperado y el contado para revisarlas.","Filter days with differences between expected and counted cash for review."],
 scopeCut:["Elige qué jornadas incluir en el informe. Si eliges días marcados, selecciona cada fecha antes de descargar.","Choose the days to include. For selected days, mark dates before downloading."],
 recoverUser:["Escribe el usuario de la persona que necesita recuperar el acceso. Verifica su identidad antes de compartir el enlace.","Enter the username of the person who needs access restored. Verify their identity before sharing the link."],
 selectUser:["Selecciona la persona autorizada para esta operación. Comprueba su usuario antes de confirmar.","Choose the person authorized for this action. Verify the username before confirming."],
 newUser:["Elige el identificador con el que vas a iniciar sesión. Anótalo junto con tus datos de acceso.","Choose your sign-in username. Keep it with your login details."],
 localKey:["Clave para abrir la caja en este dispositivo. Usa al menos 10 caracteres. Guárdala para acceder sin internet.","Key for the local register on this device. Use at least 10 characters and keep it for offline access."],
 repeatKey:["Vuelve a escribir la misma clave local para comprobar que coinciden.","Repeat the same local key to make sure they match."],
 duration:["Tiempo permitido sin conexión después de verificar tu acceso en línea. Elige el plazo más corto que necesites.","Allowed offline time after online verification. Choose the shortest period you need."],
 localDate:["Día real del cobro o gasto. Revisa la fecha antes de guardar para sincronizar con el día correcto.","Actual day of the receipt or expense. Check it before saving to sync to the right day."],
 localSplit:["Para un pago en dos partes, elige el segundo método e indica solo su parte. Si pagaste de una sola forma deja Sin segundo pago.","For split payments select the second method and enter only its share. Otherwise leave Single payment selected."],
 rate:["Porcentaje acordado sobre la base después de costos. Para 40 % escribe 40.","Agreed percentage on the amount after costs. Enter 40 for 40%."],
 gross:["Total cobrado antes de descontar costos.","Total collected before deducting costs."],
 cost:["Gastos que se descuentan antes de aplicar el porcentaje, por ejemplo materiales.","Costs deducted before applying the percentage, such as supplies."],
 feeCost:["Marca los gastos que reducen la base de este ingreso antes de calcular honorarios. Evita repetirlos en otro rubro.","Select costs to deduct from this income before calculating fees. Avoid counting them in another category."],
 tgPermission:["Activa esta función solo si quieres usarla en tu chat privado de Telegram. Se mantienen los permisos del espacio.","Enable this action if you want it in your private Telegram chat. Workspace permissions still apply."],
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
 minimum:["En proyectos, Inicio avisa al titular cuando queden estas unidades o menos. Por ejemplo, 3 cajas de guantes. Con 0 se avisa solo al agotarse.","Home alerts project managers at or below this level, e.g. 3 boxes. Use 0 for empty stock only."],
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
 note:["Detalle para reconocer la operación. Usa una referencia como Turno A-042. Evita nombres, datos médicos y claves.","Add a reminder such as Weekly groceries. Omit medical details and passwords."],
 mixed:["Activa si una sola operación se pagó de dos formas. Para 35 en total y 20 por transferencia quedan 15 en el primer método.","Use for two methods in one transaction. For 35 total and a transfer of 20, the first method covers 15."],
 secondAmount:["Solo la parte del segundo método. Debe ser menor que el total. La diferencia se asigna al primero.","Only the second share, less than the total. The difference goes to the first method."],
 supplier:["Selecciona a quién pagaste si quieres agrupar los gastos por proveedor.","Choose whom you paid to group expenses by supplier."],
 attendanceRecord:["Marca si este ingreso representa una atención individual. Un pago dividido cuenta una sola vez.","Select for a single visit. A split payment counts only once."],
 contract:["Préstamo recibido si debes al banco, otorgado si te deben, tarjeta propia para tu tarjeta de crédito.","Borrowed if you owe the bank, lent if someone owes you, own card for your credit card."],
 contractName:["Usa un alias para distinguirlo. Ejemplo «Crédito auto». Omite números de tarjeta.","Give it a nickname such as Car loan. Omit card numbers."],
 counterparty:["Entidad o persona con quien tienes el acuerdo, por ejemplo el banco que te prestó.","Institution or person you have the agreement with, for example the lender."],
 principal:["En tarjetas escribe el cupo autorizado. En préstamos, el capital original. La deuda anterior se carga después en Movimientos.","For a card enter its credit limit. For a loan enter the original principal. Add previous debt later in Transactions."],
 startDate:["Fecha en que comenzó el contrato, aunque fuera antes de usar la aplicación.","Date the agreement started, even if before using the app."],
 cutDay:["Día en que cierra el estado de cuenta. Una compra posterior pasa al corte del mes siguiente.","The statement closes on this day. Later purchases go on next month’s statement."],
 dueDay:["Día límite mensual para pagar según tu estado de cuenta.","Monthly payment deadline shown on the statement."],
 last4:["Solo los cuatro últimos dígitos si necesitas distinguir tarjetas. Nunca introduzcas PIN ni código de seguridad.","Only the last four digits to distinguish cards. Never enter a PIN or security code."],
 planName:["Identifica este diferido o préstamo, por ejemplo Refrigeradora. Crea un plan separado para cada compra diferida.","Name this installment plan or loan. Use a separate plan for each financed purchase."],
 openingDate:["Desde qué día llevarás el saldo pendiente en Finansas. Si empiezas hoy, deja hoy. Anota la compra anterior en su propio campo.","Date of the opening balance. Do not repeat payments already reflected in it."],
 debt:["Usa el saldo pendiente del diferido o el capital pendiente del préstamo según la entidad. Evita sumar intereses futuros o restar todas las cuotas al capital original.","Use the remaining plan balance or outstanding loan principal from the lender. Exclude future interest. Do not subtract all past payments from principal."],
 principalMinor:["Parte que reduce el capital del préstamo. Para un pago de tarjeta, indica el monto que abonas. Consulta el desglose del banco.","The share repaying loan principal. For a card payment enter the amount being paid. Check the bank breakdown."],
 remaining:["Cuántas letras quedan, incluida la siguiente. De 48 cuotas con 25 pagadas quedan 23.","Installments left, including the next one. With 25 of 48 paid, enter 23."],
 paid:["Letras completas ya pagadas antes de empezar. Con 25 pagadas, la siguiente es la 26.","Full installments already paid before starting. After 25, the next is 26."],
 total:["Número de letras del acuerdo original. Debe coincidir con las pagadas más las pendientes.","Original installment count. It must equal paid plus remaining."],
 paidMinor:["Suma histórica pagada según el extracto, incluidos los costos pagados. Es un dato de referencia.","Total previously paid per your statement, including costs paid. For reference."],
 originalMinor:["Precio original de esta compra, aunque ya hayas abonado algunas cuotas.","Original amount of this purchase, even if installments have already been paid."],
 firstDue:["Fecha de la primera letra aún sin pagar según tu banco. Puede estar vencida.","First unpaid installment date from your bank, including overdue dates."],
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
  if(input.dataset.helpKey)return input.dataset.helpKey;
  const idKey=({"small-limit":"small","expense-reduction":"reduction","expense-category":"category",books:"books",locale:"locale",appearance:"appearance","text-size":"textSize","import-file":"importFile",
    "cash-cut-day-filter":"filterCut","cash-cut-export-scope":"scopeCut"})[input.id];
  if(idKey)return idKey;
  if(name==="username"){
    if(input.closest("#activation-start"))return "newUser";
    if(input.closest("#device-recovery-form"))return "recoverUser";
    if(input.tagName==="SELECT")return "selectUser";
  }
  if(input.closest("#obligations")&&name==="amount")return "planned";
  if(input.closest("#outlook"))return input.tagName==="SELECT"?"horizon":input.type==="range"?"collection":"reserve";
  if(input.closest("#fees")){
    if(input.tagName==="SELECT")return !input.closest("details details")?"cashPick":input.closest("fieldset")?"costCategory":"payout";
    if(input.type==="number")return "rate";
    if(input.type==="checkbox")return "feeCost";
  }
  if(input.closest("#telegram-profile")&&input.type==="checkbox")return "tgPermission";
  if(input.closest("#account-create"))return name==="kind"?"accountKind":"accountName";
  if(input.closest("#project-create")&&name==="name")return "project";
  if(input.closest("#project-rename")&&name==="name")return "homeName";
  if(input.closest(".contract-create"))return ({kind:"contract",name:"contractName"})[name]||name;
  if(input.form?.elements.namedItem("planName")){
    if(name==="firstDue"&&input.form.elements.namedItem("purchaseDate"))return "cardFirstDue";
    if(name==="principalMinor")return "debt";
    if(name==="effectiveDate")return "openingDate";
  }
  if(name==="method"&&input.closest("#finance-events"))return input.dataset.helpKey||"method";
  if(input.autocomplete==="new-password")return "newPassword";
  if(input.closest("#legal-entity-create")&&name==="name")return "legalName";
  if(input.closest("#budgets")&&input.inputMode==="decimal")return "budgetLimit";
  if(input.closest("#reconciliation-form")&&name==="opening")return "openingBank";
  if(input.closest("#loan-schedule"))return ({principal:"simulation",method:"amortization",fee:"monthlyFee",firstDueDate:"firstDue"})[name]||name;
  if(input.closest("#finance-preview"))return ({opening:"previewBalance",principal:"money",fee:"feeMinor",interest:"interestMinor",limit:"principal"})[name];
  if(name==="reason"&&!input.closest("#entry,#finance-events,#transfer-form,#closure-form"))return "changeReason";
  if(name==="kind"&&!input.closest("#entry"))return;
  if(name==="method"&&!input.closest("#entry,#finance-events,#transfer-form,#closure-form"))return;
  if(name==="principal"||(name==="opening"&&!input.closest("#closure-form")))return;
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
  function heading(label){
    return label.querySelector(":scope > span")?.textContent||Array.from(label.childNodes)
      .find(node=>node.nodeType===3&&node.textContent.trim())?.textContent.trim()||"";
  }
  function describe(link){
    const title=heading(link.parentElement);
    link.setAttribute("aria-label",(locale()==="es"?"Ayuda del campo":"Field help")+(title?" · "+title:""));
  }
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
    link.onfocus=()=>describe(link);
    link.onkeydown=e=>{if(e.key===" "){e.preventDefault();link.click();}};
    link.onclick=e=>{
      e.preventDefault();e.stopPropagation();
      const es=locale()==="es";
      title.textContent=heading(label)|| (es?"Ayuda del campo":"Field help");
      copy.textContent=tips[keyFor(input)]?.[es?0:1]??tip[es?0:1];
      close.textContent=es?"Entendido":"Got it";
      modal.showModal();
    };
    label.classList.add("field-help-label");label.append(link);describe(link);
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
  document.getElementById("locale")?.addEventListener("change",()=>{
    modal.close();
    queueMicrotask(()=>document.querySelectorAll(".field-hint").forEach(describe));
  });
}
