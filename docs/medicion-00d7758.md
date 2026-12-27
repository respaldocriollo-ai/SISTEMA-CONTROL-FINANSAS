# Capacidad del piloto del 27 de diciembre de 2026

Aplicación `00d7758`, D1 hasta 0053. Datos sintéticos, sin activar proveedores ni producción. Para reproducir la tabla con esta versión, usar la opción `--single-report` tanto en verify-pilot-probes.py como en capacity-report.py. En versiones previas a 86d6f84 conservar los mínimos anteriores. Se eligió la primera muestra verificada por ruta, en orden cronológico. Las ventanas de medición son disjuntas y las lecturas no escribieron filas.

## Variación y límites

- En 4c3c69c el informe por rubro registró p95 de 11,107 ms y en tres repeticiones 3,662, 8,234 y 4,451 ms. Ahora hace una consulta por solicitud en vez de tres. Nueve solicitudes leyeron 18 558 filas frente a 18 504 anteriores. Ahorra viajes, pero lee seis filas adicionales por solicitud.
- En 00d7758 el mismo informe registró 7,612 ms en el primer lote, superior al objetivo interno de 7 ms. Siguieron 4,007, 5,590 y 2,938 ms y un lote inconcluso. También hubo muestras inconclusas de resumen y contratos. Se excluyen de la tabla y se mantienen como advertencia sobre la variabilidad.
- Corte anual de 366 días con una actividad diaria. En 4c3c69c el p95 fue de 7,696 ms y la repetición tuvo contadores incompletos al revisarla. En 00d7758 fueron 27 solicitudes, cero errores, 108 consultas y 9090 filas leídas. CPU p50 3,172 ms, p95 5,134 ms y máximo 7,548 ms. No extrapolar a varias cajas llenas.
- La cartera pasó de una muestra de 7,313 ms a otra de 4,086 ms. El ensayo local con 500 facturas mide un volumen diferente. No acredita ese volumen remoto.
- El objetivo sigue abierto hasta validar carga representativa de usuarios y margen real de las cuotas compartidas. Estas pruebas tampoco certifican servicios externos ni normativa fiscal.

Worker `e0e2fd64-7ec7-441e-8f0d-fb03edd14c52`

| Inicio UTC | Ruta | Solicitudes | CPU p95 ms | Máxima ms | Consultas D1 | Filas leídas |
|---|---|---:|---:|---:|---:|---:|
| 2026-12-27 16:40:42 | statement | 9 | 4.852 | 4.852 | 18 | 40194 |
| 2026-12-27 16:40:55 | trial | 9 | 2.592 | 2.592 | 18 | 15228 |
| 2026-12-27 16:41:26 | workpaper | 10 | 2.930 | 2.930 | 10 | 360 |
| 2026-12-27 16:41:44 | portfolio | 10 | 4.086 | 4.086 | 10 | 300 |
| 2026-12-27 16:42:01 | shifts | 10 | 5.592 | 5.592 | 10 | 130 |
| 2026-12-27 16:42:18 | deliveries | 10 | 3.243 | 3.243 | 20 | 60 |
| 2026-12-27 16:42:36 | filings | 10 | 2.701 | 2.701 | 10 | 300 |
| 2026-12-27 16:42:53 | fiscal-profile | 10 | 3.068 | 3.068 | 20 | 100 |
| 2026-12-27 16:43:11 | filing-history | 10 | 2.464 | 2.464 | 10 | 170 |
| 2026-12-27 16:43:29 | match-daily | 10 | 3.438 | 3.438 | 30 | 250 |
| 2026-12-27 16:44:17 | summary | 9 | 2.812 | 2.812 | 18 | 3393 |
| 2026-12-27 16:44:30 | report | 9 | 4.007 | 4.007 | 9 | 18558 |
| 2026-12-27 16:44:43 | calendar | 9 | 1.947 | 1.947 | 9 | 3636 |
| 2026-12-27 16:44:56 | alerts | 9 | 4.112 | 4.112 | 27 | 936 |
| 2026-12-27 16:45:22 | consolidated | 9 | 2.754 | 2.754 | 18 | 891 |
| 2026-12-27 16:46:04 | events | 9 | 2.986 | 2.986 | 27 | 135 |
| 2026-12-27 16:46:17 | loan-statement | 9 | 3.405 | 3.405 | 27 | 207 |
| 2026-12-27 16:46:31 | installments | 9 | 4.406 | 4.406 | 27 | 243 |
| 2026-12-27 16:46:44 | loan-report | 9 | 1.885 | 1.885 | 9 | 900 |
| 2026-12-27 16:46:56 | loan-calendar | 9 | 1.543 | 1.543 | 9 | 711 |
| 2026-12-27 16:49:10 | contracts | 9 | 3.292 | 3.292 | 27 | 36 |

## Repetición independiente desde las 18:04 UTC

Las ocho rutas de oficina y las ocho de libros tuvieron muestras verificadas. En una serie adicional de cuatro rutas falló la atribución del informe por rubro, con p95 observado de 7,146 ms en la ventana inconclusa. En préstamos quedaron inconclusos cuotas y calendario. La repetición verificó cuotas y el informe de préstamos, pero el calendario volvió a quedar inconcluso. Su muestra anterior válida se conserva en la tabla. Un lote inconcluso no permite atribuir sus métricas a las solicitudes de prueba.

El corte anual repitió los 27 accesos, 108 consultas y 9090 filas, sin errores ni escrituras, con p50 3,519 ms, p95 6,725 ms y máximo 8,193 ms. La cercanía al objetivo de 7 ms aconseja medir la densidad prevista antes del lanzamiento.
