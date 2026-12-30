import {createGuideCenter} from "./help-center.js";
import {createTour,openSection} from "./help-tour.js";
import {extendAccess} from "./help-access.js";
import {extendFees} from "./help-fees.js";
import {extendCash} from "./help-cash.js";
import {companion} from "./companion.js";
const topics = {
  es: {
    supervision:["Supervisar una caja sin modificarla",[
      "Selecciona un proyecto asignado, una caja y la fecha local del proyecto. Pulsa Consultar corte. Si cambia tu acceso, vuelve a abrir el espacio.",
      "Distingue cobros de efectivo esperado. Por ejemplo, con 50 de apertura, 35 cobrados (15 en efectivo y 20 por transferencia) y 5 de gastos en efectivo, sin traslados, se esperan 60 en efectivo.",
      "Compara lo contado con lo esperado en el cierre. Si faltan 2, la diferencia es −2. Avisa al titular cuando falte un cierre, haya una alerta o notes una diferencia. No sumes los turnos al cierre diario.",
      "Descarga PDF o Excel para esa caja y fecha. Cada descarga comprueba de nuevo tu acceso. Este perfil no registra recepciones, no cierra cajas ni modifica movimientos.",
    ]],
    supervisors:["Asignar supervisión de cajas",[
      "Como titular, abre el proyecto y selecciona las cajas en Supervisión. Crea una invitación individual de ocho días. Compártela en privado para que la persona configure su usuario y autenticador.",
      "Para otro proyecto de la misma familia, selecciona ese proyecto y asigna el usuario de supervisión existente. No uses el perfil de administrador familiar ni de caja para este fin.",
      "Edita las cajas o retira el acceso. El nuevo permiso se comprueba al consultar, descargar o regresar. Los archivos descargados previamente permanecen en el dispositivo.",
    ]],
    shortcuts:["Personalizar los accesos rápidos",[
      "En Inicio, debajo de los totales, pulsa Personalizar. Elige hasta tres módulos distintos en el orden en que los usas. Deja en blanco los que no necesites.",
      "Pulsa Guardar. La selección se comparte en este navegador. Solo aparecen los accesos permitidos en cada espacio.",
      "Para recuperar Calendario, Cortes por caja y Presupuesto mensual, pulsa Personalizar, Usar sugeridos y Guardar.",
    ]],
    schedule:["Calcular una tabla de cuotas",[
      "Indica capital, tasa nominal anual, plazo y fecha de la primera cuota. La comisión se cobra cada mes.",
      "Compara cuota fija y capital constante. Revisa la última cuota por posibles ajustes de redondeo. Descargar el cálculo no genera pagos ni deudas.",
    ]],
    statement:["Revisar un estado de cuenta",[
      "Elige una cuenta y el mismo intervalo de tu extracto. Comprueba el saldo inicial y sigue los movimientos hasta el saldo final.",
      "Compara la diferencia con la conciliación del período. Comprueba abonos, transferencias y registros tardíos antes de corregir. Puedes guardar PDF o Excel.",
    ]],
    balance:["Comprobar el diario",[
      "Selecciona de 1 a 366 días. El saldo inicial incorpora la actividad previa. Las transferencias mueven dinero entre cuentas sin crear ingresos.",
      "Revisa debe, haber y los saldos de cierre. Si coinciden puedes descargar Excel o PDF. La igualdad no descarta gastos omitidos.",
    ]],
    deliveries:["Revisar entregas del facturador",[
      "Comprueba que el conector esté activo para este proyecto. Actualiza las entregas pendientes y compara los códigos y los importes del lote.",
      "Pulsa Revisar lote y confirma que quieres sustituir el archivo seleccionado. Comprueba la vista previa, marca la casilla de revisión y guarda en la bandeja.",
      "Vuelve a Entregas del facturador y marca el lote como importado. Todos los eventos deben coincidir. Usa Descartar solo si quieres retirarlo de pendientes.",
    ]],
    matches:["Conciliar cobros y devoluciones",[
      "Busca la fecha del cobro o de la devolución. Puede ser distinta de la fecha de emisión de la factura.",
      "Compara los métodos, importes, cuentas, rubro y nota con el asiento real. Vincula solo si coinciden y confirma. No vuelvas a registrar un ingreso ya anotado.",
      "Para corregir un vínculo, retíralo con un motivo. El saldo del diario se conserva. Descarga el Excel del día para revisar las líneas de pago y su estado.",
    ]],
    fiscalProfile:["Configurar el perfil fiscal de Ecuador",[
      "Verifica el titular y el RUC. Consulta con tu contador el régimen y las obligaciones vigentes antes de activar el perfil.",
      "Completa la fecha de vigencia, el régimen y la actividad. Marca las obligaciones revisadas y copia el enlace de www.sri.gob.ec sin parámetros.",
      "Indica el motivo, confirma la revisión y guarda. Desactivar el perfil conserva el historial y la revisión mensual.",
    ]],
    fiscalPeriod:["Comparar meses, semestres y años",[
      "Comprueba el titular. Selecciona mes, semestre o año y el mes de referencia. Marzo corresponde al primer semestre y octubre al segundo.",
      "Prepara el período y espera a que se comprueben todos los meses. Compara los proyectos dentro de cada moneda. El informe no aplica conversiones.",
      "Descarga el Excel. Revisa el diario y los documentos por separado para evitar duplicar ventas. El archivo es de uso interno.",
    ]],
    filings:["Registrar declaraciones y pagos",[
      "Consulta el año del titular. Para registrar cambios necesitas un perfil fiscal activo y la obligación seleccionada.",
      "Selecciona la obligación y el período. Comprueba el estado, la fecha y la referencia interna. Verifica los datos antes de guardar. El ATS no requiere importe.",
      "Descarga el PDF o Excel del año para revisar el último estado de cada obligación. El historial conserva las versiones anteriores.",
      "Para registrar un pago utiliza el importe declarado en USD y una referencia distinta. Consulta el historial para ver los cambios. El registro no envía declaraciones al SRI ni mueve dinero.",
    ]],
    inbox:["Revisar comprobantes",[
      "Selecciona el proyecto de su titular. Usa la plantilla CSV o un archivo JSON. Comprueba el establecimiento y punto de venta antes de importarlo.",
      "Si hay incidencias CSV, descarga el informe. La fila 1 es el encabezado. Corrige el primer error de cada fila indicada y vuelve a revisar el archivo completo. El informe omite los valores originales.",
      "Revisa documentos y duplicados. La bandeja no crea un cobro ni presenta declaraciones.",
    ]],
    telegram:["Vincular mi Telegram",[
      "Si la integración está disponible, genera el enlace desde tu perfil. Ábrelo en tu chat privado con el bot y confirma aquí el código en cinco minutos.",
      "Elige un alias para cada espacio y habilita solo las operaciones necesarias. Puedes retirar los permisos o desvincular Telegram en cualquier momento.",
      "Envía Hola en el chat privado y toca Ayuda para ver ejemplos. Nunca envíes tu contraseña, códigos de autenticación ni información clínica.",
    ]],
    fiscal:["Preparar la revisión mensual por RUC",[
      "Elige el titular de Ecuador y el mes. Comprueba el RUC de 13 dígitos antes de pulsar Preparar revisión.",
      "Revisa los proyectos del titular. Compara el diario con los documentos importados por separado. Sumar ambas cifras podría duplicar una venta.",
      "Descarga el PDF o el Excel y revisa cada moneda por separado con tu contador. Este informe interno no verifica el RUC, no calcula impuestos ni presenta declaraciones al SRI.",
    ]],
    transactions:["Revisar movimientos de financiación",[
      "Comprueba la contraparte, el saldo por cobrar o pagar y el historial. La fecha efectiva puede ser anterior a la del registro.",
      "Un desembolso cambia la caja y el capital. Los intereses y las comisiones afectan al resultado. Una compra con tarjeta se reconoce al comprar, una sola vez.",
    ]],
    contracts:["Identificar préstamos y tarjetas",[
      "Identifica cada contrato por su nombre y contraparte. Evita anotar números completos de tarjeta o códigos de seguridad.",
      "El capital o cupo pactado no es el saldo actual. Crear o archivar el contrato no mueve dinero ni registra vencimientos.",
    ]],
    trusted: ["Revisar mis dispositivos", ["Identifica cada dispositivo por su nombre. Si ya no lo controlas, retira su acceso.", "Si perdiste el autenticador, usa Recuperar acceso al ingresar con tu código de respaldo. Configura el nuevo QR y guarda los códigos nuevos. Si no tienes respaldo, un titular o un administrador autorizado puede ayudarte con un enlace que exige tu contraseña actual. Protege Telegram antes de volver a vincularlo."]],
    install: ["Instalar el acceso directo", ["Instala Finansas desde el navegador compatible o añade la página de inicio a la pantalla principal.", "Guarda el acceso estable para volver a entrar. El enlace de invitación se usa una sola vez."]],
    transfers: ["Mover dinero entre cuentas", ["Elige cuentas distintas de origen y destino dentro del mismo espacio.", "Verifica fecha e importe. Una transferencia interna no es una venta ni un gasto."]],
    reconcile: ["Conciliar con el estado de cuenta", ["Elige la cuenta e indica las fechas del estado bancario. Copia los saldos inicial y final.", "Compara la diferencia con el diario antes de registrar correcciones. Evita duplicar movimientos."]],
    csv: ["Importar movimientos", ["Descarga la plantilla. Usa hasta 100 ingresos o egresos del mismo proyecto en su moneda.", "Revisa fechas, importes y posibles duplicados en la vista previa antes de confirmar."]],
    catalog: ["Primeros pasos · Cuenta, rubros y registro", [
      "En tu hogar crea una cuenta de dinero para cada banco o billetera. Escribe Banco principal, elige Cuenta de dinero (banco o efectivo) y pulsa Crear cuenta o rubro. Sirve para pagar y cobrar.",
      "En el mismo formulario crea Internet como Rubro de egreso o Sueldo como Rubro de ingreso. También puedes marcar Sugerencias de rubros y pulsar Añadir seleccionados. No necesitas crear otro proyecto.",
      "En Registrar movimiento elige Egreso o Ingreso. Selecciona cuenta, rubro y método. Escribe el monto, revisa la fecha y pulsa Registrar. Toca ? para ver ejemplos."
    ]],
    recover: ["Ayudar a recuperar el acceso", ["Confirma la identidad de la persona y revisa los dispositivos. Bloquea el equipo perdido.", "Genera un enlace de reemplazo para su usuario y entrégalo en privado. Nunca pidas su contraseña ni sus códigos."]],
    guide:"Iniciar recorrido", next:"Siguiente", back:"Anterior", finish:"Finalizar", exit:"Salir de la guía",
    family:["Abrir otra familia",[
      "Crea otra familia para un hogar independiente. Para otro negocio de la misma familia usa Crear proyecto.",
      "Elige el nombre, la moneda fija y la zona horaria. Confirma los tres datos y crea cuentas y rubros en el nuevo hogar.",
    ]],
    team:["Cambiar o retirar un acceso de caja",[
      "Comprueba el proyecto y las cajas y rubros del usuario. Retirar acceso pide confirmación y conserva el historial.",
      "Para volver a autorizarlo, indica su usuario y elige una caja y un rubro como mínimo. El acceso solo vale en este proyecto.",
    ]],
    finance:["Simular una cuota o compra con tarjeta",[
      "Elige un préstamo recibido, uno otorgado o una tarjeta propia. Los datos solo sirven para esta simulación.",
      "Distingue capital, interés y comisión. Revisa el saldo actual y el proyectado. Cambiar de espacio borra el escenario.",
    ]],
    project:["Crear un proyecto",[
      "En la familia activa escribe el nombre que prefieras para tu proyecto.",
      "Revisa la moneda antes de crear el proyecto. Será la misma para todos los usuarios y quedará fija.",
      "Si corresponde, elige el titular jurídico. Pulsa Crear proyecto cuando estés listo.",
    ]],
    inventory:["Llevar las existencias",[
      "Busca por código o nombre y revisa los artículos en el mínimo o por debajo. El CSV incluye también los que están fuera del filtro.",
      "Para administrar un producto define su unidad y mínimo. La unidad queda fija al registrar el primer movimiento.",
      "Registra entradas, salidas o la diferencia del ajuste con fecha y motivo. Las cantidades admiten tres decimales. Los movimientos manuales no registran dinero. Si ya recibiste los productos al guardar el egreso, no repitas la entrada.",
    ]],
    outlook:["Calcular si alcanza para pagar",[
      "Elige un horizonte. Se incluyen las deudas vencidas, las de hoy y las de los días siguientes en la moneda del proyecto.",
      "Del saldo registrado se apartan los saldos positivos reservados en planes y los de cuentas archivadas. Los saldos negativos reducen el disponible.",
      "Resta los pagos pendientes al disponible. Un resultado negativo indica cuánto falta. No se da por cobrado lo que aún te deben.",
      "Prueba una reserva adicional y ajusta el porcentaje de cobros esperados. El resultado es hipotético. Al actualizar o cambiar de plazo se reinicia.",
    ]],
    obligations:["Revisar qué falta cobrar o pagar",[
      "Consulta los saldos pendientes del espacio. Filtra por dirección o estado para revisar cada vencimiento.",
      "Para facturas u otros conceptos, quien administra puede vincular un cobro o gasto ya registrado. Busca la fecha real del pago. No vuelvas a registrar el movimiento.",
      "Para una cuota puedes desglosar capital, intereses y comisiones. Para una tarjeta indica saldo al corte y mínimo. Solo el pago previsto afecta la previsión.",
      "Programar una cuota no registra el pago. Comprueba el contrato y el saldo pendiente antes de registrar un abono.",
    ]],
    savings:["Seguir una meta o inversión",[
      "Usa una cuenta exclusiva para cada meta. El saldo cuenta desde el primer movimiento de la cuenta.",
      "Si administras el espacio, crea la meta con su importe y fecha opcional. Usa transferencias para aportar o retirar dinero.",
      "La valoración manual de una inversión se muestra aparte. No cambia el saldo ni genera ingresos.",
    ]],
    title: "Ayuda", open: "Ir a esta sección", unavailable: "La sección no está disponible para este espacio. Revisa los permisos o la configuración de la caja.",
    entry: ["Registrar un cobro o egreso", [
      "Elige la caja, el rubro y el método de pago. Para un pago mixto, indica el segundo método y su importe.",
      "Confirma la fecha y el importe. Si la fecha es anterior, escribe el motivo del registro tardío.",
    ]],
    activity: ["Registrar atenciones", [
      "Elige la caja del profesional y la fecha. Escribe el total del día y, si hace falta, una descripción general sin datos de pacientes.",
      "Si corriges el total, indica el motivo. La revisión anterior queda en el historial.",
      "Para que aparezca el pago de cada atención, registra un ingreso por atención y marca la opción de atención pagada. El conteo diario por sí solo registra la cantidad.",
    ]],
    close: ["Cuadrar el efectivo del día", [
      "En Corte individual, elige una caja, anota el efectivo inicial y el efectivo contado.",
      "Si cierras tarde, indica el motivo. Guarda el cierre y revisa la diferencia. Vuelve a consultarlo antes de compartir el recibo en PDF o Excel. La nota del cierre es independiente de las notas de atención del corte.",
    ]],
    cut: ["Descargar el corte del profesional", [
      "En Reportes de cortes por caja, elige una caja o profesional y un período de hasta 366 días. Pulsa Consultar cortes. Si ves un aviso de cambios, pulsa Consultar cortes de nuevo antes de descargar. También puedes abrir el reporte desde un cierre guardado.",
      "En Filtrar descuadres elige Solo faltantes o Solo sobrantes. Si esperabas 100 en efectivo y contaste 95, faltan 5. Si contaste 105, sobran 5. Un día sin cierre no se considera cuadrado.",
      "Pulsa Revisar jornada en la fecha que quieres comprobar. Compara el efectivo esperado con el contado. Si hay detalle, revisa pagos mixtos, reversos y financiación. Pulsa Finalizar revisión para volver.",
      "El filtro y la revisión solo cambian la vista. Para exportar una jornada, vuelve a Todas las fechas, elige Días que marque y marca solo esa fecha. Comprueba que el número de días incluidos sea 1.",
      "Para el control interno, pulsa Descargar PDF o Descargar Excel. Cada atención muestra el servicio, la nota autorizada y sus pagos. En Excel abre Atenciones y finanzas y busca la columna Nota de atención.",
      "Compartir PDF envía el mismo informe con las notas, el cuadre y las referencias internas. Revisa la caja, las fechas y el destinatario. Si no se puede compartir, se descarga ese PDF.",
    ]],
    invite: ["Dar acceso a una asistente", [
      "Si la persona ya tiene usuario, usa Accesos de caja para autorizarla sin crear otra identidad. Ese permiso no retira otros accesos familiares que ya tenga.",
      "En el proyecto, genera una invitación de caja. Marca las cajas y rubros que puede usar esa persona.",
      "La invitación dura ocho días naturales. Después del alta puede volver desde la página estable de Finansas.",
      "En Enlaces pendientes, compara el proyecto y la hora de creación antes de pulsar Cancelar enlace.",
      "Si eres propietario, abre Miembros de la familia para retirar a un lector o administrador con el autenticador. En el historial puedes ver quién retiró el acceso y cuándo.",
    ]],
    budgets: ["Controlar el presupuesto mensual", [
      "Abre Presupuesto mensual y selecciona el mes. Cada rubro muestra el gasto neto de reversos.",
      "Si puedes editar, escribe un límite y pulsa Guardar. El exceso se muestra por rubro. Los gastos sin límite aparecen por separado.",
      "Quitar el límite conserva las revisiones y no modifica ningún movimiento.",
    ]],
    calendar: ["Consultar el calendario financiero", [
      "Explora el acumulado con el deslizador. Elige un mes y pulsa una fecha para revisar su flujo. Ver movimientos del día abre el informe de esa fecha.",
      "Con permiso de edición puedes guardar una nota, recordatorio o vencimiento. Los pendientes más antiguos aparecen al principio.",
      "El rombo indica vencimientos abiertos, el punto indica movimientos y el lápiz cuenta anotaciones. Marcar un recordatorio como atendido no registra un pago.",
    ]],
    suppliers: ["Gestionar proveedores", [
      "En Registros → Proveedores basta el nombre. Si ya existe en la familia, pulsa Vincular proveedor familiar desde el otro proyecto.",
      "En Ficha y precios puedes completar los datos más tarde. Añade productos y servicios con su presentación para comparar precios de distintos proveedores.",
      "En Egreso usa Añadir proveedor rápido o Comparar precios. Si pagaste y recibiste el artículo, abre Compra con entrada a inventario. Para un mismo rubro puedes añadir hasta 20 productos. Escribe el total una sola vez. No repitas la entrada en Inventario.",
      "Para dejar de usarlo, archívalo. El historial y los informes guardan el nombre que tenía al registrar la compra.",
    ]],
    small: ["Identificar gastos hormiga", [
      "Ve a Menú → Gráficas. Para otro período, en Informe por rubro selecciona las fechas, genera el informe y pulsa Ver gráficos. Elige un rubro en el gráfico para consultar sus movimientos. Frecuencia y gasto medio compara días de compra.",
      "Abre Gastos hormiga e indica el máximo por compra en la moneda del proyecto. Revisa el neto y la lista por rubro.",
      "Elige un rubro y mueve el porcentaje para simular cuánto ahorrarías en esas fechas. La simulación no modifica los gastos guardados.",
      "El análisis usa las fechas de los reversos. El límite es temporal y se borra al cambiar de informe.",
    ]],
    consolidated: ["Consultar el resumen familiar", [
      "Selecciona el período para ver ingresos y egresos por moneda.",
      "El resumen muestra cada moneda por separado y no convierte ni suma importes de monedas distintas.",
      "En Monitor financiero, compara los egresos con los días inmediatamente anteriores. Si eliges 7 días, se comparan con los 7 previos. Revisa los reversos si ves importes negativos.",
    ]],
  },
  en: {
    supervision:["Review a cash account without changing it",[
      "Choose an assigned project, account and date in the project time zone, then view the report. Reopen the workspace if your access changes.",
      "Separate collections from expected cash. Opening 50 plus 15 cash on a 35 payment, with 20 transferred and 5 spent in cash, leaves 60 in cash if there are no internal transfers.",
      "Compare counted and expected cash. A shortage of 2 means a difference of −2. Tell the owner about missing closes, warnings or discrepancies. Do not add shifts to the daily close.",
      "Download PDF or Excel for that account and date. Each download rechecks access. This role cannot accept funds, close accounts or change entries.",
    ]],
    supervisors:["Assign cash supervision",[
      "As owner, select a project and choose accounts under supervision. Share a personal eight-day invitation privately. The recipient sets up their username and authenticator.",
      "For another project in the same household, select that project and assign the existing supervisor username. Use a dedicated supervisor profile.",
      "Edit assignments or revoke access. Access is checked on view, download and return. Previously downloaded files remain on the device.",
    ]],
    shortcuts:["Customize quick links",[
      "On Home, select Customize below the totals. Choose up to three different modules in the order you use them. Leave unwanted positions empty.",
      "Select Save. This browser shares the selection across sessions. You only see links available in each workspace.",
      "To restore Calendar, Cash reports and Monthly budget, select Customize, Use suggestions and Save.",
    ]],
    schedule:["Calculate a payment schedule",[
      "Enter principal, nominal annual rate, term and first payment date. The fee applies every month.",
      "Compare fixed payment and fixed principal. Review rounding adjustments on the last payment. Downloading a projection creates no debt or payments.",
    ]],
    statement:["Review an account statement",[
      "Select one account and the period shown by your bank. Check the opening balance and follow each movement through to the closing balance.",
      "Check differences against the reconciliation for that period. Review payments, transfers and late entries before correcting anything. Save as PDF or Excel.",
    ]],
    balance:["Check the journal",[
      "Select 1 to 366 days. Opening includes prior activity. Transfers move money between accounts without creating income.",
      "Review debits, credits and closing balances. Download Excel or PDF when balanced. Equal totals do not rule out missing expenses.",
    ]],
    deliveries:["Review billing provider deliveries",[
      "Check that the connector is active for this project. Refresh pending deliveries and compare the codes and amounts in the batch.",
      "Choose Review batch and confirm replacement of the selected file. Check the preview, tick the review box and save to the inbox.",
      "Return to Billing provider deliveries and mark the batch as imported. All events must match. Discard removes it from the pending list.",
    ]],
    matches:["Match payments and refunds",[
      "Search by payment or refund date. This may differ from the invoice issue date.",
      "Compare payment methods, amounts, accounts, category and note with the actual entry. Link and confirm only if they match. Do not record the same income again.",
      "To correct a link, unlink it and enter a reason. The journal balance stays unchanged. Download the daily workbook to review payment lines and statuses.",
    ]],
    fiscalProfile:["Configure the Ecuador tax profile",[
      "Verify the legal entity and RUC. Check the current tax regime and obligations with your accountant before enabling the profile.",
      "Enter the effective date, regime and economic activity. Select the obligations you checked and paste the www.sri.gob.ec link without query parameters.",
      "Give a reason, confirm the review and save. Disabling the profile preserves the history and monthly review.",
    ]],
    fiscalPeriod:["Compare months, half years and years",[
      "Check the legal entity. Choose month, half year or year and select a reference month. March is in the first half and October is in the second.",
      "Prepare the period and wait for all months to be checked. Compare projects within each currency. The report does not convert amounts.",
      "Download the workbook. Review the journal and documents separately to avoid counting sales twice. This file is for internal use.",
    ]],
    filings:["Record returns and payments",[
      "Review the year for this legal entity. Recording changes requires an active tax profile with the relevant obligation selected.",
      "Choose the obligation and period. Check the status, date and internal reference. Verify the details before saving. ATS does not require an amount.",
      "Download the annual PDF or Excel file for the latest status of each obligation. History retains earlier versions.",
      "Record payments using the declared USD amount and a separate reference. Review history to track changes. This record does not file with the SRI or move money.",
    ]],
    inbox:["Review invoices",[
      "Select the issuer’s project. Use the CSV template or a JSON file. Verify the establishment and point of sale before importing.",
      "If the CSV has issues, download the report. Row 1 is the header. Correct the first error on each listed row and review the entire file again. The report omits the original values.",
      "Review documents and duplicates. Importing does not post a payment or file a tax return.",
    ]],
    telegram:["Link my Telegram",[
      "When available, create a link from your profile. Open it in your private bot chat and confirm the code here within five minutes.",
      "Choose a workspace alias and enable only the actions you need. You can remove permissions or unlink Telegram at any time.",
      "Send Hello in your private chat and tap Help for examples. Never send passwords, authentication codes or patient details.",
    ]],
    fiscal:["Prepare a monthly review by RUC",[
      "Choose the Ecuadorian entity and month. Check the 13-digit RUC before selecting Prepare review.",
      "Review the entity’s projects. Compare the journal with imported documents separately. Adding them could count a sale twice.",
      "Download PDF or Excel and review each currency separately with your accountant. This internal report does not verify the RUC, calculate taxes or file returns with the SRI.",
    ]],
    transactions:["Review financing transactions",[
      "Check the counterparty, amount payable or receivable and history. The effective date can be earlier than the recording date.",
      "A disbursement changes cash and principal. Interest and fees affect net result. A card purchase counts as an expense once, at purchase.",
    ]],
    contracts:["Identify loans and cards",[
      "Check each contract by name and counterparty. Avoid full card numbers and security codes.",
      "The agreed principal or credit limit is not the current balance. Creating or archiving a contract does not move money or schedule payments.",
    ]],
    trusted: ["Review my devices", ["Identify each device by name. Revoke access for devices you no longer control.", "If you lose your authenticator, use Recover access at sign-in with your backup code. Set up the new QR and save the new codes. Without a backup code, ask an owner or delegated administrator for a link requiring your current password. Secure Telegram before linking it again."]],
    install: ["Install the shortcut", ["Install Finansas in a supported browser or add the home page to your home screen.", "Use the permanent shortcut for future visits. Invitation links are single use."]],
    transfers: ["Move funds between accounts", ["Choose distinct source and destination accounts in the same workspace.", "Check date and amount. Internal transfers are neither sales nor expenses."]],
    reconcile: ["Reconcile a bank statement", ["Select the account and statement dates. Enter the opening and closing balances.", "Compare differences against the journal before correcting entries. Avoid duplicates."]],
    csv: ["Import transactions", ["Download the template. Use up to 100 income or expense records in the same project currency.", "Review dates, amounts and potential duplicates in the preview before confirming."]],
    catalog: ["Getting started · Account, categories and first entry", [
      "In your household, create one money account per bank or wallet. Enter Main bank, choose the bank or cash type and create the account. Use it to pay and receive.",
      "Use the same form to add Internet as an expense category or Salary as income. You can also pick suggested categories. You do not need another project.",
      "Under Record transaction, choose Expense or Income. Choose the account, category and payment method. Enter the amount, check the date and save. Tap ? for examples."
    ]],
    recover: ["Help someone recover access", ["Verify their identity and review the devices. Block the lost device.", "Generate a replacement link and share it privately. Never request passwords or codes."]],
    guide:"Start tour", next:"Next", back:"Previous", finish:"Finish", exit:"Exit tour",
    family:["Start a separate family",[
      "Create another family for an independent household. Use Create project for another business within this family.",
      "Choose the name, fixed currency and time zone. Confirm them and create accounts and categories in the new household.",
    ]],
    team:["Change or revoke cashier access",[
      "Check the project and the assigned accounts and categories. Revocation requires confirmation and preserves history.",
      "To grant access again, specify the username and select at least one cash account and one category. Access applies only to this project.",
    ]],
    finance:["Simulate an installment or card purchase",[
      "Choose a loan received, loan issued or your own credit card. The data stays in this simulation.",
      "Separate principal, interest and fees. Compare current and projected balances. Switching spaces clears the scenario.",
    ]],
    project:["Create a project",[
      "Enter a project name within the active family.",
      "Review the currency before creating the project. It stays fixed for everyone in this project.",
      "Select a legal entity if applicable. Press Create project when ready.",
    ]],
    inventory:["Manage stock",[
      "Search by code or name and check items at or below the minimum. CSV includes items outside the current filter.",
      "Managers can define the unit and minimum. The unit stays fixed after the first movement.",
      "Record receipts, issues or adjustment differences with a date and reason. Use up to three decimals. Manual movements do not move money. Skip the receipt if already recorded on the expense.",
    ]],
    outlook:["Check payment capacity",[
      "Choose a horizon. Overdue amounts, payments due today and upcoming payments are included in the project currency.",
      "Positive balances in reserved and archived accounts are set aside. Negative balances reduce available funds.",
      "Subtract payments due from available funds. A negative result is the shortfall. Outstanding receivables are not treated as cash.",
      "Try an extra reserve and adjust expected collections. This is a simulation. Refreshing or changing the horizon resets it.",
    ]],
    obligations:["Review receivables and payables",[
      "Review the outstanding amounts for this space. Filter by direction or status to inspect due dates.",
      "For invoices and other items managers can link a recorded income or expense. Search by the actual payment date. Do not record it twice.",
      "Split a loan installment into principal, interest and fees. For cards enter the statement balance and minimum. Only the planned payment affects the forecast.",
      "Scheduling an installment does not post a payment. Check its contract and outstanding balance before recording a payment.",
    ]],
    savings:["Track a goal or investment",[
      "Use a dedicated account for each goal. Its balance includes all posted movements since the account was opened.",
      "Managers can create a goal with an amount and optional date. Use transfers to contribute or withdraw funds.",
      "A manual investment valuation is shown separately. It does not change the balance or generate income.",
    ]],
    title: "Help", open: "Open this section", unavailable: "This section is unavailable for this space. Check your permissions or cash account setup.",
    entry: ["Record income or an expense", [
      "Choose the cash account, category and payment method. For a split payment, specify the second method and its amount.",
      "Confirm the date and amount. For a backdated transaction, enter the reason.",
    ]],
    activity: ["Record visits", [
      "Choose the professional's cash account and the date. Enter the daily total and an optional general description without patient information.",
      "Provide a reason for corrections. The previous revision remains in the history.",
      "To show payment details for each visit, record one income entry per visit and mark it as a paid visit. The daily count only records the number of visits.",
    ]],
    close: ["Count the day's cash", [
      "In Individual close, choose an account and enter the opening and counted cash.",
      "If closing late, give a reason. Save the close and check the difference. Review it before sharing the PDF or Excel receipt. The close note is separate from the visit notes included in the report.",
    ]],
    cut: ["Download a professional's report", [
      "In Cash close reports, choose one account or professional and up to 366 days. Select View closes. If you see a change notice, run the report again before downloading. You can also open a report from a saved close.",
      "In Filter discrepancies choose Shortages only or Surpluses only. If you expected 100 in cash and counted 95, the shortage is 5. If you counted 105, the surplus is 5. A day without a close is not marked balanced.",
      "Select Review day for the date to check. Compare expected and counted cash. Where available, review split payments, reversals and financing. Select Finish review to return.",
      "Filtering and reviewing only change the view. To export one day, return to All dates, choose Days I select and check just that date. Verify that the number of days included is 1.",
      "For internal use, select Download PDF or Download Excel. Each visit shows its service, authorized note and payments. In Excel open Visits and finance and find the Visit note column.",
      "Share PDF sends the same report with notes, reconciliation and internal references. Verify the account, dates and recipient. If sharing is unavailable, that PDF downloads instead.",
    ]],
    invite: ["Grant access to a cash desk", [
      "If the person already has an account, use Cashier access instead of creating another identity. Cashier permissions do not revoke existing household access.",
      "Create a cash desk invitation in the project and choose the accounts and categories the assistant can use.",
      "The invitation lasts eight calendar days. After signing up, the assistant can return from the permanent Finansas page.",
      "In Pending links, check the project and creation time before selecting Cancel link.",
      "Owners can open Family members and use their authenticator to remove a reader or administrator. History shows who removed access and when.",
    ]],
    budgets: ["Track monthly spending", [
      "Open Monthly budget and select the month. Each category shows net spending after reversals.",
      "With edit access, enter a limit and select Save. Check each category for overspending. Spending without limits is shown separately.",
      "Removing a limit preserves revisions and does not change any transactions.",
    ]],
    calendar: ["Review the financial calendar", [
      "Use the slider to explore cumulative amounts. Choose a month and a date. View daily transactions opens that day's report.",
      "With edit access you can add a note, reminder or due date. The earliest pending dates appear first.",
      "The diamond marks open due dates, the dot marks transactions and the pencil counts notes. Completing a reminder does not post a payment.",
    ]],
    suppliers: ["Manage suppliers", [
      "Only a name is required. Link an existing household supplier in your next project under Records → Suppliers.",
      "Open the supplier profile to add optional details, products and prices. Compare the same pack size.",
      "For paid goods already received, select the inventory item and quantity on your expense. Add up to 20 different items of one category. Enter the full amount once. Do not post another stock receipt.",
      "Archive suppliers you no longer use. Journal entries and reports retain their names at the time of purchase.",
    ]],
    small: ["Identify small expenses", [
      "Open Menu → Charts. To change the period, choose dates in the category report, run it and choose View charts. Select a chart category to see its entries. Frequency and average spending compares shopping days.",
      "Open Small expenses and enter a maximum per purchase in the project currency. Review the net total and breakdown by category.",
      "Choose a category and adjust the percentage to simulate savings for those dates. Your recorded spending stays unchanged.",
      "Reversals use their recorded effective dates. The temporary limit resets when you change reports.",
    ]],
    consolidated: ["View the family summary", [
      "Select the period to see income and expenses by currency.",
      "The summary shows each currency separately and does not convert or add amounts from different currencies.",
      "In Financial monitor, compare expenses with the preceding days. A 7-day period is compared with the previous 7 days. Check reversals if amounts are negative.",
    ]],
  },
};

const fiscalTopics=["fiscalProfile","fiscalPeriod","filings"];
const invoiceTopics=["deliveries","matches"];
const destinations = {
  familyInvite:"#invite-panel", platform:"#platform-panel", diagnostics:"#diagnostic-log",
  daily:"#daily-home",history:"#entries", editCatalog:"#catalog-panel", notices:"#notice-panel",

  charts:"#report-panel", fees:"#fees", offline:"#install-panel", sync:"#install-panel",
  supervision:"#supervision", supervisors:"#supervisor-management",
  shortcuts:"#dashboard-shortcuts",
  fiscalProfile:"#fiscal-profile", fiscalPeriod:"#fiscal-period", filings:"#fiscal-filings",
  deliveries:"#invoice-deliveries", matches:"#invoice-matches",
  schedule:"#loan-schedule", statement:"#account-statement", fiscal:"#fiscal-workpaper", transactions:"#finance-events", balance:"#trial-balance", inbox:"#invoice-inbox", telegram:"#telegram-profile", trusted:"#devices-panel", install:"#install-panel", transfers:"#transfer-panel", reconcile:"#reconciliation-panel", csv:"#history-import-panel", catalog:"#account-create", recover:"#family-devices",
  contracts:"#finance-contracts", project:"#manage-panel",family:"#new-family",team:"#cashier-access",finance:"#finance-preview", savings:"#savings", obligations:"#obligations", outlook:"#outlook", inventory:"#inventory",
  notebook:"#cash-notebook", reception:"#reception", entry: "#entry", activity: "#cash-activity", close: "#closure-panel",
  budgets: "#budgets", suppliers: "#suppliers-panel", calendar: "#money-calendar", small: "#report-panel", cut: "#cash-cut", invite: "#invite-panel", consolidated: "#consolidation",
};

export function createHelp(locale) {
  const panel = document.querySelector("#workspace-help");
  const list = document.querySelector("#workspace-help-topics");
  const status = document.querySelector("#workspace-help-status");
  // Reuse the installation welcome and the existing tours. No first-run state
  // should carry over to another person using the same browser.
  const welcome=document.getElementById("install-welcome");
  const begin=document.createElement("button");
  begin.id="help-start";
  begin.type="button";
  begin.hidden=true;
  begin.setAttribute("aria-controls",panel.id);
  (document.getElementById("first-run")??welcome).after(begin);
  const intro=document.createElement("p");
  intro.id="help-intro";
  const label=document.createElement("label"), caption=document.createElement("span"),search=document.createElement("input");
  label.id="help-search";
  search.type="search";
  search.maxLength=80;
  search.autocomplete="off";
  search.spellcheck=false;
  search.setAttribute("aria-controls",list.id);
  label.append(caption,search);
  list.before(intro,label,status);
  const tour=createTour({locale,panel,status,destinations});
  const {start,stop}=tour;
  const center=createGuideCenter({list,panel,status,label,search,locale,openSection,start});
  begin.addEventListener("click",()=>{
    if(panel.hidden || welcome.hidden || !openSection(panel))return;
    center.reset(true);
  });
  panel.addEventListener("toggle",()=>{if(!panel.open&&!tour.active())center.reset();});
  let role,selectedRole,workspace;
  let kind;
  let renderedKey;
  let rights;
  document.querySelector("#entry").addEventListener("cashier-capabilities",event=>{
    if(role!=="cashier") return;
    rights=event.detail;
    renderedKey=undefined;
    render();
  });
  const updateCompanion = companion(locale,destinations,start);
  function syncWelcome(){ begin.hidden=!role || welcome.hidden; }
  new MutationObserver(syncWelcome).observe(welcome,{attributes:true,attributeFilter:["hidden"]});
  // Keep the restore control close to the instructions when the guide is hidden.
  label.before(document.getElementById("companion-reset"));
  function render() {
    const platform=!document.getElementById("platform-panel").closest("[hidden]");
    role=selectedRole || (platform?"platform":undefined);
    const words = {...topics[locale()]};
    const es=locale()==="es";
    if (role==="cashier" && rights && rights.income!==rights.expense) {
      const title=rights.income?(es?"Registrar un ingreso":"Record income"):(es?"Registrar un egreso":"Record an expense");
      words.entry=[title,words.entry[1]];
      if(!rights.income) words.activity=[words.activity[0],words.activity[1].slice(0,2)];
    }
    const manager=["owner","administrator"].includes(role);
    if(manager) {
      const step=(a,b)=>es?a:b;
      const [title,steps]=words.contracts;
      words.contracts=[title,[...steps,
        step("¿Una compra anterior al alta? En Movimientos → Añadir diferido anterior elige Fecha de la compra original. Si empiezas hoy, deja hoy como fecha del saldo inicial. Copia solo lo pendiente y las cuotas pagadas. Guardar la deuda no descuenta dinero.",
          "Purchase before setup? In Transactions → Add existing card plan select Original purchase date. If starting today, keep today as the opening date. Copy only the outstanding balance and prior installment count. Saving debt does not withdraw money."),
        step("Comprueba el vencimiento de la primera cuota sin pagar. Puede ser una fecha pasada. El día de corte y el día límite sugieren las fechas. Revisa el calendario con el banco. No repitas esas cuotas en Por cobrar y pagar.",
          "Check the first unpaid due date, even if overdue. Dates use the statement and payment days. Compare with your bank. Do not repeat these installments under Receivables and payables."),
        step("En Menú → Inicio → Balance del período, abre Compromisos para ver el pendiente mensual del espacio y los avisos de atraso o vencimiento en 7 días. Solo después de pagar al banco usa Registrar pago realizado. Revisa el método y la cuenta y pulsa Confirmar registro.",
          "Go to Menu → Home → Period balance and open Commitments to see the monthly amount for this workspace, overdue items and payments due within 7 days. Only after paying the bank, use Record completed payment. Review the method and account and confirm."),
        step("¿Ya estás pagando? Guarda el contrato con el capital original o el cupo. En Movimientos elige Registrar préstamo en curso o Añadir diferido anterior. Registra cada diferido de la tarjeta por separado.",
          "Already making payments? Save the original loan principal or card limit. Open Transactions and choose Add existing loan balance or Add existing card plan. Enter each plan separately."),
        step("Si recibiste hoy todo el crédito, en Desembolso marca Programar cuotas mensuales. Escribe el número de cuotas, importe total de cada una y primer vencimiento. No añadas un saldo inicial por ese crédito.",
          "For a new full loan use Disbursement and select Schedule monthly installments. Enter the number of installments, monthly amount and first due date. Do not add an opening balance for the same loan."),
        step("En Registrar préstamo en curso, indica cuándo recibiste el crédito. Si empiezas hoy, deja hoy como fecha del saldo inicial. El vencimiento es el de la primera cuota sin pagar, incluso si ya pasó.",
          "In Add existing loan balance, enter the original loan date. Keep today as the opening date if starting today. Enter the first unpaid due date even if overdue."),
        step("En la cuota mensual incluye intereses, seguro y gastos. Para ver el desglose estimado, abre Interés, seguro y gastos mensuales e indica la tasa nominal anual. Abre Historial y fechas estimadas para comparar con el banco.",
          "Include interest, insurance and fees in the monthly payment. Enter the nominal annual rate under Interest, insurance and monthly fees to see the estimate. Compare History and estimated dates with your bank."),
        step("Para abonar a capital en un préstamo en curso, elige Registrar pago realizado. Indica si el banco redujo plazo o cuota. Si redujo cuota, copia el nuevo valor. Para liquidar ingresa todo el capital y separa los gastos finales.",
          "For extra principal, choose Record completed payment. Select a shorter term or a lower payment and enter any revised amount. For payoff enter all remaining principal and separate final fees."),
        step("Copia el saldo pendiente del extracto. Si pagaste 25 de 48 letras, quedan 23 y sigue la 26. Indica cuota de referencia y próxima fecha. Revisa y confirma el saldo inicial antes de pagar. Las fechas son estimadas. No vuelvas a registrar la compra.",
          "Copy the outstanding balance from the statement. After 25 of 48 payments, 23 remain and number 26 is next. Enter the reference installment and next date. Review and confirm the opening before paying. Dates are estimates. Do not repeat the purchase.")]];
      if(role==="owner") words.catalog=[words.catalog[0],[...words.catalog[1],
        step("Puedes renombrar el hogar. En Editar cuentas y rubros, sincroniza primero todos tus dispositivos y elimina solo rubros sin uso. Para conservar el historial, usa Archivar.",
          "You can rename the household. Under Edit accounts and categories, sync every device first and only delete unused categories. Archive to keep history.")]];
    }
    // Fiscal choices are filtered to EC holders by the management panel itself.
    const fiscalPanel=document.querySelector(destinations.fiscal);
    const fiscal=manager && !!fiscalPanel?.querySelector("select[name=holder] option") && !fiscalPanel.closest("[hidden]");
    const visible=key=>{
      const section=document.querySelector(destinations[key]);
      return !!section && !section.closest("[hidden]");
    };
    const localTax=fiscal ? fiscalTopics.filter(visible) : [];
    const billing=manager && visible("inbox") ? invoiceTopics.filter(visible) : [];
    const events=document.querySelector(destinations.transactions);
    const transactions=(manager || role==="reader") && !!events && !events.closest("[hidden]") &&
      !!document.querySelector('#finance-contracts button[aria-controls="finance-events"]');
    words.canPostFinance=transactions && manager && !!events.querySelector(":scope > .contract-tools ~ .contract-tools button");
    if (words.canPostFinance) {
      const [title,steps]=words.transactions;
      words.transactions=[title,steps.concat(es?[
        "En Registrar pago realizado o Cobro selecciona un vencimiento abierto si aparece. Puedes abonar una parte. Respeta el saldo y los límites de capital, intereses y comisiones de la cuota.",
        "Revisa caja, saldo y resultado antes de confirmar. No dupliques el pago en el diario. Un reverso requiere motivo y restituye el importe al vencimiento original.",
      ]:[
        "For a payment or collection choose one open installment if prompted. Partial payments must respect the remaining balance and principal, interest and fee limits.",
        "Review cash, balance and result before confirming. Do not duplicate the payment in the journal. A reversal requires a reason and restores the original installment balance.",
      ])];
    }
    const shortcuts=manager && visible("shortcuts");
    const nextKey = [locale(), role, kind, platform,visible("daily"),visible("notices"),visible("fees"), rights?.income,rights?.expense,rights?.cash, shortcuts, fiscal, ...localTax, ...billing, transactions,words.canPostFinance].join(":");
    if (renderedKey === nextKey) return;
    // Dynamic controls (invoices, duties) may finish loading mid-tour.
    // Retain an in-progress tour only while the profile and destination are allowed.
    const active=tour.active();
    if(active && (!role || active.guideLocale!==locale() || active.target.closest("[hidden]")))stop();
    renderedKey = nextKey;
    panel.hidden = !role;
    syncWelcome();
    begin.textContent=es?"Ver mis primeros pasos":"See my first steps";
    caption.textContent=es?"Buscar en la ayuda":"Search help";
    const instruction=role==="cashier"?
      (es?"Primero elige tu proyecto. Si compartes el efectivo, comienza por Recepción. Después registra cada cobro por profesional. Para terminar, cuenta el dinero y cierra.":"Choose your project. Start in Reception for shared cash, record each visit by professional, then count and close."):
      manager?(es?"En Inicio abre Primeros pasos. Crea tu cuenta de dinero, elige rubros y registra tu primer movimiento. Toca ? junto a un campo si tienes dudas.":"Open Getting started in Home. Add an account, choose categories and record your first transaction. Tap ? for field help."):
        (es?"Comprueba el espacio y el período antes de consultar informes.":"Check your workspace and dates before viewing reports.");
    intro.textContent=instruction+" "+(es?"Abre un tema para iniciar su recorrido. El personaje también te orienta en cada pantalla.":"Open a topic for a guided tour. Your guide also offers help on each screen.");
    panel.querySelector("summary").textContent = words.title;
    status.textContent = "";
    if(role==="supervisor") words.install=[words.install[0],es?
      ["Abre Instalar acceso rápido. Guarda el icono estable en el navegador de tu dispositivo. Necesitas conexión para verificar tus permisos al consultar."]:
      ["Open Install quick access and save the stable shortcut in your device browser. You need a connection to verify access."]];
    const context={role,kind,es,rights,visible:selector=>{
      const node=document.querySelector(selector);
      return !!node && !node.closest("[hidden]");
    }};
    extendAccess(words,context);
    extendFees(words,context);
    words.charts=es?["Cómo ver las gráficas de ingresos y gastos",[
      "Elige tu hogar o proyecto y pulsa Menú → Gráficas. Se abre el período seleccionado, inicialmente los últimos 30 días. Para cambiarlo, cierra las gráficas y usa Informe por rubro.",
      "Elige Desde y Hasta. Pulsa Generar informe y luego Ver gráficos, debajo del resumen. Si faltan movimientos, revisa las fechas y el proyecto.",
      "Elige Egresos o Ingresos. Según los datos verás gráficos de pasteles, anillos o barras. Toca un rubro para ver el detalle de sus movimientos.",
      "En Frecuencia compara cuántas veces compras y el importe medio. Pulsa Cerrar para volver al balance."]]:
      ["How to view income and expense charts",[
      "Choose your household or project and tap Menu → Charts. The selected period starts at the last 30 days. To change dates, close the charts and use Category report.",
      "Select From and To. Run the report and choose View charts under the summary. If empty, check the dates and workspace.",
      "Select Expenses or Income. Depending on the data, see a pie, doughnut or bar chart. Select a category to see its entries.",
      "Choose Frequency to compare how often you spend and average amounts. Close the chart to return."]];
    extendCash(words,context);
    words.familyInvite=es?["Invitar a mi pareja o a un familiar",[
      "Verifica la familia en Inicio. Elige Administración para compartir la gestión, o Lectura para consultar. Caja de este proyecto es para personal.",
      "Genera el enlace de ocho días y compártelo en privado. La otra persona configura su usuario, contraseña y autenticador.",
      "En Enlaces pendientes puedes cancelar una invitación sin usar. Si ya se aceptó, comprueba Miembros de la familia."
    ]]:["Invite my partner or a family member",[
      "Check the household in Home. Choose Administration to share management or Read only to allow viewing. Project cashier is for staff.",
      "Generate the eight-day link and share it privately. The other person sets up their username, password and authenticator.",
      "Cancel unused invitations under Pending links. For accepted invitations, check Family members."
    ]];
    words.platform=es?["Invitar y administrar familias",[
      "Para abrir un hogar independiente utiliza el código actual de tu autenticador. Nunca lo envíes a la persona invitada.",
      "Genera el enlace y compártelo en privado. Dura ocho días. Para otra persona del mismo hogar usa Invitar desde ese hogar.",
      "En Familias registradas consulta integrantes y accesos. Comprueba la familia antes de cambiar permisos o retirar acceso.",
      "En Consumo de Cloudflare pulsa Consultar consumo. La medición es una estimación con retraso."
    ]]:["Invite and manage households",[
      "To create a separate household, enter the current code from your authenticator. Never share the code with the invitee.",
      "Generate a link and share it privately. It lasts eight days. To add someone to an existing home, use Invite in that household.",
      "Check members and permissions under Registered families. Verify the household before changing access.",
      "Use Check usage in Cloudflare usage. The measurement is a delayed estimate."
    ]];
    words.diagnostics=es?["Revisar un error de la aplicación",[
      "Revisa la hora y el código del error. Si falló un registro, comprueba si ya aparece en el diario antes de repetirlo.",
      "Si necesitas ayuda, comparte únicamente el código de error. Evita incluir notas, importes, claves o datos personales."
    ]]:["Review an app error",[
      "Check the time and error code. If an entry failed, check whether it is already recorded before trying again.",
      "Share only the error code when requesting support. Omit amounts, notes, credentials and personal information."
    ]];
    words.history=es?["Ver los últimos movimientos",[
      "Comprueba en Inicio el espacio que quieres revisar. En el diario compara fecha, importe y rubro.",
      "En Buscar escribe una parte de la nota, el rubro o la cuenta. Limpiar recupera la lista. La búsqueda cubre los movimientos cargados.",
      "Usa Ver más movimientos si aparece. Para revisar otro período ve a Análisis y selecciona Informe por rubro."
    ]]:["Review recent transactions",[
      "Check the selected workspace in Home. Compare date, amount and category in your journal.",
      "Search for part of a note, category or account. Clear restores the list. Only loaded transactions are searched.",
      "Use Show more transactions when available. To review another period go to Analysis and select Category report."
    ]];
    words.notices=es?["Consultar avisos del espacio",["Revisa los cambios del espacio y sus fechas. Comprueba el asiento antes de corregirlo."]]:
      ["Review workspace notices",["Check changes and their dates in this workspace. Review entries before correcting them."]];
    let keys = role==="supervisor" ? ["supervision"] : role === "cashier" ? (rights?.cash ?
      [...(rights.income||rights.expense?["entry"]:[]),"activity","close","cut"] : []) :
      ["owner", "administrator"].includes(role) ?
        [...(role==="owner"?["family"]:[]), "project", "entry", "activity", "close", "cut", ...(kind === "project" ? ["invite","team"] : []), "budgets", "savings", "obligations", "outlook", "contracts", "finance", "inventory", "calendar", "suppliers", "small", "consolidated"] :
        ["budgets", "savings", "obligations", "outlook", "contracts", "finance", "inventory", "calendar", "small", "consolidated"];
    if(role&&role!=="cashier"&&role!=="supervisor")keys.push("charts");
    if(words.reception) keys.push("reception");
    if(words.notebook) keys.push("notebook");
    if(words.fees) keys.push("fees");
    if(words.offline) keys.push("offline","sync");
    if(fiscal) keys.unshift("fiscal",...localTax);
    if(transactions) keys.unshift("transactions");
    if (role && role!=="cashier" && role!=="supervisor") keys.push("balance","statement","schedule");
    if(role==="owner" && kind==="project")keys.push("supervisors");
    if (role) keys.push("trusted","install",...(role==="supervisor"?[]:["telegram"]));
    if (["owner","administrator"].includes(role)) keys.unshift("inbox",...billing,"catalog","transfers","reconcile","csv");
    if (manager) {
      keys.push("recover");
      const hint = role==="owner" ?
        (es?"Antes de perder el acceso, autoriza a un administrador de confianza con un código nuevo de tu autenticador. Retirar el permiso invalida los enlaces pendientes que creó para ti.":"Before losing access, authorize a trusted administrator with a fresh authenticator code. Withdrawing permission cancels pending links they created for you.") :
        (es?"Solo aparecen los titulares que te autorizaron. Elige su usuario y comparte el enlace en privado. Caduca en 24 horas.":"Only owners who authorized you appear. Choose their username and share the link privately. It expires in 24 hours.");
      words.recover=[words.recover[0],[hint,...words.recover[1]]];
    }
    if(shortcuts) keys.push("shortcuts");
    if(role==="owner")keys.push("familyInvite");
    if(manager || role==="reader"){
      keys.push("history");
      if(visible("notices"))keys.push("notices");
    }
    if((manager || role==="cashier" || role==="reader") && visible("daily")){
      const cashier=role==="cashier";
      keys.push("daily");
      words.daily=es?[cashier?"Entender Mi jornada y el efectivo esperado":"Entender el resumen de hoy",[
        "Inicio muestra el día del espacio elegido. Usa la flecha circular junto a la fecha para actualizarlo. Atrás vuelve a la pantalla anterior.",
        cashier?"La apertura es todo el dinero contado al empezar. El efectivo esperado incluye el fondo y los movimientos en efectivo del cajón compartido. Un pago por tarjeta o transferencia no añade billetes.":
          "El resultado del día resta los gastos a los ingresos. El dinero de apertura no es una venta. Para ver más días abre Ver período.",
        cashier?"El gráfico y las atenciones cuentan tus registros confirmados. La caja compartida puede incluir a otras personas. Si aparece un aviso de datos parciales, revisa la libreta.":
          "Las barras comparan ingresos y gastos de hoy. Consulta Ver todos para revisar el diario. Para examinar una categoría abre Menú → Gráficas.",
        "En Movimientos de hoy toca una fila para leer su nota y el desglose del pago. Tócala de nuevo para cerrarla.",
        "Mostrar notas permite comparar varias referencias. Usa Ocultar notas antes de compartir la pantalla. Las vistas previas se ocultan al salir de Inicio.",
        cashier?"Ver todos abre la libreta con caja, método de pago y nota. Si falta un cobro, revisa la sincronización antes de repetirlo.":
          "Ver todos abre el diario. Busca por nota, rubro o cuenta. Para cambiar de hogar o proyecto, pulsa Inicio y elige el espacio en la parte superior."
      ]]:[cashier?"Read My shift and expected cash":"Read today’s overview",[
        "Home follows the day in the selected workspace. Tap the circular arrow by the date to refresh it. Back returns to the previous screen.",
        cashier?"Opening is the full amount counted at the start. Expected cash includes the float and cash movements in the shared drawer. Card and bank transfer payments do not add cash.":
          "Net today subtracts expenses from income. The opening balance is not a sale. Select View period for more days.",
        cashier?"The chart and visit count cover your confirmed records. The shared drawer can include other people. If results are partial, check the notebook.":
          "The bars compare today’s income and expenses. View all opens the journal. Explore categories under Menu → Charts.",
        "Under Today’s entries, tap a row to read its note and payment details. Tap it again to close it.",
        "Show notes lets you compare references. Hide notes before sharing your screen. Previews are hidden when you leave Home.",
        cashier?"View all opens the notebook with the cash account, payment method and note. Check sync before repeating a payment.":
          "View all opens the journal. Search by note, category or account. To switch households or projects, tap Home and select the workspace at the top."
      ]];
    }
    if(role==="platform")keys=["trusted","install"];
    if(platform)keys.unshift("platform");
    if(role && role!=="supervisor")keys.push("diagnostics");
    if(!role)keys=[];
    if(tour.active() && !keys.includes(tour.active().key))stop();
    const order=role==="supervisor"?["supervision","install","trusted"]:manager?["catalog","project","charts","fees","reception","notebook","invite","team","shortcuts","entry","install"]:
      role==="cashier"?["reception","notebook","entry","activity","close","cut","install"]:["charts","small","statement","calendar","install"];
    const rank=key=>order.includes(key)?order.indexOf(key):order.length;
    keys.sort((a,b)=>rank(a)-rank(b));
    updateCompanion(words,keys,role);
    for(const a of document.querySelectorAll("[data-context-guide]"))a.remove();
    if(role) for(const key of keys){
      // Only one local help link per destination. Never inject into controls or tables.
      if(["daily","history","transactions","supervision","shortcuts","diagnostics"].includes(key))continue;
      const target=document.querySelector(destinations[key]);
      if(!target || target.querySelector(":scope > [data-context-guide]"))continue;
      const link=document.createElement("a");
      link.dataset.contextGuide=key;
      link.href="#workspace-help";
      link.textContent=es?"Ver guía paso a paso":"Step-by-step guide";
      link.setAttribute("aria-label",link.textContent+" · "+words[key][0]);
      link.onclick=event=>{event.preventDefault();center.reveal(key);};
      const summary=target.querySelector(":scope > summary");
      if(summary)summary.after(link);
      else target.prepend(link);
    }
    list.replaceChildren(...keys.map(key => {
      const [title, steps] = words[key];
      const section = document.createElement("details");
      section.dataset.helpTopic=key;
      const summary = document.createElement("summary");
      summary.textContent = title;
      const instructions = document.createElement("ol");
      for (const step of steps) {
        instructions.append(Object.assign(document.createElement("li"), { textContent: step }));
      }
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = words.open;
      button.addEventListener("click", () => {
        const target=document.querySelector(destinations[key]);
        if(!openSection(target)){status.textContent=words.unavailable;status.scrollIntoView({block:"center"});return;}
        status.textContent="";
      });
      const walk = document.createElement("button");
      walk.type = "button";
      walk.textContent = words.guide;
      walk.addEventListener("click",()=>start(document.querySelector(destinations[key]),walk,title,steps,words,key));
      const actions = document.createElement("div");
      actions.append(button,walk);
      section.append(summary,actions,instructions);
      return section;
    }));
    center.render(context,keys,words,destinations);
  }

  // These panels are created after help and change asynchronously within a workspace.
  queueMicrotask(()=>{
    const observer=new MutationObserver(render);
    const conditional=["daily","platform","notices","fees","shortcuts","fiscal",...fiscalTopics,"inbox",...invoiceTopics].map(key=>destinations[key]);
    for(const selector of [...conditional,"#manage-panel","#finance-contracts","#journal"]) {
      const section=document.querySelector(selector);
      if(section) observer.observe(section,{attributes:true,attributeFilter:["hidden"]});
    }
    for(const selector of ["#fiscal-workpaper select[name=holder]","#finance-contracts .contract-list"]) {
      const section=document.querySelector(selector);
      if(section) observer.observe(section,{childList:true});
    }
    const events=document.querySelector(destinations.transactions);
    if(events) observer.observe(events,{childList:true,subtree:true,attributes:true,attributeFilter:["hidden"]});
  });
  return {
    render,
    open(book) {
      renderedKey = undefined;
      const sameBook=book && workspace && workspace.familyId===book.familyId && workspace.id===book.id && workspace.role===book.role;
      if(!sameBook){stop();center.reset();}
      workspace=book;
      rights = null;
      role=selectedRole=book?.role;
      kind = book?.kind;
      if (!role) panel.open = false;
      status.textContent = "";
      render();
    },
  };
}
