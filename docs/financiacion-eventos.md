# Hito 11 · Registro de financiación en 0039

La [migración 0039](../migrations/0039_finance_events.sql) añade eventos y consultas. La escritura del piloto debe permanecer desactivada salvo pruebas aisladas. El contrato de 0033 y la previsión de 0034 por sí solos siguen sin mover fondos. La asignación a cuotas, el cierre y la conciliación completa siguen el [plan de deuda](diseno-deuda.md).

## Escritura única

La API valida las cuentas con [financingEntry](../src/domain/financing.ts) y escribe en `finance_events`. Cada operación pertenece a una familia, libro, contrato activo y moneda. Guarda identificador, secuencia del contrato desde 1, actor, fecha efectiva, instante UTC en milisegundos, fecha local calculada por el servidor, motivo, referencia externa opcional, clave de idempotencia por actor y libro y huella SHA-256. Los registros tardíos y reversos requieren motivo. El servidor resuelve la zona horaria. SQL comprueba el calendario y los límites de desfase UTC.

Los componentes de capital, interés y comisión son enteros en unidades menores. Su suma debe estar entre 1 y 10¹². Solo titular y administrador familiar pueden escribir. Se exige caja activa sin permiso activo de empleado para desembolso y pago, con método cash, transfer o deposit. Se rechaza alterar un período ya conciliado o anterior. Las compras, cargos y devoluciones de tarjeta propia no usan caja.

| Operación | Resultado | Cambio del saldo del contrato |
|---|---|---|
| disbursement | Ninguno | Aumenta el capital |
| payment de préstamo | Interés y comisión como gasto o ingreso según la dirección | Disminuye el capital |
| purchase de tarjeta | Gasto | Aumenta el pasivo |
| charge de tarjeta | Interés y comisión como gasto | Aumenta el pasivo |
| payment de tarjeta | Ninguno | Disminuye el pasivo |
| refund de tarjeta | Reduce el gasto de la compra referida | Disminuye el pasivo |

Un reverso conserva operación, componentes, cuentas y método del original e invierte los lados. Se admite una vez mediante `reversal_of_event_id`. Cada devolución identifica la compra mediante `purchase_event_id`. El acumulado por compra incluye sus reversos y se comprueba también en fechas intermedias. No se admite saldo a favor. Para revertir una compra con devoluciones deben revertirse antes todas ellas.

## Integridad y lecturas

- `finance_event_deltas` expresa aumentos de deuda o capital prestado con signo positivo. `finance_event_balances` guarda saldo y capital desembolsado neto por secuencia de registro. El préstamo no reutiliza capital pagado como crédito rotativo. La tarjeta sí libera cupo al pagar. Para saldos históricos sumar los cambios por fecha efectiva y secuencia. Una inserción anterior a otra fecha ya registrada valida todos los saldos intermedios.
- `finance_template_lines` materializa el cálculo al insertar en `finance_postings`. Cada línea identifica una cuenta ordinaria o el contrato. El disparador comprueba ordinal, lado, importe, número de líneas, total y equilibrio. Un fallo revierte también evento y saldo. El archivo de contrato con saldo se rechaza con `FINANCE_OPEN_BALANCE`.
- `book_postings_v2` distingue cuentas mediante los prefijos ledger: y contract:. Las líneas se identifican por familia, libro, origen, ID y ordinal. Los pagos ordinarios conservan sus ordinales y el rubro usa −1. Las transferencias son internas. `cash_lines_v2.signed_minor` es positivo al entrar efectivo o fondos. `result_lines_v2.signed_minor` representa el saldo natural del rubro y `result_minor` su contribución al resultado. Ambas vistas incluyen `ledger_account_id` sin prefijo.
- El límite SQL inicial es de 50 000 eventos por contrato. Queda pendiente medir el consumo real de CPU y lecturas de D1 antes de habilitar operaciones financieras. La migración no aplica cuotas ni genera declaraciones tributarias.

Ejecutar `node --test tests/finance-events-sql.test.ts tests/finance-events.test.ts`. Se contrastan las plantillas de TypeScript y SQLite, los pagos mixtos previos, los reversos, la integridad temporal, los permisos y un fallo en el último apunte.
