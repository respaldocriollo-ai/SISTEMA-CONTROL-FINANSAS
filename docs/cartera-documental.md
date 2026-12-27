# Cartera de comprobantes a una fecha

Permite consultar qué queda por cobrar o devolver según los eventos de la [bandeja manual](facturacion-entrada.md). Cada comprobante aparece una sola vez dentro del proyecto y titular actuales. Los resultados se calculan en la moneda del proyecto. Se admiten titulares de cualquier país con identificación configurada.

## Uso e interpretación

El corte incluye los eventos con fecha efectiva igual o anterior al día elegido. El límite es el día actual en la zona del proyecto. Una carga retroactiva puede cambiar el resultado de una consulta posterior para la misma fecha. La fecha de recepción del archivo no determina el corte.

| Estado | Condición |
| --- | --- |
| pending | Hay saldo a cobrar y el vencimiento es igual o posterior al corte. Incluye el pago parcial. |
| overdue | Hay saldo a cobrar y el vencimiento ya pasó. |
| settled | Saldo documental cero, incluso si procede de una anulación. No implica conciliación bancaria. |
| refund_due | Los cobros netos superan el importe documental. Esa diferencia queda por devolver. |

Todos los comprobantes admitidos tienen vencimiento. El neto documental descuenta notas de crédito y se hace cero con la anulación. El cobro neto descuenta las devoluciones ya efectuadas. Un exceso en una factura nunca reduce la deuda de otra. El total vencido ya está incluido en el total por cobrar.

La consulta no crea movimientos ni obligaciones. No sumar esta cartera a cuentas por cobrar registradas manualmente, ingresos ni caja. Un mismo cobro puede constar tanto en el diario como en la bandeja. La aplicación no ha verificado su conciliación ni la validez tributaria del documento.

## Contrato

`GET /api/v1/books/{bookId}/invoice-portfolio?familyId=home&asOf=2024-02-29&state=all&offset=0`

- Solo propietario o administrador familiar vigente. El servidor determina el titular desde el proyecto activo. Una asignación histórica, emisor o moneda incompatible requiere revisión y genera 409 INBOX_SCOPE_CHANGED.
- Los parámetros familyId y asOf son obligatorios. El filtro state admite all o un estado de la tabla. Sin filtro se consultan todos. Se ordena por vencimiento e invoiceId, identificador único por familia y titular.
- La respuesta incluye bookId, holderId, holderName, issuerTaxId, currency, asOf, state, reviewRequired, totals, invoices y nextOffset. El recuento invoiceCount es numérico. Todos los importes son cadenas de enteros en unidades menores.
- Cada fila contiene invoiceId, number, establishment, pointOfSale, date, dueDate, state, netMinor, netCollectedMinor, dueMinor y refundDueMinor. Los totales del filtro completo incluyen invoiceCount, dueMinor, overdueMinor y refundDueMinor.
- Páginas de 25 resultados. Usar nextOffset hasta recibir null. Las páginas sucesivas podrían cambiar por importaciones concurrentes. Para generar un archivo de una sola instantánea usar export=1 sin desplazamiento. Si el filtro supera 500 facturas se devuelve 422 PORTFOLIO_EXPORT_CAPACITY. Se admite un filtro más restrictivo.
- Límite de 5 000 eventos históricos del proyecto y titular, incluidas versiones posteriores al corte. El exceso devuelve 422 PORTFOLIO_CAPACITY sin resultados parciales. No es una garantía de rendimiento de D1.

## Lectura y coste

Una sola consulta comprueba sesión, usuario activo, rol, titular y asignación en la misma instantánea que los importes y la página. La cartera calcula todos los cortes a partir de los eventos validados hasta el día elegido, tanto dentro de un lote como al cierre. No necesita copiar la proyección de cada lote ni volver a unir el historial. El cálculo conserva las unidades menores enteras.

D1 devuelve una fila con los metadatos una sola vez y una lista de documentos en el orden del contrato. La API reconstruye los nombres de los campos antes de responder. Al superar el límite de exportación, D1 no construye una página parcial. Solo se reutiliza el formateador de la última zona horaria, sin almacenar saldos, contenido de respuestas, sesiones ni la fecha del día.

En la prueba sintética de 500 comprobantes, las filas SQLite serializadas en JSON pasaron de 247 794 a 57 080 bytes. Con 25 comprobantes pasaron de 12 269 a 3 077 bytes. Estas cifras miden los datos del resultado intermedio local y dependen de la longitud de los documentos. El consumo de CPU y su percentil 95 requieren una medición separada en el piloto.

Verificación local con `node --test tests/invoice-portfolio.test.ts tests/report-isolation.test.ts tests/portfolio-*.test.ts`. Se compara el saldo diario contra la proyección canónica, incluidas emisiones, pagos parciales, notas de crédito, anulaciones y devoluciones.

## Ensayo de volumen reproducible

Desde la raíz, con Node 24, ejecutar `node scripts/bench-portfolio-local.mjs`. Usa SQLite en memoria, aplica las migraciones del repositorio y recorre las rutas internas con solicitudes sintéticas. No abre ningún servidor ni utiliza cuentas o datos reales. El valor predeterminado es de cinco repeticiones tras una consulta de referencia por escenario. Se puede ajustar de 1 a 100 con `FINANSAS_BENCH_ROUNDS`.

Se importan por vista previa y confirmación 100 lotes con 20 eventos en orden inverso por lote. Son 500 facturas de 100,00 USD con cobros mixtos de 75,00, créditos de 35,00 y devoluciones de 5,00 o 10,00. Cada corte conserva exactamente las unidades menores. Al final quedan 250 facturas saldadas y otras 250 con 1 250,00 USD en total por devolver. La prueba compara las 20 páginas con la exportación completa. Otra familia reutiliza el mismo identificador de proyecto, emisor y factura con importes diferentes. También se verifican otro proyecto vacío, acceso denegado a un lector y a un propietario ajeno y ausencia de escrituras al consultar.

Resultados de referencia con Node 24.22.3 y SQLite 3.54.1, sobre 2 000 eventos de la familia principal y 4 de control en la otra familia.

| Corte o filtro | Documentos | Filas de resultado SQL | Bytes SQL | Bytes de respuesta |
| --- | ---: | ---: | ---: | ---: |
| Emisión | 500 | 1 | 59 185 | 115 667 |
| Cobros | 500 | 1 | 60 190 | 116 672 |
| Solo vencidos tras cobrar | 250 | 1 | 30 244 | 58 480 |
| Créditos | 500 | 1 | 61 184 | 117 666 |
| Devoluciones | 500 | 1 | 59 434 | 115 916 |
| Solo pendientes de devolver | 250 | 1 | 30 489 | 58 728 |
| Primera página final | 25 | 1 | 3 164 | 5 969 |
| Otra familia | 1 | 1 | 412 | 507 |
| Otro proyecto | 0 | 1 | 288 | 270 |

`rows` cuenta filas devueltas por la sentencia, no las filas que D1 factura por examinar. `sqlBytes` corresponde al arreglo de resultados serializado en JSON UTF-8. `responseBytes` mide el cuerpo JSON sin comprimir de la API. Los percentiles de tiempo local abarcan desde la llamada a la ruta hasta obtener la respuesta, sin la preparación de los lotes ni las aserciones. Dependen de la carga de la máquina y no representan el uso de CPU del Worker.
