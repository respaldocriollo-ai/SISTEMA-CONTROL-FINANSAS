# Calendario y movimientos de financiación

En Calendario financiero, selecciona una fecha marcada con ↕. La sección **Financiación en caja y bancos** muestra las entradas y salidas de fondos de ese día y su diferencia. Despliega **Desglose por método** para comprobar efectivo, transferencia o depósito. Las salidas aparecen como cantidades positivas en su propia columna de cálculo. La variación es entradas menos salidas.

El resultado diario, el flujo de fondos y los vencimientos abiertos responden a preguntas distintas. Un préstamo recibido por 1.000 y una cuota pagada de 110, incluidos 10 de interés, dejan 890 de fondos adicionales, 900 de deuda y un resultado de −10. El interés ya forma parte del pago de 110. No lo restes de nuevo.

Una compra con tarjeta propia afecta al resultado el día de la compra. El pago de esa tarjeta aparece como salida de fondos el día en que se paga. Un reverso se muestra en la dirección opuesta, en su propia fecha efectiva. Un vencimiento programado por sí solo no modifica el flujo.

## Contrato de lectura

La ruta de calendario devuelve los importes en la moneda del espacio, con enteros de unidades menores codificados como texto.

| Campo | Qué agrupa | Uso |
| --- | --- | --- |
| days | Ingresos y gastos por día | Resultado y acceso al informe del día |
| financeCash | Una fila por fecha y método con date, method, movements, incomingMinor y outgoingMinor | Flujo de fondos de financiación |
| dues | Compromisos abiertos por fecha | Por cobrar y por pagar |

El mismo pago puede tener interés y comisión, pero solo una línea de caja. La consulta de financiación lee esa línea una vez sin unirla con rubros o vencimientos. Quedan fuera las transferencias ordinarias entre cuentas, las compras pendientes de pago y los datos de la contraparte. El calendario solo está disponible para miembros de la familia con acceso al espacio. Las credenciales exclusivas de caja no dan acceso.

## Verificación local

- `node --test tests/agenda*.test.ts` comprueba alcance, índice por fecha, capital, cargos, compras y pagos en meses distintos, reversos y calendario de obligaciones.
- `scripts/check-finance-cycle.mjs` exporta `checkFinanceCycle(page)` para el navegador autenticado en una D1 local desechable. Ejecutar tras el flujo de eventos con el hogar sintético seleccionado. Crea tres proyectos independientes en USD, JPY y KWD. Contrasta los importes del calendario y presupuesto con la cuota, el cierre y el balance. Descarga y verifica el balance y el corte en Excel y PDF. Luego revierte el pago y comprueba la reapertura del vencimiento sin cambiar la fotografía del cierre.
