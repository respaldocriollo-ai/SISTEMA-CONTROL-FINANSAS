# Hito 11 · Imputación de pagos a vencimientos

La [migración 0040](../migrations/0040_finance_allocations.sql) amplía los [eventos de financiación](financiacion-eventos.md). Los pagos previos conservan su historial y no se asignan por semejanza de importe o fecha. Una previsión de préstamo o tarjeta sin contrato permanece independiente. El despliegue y la activación remota requieren verificación aparte.

## Selección y registro

1. Consultar el contrato y sus eventos. El primer tramo de `GET /api/v1/books/:book/finance/contracts/:contract/events?familyId=…` devuelve `balanceMinor` y `drawnMinor` en unidades menores como cadenas. La lectura usa el saldo de la última secuencia y el historial de la misma instantánea. El capital desembolsado neto solo aplica a préstamos. Las páginas con `before` omiten esos totales.
2. Consultar `GET /api/v1/books/:book/obligations?familyId=…&state=open&contractId=…`. Entre los vencimientos abiertos vinculados al contrato se debe seleccionar uno al registrar un pago. Sin vencimientos abiertos se admite pago sin imputar. El usuario nunca debe registrar el mismo pago en el diario ordinario.
3. Enviar a la ruta de eventos una operación `payment` con `obligationId` y `obligationRevision` del vencimiento elegido, además de la secuencia del contrato, fecha, moneda, caja, método, componentes, rubros y motivo cuando corresponda. Si no hay vínculo se omiten las dos propiedades. Cada intento de una misma operación conserva su clave de idempotencia. Una corrección requiere revisar de nuevo el vencimiento y su versión.
4. Para revertir, enviar `reversalOf`, secuencia nueva, fecha, moneda y motivo. El servidor recupera los componentes, el vínculo original y la revisión vigente. La API rechaza que el cliente elija otro vencimiento durante un reverso.

## Integridad

- Un único evento inmutable representa el pago. La vista `finance_allocations` calcula la aplicación del principal, intereses y comisión, con signo negativo para reversos. El evento conserva la revisión que se observó. La vista expone la revisión resultante, una unidad mayor.
- El disparador comprueba familia, libro, contrato, vigencia, revisión y operación. Los abonos pueden ser parciales. La suma no puede superar el importe elegido del vencimiento. Si el préstamo tiene desglose, cada componente tiene su propio límite acumulado. Para tarjetas, la cuota prevista y la deuda total del contrato pueden diferir.
- Las validaciones se ejecutan por fecha efectiva y secuencia. Un abono tardío que excedía el saldo histórico se rechaza aunque un reverso posterior haya liberado saldo. Si falla la última línea, se deshacen también el evento, su saldo y la aplicación.
- `obligation_status` consolida el importe y la revisión. Los vencimientos de factura u otro concepto conservan sus vínculos con el diario. Un pago financiero pendiente de reversión impide cancelar el vencimiento. Al revertir todo se permite cancelar justificadamente la previsión. Para archivar el contrato se exige deuda pendiente cero y ausencia de vencimientos abiertos.
- La vista de capacidad de pago descuenta solo el remanente. En el ejemplo de USD 1.000 prestados, dos abonos de 55 cada uno con 50 de capital y 5 de interés dejan 890 en caja, 900 de deuda y −10 de resultado. El vencimiento de 110 queda satisfecho. Revertir un abono vuelve a dejar 55 pendientes.

## Respuestas y límites

| Código | Acción |
|---|---|
| 400 INVALID_INPUT | Revisar el par de campos o quitarlo en el reverso |
| 409 FINANCE_SCHEDULE_CONFLICT | Actualizar vencimientos y comprobar el contrato, la revisión y las cancelaciones |
| 422 FINANCE_SCHEDULE_REQUIRED | Seleccionar un vencimiento abierto del contrato |
| 422 FINANCE_SCHEDULE_EXCESS | Revisar el saldo y el desglose disponible en la fecha indicada |
| 422 FINANCE_SCHEDULE_MISMATCH | Revisar el tipo de operación y la procedencia del vínculo |

El alcance es una cuota y un método por evento. Quedan fuera la distribución automática entre varios vencimientos, el recálculo de intereses y los anticipos que requieren rehacer el calendario. Probar en local con `node --test tests/finance-allocations-sql.test.ts tests/finance-events.test.ts tests/finance-links.test.ts tests/obligations.test.ts tests/outlook.test.ts`.
