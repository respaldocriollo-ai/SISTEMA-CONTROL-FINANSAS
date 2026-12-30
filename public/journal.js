import {createVisitSupplies} from "./visit-supplies.js";
import {showSaved} from "./save-feedback.js";
import {createDailyHome} from "./daily-home.js";
import {createCashNotebook} from "./cash-notebook.js";
import {createReception} from "./reception.js";
import {appendChange} from "./change-credit.js";
import {createCashierQuick} from "./cashier-quick.js";
import {cardReminders} from "./card-reminders.js";
import {createFees} from "./fees.js";
import {renderCategoryCharts} from "./category-charts.js";
import {closureActions} from "./closure-export.js";
import {createShifts,closeMetadata} from "./shift-history.js";
import {createLoanSchedule} from "./loan-schedule.js";
import {createStatement} from "./account-statement.js";
import {createTrialBalance} from "./trial-balance.js";
import { apiFetch as fetch } from "./diagnostic-log.js";
import { createFinanceContracts } from "./finance-contracts.js";
import { createFinancePreview } from "./finance-preview.js";
import {loadAccountPages} from "./book-pages.js";
import { createInvoiceInbox } from "./invoice-inbox.js";
import { createInventory } from "./inventory.js";
import { createOutlook } from "./outlook.js";
import { createObligations } from "./obligations.js";
import { createSavings } from "./savings.js";
import { createBudgets } from "./budgets.js";
import { createAgenda } from "./agenda.js";
import { createExpenseAnalysis, supplierTotals, validateProjectReport } from "./expense-analysis.js";
import { createCashCut } from "./cash-cut.js";
import { createCashActivity } from "./cash-activity.js";
import { downloadPdf, downloadXlsx, reportFilename } from "./report-export.js";
import { importCsvTemplate, parseImportCsv } from "./imports.js";
import { currencyDigits } from "./currency-catalog.js";

const copy = {
  es: {
    "recent-title": "Últimos movimientos", "recent-empty": "Aún no hay movimientos en este período.",
    "recent-open": "Ver diario", "overview-report": "Informe",
    "book-label": "Espacio", "journal-title": "Diario de los últimos 30 días",
    "income-label": "Ingresos del período", "expense-label": "Egresos del período",
    "report-title": "Informe por rubro", "report-from-label": "Desde", "report-to-label": "Hasta",
    "report-category-heading": "Rubro", "report-income-heading": "Ingresos", "report-expense-heading": "Egresos",
    "report-net-heading": "Neto", "report-count-heading": "Movimientos",
    "report-date-heading": "Fecha efectiva", "report-kind-heading": "Tipo", "report-detail-category-heading": "Rubro",
    "report-amount-heading": "Importe", "report-payment-heading": "Método de pago",
    "report-notes-heading": "Notas y cambios", "report-recorded-heading": "Registrado (UTC)",
    "history-import-title": "Importar CSV histórico", "history-import-help": "El CSV debe estar en UTF-8 y tener hasta 100 ingresos o egresos. En kind usa income o expense. En payment_method elige cash, transfer, deposit, credit_card, debit_card, card, other o unspecified. El importe admite coma o punto decimal. Descarga la plantilla, revisa la vista previa y confirma en 15 minutos. Se aceptan hasta 10 vistas previas activas por proyecto. La moneda debe ser la del proyecto y cada cuenta/rubro debe coincidir con el catálogo.",
    "import-duplicate-notice": "En los lotes nuevos, Finansas detecta si repites todas las filas aunque cambies su orden. Para evitar duplicar importes en archivos antiguos o con solo algunas filas en común, revisa Importaciones recientes y el diario antes de confirmar.",
    "import-history-title": "Importaciones recientes", importHistoryEmpty: "Aún no hay importaciones.",
    importHistoryLoading: "Cargando historial…", importHistoryError: "No se pudo cargar el historial de importaciones.",
    importHistoryPending: "Pendiente de confirmar",
    importHistoryApplied: "Importada", importHistoryExpired: "Vista previa vencida", importHistoryRows: "filas",
    importHistoryCreated: "Previsualizó", importHistoryAppliedBy: "Confirmó", importHistoryBatch: "Lote",
    "import-file-label": "Archivo CSV", "import-template-button": "Descargar plantilla CSV",
    "import-preview-button": "Validar y previsualizar", "import-confirm-button": "Importar movimientos",
    "import-row-heading": "Fila", "import-date-heading": "Fecha", "import-kind-heading": "Tipo",
    "import-amount-heading": "Importe", "import-category-heading": "Rubro", "import-note-heading": "Nota",
    "report-run": "Generar informe", reportNote: "Incluye ingresos y gastos netos de reversos; no incluye transferencias internas.",
    reportIncome: "Ingresos", reportExpense: "Egresos", reportNet: "Neto", reportCount: "Movimientos",
    reportCategory: "Rubro", reportPeriod: "Período", reportCurrency: "Moneda", reportBook: "Proyecto", reportType: "Tipo de rubro",
    reportDetail: "Detalle de movimientos", reportDate: "Fecha efectiva", reportMovementType: "Tipo", reportAmount: "Importe", reportPayment: "Método de pago",
    reportAttendance: "Atención profesional",
    supplierLabel: "Proveedor", supplierTitle:"Gastos por proveedor", missingSupplier:"Sin proveedor", purchases:"Compras", refunds:"Reversos", reportNotes: "Notas y cambios", reportRecorded: "Registrado (UTC)", reportUnspecified: "Sin clasificar", reportReversal: "Reverso de",
    reportImported: "Importación CSV · lote",
    reportImportRow: "fila",
    importChooseFile: "Selecciona un archivo CSV.", importPreviewReady: "Vista previa válida. No se ha guardado ningún movimiento.",
    importAlready: "Este lote ya se importó. No se duplicaron movimientos.",
    importRefreshFailed: "El archivo ya se importó. Vuelve a abrir el espacio para actualizar el resumen.",
    importDone: "Se importaron los movimientos. Se conservan el lote, el número de fila y las notas para auditoría.",
    importInvalid: "Corrige los errores de las filas marcadas y vuelve a previsualizar.",
    importError: "No se pudo validar el archivo. Revisa su formato e inténtalo de nuevo.",
    importPreviewLimit: "Este proyecto ya tiene 10 vistas previas pendientes. Espera 15 minutos a que venzan y vuelve a intentarlo.",
    importCsvTooLarge: "El CSV supera el límite de 32 KB.", importCsvHeader: "Revisa los encabezados de la plantilla CSV.",
    importCsvColumns: "Una fila tiene un número de columnas distinto al encabezado.", importCsvQuote: "Hay comillas sin cerrar o mal ubicadas.",
    importRowLimit: "El archivo puede contener hasta 100 movimientos.", importEmpty: "La plantilla no tiene movimientos.",
    importExpired: "La vista previa venció. Vuelve a seleccionar el archivo y validar.",
    importLegacyOrder: "Hay una vista previa anterior con las mismas filas. Vuelve a usar el archivo en su orden original y comprueba el historial.",
    importMismatch: "El archivo cambió después de la vista previa. Valida el archivo de nuevo.",
    importFieldError: "Fila {row}: revisa el campo {field} ({code}).",
    importFieldDate: "fecha", importFieldKind: "tipo", importFieldCurrency: "moneda", importFieldAmount: "importe",
    importFieldPayment: "método de pago", importFieldCash: "cuenta", importFieldCategory: "rubro", importFieldNote: "nota",
    importFieldLateReason: "motivo tardío", importErrDate: "Fecha no válida.", importErrFuture: "No se admiten fechas futuras.",
    importErrKind: "Tipo inválido; usa income o expense.", importErrCurrency: "La moneda no coincide con la del proyecto.",
    importErrAmount: "Importe inválido para la moneda o fuera del rango.", importErrPayment: "Método de pago no válido.",
    importErrCashRequired: "Indica una cuenta de efectivo.", importErrCashMissing: "La cuenta no existe o está archivada.",
    importErrCashAmbiguous: "Hay más de una cuenta con ese nombre.", importErrCategoryRequired: "Indica un rubro.",
    importErrCategoryMissing: "El rubro no existe, está archivado o no corresponde al tipo.",
    importErrCategoryAmbiguous: "Hay más de un rubro con ese nombre.", importErrLate: "El registro anterior requiere un motivo de al menos 3 caracteres.",
    importErrNote: "La nota supera 500 caracteres.", importErrLateLength: "El motivo supera 500 caracteres.",
    importErrLimit: "El archivo puede contener hasta 100 filas.", importErrCatalog: "Hay demasiadas cuentas o rubros para resolver el archivo.",
    importErrGeneric: "Fila no válida.",
    reportTotalIncome: "Ingresos totales", reportTotalExpense: "Egresos totales", reportTotalNet: "Neto del período",
    chartLoading: "Preparando gráficas…", chartEmpty: "Sin movimientos para graficar. Cambia las fechas y pulsa Generar informe.",
    reportEmpty: "No hay movimientos en este período.", reportReady: "Informe actualizado.",
    reportInvalid: "Revisa el intervalo; debe ser de hasta 366 días.", reportError: "No se pudo generar el informe.",
    reportLimit: "Hay más de 1.000 rubros con actividad o movimientos en el intervalo. Divide las fechas para generar el informe.",
    "report-download-csv": "Descargar CSV", "report-download-xlsx": "Descargar Excel (.xlsx)", "report-download-pdf": "Descargar PDF",
    reportTitle: "Informe de finanzas", reportFile: "informe-finanzas",
    reportRefund:"Devolución", reportKindIncome: "Ingreso", reportKindExpense: "Egreso",
    "kind-label": "Movimiento", "cash-label": "Cuenta", "category-label": "Rubro",
    "amount-label": "Monto", "date-label": "Fecha efectiva", "reason-label": "Motivo si registras un día anterior",
    "method-label": "Método de pago", "mixed-label": "Añadir un segundo pago", "second-payment-label": "Segundo pago",
    "second-account-label": "Cuenta", "second-method-label": "Método", "second-amount-label": "Importe del segundo pago",
    "attendance-record-label": "Marcar este ingreso como atención profesional",
    attendanceRecordHelp: "Una entrada por atención. Usa efectivo, transferencia, depósito, tarjeta de crédito o débito, u otro. Todos los pagos van a esta caja. No anotes nombres ni datos clínicos.",
    attendanceInvalid: "Para detallar una atención, registra un ingreso con métodos explícitos en la caja seleccionada.",
    own_card_accrual: "Tarjeta propia · sin movimiento de caja",
    cash: "Efectivo", card: "Tarjeta sin especificar", deposit: "Depósito bancario", credit_card: "Tarjeta de crédito", debit_card: "Tarjeta de débito", transfer: "Transferencia", other: "Otro",
    closureReport: "Generar reporte de este corte",
    transfer_after_close:"Traslado interno posterior al cierre del",finance_after_close:"Movimiento financiero posterior al cierre del",
    "closure-note-label":"Nota del cierre", late_closure:"Cierre tardío del", cash_activity:"Actividad de caja actualizada del", entry_after_close:"Movimiento posterior al cierre del",
    cash_delivery:"Entrega de efectivo en Recepción del", drawer_difference:"Diferencia en Recepción del",
    "closure-title": "Corte individual o de turno", "closure-account-label": "Caja", "closure-view": "Consultar cierre guardado",
    closureGeneral: "Proyecto completo", closureShift: "Mis capturas", internalCash: "Traslados netos de efectivo",
    closureMissing: "Todavía no hay cierre para esta selección.", closureLoaded: "Cierre guardado.", "closure-date-label": "Fecha de cierre", "opening-cash-label": "Efectivo inicial",
    "counted-cash-label": "Efectivo contado", "closure-reason-label": "Motivo del cierre tardío", "closure-button": "Registrar cierre",
    expected: "Efectivo esperado", counted: "Efectivo contado", difference: "Diferencia",
    closeSaved: "Cierre guardado.", closeExists: "Ya hay un cierre para esta fecha.",
    incomplete: "Hay pagos sin método. El efectivo esperado puede estar incompleto.",
    laterEntries: "El cierre tiene movimientos registrados después de haberse guardado.",
    "transfer-title": "Transferir entre cuentas", "transfer-from-label": "Desde", "transfer-to-label": "Hacia",
    "transfer-amount-label": "Importe", "transfer-date-label": "Fecha efectiva", "transfer-reason-label": "Motivo del registro tardío",
    "transfer-note-label": "Nota", "transfer-button": "Guardar transferencia", transferSaved: "Transferencia guardada.",
    transferInvalid: "Revisa las cuentas y el importe.", transferError: "No se pudo guardar la transferencia.",
    transferLate: "Indica por qué esta transferencia se registra con fecha anterior.",
    "reconciliation-title": "Conciliar una cuenta", "reconciliation-account-label": "Cuenta",
    "reconciliation-start-label": "Inicio del período", "reconciliation-end-label": "Fin del período",
    "statement-opening-label": "Saldo inicial del estado de cuenta", "statement-closing-label": "Saldo final del estado de cuenta",
    "reconciliation-note-label": "Nota", "reconciliation-button": "Guardar conciliación",
    reconciliationSaved: "Conciliación guardada.", reconciliationInvalid: "Revisa los saldos y las fechas.",
    reconciliationError: "No se pudo guardar la conciliación.", reconciliationDifference: "Diferencia",
    reconciliationLedger: "Movimiento del libro", reconciliationStatement: "Movimiento del estado de cuenta",
    reconciliationLater: "Hay movimientos posteriores; revisa la conciliación de nuevo.",
    reconciliationMatch: "Los movimientos coinciden.", reconciliationVariance: "Hay una diferencia por investigar.",
    transferPrefix: "Transferencia", transferFrom: "Desde", transferTo: "hacia",
    reverseAction: "Revertir asiento", reverseReason: "Motivo de la corrección", reverseDate: "Fecha del reverso",
    syncBeforeClose:"Conéctate y sincroniza la caja local antes del cierre.",
    reasonShort: "Explica la corrección con al menos tres caracteres.",
    savedReload: "Guardado. Actualiza para ver el movimiento. No vuelvas a registrarlo.",
    unconfirmed: "No se pudo confirmar. Comprueba los movimientos antes de volver a intentarlo.",
    reverseButton: "Guardar reverso", reverseSaved: "Reverso guardado.", reversed: "Asiento revertido",
    reversal: "Reverso de", reversalConflict: "Este asiento ya tiene un reverso.",
    visitProtected:"Atención facturada o reprogramada. Revisa Atenciones → Corregir, devolver o reprogramar.",
    visit_discard:"Código descartado sin devolución del",visit_method:"Cambio de método de pago del",visit_refund:"Devolución de atención del",visit_defer:"Reprogramación del",
    linkedBalance: "No se puede revertir. Revisa la fecha original, si ya se usó el saldo de cambio o si faltan existencias del producto.",
    changeConflict: "Revisa la referencia y el saldo pendiente de cambio en esta caja antes de volver a registrar.",
    invalidChange: "Revisa el importe del cambio y la referencia. Usa un solo pago en efectivo.",
    supplyConflict: "No se guardó la atención. Actualiza los insumos y verifica las cantidades.",
    invalidPurchase: "Comprueba que el producto siga activo y que la cantidad sea positiva, con hasta tres decimales.",
    "note-label": "Nota (opcional)", "entry-button": "Registrar", "more-entries": "Ver más movimientos",
    late_finance: "Financiación registrada con retraso", finance_reversal:"Reverso de financiación",
    late_finance_reversal:"Reverso de financiación tardío", recordedOn:"Registrado el",
    "notice-title": "Avisos del diario", lateRecord: "Registro tardío del",
    "cashier-title": "Caja", income: "Ingreso", expense: "Egreso", ready: "Movimiento guardado.",
    invalid: "Revisa el importe, la cuenta y el rubro.", late: "Indica por qué el registro es tardío.",
    error: "No se pudo completar la operación. Puedes volver a intentar.",
    empty: "Este espacio todavía no tiene cuentas y rubros para registrar.",
  },
  en: {
    "recent-title": "Recent transactions", "recent-empty": "No transactions in this period yet.",
    "recent-open": "View journal", "overview-report": "Report",
    "book-label": "Workspace", "journal-title": "Journal for the last 30 days",
    "income-label": "Income for the period", "expense-label": "Expenses for the period",
    "report-title": "Report by category", "report-from-label": "From", "report-to-label": "Through",
    "report-category-heading": "Category", "report-income-heading": "Income", "report-expense-heading": "Expenses",
    "report-net-heading": "Net", "report-count-heading": "Transactions",
    "report-date-heading": "Effective date", "report-kind-heading": "Type", "report-detail-category-heading": "Category",
    "report-amount-heading": "Amount", "report-payment-heading": "Payment method",
    "report-notes-heading": "Notes and changes", "report-recorded-heading": "Recorded (UTC)",
    "history-import-title": "Import historical CSV", "history-import-help": "Use a UTF-8 CSV with up to 100 income or expense entries. For kind, use income or expense. For payment_method, choose cash, transfer, deposit, credit_card, debit_card, card, other or unspecified. Amounts can use a comma or a decimal point. Download the template, review the preview, and confirm within 15 minutes. Each project allows up to 10 active previews. Currency must match the project, and each account/category must match its catalog.",
    "import-duplicate-notice": "For new batches, Finansas detects a full match even if you reorder the rows. For older imports or files with only some rows in common, check Recent imports and the journal before confirming to avoid counting amounts twice.",
    "import-history-title": "Recent imports", importHistoryEmpty: "There are no imports yet.",
    importHistoryLoading: "Loading history…", importHistoryError: "Could not load import history.",
    importHistoryPending: "Waiting for confirmation",
    importHistoryApplied: "Imported", importHistoryExpired: "Preview expired", importHistoryRows: "rows",
    importHistoryCreated: "Previewed by", importHistoryAppliedBy: "Confirmed by", importHistoryBatch: "Batch",
    "import-file-label": "CSV file", "import-template-button": "Download CSV template",
    "import-preview-button": "Validate and preview", "import-confirm-button": "Import transactions",
    "import-row-heading": "Row", "import-date-heading": "Date", "import-kind-heading": "Type",
    "import-amount-heading": "Amount", "import-category-heading": "Category", "import-note-heading": "Note",
    "report-run": "Generate report", reportNote: "Includes income and expenses net of reversals; internal transfers are excluded.",
    reportIncome: "Income", reportExpense: "Expenses", reportNet: "Net", reportCount: "Transactions",
    reportCategory: "Category", reportPeriod: "Period", reportCurrency: "Currency", reportBook: "Project", reportType: "Category type",
    reportDetail: "Transaction details", reportDate: "Effective date", reportMovementType: "Type", reportAmount: "Amount", reportPayment: "Payment method",
    reportAttendance: "Professional visit",
    supplierLabel: "Supplier", supplierTitle:"Supplier spending", missingSupplier:"No supplier", purchases:"Purchases", refunds:"Reversals", reportNotes: "Notes and changes", reportRecorded: "Recorded (UTC)", reportUnspecified: "Unclassified", reportReversal: "Reversal of",
    reportImported: "CSV import · batch",
    reportImportRow: "row",
    importChooseFile: "Choose a CSV file.", importPreviewReady: "Preview is valid. No transactions have been saved.",
    importAlready: "This batch was already imported. No transactions were duplicated.",
    importRefreshFailed: "The file was imported. Reopen this space to refresh the summary.",
    importDone: "Transactions imported. Their source rows and notes remain available for audit.",
    importInvalid: "Fix the marked rows and preview the file again.",
    importError: "Could not validate the file. Check its format and try again.",
    importPreviewLimit: "This project already has 10 pending previews. Wait 15 minutes for them to expire, then try again.",
    importCsvTooLarge: "The CSV exceeds the 32 KB limit.", importCsvHeader: "Review the CSV template headers.",
    importCsvColumns: "A row has a different number of columns than the header.", importCsvQuote: "Quotes are unclosed or misplaced.",
    importRowLimit: "The file can contain up to 100 transactions.", importEmpty: "The template has no transactions.",
    importExpired: "The preview expired. Select the file and validate it again.",
    importLegacyOrder: "An earlier preview has the same rows. Use the original file order and check the import history.",
    importMismatch: "The file changed after preview. Validate it again.",
    importFieldError: "Row {row}: review {field} ({code}).",
    importFieldDate: "date", importFieldKind: "type", importFieldCurrency: "currency", importFieldAmount: "amount",
    importFieldPayment: "payment method", importFieldCash: "account", importFieldCategory: "category", importFieldNote: "note",
    importFieldLateReason: "late reason", importErrDate: "Invalid date.", importErrFuture: "Future dates are not accepted.",
    importErrKind: "Invalid type; use income or expense.", importErrCurrency: "Currency does not match the project.",
    importErrAmount: "Invalid amount for this currency or outside the limit.", importErrPayment: "Invalid payment method.",
    importErrCashRequired: "Choose a cash account.", importErrCashMissing: "The account does not exist or is archived.",
    importErrCashAmbiguous: "More than one account has this name.", importErrCategoryRequired: "Choose a category.",
    importErrCategoryMissing: "The category is missing, archived, or has the wrong type.",
    importErrCategoryAmbiguous: "More than one category has this name.", importErrLate: "Earlier dates need a reason of at least 3 characters.",
    importErrNote: "The note exceeds 500 characters.", importErrLateLength: "The reason exceeds 500 characters.",
    importErrLimit: "The file can contain up to 100 rows.", importErrCatalog: "Too many accounts or categories to resolve this file.",
    importErrGeneric: "Invalid row.",
    reportTotalIncome: "Total income", reportTotalExpense: "Total expenses", reportTotalNet: "Period net",
    chartLoading: "Preparing charts…", chartEmpty: "No transactions to chart. Change the dates and run the report.",
    reportEmpty: "There are no transactions in this period.", reportReady: "Report updated.",
    reportInvalid: "Review the date range; it must be no longer than 366 days.", reportError: "Could not generate the report.",
    reportLimit: "More than 1,000 categories with activity or transactions in this period. Narrow the date range to generate the report.",
    "report-download-csv": "Download CSV", "report-download-xlsx": "Download Excel (.xlsx)", "report-download-pdf": "Download PDF",
    reportTitle: "Finance report", reportFile: "finance-report",
    reportRefund:"Refund", reportKindIncome: "Income", reportKindExpense: "Expense",
    "kind-label": "Transaction", "cash-label": "Account", "category-label": "Category",
    "amount-label": "Amount", "date-label": "Effective date", "reason-label": "Reason for late entry",
    "method-label": "Payment method", "mixed-label": "Add a second payment", "second-payment-label": "Second payment",
    "second-account-label": "Account", "second-method-label": "Method", "second-amount-label": "Second payment amount",
    "attendance-record-label": "Mark this income as a professional visit",
    attendanceRecordHelp: "Enter one income per visit. Use cash, transfer, bank deposit, credit or debit card, or other. All payments go to this cash account. Do not enter patient names or clinical details.",
    attendanceInvalid: "To itemize a visit, record income with explicit payment methods to the selected cash account.",
    own_card_accrual: "Own credit card · no cash movement",
    cash: "Cash", card: "Unspecified card", deposit: "Bank deposit", credit_card: "Credit card", debit_card: "Debit card", transfer: "Transfer", other: "Other",
    closureReport: "Generate report for this close",
    transfer_after_close:"Internal transfer after close for",finance_after_close:"Financing transaction after close for",
    "closure-note-label":"Closing note", late_closure:"Late close for", cash_activity:"Cash activity updated for", entry_after_close:"Transaction after close for",
    cash_delivery:"Cash handed over in Reception on", drawer_difference:"Drawer discrepancy in Reception on",
    "closure-title": "Individual or shift close", "closure-account-label": "Cash account", "closure-view": "View saved close",
    closureGeneral: "Entire project", closureShift: "My transactions", internalCash: "Net internal cash transfers",
    closureMissing: "There is no saved close for this selection.", closureLoaded: "Saved close.", "closure-date-label": "Closing date", "opening-cash-label": "Opening cash",
    "counted-cash-label": "Counted cash", "closure-reason-label": "Reason for late close", "closure-button": "Record cash close",
    expected: "Expected cash", counted: "Counted cash", difference: "Difference",
    closeSaved: "Cash close saved.", closeExists: "A cash close already exists for this date.",
    incomplete: "Some payments have no method. Expected cash may be incomplete.",
    laterEntries: "Some transactions were recorded after this close.",
    "transfer-title": "Transfer between accounts", "transfer-from-label": "From", "transfer-to-label": "To",
    "transfer-amount-label": "Amount", "transfer-date-label": "Effective date", "transfer-reason-label": "Reason for late entry",
    "transfer-note-label": "Note", "transfer-button": "Save transfer", transferSaved: "Transfer saved.",
    transferInvalid: "Review the accounts and amount.", transferError: "The transfer could not be saved.",
    transferLate: "Explain why this transfer has an earlier effective date.",
    "reconciliation-title": "Reconcile an account", "reconciliation-account-label": "Account",
    "reconciliation-start-label": "Period start", "reconciliation-end-label": "Period end",
    "statement-opening-label": "Statement opening balance", "statement-closing-label": "Statement closing balance",
    "reconciliation-note-label": "Note", "reconciliation-button": "Save reconciliation",
    reconciliationSaved: "Reconciliation saved.", reconciliationInvalid: "Review the balances and dates.",
    reconciliationError: "The reconciliation could not be saved.", reconciliationDifference: "Difference",
    reconciliationLedger: "Ledger movement", reconciliationStatement: "Statement movement",
    reconciliationLater: "Later movements were recorded; review this reconciliation again.",
    reconciliationMatch: "The movements match.", reconciliationVariance: "There is a difference to investigate.",
    transferPrefix: "Transfer", transferFrom: "From", transferTo: "to",
    reverseAction: "Reverse entry", reverseReason: "Correction reason", reverseDate: "Reversal date",
    syncBeforeClose:"Connect and sync your local register before closing.",
    reasonShort: "Explain the correction in at least three characters.",
    savedReload: "Saved. Refresh to see the transaction. Do not enter it again.",
    unconfirmed: "Result unknown. Check your transactions before retrying.",
    reverseButton: "Save reversal", reverseSaved: "Reversal saved.", reversed: "Entry reversed",
    reversal: "Reversal of", reversalConflict: "This entry already has a reversal.",
    visitProtected:"Invoiced or rescheduled visit. Open Visits → Correct, refund or reschedule.",
    visit_discard:"Code discarded without refund on",visit_method:"Payment method correction on",visit_refund:"Visit refunded on",visit_defer:"Rescheduled visit on",
    linkedBalance: "Cannot reverse. Check the original date, remaining change credit and stock on hand.",
    changeConflict: "Check the change reference and outstanding balance for this account before trying again.",
    invalidChange: "Check the amount of change and the reference. Use a single cash payment.",
    supplyConflict: "Visit not saved. Refresh supplies and check quantities.",
    invalidPurchase: "Check that the product is active and the quantity is positive, with up to three decimal places.",
    "note-label": "Note", "entry-button": "Save transaction", "more-entries": "Show more transactions",
    late_finance: "Late financing entry", finance_reversal:"Financing reversal",
    late_finance_reversal:"Late financing reversal", recordedOn:"Recorded on",
    "notice-title": "Journal notices", lateRecord: "Late entry dated",
    "cashier-title": "Cash desk", income: "Income", expense: "Expense", ready: "Transaction saved.",
    invalid: "Review the amount, account and category.", late: "Enter the reason for the late entry.",
    error: "The request could not be completed. You can try again.",
    empty: "This workspace has no accounts and categories for recording transactions.",
  },
};

const importErrorKeys = {
  INVALID_DATE: "importErrDate", FUTURE_ENTRY: "importErrFuture", INVALID_KIND: "importErrKind",
  CURRENCY_MISMATCH: "importErrCurrency", INVALID_AMOUNT: "importErrAmount", INVALID_PAYMENT_METHOD: "importErrPayment",
  CASH_ACCOUNT_REQUIRED: "importErrCashRequired", CASH_ACCOUNT_NOT_FOUND: "importErrCashMissing", AMBIGUOUS_ACCOUNT: "importErrCashAmbiguous",
  CATEGORY_REQUIRED: "importErrCategoryRequired", CATEGORY_NOT_FOUND: "importErrCategoryMissing", AMBIGUOUS_CATEGORY: "importErrCategoryAmbiguous",
  NOTE_TOO_LONG: "importErrNote", LATE_REASON_TOO_LONG: "importErrLateLength", LATE_REASON_REQUIRED: "importErrLate",
  IMPORT_ROW_LIMIT: "importErrLimit", IMPORT_CATALOG_LIMIT: "importErrCatalog",
};

const importFieldKeys = {
  date: "importFieldDate", kind: "importFieldKind", currency: "importFieldCurrency", amount: "importFieldAmount",
  payment_method: "importFieldPayment", cash_account: "importFieldCash", category: "importFieldCategory",
  note: "importFieldNote", late_reason: "importFieldLateReason",
};

function dayInZone(zone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en", { timeZone: zone, year: "numeric",
    month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map(part => [part.type, part.value]));
  return parts.year + "-" + parts.month + "-" + parts.day;
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}

function selectItems(select, items) {
  select.replaceChildren(...items.map(item => new Option(item.name, item.id)));
}

function minorDigits(currency) {
  return currencyDigits(currency);
}

export function parseAmount(text, currency, zeroAllowed = false) {
  const match = /^(\d+)(?:[.,](\d+))?$/.exec(text.trim());
  if (!match) return null;
  const digits = minorDigits(currency);
  if ((match[2]?.length ?? 0) > digits) return null;
  const amount = BigInt(match[1] + (match[2] ?? "").padEnd(digits, "0"));
  return (zeroAllowed || amount > 0n) && amount <= 1_000_000_000_000n ? String(amount) : null;
}

function parseSignedAmount(text, currency) {
  const normalized = text.trim();
  const negative = normalized.startsWith("-");
  const value = parseAmount(negative ? normalized.slice(1) : normalized, currency, true);
  if (value === null) return null;
  return negative && value !== "0" ? "-" + value : value;
}

export function formatAmount(minor, locale, currency) {
  const scale = 10n ** BigInt(minorDigits(currency));
  const value = BigInt(minor);
  const remainder = value < 0n ? -(value % scale) : value % scale;
  const fraction = remainder.toString().padStart(minorDigits(currency), "0");
  return new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "code",
    minimumFractionDigits: minorDigits(currency), maximumFractionDigits: minorDigits(currency) })
    .formatToParts(value < 0n && value / scale === 0n ? -0 : value / scale)
    .map(part => part.type === "fraction" ? fraction : part.value)
    .join("");
}

function entryError(code) {
  switch (code) {
    case "LATE_REASON_REQUIRED": return "late";
    case "INVALID_ATTENDANCE_PAYMENT_SPLIT": return "attendanceInvalid";
    case "CHANGE_CONFLICT": return "changeConflict";
    case "INVALID_CHANGE": return "invalidChange";
    case "SUPPLY_CONFLICT": case "INVALID_SUPPLIES": return "supplyConflict";
    case "INVALID_PURCHASE": return "invalidPurchase";
    case "VISIT_PROTECTED": return "visitProtected";
    case "LINKED_BALANCE_CONFLICT": return "linkedBalance";
    default: return "error";
  }
}

export function createJournal(locale,hasPending=()=>false,steps,session) {
  const fees = createFees(locale);
  const cashCut = createCashCut(locale);
  const cashActivity = createCashActivity(locale,cashCut.changed);
  const pane = document.querySelector("#journal");
  function routed(target){
    return !document.dispatchEvent(new CustomEvent("open-screen",{cancelable:true,detail:{target}}));
  }
  document.querySelector("#recent-open").addEventListener("click", () => {
    const list = document.querySelector("#entries");
    if(routed(list))return;
    list.focus({ preventScroll:true });
    list.scrollIntoView({ block:"start" });
  });
  document.querySelector("#overview-report").addEventListener("click", () => {
    if(routed(reportPanel))return;
    reportPanel.open = true;
    reportPanel.querySelector("summary").focus({ preventScroll:true });
    reportPanel.scrollIntoView({ block:"start" });
  });
  const form = document.querySelector("#entry");
  const reportPanel = document.querySelector("#report-panel");
  const reportForm = document.querySelector("#report-form");
  const reportDownloadCsv = document.querySelector("#report-download-csv");
  const reportDownloadXlsx = document.querySelector("#report-download-xlsx");
  const reportDownloadPdf = document.querySelector("#report-download-pdf");
  const reportTransactionPanel = document.querySelector("#report-transaction-panel");
  const importPanel = document.querySelector("#history-import-panel");
  const importFile = document.querySelector("#import-file");
  const importPreviewButton = document.querySelector("#import-preview-button");
  const importConfirmButton = document.querySelector("#import-confirm-button");
  const importNotice = document.createElement("p");
  importNotice.id = "import-duplicate-notice";
  document.querySelector("#history-import-help").after(importNotice);
  importConfirmButton.setAttribute("aria-describedby", importNotice.id);
  const fields = form.elements;
  const cashHint = document.createElement("span");
  cashHint.id = "cashier-choice";
  cashHint.setAttribute("role", "status");
  fields.cash.parentElement.after(cashHint);
  const cashReview = document.createElement("strong");
  cashReview.id = "cashier-review";
  document.querySelector("#entry-button").before(cashReview);
  const quick = createCashierQuick(form, locale, parseAmount, formatAmount);
  const drawer = createReception({locale,route,parseAmount,formatAmount,hasPending,form});
  const daily=createDailyHome({locale,route,formatAmount,dayInZone,hasPending,session,drawer,
    reconcile(date,rows){
      // Compare like-for-like first pages, including any reversal made by another operator.
      const existing=entries.filter(item=>item.effectiveDate===date);
      if(filter.to===date && Math.min(existing.length,50)===rows.length &&
        rows.every((row,i)=>row.id===existing[i].id && row.reversedByEntryId===existing[i].reversedByEntryId))return;
      return sync(session?.(),true,true);
    },
    methodName:key=>copy[locale()][key]});
  const notebook=createCashNotebook({form,locale,route,formatAmount,dayInZone,hasPending,
    methodName:key=>copy[locale()][key]});
  let multipleCash = false;
  let secondChosen = false;

  function renderCashChoice() {
    const es = locale() === "es";
    const selected = fields.cash.selectedOptions[0];
    cashHint.hidden = !multipleCash;
    cashReview.hidden = !multipleCash || !fields.cash.value;
    if (!multipleCash) {
      cashHint.textContent = cashReview.textContent = "";
      fields.cash.removeAttribute("aria-describedby");
      document.querySelector("#entry-button").removeAttribute("aria-describedby");
      return;
    }
    fields.cash.setAttribute("aria-describedby", cashHint.id);
    document.querySelector("#entry-button").setAttribute("aria-describedby", cashReview.id);
    fields.cash.options[0].textContent = es ? "Elige una caja" : "Choose a cash account";
    document.querySelector("#cash-label").textContent = es ? "Caja o profesional" : "Cash account or professional";
    cashHint.textContent = fields.cash.value ?
      (es ? "Caja seleccionada: " : "Selected account: ") + selected.textContent :
      (es ? "Elige la caja de esta operación. Para otra persona, cambia de caja antes de registrar." :
        "Choose the account for this transaction. Switch accounts before recording for another person.");
    const split = fields.mixed.checked && fields.secondAccount.value !== fields.cash.value;
    cashReview.textContent = !fields.cash.value ? "" : split ?
      (es ? "Primer pago: " : "First payment: ") + selected.textContent +
      (es ? " · Segundo pago: " : " · Second payment: ") + fields.secondAccount.selectedOptions[0].textContent :
      (es ? "Registrar en: " : "Save to: ") + selected.textContent;
  }
  // Only submitting this form may clear the draft (materials, change and purchases).
  // A correction, redemption or settlement in another screen just refreshes the records.
  function ledgerChanged(){
    form.dispatchEvent(new Event("ledger-changed"));
    cashCut.changed();
  }
  form.addEventListener("visit-changed",async({detail})=>{
    const opened=book;
    if(!opened)return;
    invalidateReport();
    ledgerChanged();
    if(detail?.stock)inventory.changed();
    try{await refresh(opened);}catch{if(opened===book)message="error";}
    if(book===opened)render();
  });
  const budgets = createBudgets(locale, parseAmount, formatAmount, route);
  const reminders=cardReminders(locale,formatAmount,route);
  const financeContracts = createFinanceContracts(locale,parseAmount,formatAmount,route,() => {
    invalidateReport();
    cashCut.changed();
    reminders.refresh();
    const opened = book;
    if (opened) void refresh(opened).catch(() => { if (book === opened) { message = "error"; render(); } });
  });
  const loanSchedule=createLoanSchedule(locale,parseAmount,formatAmount);
  const financePreview = createFinancePreview(locale,parseAmount,formatAmount);
  const invoiceInbox = createInvoiceInbox(locale,formatAmount,route);
  const inventory = createInventory(locale, route, parseAmount);
  const supplies = createVisitSupplies(form,locale,route);
  const outlook = createOutlook(locale, formatAmount, route, parseAmount);
  const savings = createSavings(locale, parseAmount, formatAmount, route, () => outlook.refresh());
  const statement=createStatement(locale,route,formatAmount);
  const trial = createTrialBalance(locale,formatAmount,route);
  const obligations = createObligations(locale, parseAmount, formatAmount, route, () => { outlook.refresh(); agenda.refresh(); reminders.refresh(); });
  const agenda = createAgenda(locale, formatAmount, route, date => {
    routed(reportPanel);
    reportPanel.open = true;
    reportForm.elements.from.value = date;
    reportForm.elements.to.value = date;
    reportForm.requestSubmit();
    reportPanel.querySelector("summary").focus();
  });
  const more = document.querySelector("#more-entries");
  const searchPanel=document.getElementById("journal-search");
  const query=document.getElementById("journal-query");
  const clearQuery=document.getElementById("journal-clear");
  const fold=text=>text.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"");
  function filterEntries(){
    const es=locale()==="es";
    const terms=fold(query.value.trim()).split(/\s+/).filter(Boolean);
    const items=document.getElementById("entries").children;
    let matches=0;
    for(const item of items){
      // Never read a reversal draft, search only the confirmed entry description.
      const text=terms.length?fold(item.firstElementChild.textContent):"";
      item.hidden=!terms.every(term=>text.includes(term));
      if(!item.hidden)matches++;
    }
    clearQuery.hidden=!query.value;
    const count=es?`Coincidencias en los movimientos cargados: ${matches} de ${items.length}.`:
      `Matches in loaded transactions: ${matches} of ${items.length}.`;
    const hint=next?(es?" Pulsa Ver más movimientos para ampliar la búsqueda.":" Select Show more transactions to search further."):"";
    searchPanel.querySelector("p").textContent=terms.length?count+hint:"";
  }
  query.addEventListener("input",filterEntries);
  clearQuery.onclick=()=>{query.value="";filterEntries();query.focus();};
  document.addEventListener("screen-changed",({detail})=>{
    if(detail.id!=="entries"&&query.value){query.value="";filterEntries();}
  });
  const closurePanel = document.querySelector("#closure-panel");
  const shifts=createShifts(closurePanel,get,formatAmount,copy);
  const closureForm = document.querySelector("#closure-form");
  const closureReport = document.querySelector("#closure-report");
  let closureRequest = 0;
  const transferPanel = document.querySelector("#transfer-panel");
  const transferForm = document.querySelector("#transfer-form");
  const reconciliationPanel = document.querySelector("#reconciliation-panel");
  const reconciliationForm = document.querySelector("#reconciliation-form");
  let closure;
  let closeMessage;
  let transfers = [];
  let transferMessage;
  let reconciliationSnapshot;
  let reconciliations = [];
  let reconciliationMessage;
  let transferPending;
  let reconciliationPending;
  const reversalPending = new Map();
  let book;
  let accounts = [];
  let entries = [];
  let notices = [];
  let totals;
  let report;
  let reportMessage;
  let reportRevision = 0;
  let reportController;
  function invalidateReport() {
    reportRevision++;
    reportController?.abort();
    reportController = undefined;
    report = undefined;
  }
  const showExpenses = createExpenseAnalysis(parseAmount, formatAmount);
  let importMessage;
  let importErrors = [];
  let importRows = [];
  let importHistory = [];
  let importHistoryError = false;
  let importHistoryLoading = false;
  let pendingImport;
  let importBusy = false;
  let importGeneration = 0;
  let message;
  let pending;
  let next;
  let submitting = false;
  let filter,serverRevision,refreshTurn=0;

  function route(resource, extra = {}) {
    return "/api/v1/books/" + encodeURIComponent(book.id) + "/" + resource + "?" +
      new URLSearchParams({ familyId: book.familyId, ...extra });
  }

  async function get(resource, extra) {
    const response = await fetch(route(resource, extra));
    if (!response.ok) throw new Error();
    return response.json();
  }

  async function refreshImportHistory(opened = book) {
    if (!opened || !["owner", "administrator"].includes(opened.role)) {
      importHistory = [];
      return;
    }
    importHistoryLoading = true;
    importHistoryError = false;
    render();
    try {
      const data = await get("imports");
      if (opened === book) importHistory = data.imports;
    } catch {
      if (opened === book) importHistoryError = true;
    } finally {
      if (opened === book) {
        importHistoryLoading = false;
        render();
      }
    }
  }

  async function submitReversal(entry, reversalForm) {
    if (!book) return;
    const opened = book;
    const status=reversalForm.querySelector("[role=status]");
    status.textContent="";
    const values = new FormData(reversalForm);
    const payload = JSON.stringify({ effectiveDate: values.get("date"), reason: values.get("reason") });
    if (String(values.get("reason") ?? "").trim().length < 3) {
      status.textContent=copy[locale()].reasonShort;
      return;
    }
    let pendingReversal = reversalPending.get(entry.id);
    if (pendingReversal?.payload !== payload) {
      pendingReversal = { payload, key: crypto.randomUUID() };
      reversalPending.set(entry.id, pendingReversal);
    }
    const button = reversalForm.querySelector("button[type=submit]");
    button.disabled = true;
    let confirmed=false;
    try {
      const response = await fetch(route("entries/" + encodeURIComponent(entry.id) + "/reverse"), {
        method: "POST", headers: { "content-type": "application/json", "idempotency-key": pendingReversal.key }, body: payload,
      });
      const result = await response.json();
      if (opened !== book) return;
      if (response.status===201 && result.entry?.id) {
        confirmed=true;
        reversalPending.delete(entry.id);
        invalidateReport();
        ledgerChanged();
        showSaved(copy[locale()].reverseSaved,formatAmount(entry.amountMinor,locale(),opened.currency));
        try {
          await refresh(opened);
        } catch {
          // The write is final even when the following read fails.
          if(opened===book)status.textContent=copy[locale()].savedReload;
          return;
        }
        if(opened===book)render();
        return;
      }
      const key=result.code==="ENTRY_ALREADY_REVERSED"?"reversalConflict":entryError(result.code);
      status.textContent=copy[locale()][key==="error"?"unconfirmed":key];
    } catch {
      if (opened===book)status.textContent=copy[locale()].unconfirmed;
    } finally {
      if(!confirmed)button.disabled=false;
    }
  }

  async function refreshTransfers(opened = book) {
    if (!opened || !["owner", "administrator"].includes(opened.role)) return;
    const data = await get("transfers", filter);
    if (opened === book) transfers = data.transfers;
  }

  async function refreshReconciliations(accountId, opened = book) {
    if (!opened || !accountId || !["owner", "administrator"].includes(opened.role)) {
      reconciliations = [];
      return;
    }
    const data = await get("accounts/" + encodeURIComponent(accountId) + "/reconciliations");
    if (opened === book && reconciliationForm.elements.account.value === accountId) {
      reconciliations = data.reconciliations;
      if (reconciliationSnapshot?.accountId === accountId) {
        reconciliationSnapshot = reconciliations.find(item => item.id === reconciliationSnapshot.id) ?? reconciliationSnapshot;
      }
    }
  }

  // The summary already covers the entire filtered period. Do not derive a
  // trend from the (partial) journal page or request extra rows for this chart.
  function renderFlowChart(summary) {
    const cards = document.querySelector("#overview > .totals");
    let chart = document.getElementById("flow-comparison");
    if (!summary) {
      chart?.remove();
      return;
    }
    if (!chart) {
      chart = document.createElement("section");
      chart.id = "flow-comparison";
      chart.setAttribute("aria-labelledby", "flow-title");
      cards.after(chart);
    }
    const es = locale() === "es";
    const income = BigInt(summary.incomeMinor);
    const expense = BigInt(summary.expenseMinor);
    const title = document.createElement("h3");
    title.id = "flow-title";
    title.textContent = es ? "Ingresos y egresos" : "Income and expenses";
    const note = document.createElement("p");
    const empty = !income && !expense;
    if (income < 0n || expense < 0n) {
      // Negative category totals can arise from reversals in another period.
      note.textContent = es ? "Hay importes negativos. Revisa los ajustes del período en el diario." :
        "Negative totals detected. Check period adjustments in the journal.";
      chart.replaceChildren(title,note);
      return;
    }
    if (empty) {
      note.textContent = es ? "Sin importes que comparar en este período." : "No amounts to compare this period.";
    } else if (!income) {
      note.textContent = es ? "Hay egresos sin ingresos en este período." : "Expenses with no income this period.";
    } else {
      const tenths = (expense * 1000n + income / 2n) / income;
      const ratio = new Intl.NumberFormat(locale(), {style:"percent", maximumFractionDigits:1})
        .format(Number(tenths) / 1000);
      note.textContent = es ? "Egresos sobre ingresos · "+ratio : "Expenses as a share of income · "+ratio;
    }
    const max = income > expense ? income : expense;
    const bars = [income,expense].map((value,index)=>{
      const row = document.createElement("div");
      row.className = index ? "flow-expense" : "flow-income";
      row.setAttribute("aria-hidden","true"); // Exact amounts are in the cards above.
      const label = document.createElement("span");
      label.textContent = es ? ["Ingresos","Egresos"][index] : ["Income","Expenses"][index];
      const track = document.createElementNS("http://www.w3.org/2000/svg","svg");
      track.setAttribute("width","100%");
      track.setAttribute("height","12");
      const bar = document.createElementNS(track.namespaceURI,"rect");
      bar.setAttribute("width",(max ? Number(value * 10000n / max) / 100 : 0)+"%");
      bar.setAttribute("height","12");
      bar.setAttribute("rx","6");
      bar.setAttribute("fill","currentColor");
      track.append(bar);
      row.append(label,track);
      return row;
    });
    chart.replaceChildren(title,note,...bars);
  }

  function render() {
    budgets.render();
    savings.render();
    outlook.render();
    invoiceInbox.render();
    inventory.render();
    financeContracts.render();
    reminders.render();
    financePreview.render();
    loanSchedule.render();
    obligations.render();
    trial.render();
    statement.render();
    agenda.render();
    cashActivity.render();
    cashCut.render();
    fees.render();
    const words = copy[locale()];
    for (const [id, label] of Object.entries(words)) {
      const element = document.getElementById(id);
      if (element) element.textContent = label;
    }
    fields.kind.options[0].textContent = words.expense;
    fields.kind.options[1].textContent = words.income;
    pane.hidden = !book;
    const manager = ["owner", "administrator"].includes(book?.role);
    const display = value => book && value != null ? formatAmount(value, locale(), book.currency) : "";
    importPanel.hidden = !manager;
    document.querySelector("#import-history-panel").hidden = !manager;
    document.querySelector("#import-history-status").textContent = importHistoryLoading ? words.importHistoryLoading :
      importHistoryError ? words.importHistoryError : importHistory.length ? "" : words.importHistoryEmpty;
    document.querySelector("#import-history-list").replaceChildren(...importHistory.map(batch => {
      const item = document.createElement("li");
      const expired = batch.status === "preview" && batch.expiresAt <= Date.now();
      const state = expired ? words.importHistoryExpired : batch.status === "applied" ? words.importHistoryApplied : words.importHistoryPending;
      const timestamp = value => value ? new Intl.DateTimeFormat(locale() === "es" ? "es-EC" : "en-US",
        { dateStyle: "short", timeStyle: "short" }).format(new Date(value)) : "";
      item.textContent = [words.importHistoryBatch + " " + batch.id, batch.rowCount + " " + words.importHistoryRows, state,
        words.importHistoryCreated + " " + batch.createdBy + " · " + timestamp(batch.createdAt),
        batch.appliedAt && words.importHistoryAppliedBy + " " + batch.appliedBy + " · " + timestamp(batch.appliedAt)].filter(Boolean).join(" · ");
      return item;
    }));
    document.querySelector("#import-status").textContent = importMessage ? words[importMessage] : "";
    document.querySelector("#import-errors").replaceChildren(...importErrors.map(item => {
      const error = document.createElement("li");
      const field = words[importFieldKeys[item.field]] ?? item.field;
      const code = words[importErrorKeys[item.code]] ?? words.importErrGeneric;
      error.textContent = words.importFieldError.replace("{row}", String(item.rowNumber + 1))
        .replace("{field}", field).replace("{code}", code);
      return error;
    }));
    document.querySelector("#import-preview-table").hidden = !importRows.length;
    importFile.disabled = importBusy;
    importPreviewButton.disabled = importBusy;
    importConfirmButton.disabled = !pendingImport || importBusy;
    document.querySelector("#import-preview-rows").replaceChildren(...importRows.map(item => {
      const row = document.createElement("tr");
      const values = [item.rowNumber + 1, item.effectiveDate, words[item.kind], display(item.amountMinor), item.categoryName, item.note];
      row.append(...values.map(value => {
        const cell = document.createElement("td");
        cell.textContent = String(value ?? "");
        return cell;
      }));
      return row;
    }));
    transferPanel.hidden = !manager || !accounts.filter(account => account.kind === "cash").length || accounts.filter(account => account.kind === "cash").length < 2;
    reconciliationPanel.hidden = !manager || !accounts.some(account => account.kind === "cash");
    closureReport.textContent = words.closureReport;
    closureReport.hidden = !closure?.accountId;
    const allCash = closureForm.elements.account.options[0];
    if (allCash) allCash.textContent = words[book?.role === "cashier" ? "closureShift" : "closureGeneral"];
    closurePanel.hidden = !book || !["owner", "administrator", "cashier"].includes(book.role);
    shifts.render(book,locale(),book ? dayInZone(book.timeZone) : "");
    document.querySelector("#second-payment").hidden = !fields.mixed.checked;
    const attendanceRecord = fields.kind.value === "income";
    const cardWarning = document.querySelector("#card-warning");
    cardWarning.hidden = attendanceRecord || !(fields.method.value === "credit_card" ||
      (fields.mixed.checked && fields.secondMethod.value === "credit_card"));
    cardWarning.textContent = cardWarning.hidden ? "" : locale()==="es" ?
      "Este egreso descuenta dinero de la cuenta seleccionada. Si la compra queda pendiente en tu tarjeta, regístrala solo en Financiación → Movimientos → Compra cuando esté habilitada." :
      "This expense reduces the selected account balance. For an outstanding purchase on your own card, record it only under Financing → Transactions → Purchase when enabled.";
    document.querySelector("#attendance-record-row").hidden = !attendanceRecord;
    document.querySelector("#attendance-record-help").hidden = !attendanceRecord;
    document.querySelector("#attendance-record-help").textContent = words.attendanceRecordHelp;
    fields.secondAccount.disabled = Boolean(fields.attendanceRecord.checked);
    if (fields.attendanceRecord.checked) fields.secondAccount.value = fields.cash.value;
    for (const select of [fields.method, fields.secondMethod]) {
      for (const option of select.options) option.textContent = words[option.value];
    }
    supplies.render(book);
    renderCashChoice();
    const cashier = book?.role === "cashier";
    document.querySelector("#overview").hidden = !book || cashier || !totals;
    renderFlowChart(!book || cashier ? null : totals);
    document.getElementById("fee-summary")?.remove();
    if(totals?.fees&&book?.kind==="project"&&["owner","administrator"].includes(book.role)){
      const box=document.createElement("article");
      box.id="fee-summary";
      const wording=locale()==="es"?["Resultado del período con honorarios aprobados","Pendiente de pago acumulado","Anticipos disponibles","Solo incluye liquidaciones aprobadas. Los pagos se descuentan una vez."]:
        ["Period result with approved fees","Outstanding across all dates","Available advances","Only approved settlements are included. Payments count once."];
      for(const [index,key] of ["adjusted","due","advance"].entries()){
        const item=document.createElement(index?"p":"strong");
        item.textContent=wording[index]+" · "+display(totals.fees[key]);
        box.append(item);
      }
      box.append(document.createTextNode(wording[3]));
      document.querySelector("#overview > .totals").after(box);
    }
    document.querySelector("#net-label").textContent = words.reportTotalNet;
    document.querySelector("#net-total").textContent = display(totals?.netMinor);
    document.querySelector("#overview-period").textContent = totals ? new Intl.DateTimeFormat(locale(), {
      dateStyle:"medium", timeZone:"UTC",
    }).formatRange(new Date(filter.from), new Date(filter.to)) + " · " + book.currency : "";
    document.querySelector("#journal-title").textContent = cashier ? words["cashier-title"] : words["journal-title"];
    document.querySelector("#entry-status").textContent = message ? words[message] : "";
    document.querySelector("#transfer-status").textContent = transferMessage ? words[transferMessage] : "";
    document.querySelector("#transfers").replaceChildren(...transfers.map(transfer => {
      const item = document.createElement("li");
      item.textContent = [transfer.effectiveDate, words.transferPrefix, transfer.fromAccount, words.transferTo,
        transfer.toAccount, display(transfer.amountMinor), transfer.note, transfer.lateReason].filter(Boolean).join(" · ");
      return item;
    }));
    document.querySelector("#reconciliation-status").textContent = reconciliationMessage ? words[reconciliationMessage] : "";
    document.querySelector("#reconciliation-receipt").replaceChildren(...(reconciliationSnapshot ? [
      ["reconciliationLedger", reconciliationSnapshot.ledgerNetMinor],
      ["reconciliationStatement", String(BigInt(reconciliationSnapshot.statementClosingMinor) - BigInt(reconciliationSnapshot.statementOpeningMinor))],
      ["reconciliationDifference", reconciliationSnapshot.varianceMinor],
    ].flatMap(([label, value]) => {
      const term = document.createElement("dt");
      const definition = document.createElement("dd");
      term.textContent = words[label];
      definition.textContent = display(value);
      return [term, definition];
    }) : []));
    document.querySelector("#reconciliation-health").textContent = reconciliationSnapshot ?
      (reconciliationSnapshot.laterMovements > 0 ? words.reconciliationLater :
        reconciliationSnapshot.varianceMinor === "0" ? words.reconciliationMatch : words.reconciliationVariance) : "";
    document.querySelector("#reconciliations").replaceChildren(...reconciliations.map(item => {
      const row = document.createElement("li");
      const statement = BigInt(item.statementClosingMinor) - BigInt(item.statementOpeningMinor);
      row.textContent = [item.periodStart + " — " + item.periodEnd, item.accountName,
        words.reconciliationDifference + ": " + display(item.varianceMinor),
        item.laterMovements > 0 ? words.reconciliationLater : statement === BigInt(item.ledgerNetMinor) ? words.reconciliationMatch : words.reconciliationVariance]
        .join(" · ");
      return row;
    }));
    document.querySelector("#closure-status").textContent = [
      closeMessage ? words[closeMessage] : "", closure && !closure.isComplete ? words.incomplete : "", closure?.laterEntries ? words.laterEntries : "",
    ].filter(Boolean).join(" ");
    document.querySelector("#closure-receipt").replaceChildren(...(closure ? [
      ["expected", closure.expectedCashMinor], ["counted", closure.countedCashMinor], ["difference", closure.differenceMinor],
      ...(closure.accountId ? [["internalCash", closure.internalCashNetMinor]] : []),
      ["transfer", closure.transferNetMinor], ["deposit", closure.depositNetMinor],
      ["credit_card", closure.creditCardNetMinor], ["debit_card", closure.debitCardNetMinor],
      ["card", closure.cardNetMinor], ["other", closure.otherNetMinor],
    ].flatMap(([label, value]) => {
      const term = document.createElement("dt");
      const definition = document.createElement("dd");
      term.textContent = words[label];
      definition.textContent = display(value);
      return [term, definition];
    }) : []));
    document.querySelector("#closure-receipt").append(...closeMetadata(closure,locale(),book?.timeZone));
    document.getElementById("closure-files").replaceChildren(...closureActions(closure,book,locale()));
    document.querySelector("#income-total").textContent = display(totals?.incomeMinor);
    document.querySelector("#expense-total").textContent = display(totals?.expenseMinor);
    showExpenses(report, locale());
    reportPanel.hidden = !book || book.role === "cashier";
    document.querySelector("#report-note").textContent = words.reportNote;
    document.querySelector("#report-status").textContent = reportMessage ? words[reportMessage] : "";
    const reportSummary = document.querySelector("#report-summary");
    reportSummary.replaceChildren(...(report ? [
      ["reportTotalIncome", report.incomeMinor], ["reportTotalExpense", report.expenseMinor], ["reportTotalNet", report.netMinor],
    ].flatMap(([label, value]) => {
      const term = document.createElement("dt");
      const definition = document.createElement("dd");
      term.textContent = words[label];
      definition.textContent = display(value);
      return [term, definition];
    }) : []));
    const visibleReport = reportPanel.hidden ? null : report;
    renderCategoryCharts(document.querySelector("#category-charts"),visibleReport,locale(),display);

    const supplierPanel = document.querySelector("#report-suppliers");
    const suppliers = supplierTotals(report?.transactions,words.missingSupplier);
    supplierPanel.hidden = !suppliers.length;
    supplierPanel.querySelector("summary").textContent = words.supplierTitle;
    supplierPanel.querySelector("ul").replaceChildren(...suppliers.map(supplier=>{
      const item = document.createElement("li");
      item.textContent = [supplier.name, words.purchases+" "+supplier.purchases, words.refunds+" "+supplier.reversals,
        words.reportNet+" "+display(supplier.netMinor)].join(" · ");
      return item;
    }));
    const reportBody = document.querySelector("#report-rows");
    reportBody.replaceChildren(...(report?.categories ?? []).map(category => {
      const row = document.createElement("tr");
      const name = document.createElement("th");
      name.scope = "row";
      name.textContent = category.name;
      const values = [display(category.incomeMinor), display(category.expenseMinor), display(category.netMinor), category.entryCount];
      row.append(name, ...values.map(value => {
        const cell = document.createElement("td");
        cell.textContent = value;
        return cell;
      }));
      return row;
    }));
    reportTransactionPanel.hidden = !report?.transactions?.length;
    document.querySelector("#report-transaction-summary").textContent = report ?
      words.reportDetail + " (" + (report.transactions?.length ?? 0) + ")" : words.reportDetail;
    document.querySelector("#report-transaction-rows").replaceChildren(...(report?.transactions ?? []).map(transaction => {
      const row = document.createElement("tr");
      if (transaction.isReversal) row.className = "is-reversal";
      const type = (transaction.financeOperation==="refund" ? (transaction.isReversal ? words.reportReversal+" " : "")+words.reportRefund : transaction.isReversal ? words.reportReversal + " " + words[transaction.kind] : words[transaction.kind]) +
        (transaction.attendanceRecord ? " · " + words.reportAttendance : "");
      const values = [transaction.effectiveDate, type + (transaction.isReversed ? " · " + words.reversed : ""),
        transaction.categoryName, display(transaction.signedMinor), transaction.payments.map(payment =>
          (words[payment.method] ?? words.reportUnspecified) + ": " + display(payment.signedMinor ?? payment.amountMinor)).join(" · "),
        [transaction.supplierName && words.supplierLabel + ": " + transaction.supplierName, transaction.note, transaction.lateReason && words.lateRecord + ": " + transaction.lateReason,
          transaction.reversalReason && words.reportReversal + ": " + transaction.reversalReason,
          transaction.importBatchId && words.reportImported + " " + transaction.importBatchId + " · " + words.reportImportRow + " " + transaction.importRowNumber].filter(Boolean).join(" · "),
        transaction.createdAt.replace("T", " ").replace("Z", "")];
      row.append(...values.map(value => {
        const cell = document.createElement("td");
        cell.textContent = value;
        return cell;
      }));
      return row;
    }));
    for (const button of [reportDownloadCsv, reportDownloadXlsx, reportDownloadPdf]) button.hidden = !report;
    // Same permitted page as the journal. Omit free text and counterparties in the overview.
    const recent = book && !cashier && totals ? entries.slice(0,3) : [];
    document.querySelector("#recent-open").hidden = !recent.length;
    document.querySelector("#recent-empty").hidden = Boolean(recent.length);
    document.querySelector("#recent-entries").replaceChildren(...recent.map(entry => {
      const row = document.createElement("li");
      const date = document.createElement("time");
      date.dateTime = entry.effectiveDate;
      date.textContent = new Intl.DateTimeFormat(locale(),{ day:"numeric",month:"short",timeZone:"UTC" })
        .format(new Date(entry.effectiveDate));
      const detail = document.createElement("span");
      const category = accounts.find(account => account.id === entry.categoryAccountId);
      detail.textContent = [entry.reversalOfEntryId ? words.reversal+" "+words[entry.kind] : words[entry.kind],
        category?.name,entry.reversedByEntryId && words.reversed].filter(Boolean).join(" · ");
      const value = document.createElement("strong");
      value.textContent = display(entry.amountMinor);
      row.append(date,detail,value);
      return row;
    }));
    const byId=new Map(accounts.map(account=>[account.id,account.name]));
    document.querySelector("#entries").replaceChildren(...entries.map(entry => {
      const element = document.createElement("li");
      const line = document.createElement("span");
      line.textContent = [entry.effectiveDate, entry.reversalOfEntryId ? words.reversal : words[entry.kind],
        entry.attendanceRecord ? words.reportAttendance : "",
        byId.get(entry.categoryAccountId), byId.get(entry.cashAccountId),
        display(entry.amountMinor), entry.supplierName, entry.note, entry.reversalReason, entry.lateReason].filter(Boolean).join(" · ");
      element.append(line);
      if (entry.reversedByEntryId) {
        const status = document.createElement("span");
        status.textContent = " · " + words.reversed;
        element.append(status);
      } else if (manager && !entry.reversalOfEntryId) {
        const details = document.createElement("details");
        const summary = document.createElement("summary");
        summary.textContent = words.reverseAction;
        const form = document.createElement("form");
        const dateLabel = document.createElement("label");
        dateLabel.textContent = words.reverseDate;
        const date = document.createElement("input");
        date.type = "date";
        date.name = "date";
        date.required = true;
        date.value = dayInZone(book.timeZone);
        dateLabel.append(date);
        const reasonLabel = document.createElement("label");
        reasonLabel.textContent = words.reverseReason;
        const reason = document.createElement("input");
        reason.name = "reason";
        reason.maxLength = 500;
        reason.required = true;
        reasonLabel.append(reason);
        const button = document.createElement("button");
        button.type = "submit";
        button.textContent = words.reverseButton;
        if(entry.attendanceRecord){
          const check=document.createElement("label"),yes=document.createElement("input");
          yes.type="checkbox";yes.required=true;check.className="checkbox";
          check.append(yes,locale()==="es"?"Verifiqué que esta atención no se facturó y se devolvió el pago. Para cambiar el método o reprogramar, usa Atenciones.":"I verified this visit was not invoiced and refunded the payment. To change the method or reschedule, use Visits.");
          form.append(check);
        }
        const feedback=document.createElement("span");
        feedback.setAttribute("role","status");
        form.append(dateLabel, reasonLabel, button,feedback);
        form.addEventListener("submit", event => {
          event.preventDefault();
          submitReversal(entry, form);
        });
        details.append(summary, form);
        element.append(details);
      }
      return element;
    }));
    document.querySelector("#notice-panel").hidden = !notices.length;
    document.querySelector("#notices").replaceChildren(...notices.map(notice => {
      const element = document.createElement("li");
      const timestamp = new Intl.DateTimeFormat(locale(),{dateStyle:"medium",timeStyle:"short",timeZone:book.timeZone})
        .format(new Date(notice.createdAt));
      element.textContent = [(words[notice.kind] || words.lateRecord)+" "+notice.effectiveDate,
        notice.accountName,notice.contractName,words.recordedOn+" "+timestamp,notice.reason].filter(Boolean).join(" · ");
      if(notice.kind==="late_closure" && manager) element.append(" ",shifts.action(notice));
      return element;
    }));
    more.hidden = !next;
    searchPanel.hidden=!book||cashier||!entries.length;
    document.getElementById("journal-query-label").textContent=locale()==="es"?"Buscar por nota, rubro o cuenta":"Search by note, category or account";
    clearQuery.textContent=locale()==="es"?"Limpiar":"Clear";
    filterEntries();
    form.hidden = book?.role === "reader" || !accounts.some(account => account.kind === "cash") ||
      !accounts.some(account => account.kind === "income" || account.kind === "expense");
    daily.translate();
    drawer.translate();
    notebook.translate();
    quick.render(book, cashier ? dayInZone(book.timeZone) : null);
  }

  function fillCategories() {
    selectItems(fields.category, accounts.filter(account => account.kind === fields.kind.value));
  }

  async function refresh(opened, append = false) {
    if (opened?.role === "cashier") {daily.update();return;}
    if (!append) { agenda.refresh(); budgets.refresh(); savings.refresh(); outlook.refresh(); obligations.refresh(); trial.refresh(); statement.refresh(); }
    refreshTurn++;
    const cursor = append ? next : null;
    if (append && !cursor) return;
    more.disabled = true;
    try {
      const [summary, list, feed] = await Promise.all([
        get("summary", filter),
        get("entries", cursor ? { ...filter, after: cursor } : filter),
        ["owner", "administrator"].includes(opened.role) && !append ? get("notifications") : null,
      ]);
      if (opened !== book) return;
      totals = summary;
      if (feed) { notices = feed.notifications; drawer.inbox(feed.drawerReview);inventory.alerts(feed.stockAlert); }
      entries = append ? [...entries, ...list.entries] : list.entries;
      daily.update(entries,!append,!!list.nextCursor);
      next = list.nextCursor;
    } finally {
      more.disabled = false;
    }
  }

  async function sync(session,force=false,fromHome=false){
    if(!book||!session||!filter||submitting||importBusy)return false;
    const opened=book,turn=refreshTurn;
    const to=dayInZone(book.timeZone);
    const range={from:new Date(Date.parse(to)-29*86400000).toISOString().slice(0,10),to};
    const getFresh=async resource=>{
      const res=await fetch(route(resource,resource==="sync"&&book.role==="cashier"?{...range,visits:"1"}:range),{cache:"no-store",signal:AbortSignal.timeout(12000),
        headers:{"x-finansas-session-view":session}});
      const pressure=Number(res.headers.get("x-finansas-pressure"));
      if(resource==="sync"&&Number.isInteger(pressure)&&pressure>=0&&pressure<=4)
        window.dispatchEvent(new CustomEvent("finansas-pressure",{detail:pressure}));
      if(res.status===401)throw Error("SESSION_CHANGED");
      if(!res.ok)throw Error("UNAVAILABLE");
      return res.json();
    };
    const current=()=>book===opened&&turn===refreshTurn&&!submitting&&!importBusy;
    const data=await getFresh("sync");
    if(!current())return false;
    const panel=document.querySelector("#sync-receipts");
    if(book.role==="cashier"){
      if(!Array.isArray(data.receipts))return false;
      if(daily.sync(data.receipts,force))cashCut.changed();
      const ul=panel.querySelector("ul");
      panel.hidden=!data.receipts.length;
      panel.querySelector("summary").textContent=locale()==="es"?"Mis últimos registros confirmados":"My recent confirmed entries";
      ul.replaceChildren(...data.receipts.map(row=>{
        const li=document.createElement("li");
        const name=id=>accounts.find(a=>a.id===id)?.name;
        li.textContent=[row.day,name(row.cash),name(row.category),row.kind==="free"?(locale()==="es"?"Sin cobro":"No charge"):copy[locale()][row.kind],
          formatAmount(row.amount,locale(),book.currency),row.reversed&&copy[locale()].reversed].filter(Boolean).join(" · ");
        return li;
      }));
      return;
    }
    if(!Number.isSafeInteger(data.revision))return false;
    const changed=filter.to!==to||serverRevision!==data.revision;
    const known=serverRevision!==undefined;
    if(!changed&&!force)return;
    const busy=()=>document.querySelector("#entries details[open]")||reversalPending.size||more.disabled;
    if(busy())return false;
    const [summary,list,feed]=await Promise.all([getFresh("summary"),getFresh("entries"),
      ["owner","administrator"].includes(opened.role)?getFresh("notifications"):null]);
    if(!current()||busy())return false;
    if(filter.to!==to&&fields.date.value===filter.to&&!fields.amount.value&&!fields.note.value)fields.date.value=to;
    filter=range;
    serverRevision=data.revision;
    totals=summary;
    entries=list.entries;
    daily.update(entries,!fromHome,!!list.nextCursor);
    next=list.nextCursor;
    if(feed){notices=feed.notifications;drawer.inbox(feed.drawerReview);inventory.alerts(feed.stockAlert);}
    if(changed&&known){
      inventory.changed();
      cashCut.changed();
    }
    if((changed&&known)||force) reminders.refresh(to);
    if(changed&&known&&report){invalidateReport();reportMessage=undefined;}
    render();
  }
  async function open(opened) {
    steps?.reset();
    serverRevision=undefined;
    refreshTurn++;
    const receipts=document.querySelector("#sync-receipts");
    if(receipts){receipts.hidden=true;receipts.querySelector("ul").replaceChildren();}
    book = opened;
    ++importGeneration;
    importFile.value = "";
    importPanel.open = false;
    importBusy = false;
    const localDate = book && dayInZone(book.timeZone);
    agenda.open(book, localDate);
    budgets.open(book, localDate);
    savings.open(book, localDate);
    outlook.open(book);
    invoiceInbox.open(book,localDate);
    supplies.reset();
    inventory.open(book, localDate);
    financeContracts.open(book,localDate);
    reminders.open(book,localDate);
    financePreview.open(book,localDate);
    loanSchedule.open(book,localDate);
    obligations.open(book, localDate);
    trial.open(book, localDate);
    statement.open(book,localDate);
    daily.open();
    notebook.open();
    drawer.open();
    cashActivity.open();
    cashCut.open();
    fees.open();
    message = undefined;
    importMessage = undefined;
    importErrors = [];
    importRows = [];
    importHistory = [];
    importHistoryError = false;
    importHistoryLoading = false;
    pendingImport = undefined;
    pending = undefined;
    next = undefined;
    totals = undefined;
    accounts = [];
    entries = [];
    query.value="";
    notices = [];
    transfers = [];
    reconciliations = [];
    reconciliationSnapshot = undefined;
    transferMessage = undefined;
    reconciliationMessage = undefined;
    transferPending = undefined;
    reconciliationPending = undefined;
    reversalPending.clear();
    multipleCash = false;
    secondChosen = false;
    fields.cash.replaceChildren();
    fields.secondAccount.replaceChildren();
    form.reset();
    closureForm.reset();
    transferForm.reset();
    reconciliationForm.reset();
    closure = undefined;
    invalidateReport();
    reportMessage = undefined;
    closeMessage = undefined;
    render();
    if (!book) return;
    const to = dayInZone(book.timeZone);
    const from = new Date(Date.parse(to) - 29 * 86_400_000).toISOString().slice(0, 10);
    filter = { from, to };
    fields.date.value = to;
    reportForm.elements.from.value = from;
    reportForm.elements.to.value = to;
    closureForm.elements.date.value = to;
    try {
      const data = await loadAccountPages(route("accounts"));
      if (opened !== book) return;
      accounts = data.accounts;
      const types=new Set(accounts.map(account=>account.kind));
      for (const option of fields.kind.options) {
        option.hidden=option.disabled=!types.has(option.value);
      }
      if (!types.has(fields.kind.value)) fields.kind.value=types.has("income")?"income":"expense";
      const cash = accounts.filter(account => account.kind === "cash");
      notebook.open(opened,accounts);
      drawer.open(opened,cash,to,types);
      cashActivity.open(opened, cash, to, accounts);
      cashCut.open(opened, cash, to);
      fees.open(opened,cash,to);
      selectItems(closureForm.elements.account, [{ id: "", name: "" }, ...cash]);
      if (cash.length === 1) closureForm.elements.account.value = cash[0].id;
      multipleCash = opened.role === "cashier" && cash.length > 1;
      selectItems(fields.cash, multipleCash ? [{ id: "", name: "" }, ...cash] : cash);
      selectItems(fields.secondAccount, cash);
      selectItems(transferForm.elements.fromAccount, cash);
      selectItems(transferForm.elements.toAccount, cash);
      selectItems(reconciliationForm.elements.account, cash);
      if (cash.length > 1) transferForm.elements.toAccount.selectedIndex = 1;
      fillCategories();
      if(opened.role==="cashier") {
        form.dispatchEvent(new CustomEvent("cashier-capabilities",{
          detail:{income:types.has("income"),expense:types.has("expense"),cash:cash.length>0}
        }));
      }
      transferForm.elements.date.value = to;
      reconciliationForm.elements.periodEnd.value = to;
      reconciliationForm.elements.periodStart.value = from;
      await Promise.all([refresh(opened), refreshTransfers(opened), refreshReconciliations(cash[0]?.id, opened),
        refreshImportHistory(opened)]);
      if (opened===book) {daily.open(opened,accounts,entries,!!next);steps?.loaded(book,accounts,entries.length>0);}
      if (opened === book && !accounts.length) message = "empty";
    } catch {
      if (opened === book) message = "error";
    }
    render();
  }

  fields.kind.addEventListener("change", () => {
    if (fields.kind.value !== "income") fields.attendanceRecord.checked = false;
    else fields.supplier.value = "";
    fillCategories();
    render();
  });
  fields.method.addEventListener("change", render);
  fields.secondMethod.addEventListener("change", render);
  fields.secondAccount.addEventListener("change", () => {
    secondChosen = true;
    renderCashChoice();
    quick.preview();
  });
  fields.mixed.addEventListener("change", () => {
    secondChosen = false;
    if (multipleCash && fields.mixed.checked && fields.cash.value) fields.secondAccount.value = fields.cash.value;
    render();
  });
  fields.attendanceRecord.addEventListener("change", () => {
    secondChosen = false;
    if (fields.attendanceRecord.checked && fields.kind.value !== "income") {
      fields.kind.value = "income";
      fields.kind.dispatchEvent(new Event("change", {bubbles:true}));
    } else render();
  });
  fields.cash.addEventListener("change", () => {
    if ((multipleCash && !secondChosen) || fields.attendanceRecord.checked) fields.secondAccount.value = fields.cash.value;
    render();
  });
  transferForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!book) return;
    const opened = book;
    const values = new FormData(transferForm);
    const amountMinor = parseAmount(String(values.get("amount")), book.currency);
    const effectiveDate = String(values.get("date"));
    const lateReason = String(values.get("reason") ?? "").trim();
    const note = String(values.get("note") ?? "").trim();
    if (!amountMinor || !values.get("fromAccount") || !values.get("toAccount") ||
        values.get("fromAccount") === values.get("toAccount")) {
      transferMessage = "transferInvalid";
      render();
      return;
    }
    if (effectiveDate < dayInZone(book.timeZone) && !lateReason) {
      transferMessage = "transferLate";
      render();
      return;
    }
    const data = { effectiveDate, currency: book.currency, amountMinor,
      fromAccountId: values.get("fromAccount"), toAccountId: values.get("toAccount"), note, lateReason };
    const payload = JSON.stringify(data);
    if (transferPending?.payload !== payload) transferPending = { payload, key: crypto.randomUUID() };
    const button = transferForm.querySelector("button");
    button.disabled = true;
    transferMessage = undefined;
    try {
      const response = await fetch(route("transfers"), { method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": transferPending.key }, body: payload });
      const result = await response.json();
      if (opened !== book) return;
      if (response.ok) {
        transferPending = undefined;
        transferMessage = "transferSaved";
        cashCut.changed();
        savings.refresh(); outlook.refresh(); statement.refresh();
        transferForm.reset();
        transferForm.elements.date.value = dayInZone(book.timeZone);
        if (accounts.filter(account => account.kind === "cash").length > 1) transferForm.elements.toAccount.selectedIndex = 1;
        await refreshTransfers(opened);
        await refreshReconciliations(reconciliationForm.elements.account.value, opened);
      } else transferMessage = result.code === "LATE_REASON_REQUIRED" ? "transferLate" : "transferError";
    } catch {
      if (opened === book) transferMessage = "transferError";
    } finally {
      button.disabled = false;
      render();
    }
  });
  reconciliationForm.elements.account.addEventListener("change", async () => {
    reconciliationSnapshot = undefined;
    reconciliationMessage = undefined;
    try {
      await refreshReconciliations(reconciliationForm.elements.account.value);
    } catch {
      reconciliationMessage = "reconciliationError";
    }
    render();
  });
  reconciliationForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!book) return;
    const opened = book;
    const values = new FormData(reconciliationForm);
    const statementOpeningMinor = parseSignedAmount(String(values.get("opening")), book.currency);
    const statementClosingMinor = parseSignedAmount(String(values.get("closing")), book.currency);
    if (statementOpeningMinor === null || statementClosingMinor === null || !values.get("account")) {
      reconciliationMessage = "reconciliationInvalid";
      render();
      return;
    }
    const data = { periodStart: values.get("periodStart"), periodEnd: values.get("periodEnd"),
      statementOpeningMinor, statementClosingMinor, note: String(values.get("note") ?? "").trim() };
    const payload = JSON.stringify(data);
    if (reconciliationPending?.payload !== payload) reconciliationPending = { payload, key: crypto.randomUUID() };
    const accountId = String(values.get("account"));
    const button = reconciliationForm.querySelector("button");
    button.disabled = true;
    reconciliationMessage = undefined;
    try {
      const response = await fetch(route("accounts/" + encodeURIComponent(accountId) + "/reconciliations"), {
        method: "POST", headers: { "content-type": "application/json", "idempotency-key": reconciliationPending.key }, body: payload,
      });
      const result = await response.json();
      if (opened !== book) return;
      if (response.ok) {
        reconciliationPending = undefined;
        reconciliationSnapshot = result.reconciliation;
        reconciliationMessage = "reconciliationSaved";
        savings.refresh(); outlook.refresh(); statement.refresh();
        await refreshReconciliations(accountId, opened);
      } else reconciliationMessage = "reconciliationError";
    } catch {
      if (opened === book) reconciliationMessage = "reconciliationError";
    } finally {
      button.disabled = false;
      render();
    }
  });
  for (const input of [closureForm.elements.account, closureForm.elements.date]) {
    input.addEventListener("change", () => {
      ++closureRequest;
      closure = undefined;
      closeMessage = undefined;
      render();
    });
  }
  document.querySelector("#closure-view").addEventListener("click", async () => {
    if (!book || !closureForm.elements.date.reportValidity()) return;
    const opened = book;
    const requestId = ++closureRequest;
    const { account, date } = closureForm.elements;
    const query = { date: date.value, ...(account.value ? { accountId: account.value } : {}) };
    const current = () => requestId === closureRequest && opened === book && date.value === query.date && account.value === (query.accountId ?? "");
    try {
      const response = await fetch(route("cash-closure", query));
      const result = await response.json();
      if (!current()) return;
      closure = result.closure;
      closeMessage = response.ok ? "closureLoaded" : result.code === "CASH_CLOSURE_NOT_FOUND" ? "closureMissing" : "error";
    } catch {
      if (current()) closeMessage = "error";
    }
    render();
  });
  closureReport.addEventListener("click", () => {
    if (closure?.accountId) cashCut.show(closure.accountId, closure.date);
  });
  closureForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!book) return;
    if(!navigator.onLine || hasPending()){
      closeMessage="syncBeforeClose";
      render();
      return;
    }
    const opened = book;
    const values = new FormData(closureForm);
    const openingCashMinor = parseAmount(String(values.get("opening")), book.currency, true);
    const countedCashMinor = parseAmount(String(values.get("counted")), book.currency, true);
    if (openingCashMinor === null || countedCashMinor === null) {
      closeMessage = "invalid";
      render();
      return;
    }
    const accountId = String(values.get("account") ?? "");
    const date = String(values.get("date"));
    const query = accountId ? { accountId } : {};
    const requestId = ++closureRequest;
    const current = () => requestId === closureRequest && opened === book && closureForm.elements.account.value === accountId &&
      closureForm.elements.date.value === date;
    const button = closureForm.querySelector('button[type="submit"]');
    button.disabled = true;
    closure = undefined;
    closeMessage = undefined;
    try {
      const response = await fetch(route("cash-closure", query), {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ date: values.get("date"), openingCashMinor, countedCashMinor, lateReason: values.get("reason"), note:values.get("note") }),
      });
      const result = await response.json();
      if (!current()) return;
      if (response.ok) {
        closure = result.closure;
        cashCut.changed();
        closeMessage = "closeSaved";
      } else if (result.code === "CASH_CLOSURE_EXISTS") {
        const existing = await get("cash-closure", { date, ...query });
        if (current()) {
          closure = existing.closure;
          closeMessage = "closeExists";
        }
      } else closeMessage = result.code === "LATE_REASON_REQUIRED" ? "late" : "error";
    } catch {
      if (current()) closeMessage = "error";
    } finally {
      button.disabled = false;
      render();
    }
  });
  more.addEventListener("click", async () => {
    const opened = book;
    try {
      await refresh(opened, true);
    } catch {
      if (opened === book) message = "error";
    }
    render();
  });

  reportPanel.addEventListener("open-charts", () => {
    if (reportPanel.closest("[hidden]") || !reportPanel.open) return;
    const launch = reportPanel.querySelector(".chart-launch");
    if (launch && report?.from === reportForm.elements.from.value && report.to === reportForm.elements.to.value) {
      launch.click();
      return;
    }
    void runReport(true);
  });
  reportForm.addEventListener("submit", event => {
    event.preventDefault();
    void runReport(false);
  });
  async function runReport(openCharts) {
    if (!book || book.role === "cashier") return;
    const opened = book;
    const from = reportForm.elements.from.value;
    const to = reportForm.elements.to.value;
    invalidateReport();
    if (!validDate(from) || !validDate(to) || from > to || Date.parse(to) - Date.parse(from) > 366 * 86_400_000) {
      reportMessage = "reportInvalid";
      render();
      return;
    }
    const revision = reportRevision;
    reportController = new AbortController();
    reportMessage = openCharts ? "chartLoading" : undefined;
    render();
    try {
      const response = await fetch(route("report", { from, to }), {signal:reportController.signal});
      const result = await response.json();
      if (opened !== book || revision !== reportRevision) return;
      if (response.ok) {
        report = validateProjectReport(result, {from, to, currency: opened.currency});
        reportMessage = openCharts && !report.transactions?.length ? "chartEmpty" : result.categories.length ? "reportReady" : "reportEmpty";
      } else reportMessage = ["REPORT_CATEGORY_LIMIT", "REPORT_ENTRY_LIMIT"].includes(result.code) ? "reportLimit" : "reportError";
    } catch {
      if (opened === book && revision === reportRevision) reportMessage = "reportError";
    } finally {
      if (revision === reportRevision) {
        reportController = undefined;
        render();
        // Do not pull the user back if they navigated away while waiting.
        if (openCharts && reportPanel.open && !reportPanel.closest("[hidden]") &&
            reportPanel.contains(document.activeElement) && !document.querySelector("dialog:modal")) {
          reportPanel.querySelector(".chart-launch")?.click();
        }
      }
    }
  }
  reportForm.addEventListener("input", () => {
    invalidateReport();
    reportMessage = undefined;
    render();
  });

  reportDownloadCsv.addEventListener("click", () => {
    if (!report) return;
    const words = copy[locale()];
    const textCell = value => {
      const text = String(value ?? "");
      const safe = /^[\s]*[=+\-@]/.test(text) ? "'" + text : text;
      return '"' + safe.replaceAll('"', '""') + '"';
    };
    const delimiter = locale() === "es" ? ";" : ",";
    const numberCell = minor => {
      const value = BigInt(minor);
      const digits = minorDigits(report.currency);
      const scale = 10n ** BigInt(digits);
      const absolute = value < 0n ? -value : value;
      const fraction = digits ? (locale() === "es" ? "," : ".") + (absolute % scale).toString().padStart(digits, "0") : "";
      return (value < 0n ? "-" : "") + (absolute / scale).toString() + fraction;
    };
    const lines = [
      [textCell(words["report-title"]), ""].join(delimiter),
      [textCell(words.reportBook), textCell(book.name)].join(delimiter),
      [textCell(words.reportPeriod), textCell(report.from + " — " + report.to)].join(delimiter),
      [textCell(words.reportCurrency), textCell(report.currency)].join(delimiter),
      [textCell(words.reportTotalIncome), numberCell(report.incomeMinor)].join(delimiter),
      [textCell(words.reportTotalExpense), numberCell(report.expenseMinor)].join(delimiter),
      [textCell(words.reportTotalNet), numberCell(report.netMinor)].join(delimiter),
      "",
      [words.reportCategory, words.reportType, words.reportIncome, words.reportExpense, words.reportNet, words.reportCount, words.reportCurrency].map(textCell).join(delimiter),
      ...report.categories.map(category => [category.name,
        category.kind === "income" ? words.reportKindIncome : words.reportKindExpense,
        numberCell(category.incomeMinor), numberCell(category.expenseMinor), numberCell(category.netMinor),
        category.entryCount, report.currency].map((value, index) => index >= 2 && index <= 5 ? value : textCell(value)).join(delimiter)),
      "",
      [words.reportDetail].map(textCell).join(delimiter),
      [words.reportDate, words.reportMovementType, words.reportCategory, words.reportAmount, words.reportPayment,
        words.reportNotes, words.reportRecorded].map(textCell).join(delimiter),
      ...(report.transactions ?? []).map(transaction => {
        const type = (transaction.financeOperation==="refund" ? (transaction.isReversal ? words.reportReversal+" " : "")+words.reportRefund : transaction.isReversal ? words.reportReversal + " " + words[transaction.kind] : words[transaction.kind]) +
          (transaction.attendanceRecord ? " · " + words.reportAttendance : "");
        const payments = transaction.payments.map(payment => (words[payment.method] ?? words.reportUnspecified) + ": " +
          numberCell(payment.signedMinor ?? payment.amountMinor) + " " + report.currency).join("; ");
        const notes = [transaction.supplierName && words.supplierLabel + ": " + transaction.supplierName, transaction.note, transaction.lateReason && words.lateRecord + ": " + transaction.lateReason,
          transaction.reversalReason && words.reportReversal + ": " + transaction.reversalReason,
          transaction.importBatchId && words.reportImported + " " + transaction.importBatchId + " · " + words.reportImportRow + " " + transaction.importRowNumber,
          transaction.isReversed && words.reversed].filter(Boolean).join(" · ");
        return [transaction.effectiveDate, type, transaction.categoryName, numberCell(transaction.signedMinor), payments,
          notes, transaction.createdAt].map((value, index) => index === 3 ? value : textCell(value)).join(delimiter);
      }),
    ];
    const suppliers = supplierTotals(report.transactions,words.missingSupplier);
    if (suppliers.length) lines.push("",[words.supplierLabel,words.purchases,words.refunds,words.reportNet,words.reportCurrency].map(textCell).join(delimiter),
      ...suppliers.map(row=>[textCell(row.name),row.purchases,row.reversals,numberCell(row.netMinor),textCell(report.currency)].join(delimiter)));
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = reportFilename({ ...report, bookName: book.name }, words, "csv");
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  });

  reportDownloadXlsx.addEventListener("click", () => {
    if (report && book) downloadXlsx({ ...report, bookName: book.name }, copy[locale()]);
  });

  reportDownloadPdf.addEventListener("click", () => {
    if (report && book) downloadPdf({ ...report, bookName: book.name }, copy[locale()]);
  });

  form.addEventListener("input",()=>{
    if(message==="ready"||message==="savedReload"){
      message=undefined;
      document.querySelector("#entry-status").textContent="";
    }
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!book || submitting) return;
    const opened = book;
    const explain = (field,code) => field.dispatchEvent(new CustomEvent("guide-error",{bubbles:true,detail:code}));
    const amountMinor = parseAmount(fields.amount.value, book.currency);
    if (!amountMinor || !fields.cash.value || !fields.category.value) {
      if (!amountMinor) explain(fields.amount,"amount");
      message = "invalid";
      render();
      return;
    }
    const second = fields.mixed.checked ? parseAmount(fields.secondAmount.value, book.currency) : null;
    if (fields.mixed.checked && (!second || BigInt(second) >= BigInt(amountMinor) ||
        (fields.cash.value === fields.secondAccount.value && fields.method.value === fields.secondMethod.value)) ||
        (fields.attendanceRecord.checked && fields.mixed.checked && fields.secondAccount.value !== fields.cash.value)) {
      if (!second || BigInt(second)>=BigInt(amountMinor)) explain(fields.secondAmount,"split");
      else if (fields.secondAccount.value!==fields.cash.value) explain(fields.secondAccount,"attendance");
      else explain(fields.secondMethod,"method");
      message = "invalid";
      render();
      return;
    }
    const payments = [{ accountId: fields.cash.value, method: fields.method.value,
      amountMinor: String(BigInt(amountMinor) - BigInt(second ?? "0")) }];
    if (second) payments.push({ accountId: fields.secondAccount.value, method: fields.secondMethod.value, amountMinor: second });
    const data = {
      kind: fields.kind.value, effectiveDate: fields.date.value, currency: book.currency, amountMinor,
      cashAccountId: fields.cash.value, categoryAccountId: fields.category.value,
      ...(fields.kind.value === "expense" && fields.supplier.value ? {supplierId:fields.supplier.value} : {}),
      note: fields.note.value, lateReason: fields.reason.value, payments,
      attendanceRecord: fields.attendanceRecord.checked,
      ...(fields.kind.value === "expense" && fields.purchaseItemId?.value ?
        { purchaseItemId: fields.purchaseItemId.value, purchaseQuantity: fields.purchaseQuantity.value } : {}),
    };
    if(data.purchaseItemId){
      const rows=[...form.querySelectorAll("[data-stock-line]")];
      if(rows.length)data.additionalItems=rows.map(row=>({
        item:row.querySelector("select").value,quantity:row.querySelector("input[inputmode=decimal]").value
      }));
    }
    if (!supplies.append(data) || !appendChange(form, data)) return;
    const typedAmount = fields.amount.value;
    const payload = JSON.stringify(data);
    if (pending?.payload !== payload) pending = { payload, key: crypto.randomUUID() };
    submitting = true;
    const submit = document.querySelector("#entry-button");
    submit.disabled = true;
    try {
      const response = await fetch(route("entries"), { method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": pending.key }, body: payload });
      if (opened !== book) return;
      if (response.status===201) {
        pending = undefined;
        if(data.supplies||data.purchaseItemId)inventory.changed();
        fields.amount.value = "";
        fields.note.value = "";
        fields.supplier.value = "";
        fields.reason.value = "";
        fields.secondAmount.value = "";
        fields.mixed.checked = false;
        secondChosen = false;
        fields.attendanceRecord.checked = book.role==="cashier" && data.attendanceRecord;
        quick.saved(data, typedAmount);
        form.dispatchEvent(new Event("entry-saved"));
        ledgerChanged();
        invalidateReport();
        reportMessage = undefined;
        message = "ready";
        notebook.saved(data);
        const es=locale()==="es";
        const title=data.attendanceRecord?(es?"¡Atención registrada!":"Visit recorded!"):
          data.kind==="expense"?(es?"¡Egreso registrado!":"Expense recorded!"):(es?"¡Ingreso registrado!":"Income recorded!");
        showSaved(title,(es?"Importe · ":"Amount · ")+formatAmount(data.amountMinor,locale(),book.currency)+
          (data.supplies?(es?" · Inventario actualizado":" · Inventory updated"):""));
        try{await refresh(opened);}catch{if(opened===book)message="savedReload";}
        setTimeout(()=>{if(book===opened)window.dispatchEvent(new Event("finansas-posted"));},0);
      } else {
        const { code } = await response.json();
        if(code==="LATE_REASON_REQUIRED") explain(fields.reason,"late");
        message = entryError(code);
        if(message==="supplyConflict")supplies.conflict();
      }
    } catch {
      if (opened === book) message = "unconfirmed";
    } finally {
      submitting = false;
      submit.disabled = false;
      render();
    }
  });

  document.querySelector("#import-template-button").addEventListener("click", () => {
    const url = URL.createObjectURL(new Blob([importCsvTemplate()], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "plantilla-finansas.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  });

  importFile.addEventListener("change", () => {
    pendingImport = undefined;
    importRows = [];
    importErrors = [];
    importMessage = undefined;
    render();
  });

  importPreviewButton.addEventListener("click", async () => {
    if (!book || importBusy) return;
    const file = importFile.files?.[0];
    if (!file) { importMessage = "importChooseFile"; render(); return; }
    const opened = book;
    const generation = ++importGeneration;
    pendingImport = undefined;
    importRows = [];
    importErrors = [];
    importMessage = undefined;
    importBusy = true;
    render();
    try {
      const rows = parseImportCsv(await file.text());
      if (opened !== book || generation !== importGeneration) return;
      const response = await fetch(route("imports/preview"), {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ rows }),
      });
      const result = await response.json();
      if (opened !== book || generation !== importGeneration) return;
      if (response.status === 429 && result.code === "IMPORT_PREVIEW_LIMIT") {
        importMessage = "importPreviewLimit";
      } else if (result.code === "IMPORT_LEGACY_ORDER") {
        importMessage = "importLegacyOrder";
      } else if (result.code === "IMPORT_PREVIEW_EXPIRED") {
        importMessage = "importExpired";
      } else if (!response.ok) {
        importErrors = Array.isArray(result.errors) ? result.errors : [];
        importMessage = importErrors.length ? "importInvalid" : "importError";
      } else if (result.alreadyApplied) {
        importMessage = "importAlready";
        await refreshImportHistory(opened);
      } else {
        importRows = result.rows;
        pendingImport = { batchId: result.batchId, rows };
        importMessage = "importPreviewReady";
        await refreshImportHistory(opened);
      }
    } catch (error) {
      if (opened === book && generation === importGeneration) {
        const keys = { IMPORT_FILE_TOO_LARGE: "importCsvTooLarge", INVALID_IMPORT_HEADER: "importCsvHeader",
          INVALID_CSV_COLUMNS: "importCsvColumns", INVALID_CSV_QUOTE: "importCsvQuote",
          IMPORT_ROW_LIMIT: "importRowLimit", IMPORT_EMPTY: "importEmpty" };
        importMessage = keys[error.message] ?? "importError";
      }
    } finally {
      if (generation===importGeneration) {
        importBusy = false;
        render();
      }
    }
  });

  importConfirmButton.addEventListener("click", async () => {
    if (!book || !pendingImport || importBusy) return;
    const opened = book;
    const generation = ++importGeneration;
    importBusy = true;
    render();
    try {
      const response = await fetch(route("imports/" + encodeURIComponent(pendingImport.batchId) + "/commit"), {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ rows: pendingImport.rows }),
      });
      const result = await response.json();
      if (opened !== book || generation !== importGeneration) return;
      if (response.ok) {
        importMessage = undefined;
        totals = undefined;
        pendingImport = undefined;
        invalidateReport();
        cashCut.changed();
        reportMessage = undefined;
        const [refreshed] = await Promise.all([
          refresh(opened).then(()=>true,()=>false), refreshImportHistory(opened),
        ]);
        if (opened===book && generation===importGeneration) importMessage = refreshed ? (result.alreadyApplied ? "importAlready" : "importDone") : "importRefreshFailed";
      } else if (result.code === "IMPORT_PREVIEW_EXPIRED") importMessage = "importExpired";
      else if (result.code === "IMPORT_PREVIEW_MISMATCH") importMessage = "importMismatch";
      else {
        importErrors = Array.isArray(result.errors) ? result.errors : [];
        importMessage = importErrors.length ? "importInvalid" : "importError";
      }
    } catch {
      if (opened === book && generation === importGeneration) importMessage = "importError";
    } finally {
      if (generation===importGeneration) {
        importBusy = false;
        render();
      }
    }
  });

  return { open, render, sync };
}
