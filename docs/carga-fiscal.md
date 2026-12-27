# Ensayo local de volumen del papel fiscal

Este ensayo mide la consulta mensual del papel de trabajo fiscal de Ecuador con datos sintéticos locales. No prueba la recepción de facturas, no certifica el cumplimiento del SRI y no mide el CPU de un Worker en Cloudflare.

## Reproducir

```sh
node scripts/bench-fiscal-volume.mjs
```

El ensayo usa Node.js y SQLite en memoria, carga las migraciones locales, hace una pasada de calentamiento y mide tres pasadas anuales para dos titulares. Cada pasada consulta los 12 meses de cada titular. No usa red, datos de clientes ni servicios reales.

Se pueden ajustar los parámetros, dentro de los rangos validados por el script:

```sh
FINANSAS_FISCAL_BENCH_INVOICES=60 \
FINANSAS_FISCAL_BENCH_RUC_B=30 \
FINANSAS_FISCAL_BENCH_ROUNDS=3 \
node scripts/bench-fiscal-volume.mjs
```

El RUC sintético A tiene dos proyectos, uno USD y otro MXN, con 60 facturas por proyecto al mes. El RUC sintético B tiene un proyecto USD con 30 facturas al mes. Todas las fechas de pago, crédito y devolución siguen a la emisión. Las facturas tienen dos pagos parciales; las líneas incluyen pagos mixtos en efectivo, transferencia y depósito. En las facturas con devolución, los pagos son 60 % y 40 %, después se registra un crédito de 5 % y una devolución de 8 % del primer pago (4,8 % del documento), dentro del importe excedente por el crédito. Se agregan créditos a cada quinta factura no anulada, devoluciones a cada décima y anulaciones a cada duodécima. Los eventos se insertan en lotes de hasta 20 para seguir el tamaño máximo aceptado por la ruta manual. También se agregan movimientos de diario mensuales.

El reductor independiente suma `BigInt` desde las estructuras sintéticas de eventos y movimientos, sin leer los resultados del SQL para construir el esperado. Compara por mes y proyecto ingresos, egresos, saldo, facturas emitidas, créditos, anulaciones, pagos, devoluciones, medios de pago, base imponible e impuesto. Compara además los totales separados por moneda, ejecuta `checkFiscal` y confirma que un RUC no reciba proyectos del otro. Antes de insertarlos en SQLite, valida cada una de las 1.800 historias con `projectInvoiceBatch`, que comprueba el orden cronológico, pagos, créditos, referencias y límites de devolución.

## Límites observados

La consulta en [src/fiscal-workpaper.ts](../src/fiscal-workpaper.ts) corta los datos para poder rechazar informes incompletos:

- Más de 100 proyectos del titular.
- Más de 20.000 líneas del libro mayor y asientos de financiación dentro del mes consultado.
- Más de 5.000 eventos históricos de facturas para el RUC, sin acotar por el mes pedido.

Al superar cualquiera de esos límites, la ruta responde `422 FISCAL_CAPACITY` y no entrega totales parciales. El ensayo confirmó ambos lados del límite histórico: con 4.584 eventos de base, se añadieron 416 y el informe aceptó exactamente 5.000 eventos; al añadir uno más, la ruta respondió `FISCAL_CAPACITY` sin `totals`.

La ruta procesa un mes por solicitud. Un reporte anual que consulte los 12 meses vuelve a leer el historial del titular en cada llamada; por eso la carga anual no equivale a una sola consulta. La optimización conserva una pasada acotada por todo el historial para `overflow`, `mismatch` y `taxMismatch`. Después identifica facturas con eventos del mes y calcula ventanas, residuos y métodos solo sobre todas las versiones de esas facturas. Así se mantienen los créditos y anulaciones anteriores, pero las facturas ajenas al periodo no entran al ordenamiento de ventanas.

El `EXPLAIN QUERY PLAN` local mostró búsquedas por `invoice_assignment`, `journal_by_date`, `finance_by_date` y el índice de eventos `(family_id, legal_entity_id, event_id)`. También mostró `report_invoices` materializado y una búsqueda automática por `(book_id, invoice_id)` al reducir el historial que alimenta las ventanas. La pasada global sigue siendo necesaria para validar el titular y mantener el límite histórico de 5.000 eventos.

## Comparación A/B local

Entorno de estas ejecuciones: Node.js 24 con SQLite en memoria. Baseline y versión optimizada usaron el mismo conjunto sintético validado; cada ejecución tuvo una pasada anual de calentamiento y tres pasadas medidas (36 solicitudes por RUC). Los tiempos son milisegundos. Cada corrida optimizada vuelve a verificar las 72 respuestas mensuales con el reductor independiente.

| Versión / corrida | Eventos RUC A | Filas de historia en ventanas | SQL mediana | SQL p95 | SQL máximo |
| --- | ---: | ---: | ---: | ---: | ---: |
| Baseline | 4.584 | 4.584 | 51,749 ms | 143,117 ms | 357,396 ms |
| Optimizada 1 | 4.584 | 382 | 39,213 ms | 71,925 ms | 72,893 ms |
| Optimizada 2 | 4.584 | 382 | 56,288 ms | 103,934 ms | 106,758 ms |
| Optimizada 3 | 4.584 | 382 | 59,190 ms | 120,781 ms | 172,187 ms |

En las tres corridas optimizadas, la mediana de los p95 fue 103,934 ms, 27 % menor que el baseline. La mediana de los máximos fue 106,758 ms frente a 357,396 ms en el baseline. La mediana de SQL varió: una corrida fue más rápida que el baseline y dos fueron más lentas, así que el entorno compartido no da una conclusión estable para el tiempo medio. Sí es estable la reducción del trabajo de ventanas: de 4.584 a 382 filas por mes (91,7 %). La pasada global de validación sigue examinando los 4.584 eventos.

Para RUC B, con 1.164 eventos y un proyecto, las tres corridas optimizadas midieron SQL p95 de 27,079 ms, 58,470 ms y 63,488 ms; el baseline de control midió 35,259 ms. No hay una mejora consistente para este titular más pequeño. La variación del anfitrión impide fijar con estas cifras un presupuesto de CPU de Cloudflare.

La consulta mantiene una lectura SQL por reporte; el bytecode SQLite pasó de 2.184 a 2.253 opcodes por el CTE de selección mensual. Los tiempos varían entre ejecuciones y no se deben convertir a CPU de Cloudflare.

## Lectura operativa

El límite más cercano en esta carga sigue siendo el historial completo del RUC. Con dos proyectos que registran 60 facturas al mes cada uno y los créditos, pagos, devoluciones y anulaciones sintéticos, el reporte llega a 91,7 % del cupo histórico. La optimización reduce el trabajo de ventanas y el desglose detallado; no quita la validación global ni sube el límite. Si un RUC supera los 5.000 eventos, el sistema sigue rechazando sus papeles mensuales para evitar informes parciales. La medición local no demuestra cómo rendirá el mismo SQL en D1 remoto o en CPU de Workers.

El benchmark ejercita la consulta del informe sobre datos insertados directamente en SQLite local. No mide generación de PDF/XLSX, importación de archivos, D1 remoto, latencia de red, cuota diaria, CPU de Workers, ni el comportamiento de un RUC con más de 100 proyectos o más de 20.000 apuntes en un mismo mes.
