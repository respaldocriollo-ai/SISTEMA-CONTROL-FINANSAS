# Financiación al cierre por moneda

En el resumen familiar, consultar el periodo y abrir **Financiación al cierre**. El desplegable solicita el detalle una vez por consulta. Las descargas de financiación CSV y Excel contienen una fila por contrato y los subtotales de su moneda. Los archivos del resumen de ingresos y egresos siguen siendo independientes.

El saldo se calcula desde el primer movimiento hasta el día final incluido. Modificar únicamente la fecha inicial del resumen de ingresos y egresos no modifica el saldo de financiación. Cada grupo corresponde a una moneda de los espacios activos de la familia. No se convierte entre monedas.

| Dato | Alcance |
| --- | --- |
| Activo de financiación | Capital pendiente de préstamos otorgados. |
| Pasivo de financiación | Capital de préstamos recibidos y deuda de tarjetas, incluidos cargos de la tarjeta, menos pagos y devoluciones. |
| Cuotas pendientes | Parte pendiente de vencimientos vinculados a contratos cuya fecha es igual o anterior al corte. Pueden incluir intereses y comisiones. |
| Otras obligaciones | Saldo por pagar o cobrar de vencimientos sin contrato cuyo plazo ya se cumplió al corte. |

El sistema **no suma las cuotas a los saldos de sus contratos**. Tampoco añade al saldo las demás obligaciones registradas, que pueden ser previsiones manuales. Las cuotas pendientes al corte no equivalen al principal total por pagar. Si un préstamo de 500 USD tiene una cuota de 110 y ya se pagaron 50 de capital y 5 de intereses, el pasivo es 450 y el resto de la cuota es 55. La deuda presentada no es 505. El límite aprobado de una tarjeta no es un saldo adeudado.

La vista utiliza la fecha efectiva de pagos y reversos, también en gastos ordinarios vinculados a obligaciones. Se utiliza el calendario vigente corregido, incluidas cancelaciones y desvinculaciones administrativas. Una corrección administrativa puede cambiar la lectura de un corte pasado. No se reconstruye qué sabía el usuario en el momento del cierre. Se conserva el movimiento de los contratos luego archivados cuando su fecha de inicio no excede el corte. Se excluyen los espacios archivados como en el consolidado ordinario.

## Integración

`GET /api/v1/reports/summary?familyId=home&from=2024-02-01&to=2024-02-29&financing=1`

El modo de financiación entrega asOf y groups. Los grupos incluyen currency, assetMinor, liabilityMinor, installmentsInMinor, installmentsOutMinor, receivableMinor, payableMinor y contracts. Cada contrato identifica espacio e id, nombre, tipo, saldo y cuotas pendientes. Los importes son cadenas enteras en unidades menores. Se exige membresía vigente de propietario, administrador o lector. Un permiso de caja no autoriza la consulta.

Una única instrucción SQL calcula las cifras del panel, separada de la consulta del resumen de flujos. Se limita a 100 espacios, 500 contratos, 20 000 eventos financieros, 5 000 vencimientos y 20 000 aplicaciones ordinarias. Se rechaza el exceso sin entregar resultados incompletos. El resumen de flujos sigue disponible. Verificar con `node --test tests/consolidation*.test.ts`.
