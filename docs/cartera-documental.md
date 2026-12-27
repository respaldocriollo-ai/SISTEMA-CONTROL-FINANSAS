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

La consulta SQL lee permisos, contexto, totales y página en la misma instantánea. Usa la proyección almacenada al cierre del lote correspondiente. Si el corte cae dentro de un lote, reconstruye el saldo con los eventos hasta esa fecha. No utiliza el saldo final de un lote futuro.

Verificación local con `node --test tests/invoice-portfolio.test.ts`.
