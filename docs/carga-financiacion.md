# Financiación · concurrencia y volumen local

## Dos escrituras incompatibles

Ejecutar `node --test tests/finance-race.test.ts`. Cada caso prepara un fichero SQLite temporal en modo WAL y lo destruye al terminar. Dos hilos con conexiones independientes leen la misma secuencia y, si corresponde, la misma revisión de cuota. Una barrera les permite enviar sus instrucciones de escritura solo cuando ambos tienen esa lectura.

El propietario y el administrador intentan pagar 800 y 900 USD sobre un principal de 1 000 USD, con claves distintas. En una prueba hay una cuota vinculada y en la otra se paga directamente. Solo se admite uno de los dos pagos. El segundo recibe un conflicto de secuencia o revisión. Si el perdedor actualiza la revisión y la secuencia e intenta de nuevo pagar el mismo importe, se rechaza por exceso. Se comprueban la caja y el saldo finales, las claves foráneas, las filas de eventos y apuntes, las instantáneas y la atribución única de la cuota.

Ambos casos pasaron en tres ejecuciones seguidas. Un bloqueo o tiempo de espera de SQLite cuenta como fallo. La prueba cubre contención entre dos escritores locales. La cola de ejecución, las réplicas y las latencias de D1 requieren mediciones separadas.

## Volumen sintético

Ejecutar `node scripts/bench-finance-local.mjs` con Node 24. Ajustar FINANSAS_BENCH_ROUNDS entre 1 y 100 para repetir. Se ejecuta por separado de npm test. Usa SQLite en memoria, migraciones del repositorio y datos ficticios, sin red.

- Diez préstamos con cien vencimientos cada uno, 800 cuotas completas, 100 parciales y 100 sin pagar. Las 900 asignaciones incluyen principal, intereses y comisión. Quedan 200 cuotas con saldo pendiente de 15 600 USD en total.
- Cinco tarjetas con 818 compras o pagos cada una. Cada once operaciones se liquidan las diez compras anteriores.
- 5 000 eventos, 5 000 instantáneas, 11 800 apuntes y ningún asiento ordinario duplicado. El script verifica partida doble, caja, resultados, claves foráneas y retornos de las consultas.
- Las altas usan sentencias preparadas y una transacción local con las restricciones y disparadores reales. Las consultas usan el adaptador SQLite de pruebas. Los recorridos de ruta incluyen la sesión sintética y la decodificación JSON. La consulta de resumen invoca directamente journalSummary.

## Medición de referencia

Node v24.22.3 y SQLite 3.54.1. Primera corrida de veinte mediciones tras un calentamiento por consulta. Carga total de 1 836 ms y tamaño lógico local de 4 919 296 bytes, incluido el esquema. Las filas de inserción miden individualmente las 910 altas de préstamo y 4 090 de tarjeta.

| Operación | Mediana ms | p95 ms |
| --- | ---: | ---: |
| Alta de préstamo o pago | 0,249 | 2,065 |
| Compra o pago de tarjeta | 0,120 | 0,809 |
| Primera página de tarjeta con saldo | 4,549 | 9,990 |
| Historial completo de 818 eventos en 17 páginas | 53,440 | 91,998 |
| Primera página de cuotas pendientes | 22,994 | 39,643 |
| Cuotas pendientes de un préstamo | 13,215 | 19,483 |
| Cuotas cerradas con desplazamiento 750 | 22,995 | 47,478 |
| Extracto de 110 movimientos de caja en 2024 | 20,844 | 35,822 |
| Balance de comprobación de 2024 | 101,803 | 145,852 |
| Resumen anual | 2,844 | 5,499 |

Estos son tiempos de pared locales con carga concurrente de otros procesos. Incluyen ejecución de SQLite en el proceso de Node. No equivalen a CPU de Workers, filas facturables de D1 ni latencia de red. No acreditan cumplimiento de los límites gratuitos.

## Riesgos detectados

1. El plan inicial del balance materializó book_postings_v2 antes de acotar familia y libro. EXPLAIN mostró recorridos completos de pagos, asientos, traslados y apuntes financieros. Incluso si el resultado es privado, el coste puede crecer con los datos de otras familias. Revisar los filtros de cada rama e índices con trialPlan en la salida del script.
2. Los totales y pagos por cuota pueden recalcularse al cambiar de página. El desplazamiento profundo añade trabajo. Evitar recargar toda la cartera al abrir una ficha y medir lecturas con el filtro por contrato.
3. Un historial completo requiere 17 peticiones con esta carga. Conservar la primera página y el último saldo hasta que se solicite más detalle.
4. El ensayo usa fechas crecientes. Los eventos atrasados requieren recalcular los saldos históricos del contrato. Antes de aumentar los topes conviene medir también retroactividad y concentración en una sola cuota, junto con lecturas, escrituras e índices reales en el piloto.

## Corrección del alcance del balance

El filtro de familia, proyecto y fecha final se aplica directamente a la vista. Se conserva la comprobación de acceso. El nuevo plan busca por índice en las cinco ramas antes de agrupar. `tests/trial-balance.test.ts` comprueba las búsquedas y rechaza volver a materializar la vista completa. Al repetir 20 rondas con carga paralela y un único libro poblado se midieron 100,641 ms de mediana y 166,424 ms de p95. El cambio limita el trabajo en otros libros. No se evidencia una reducción de latencia en este caso.
