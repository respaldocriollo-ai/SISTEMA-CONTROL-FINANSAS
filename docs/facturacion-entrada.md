# Facturación entrante · validación local del hito 15

La bandeja local usa [invoice.ts](../src/integrations/invoice.ts) para validar eventos adaptados al formato interno. El Worker recibe archivos JSON revisados por quien administra y conserva la proyección de cada documento en D1. No se conecta todavía a un proveedor externo.

## Uso en la rama de trabajo

1. En un proyecto asociado a un titular activo, abrir Registros → Bandeja de comprobantes. Verificar moneda, identificación, establecimiento y punto de venta. Solo la administración familiar y el titular pueden importar.
2. Comprobar el archivo canónico. La vista previa confronta eventos nuevos con el historial existente. No registra movimientos. Cada intento admite de 1 a 20 eventos y hasta 48 KiB. El historial combinado de los documentos del lote está limitado a 200 eventos.
3. Confirmar solo la revisión mostrada. La huella de la vista previa protege frente a cambios simultáneos. El identificador de solicitud evita repetir la operación al reintentar. Si el emisor o el historial cambia, generar una vista previa nueva.
4. Revisar las proyecciones por página. El primer lote vincula el punto al titular, al libro y a la revisión de asignación. Cobros, créditos y devoluciones quedan en la bandeja. No se contabilizan automáticamente y no se envían al SRI.

Ver también el [diseño de conectores](integracion-facturacion.md) y la [separación fiscal por titular](fiscal-ecuador.md). Este contrato es independiente del país. No comprueba RUC, autorización, firma, XML, impuestos aplicables ni validez de claves fiscales ante el SRI. Tampoco acredita compatibilidad con Contífico, Alegra u otro proveedor.

## Frontera de confianza

El futuro adaptador debe autenticar al emisor, validar la integridad de la entrega y resolver la configuración vigente del lado del servidor. Cada ejecución admite una sola conexión, titular, establecimiento, punto de venta y libro. El libro debe pertenecer al titular y a la familia autorizada. Un cambio en la asignación obliga a revisar los hechos históricos antes de volver a procesarlos. Una conexión deshabilitada o sin asignación válida no tiene permiso para ejecutar el flujo.

`InvoiceScope` se entrega fuera de la carga externa. Incluye `enabled: true`, `connectionId`, `familyId`, `legalEntityId`, `bookId`, `issuerTaxId`, `establishment`, `pointOfSale`, `currency` y `today`. El servidor calcula la fecha civil de hoy en la zona del libro. El módulo comprueba la forma de estos valores y compara emisor, punto y moneda contra cada evento. La autoridad del contexto corresponde al adaptador. Este último no puede construirlo copiando valores del proveedor.

El adaptador debe extraer solo los campos permitidos de un JSON ya limitado en bytes y profundidad. Los eventos no pueden elegir familia, titular interno, proyecto, caja, rubro, usuario ni credenciales. Quedan fuera nombres de clientes, notas privadas, historiales clínicos, adjuntos y textos comerciales libres. Los errores exponen códigos fijos sin valores del documento. Los identificadores de la proyección son datos reservados y tampoco deben enviarse a los registros técnicos.

## Funciones y contrato v1

- `normalizeInvoiceEvent(scope, input)` valida un evento individual y devuelve una copia normalizada con los métodos de pago ordenados. Una estructura válida por sí sola no comprueba que exista la factura referida.
- `projectInvoiceBatch(scope, deliveries)` valida de 1 a 200 entregas, agrupa por factura, ordena por versión y reconstruye el estado comercial y de cobro. Requiere la historia completa de cada factura desde la emisión. Devuelve el ámbito interno reducido, los eventos únicos ordenados, un recuento de duplicados y una proyección por factura. Rechaza el lote entero si falta un hecho necesario o existe una incompatibilidad.
- `InvoiceInputError.code` identifica la causa para revisión. El consumidor conserva la entrega en una bandeja privada futura. El motor actual no guarda ni reintenta nada entre llamadas.

Cada evento debe contener `eventId`, `invoiceId`, `version`, `kind`, `date`, `currency`, `issuerTaxId`, `establishment` y `pointOfSale`. Se admiten únicamente los siguientes campos adicionales.

| Tipo | Campos | Efecto comercial |
|---|---|---|
| `issued` | `number`, `dueDate`, `baseMinor`, `taxMinor`, `amountMinor` y opcional `fiscalKey` | Crea saldo pendiente. No implica entrada de fondos. |
| `paid` | `paymentId`, `amountMinor` y `lines` | Reduce el saldo por el cobro efectivamente identificado. Un cobro posterior no vuelve a incrementar el importe de venta. |
| `credit` | `creditId`, `baseMinor`, `taxMinor`, `amountMinor` y opcional `fiscalKey` | Reduce base e impuestos por separado. Si el cliente ya pagó de más, origina una devolución pendiente. |
| `voided` | Ninguno | Anula solo el saldo documental después de las notas de crédito. Conserva los pagos recibidos. |
| `refunded` | `refundId`, `paymentId`, `amountMinor` y `lines` | Registra una devolución efectivamente informada, vinculada al cobro original de la misma factura. |

Los identificadores externos son cadenas de 1 a 128 caracteres. Empiezan por letra ASCII o dígito, y el resto admite también `_`, `.`, `:`, `/` y `-`. Se conservan ceros y mayúsculas. Las fechas siguen `AAAA-MM-DD` y deben existir en el calendario. La fecha de vencimiento puede ser futura y no preceder a la emisión. Las fechas de hechos observados llegan como máximo hasta hoy.

Los importes usan cadenas positivas de unidades menores, sin punto decimal, signos o ceros de relleno. El máximo por importe es 10¹². Solo base e impuesto admiten cero. La identidad `baseMinor + taxMinor = amountMinor` se comprueba con `bigint`. El adaptador debe aplicar los decimales de la moneda del libro sin conversión ni redondeos silenciosos. En esta versión no se aceptan retenciones, anticipos, descuentos sin desglosar, ventas multimoneda ni líneas comerciales. Si el proveedor no permite obtener totales exactos, corresponde detener la conciliación y revisar el documento. Nunca descartar importes para encajarlos.

`lines` contiene de una a diez líneas con solo `method` y `amountMinor`, una por método disponible en [payment-splits.ts](../src/domain/payment-splits.ts). Se contemplan efectivo, transferencia, depósito, tarjeta de crédito, tarjeta de débito, tarjeta histórica sin especificar y otros. La suma debe coincidir con el importe del evento. El método de pago no determina la caja contable. La devolución exige informar su propio desglose.

## Secuencia, reintentos y conflictos

La emisión ocupa la versión 1. Las siguientes versiones son enteros consecutivos del mismo documento. Las entregas pueden llegar desordenadas. El lote se ordena primero por versión y verifica que la fecha efectiva no retroceda. Una corrección con fecha anterior, un salto o un pago sin factura requieren recuperar la historia y revisarla. A igualdad de fecha manda la versión.

| Situación | Resultado |
|---|---|
| Repetición del mismo `eventId` con contenido normalizado idéntico, incluso si cambia el orden de los métodos | Se cuenta una vez y aumenta `duplicates`. |
| Misma clave con contenido distinto o dos identificadores para la misma versión | `EVENT_ID_CONFLICT` o `VERSION_CONFLICT`. |
| Reutilización de identificador de cobro, nota o devolución | `PAYMENT_ID_CONFLICT`, `CREDIT_ID_CONFLICT` o `REFUND_ID_CONFLICT`. |
| Misma clave fiscal o número de factura en documentos distintos del lote | `FISCAL_KEY_CONFLICT` o `DOCUMENT_NUMBER_CONFLICT`. |
| Emisor, establecimiento, punto o moneda incompatibles | `ISSUER_SCOPE_MISMATCH` o `BOOK_CURRENCY_MISMATCH`. |
| Historia incompleta o fechas regresivas | `MISSING_INVOICE`, `MISSING_VERSION`, `EVENT_BEFORE_ISSUE` o `EVENT_DATE_REGRESSION`. |
| Cobro superior al pendiente, nota mayor que la base o impuesto residual, devolución sin cobro o por encima del saldo a favor | `PAYMENT_EXCEEDS_DUE`, `CREDIT_EXCEEDS_INVOICE`, `UNKNOWN_PAYMENT` o `REFUND_EXCEEDS_DUE`. |

El control de duplicados se limita al lote. Para recibir entregas reales hacen falta unicidad persistente por conexión y evento, por conexión y documento y versión, por titular y clave fiscal aplicable, y por referencias externas de cobro, nota y devolución. Si el proveedor genera un identificador de transporte en cada reintento, el adaptador debe conservar una identidad estable del hecho económico. No adivinar versiones a partir del orden de llegada. Para historias de más de 200 hechos se requiere un estado previo verificado y persistente. No truncar la historia ni procesar una página como si fuera una factura nueva.

## Ejemplo de control

En un libro USD se emite una factura de 115,00 con base de 100,00 e impuesto informado de 15,00. La cifra es sintética y no representa una tasa normativa. El cliente paga 60,00 repartidos entre transferencia y efectivo. Después hay una nota de crédito por 57,50.

| Paso | Neto documental | Cobrado neto | Por cobrar | Por devolver |
|---|---:|---:|---:|---:|
| Emisión | 115,00 | 0,00 | 115,00 | 0,00 |
| Cobro parcial | 115,00 | 60,00 | 55,00 | 0,00 |
| Nota de crédito | 57,50 | 60,00 | 0,00 | 2,50 |
| Devolución confirmada de 2,50 | 57,50 | 57,50 | 0,00 | 0,00 |

`netMinor` equivale a emisión menos notas menos importe anulado. `netCollectedMinor` equivale a cobros menos devoluciones. `dueMinor` y `refundDueMinor` expresan la diferencia en una sola dirección. `documentStatus` informa si el documento está emitido, ajustado, acreditado íntegramente o anulado. `settlementStatus` señala pendiente, parcial, saldado o con devolución debida. Una factura totalmente acreditada puede quedar saldada sin haberse cobrado. Después de una anulación únicamente se permite informar devoluciones.

## Antes de habilitar un conector

1. Verificar documentación oficial del proveedor, identidad y permisos, credenciales rotables, autenticación, límites de consulta y disponibilidad de identificadores, cambios y versiones en un entorno de prueba.
2. Implementar recepción duradera, deduplicación transaccional y comprobación del ámbito al recibir y al aprobar. Confirmar al proveedor solo después de guardar de forma segura. Acotar reintentos, registrar incidencias y poder pausar una conexión.
3. Conciliar contra factura, obligación, movimiento y cierre existentes. Elegir explícitamente si se reconoce al emitir o al cobrar, con revisión contable por titular. Impedir doble registro en cualquier modalidad. La proyección comercial incluye el impuesto y no debe pasarse directamente al rubro de ingresos.
4. Probar en el piloto con datos sintéticos, permisos revocados, dos titulares, fallos de red y reenvíos entre sesiones. Medir CPU remota y lecturas D1 antes de seleccionar el tamaño real de lote. Los 200 eventos son un límite local de seguridad funcional, no una medición remota.

Las [pruebas locales](../tests/invoice.test.ts) se ejecutan con `node --test tests/invoice.test.ts`. Cubren caja separada de venta, métodos mixtos, monedas, controles de ámbito, conflictos, reordenamiento, anulaciones, devoluciones y el límite del lote.
