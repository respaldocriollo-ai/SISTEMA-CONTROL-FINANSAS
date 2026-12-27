# Calendario en meses con muchos movimientos

## Qué cambió

La lectura sigue utilizando una sola consulta SQL para validar la sesión, comprobar acceso y devolver el mes. La versión de referencia `e4fc0d8` reunía cada asiento y cada apunte financiero, concatenaba su origen con el identificador y contaba los valores distintos por fecha. Con un diario denso, esa ordenación crecía con el número de apuntes del mes.

La consulta actual agrupa los asientos ordinarios por fecha mientras recorre `journal_by_date`. Cada asiento tiene una categoría. La financiación se agrupa primero por fecha y evento a través de `finance_by_date` y después por día. Un pago con comisión e interés cuenta una vez. Si comparte identificador con un asiento ordinario, ambos cuentan. Solo pasan al último agrupamiento hasta dos filas por fecha. Las cantidades se suman en unidades menores enteras y se devuelven como texto. La lectura del principal en caja sigue separada de los resultados.

El plan de SQLite conserva ambos índices por familia, libro y rango de fechas. Desaparece `USE TEMP B-TREE FOR count(DISTINCT)`. Aún hay dos agrupaciones temporales, una para los eventos de financiación y otra para combinar los totales diarios. El diario ordinario ya no debe ordenar individualmente los identificadores para deduplicarlos.

## Reproducir

Con Node 24 y las dependencias locales instaladas, ejecutar desde la raíz.

```sh
node --test tests/agenda*.test.ts
node tests/agenda-density.mjs
```

El segundo comando sustituye solo la parte que calcula los resultados en la misma consulta de calendario. Alterna el orden de las versiones, descarta cuatro rondas de calentamiento y exige idéntico JSON, 29 días e importes y conteos exactos. Las mediciones son locales con credenciales sintéticas. Los datos densos se cargan exclusivamente en SQLite en memoria. La comprobación de compatibilidad de D1 usa Wrangler y Miniflare con dos inserciones de 29 filas cada una y elimina la base temporal al terminar.

| Motor | Movimientos de febrero y enero, respectivamente | Lecturas por versión | p50 antes y después (ms) | p95 antes y después (ms) |
|---|---:|---:|---:|---:|
| SQLite 3.54.1 en memoria | 10 000 y 10 000 | 32 | 13,448 → 6,071 | 14,894 → 7,813 |
| D1 local | 29 y 29 | 10 | 4,477 → 4,066 | 12,085 → 6,652 |

En el caso denso el tiempo mediano cayó aproximadamente un 55 %. Solo se incluyen gastos ordinarios en esta medición. Las pruebas funcionales cubren además la financiación, reversos, roles, notas y conflictos de identificadores. Se descartó una ejecución inicial interrumpida al desconectarse el entorno durante la fase de D1. No se validó D1 con alta densidad.

En el caso ligero D1 contabilizó 111 filas leídas antes y 112 después, con cero escrituras. La optimización reduce el trabajo de agrupación en el diario denso, sin demostrar ahorro de filas facturables. Con diez lecturas, el p95 local es el máximo. Los tiempos incluyen la llamada al motor desde Node y no representan CPU del Worker en Cloudflare.

## Interpretación de las sondas

La sonda de lecturas separa `calendar` y `loan-calendar` de `report` y `loan-report`. En el verificador, los calendarios ya esperan como mínimo una consulta por lectura. Para los informes, usar el modo `--single-report` únicamente en versiones que combinen la autorización y el informe. No comparar la duración HTTP de una tanda con el indicador remoto de CPU ni considerar verificada una ventana con telemetría incompleta. No se ejecutaron sondas remotas durante este ensayo.
