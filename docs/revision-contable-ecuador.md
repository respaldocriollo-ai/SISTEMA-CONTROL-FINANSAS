# Guion breve de revisión contable interna — Ecuador

Esta guía ayuda a una persona contadora a revisar los papeles de trabajo que genera el sistema. **No es una guía del SRI ni una declaración tributaria.** El sistema no verifica la existencia o validez del RUC, no decide el régimen u obligaciones, no determina tarifas ni calcula un impuesto aplicable, y no presenta formularios. La revisión profesional y las fuentes originales siguen siendo necesarias.

## Alcance del sistema

- El informe se solicita por mes y titular habilitado. Para este módulo, el titular debe estar configurado como Ecuador y el identificador solo se valida por su forma de 13 dígitos. Esa validación no confirma que el RUC exista.
- El diario y los eventos documentales se presentan por separado. El informe no suma facturas, créditos, cobros o devoluciones al neto del diario.
- Las cifras de base e impuesto se copian de los eventos importados. La aplicación comprueba que cada base más impuesto coincida con el total de su evento; no infiere una tasa ni completa valores históricos ausentes.
- Los proyectos y monedas permanecen separados. No se convierten importes ni se mezclan USD con otra moneda.
- El papel mensual es interno y requiere revisión. La vista anual agrupa los doce meses que se consultaron por titular, proyecto y moneda; tampoco es una declaración oficial.

## Guion de revisión

1. **Confirma el alcance.** Revisa titular, identificador, mes, proyectos, moneda y advertencias del informe. Contrasta el titular y la asignación del proyecto con los documentos y registros que tengas autorizados. Si aparece `UNVERIFIED_RUC`, recuerda que el sistema solo comprobó la forma del identificador. `ARCHIVED_HOLDER`, `ARCHIVED_PROJECTS` y `NO_PROJECTS` requieren confirmar que la selección sea la esperada.
2. **Revisa el diario.** Por cada proyecto, compara ingresos y gastos del mes con sus asientos de origen. Conserva la moneda del libro. Comprueba por separado las operaciones de financiación que estén incluidas en el diario; no añadas el principal de un préstamo al ingreso de operación por el hecho de que haya entrado efectivo.
3. **Revisa los documentos.** Contrasta emitidos, notas de crédito y anulaciones con cada comprobante disponible. Las anulaciones usan el saldo documental que queda después de créditos anteriores. Verifica también la fecha del evento usada para ubicarlo en el mes.
4. **Revisa cobros y devoluciones.** En cada proyecto y moneda, suma las líneas por método y coteja su suma con el total cobrado o devuelto. Si aparece `unclassified`, el evento histórico no tenía desglose por método; verifica el comprobante de pago o la evidencia disponible antes de asignarlo manualmente en otra herramienta.
5. **Revisa base e impuesto declarados.** Para cada documento, compara los importes del papel con el evento importado y su comprobante fuente. Comprueba emitidos, créditos, residuos anulados y netos por moneda. Si el informe marca datos antiguos como no disponibles, no los reemplaces con cero ni deduzcas una tasa.
6. **Cierra el año por separado.** Confirma que los doce meses del mismo titular estén presentes y que el anual coincida con la suma independiente de sus meses, proyectos y monedas. Conserva aparte las diferencias entre diario y documentos para investigarlas; no los sumes como si fueran una misma fuente.

## Cómo tratar una discrepancia

| Señal | Criterio práctico |
| --- | --- |
| Diario y documentos no coinciden | No es por sí solo un error de cálculo: son fuentes distintas. Rastrea fecha, asiento, comprobante, crédito, devolución y posible registro faltante antes de explicar la diferencia. |
| `FISCAL_DOCUMENT_CHANGED` | El documento tiene base/impuesto parcial o inconsistente, o la conciliación documental falló. Detén el uso de ese papel y contrasta el evento con el comprobante fuente. No ajustes la tasa desde este informe. |
| `FISCAL_SETTLEMENT_CHANGED` | El desglose de método está mal formado o sus líneas no suman al cobro/devolución. Detén el uso del desglose hasta verificarlo con la evidencia de pago. |
| `FISCAL_SCOPE_CHANGED` | La asignación del libro, titular emisor o moneda ya no coincide con el historial importado. Confirma la asignación y el origen antes de volver a emitir el papel. |
| `RUC_REQUIRED` o `ECUADOR_ONLY` | La configuración no cumple la condición del módulo. No interpretes el resultado como validación del RUC ni como revisión de un régimen. |
| `FISCAL_CAPACITY` | El papel se rechazó para evitar totales parciales. El límite actual es más de 100 proyectos del titular, más de 20.000 líneas de diario/financiación en el mes o más de 5.000 eventos históricos del titular. No uses exportaciones previas como si fueran el resultado actual. |
| `unclassified` o base/impuesto histórico no disponible | Conserva el dato como no desglosado/no disponible y documenta la evidencia que falta. No inventes una asignación o un importe. |

## Registro mínimo de revisión

Completa esta ficha fuera del informe, con información autorizada y la política de conservación aplicable:

- Titular y mes revisado:
- Proyectos y monedas cubiertos:
- Fuentes consultadas:
- Discrepancias y explicación respaldada:
- Importes o datos pendientes de evidencia:
- Decisión profesional y fecha de revisión:

Este guion organiza una revisión interna. No reemplaza procedimientos de la firma, la verificación de documentos originales ni las instrucciones oficiales vigentes.
