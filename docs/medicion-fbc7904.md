# Medición del piloto del 27 de diciembre de 2026

La revisión [fbc7904](https://github.com/respaldocriollo-ai/SISTEMA-CONTROL-FINANSAS/actions/runs/52176633530) se desplegó en el piloto con esquema 0053. Se cotejaron 83 activos públicos, la versión, el manifiesto y la denegación de acceso sin sesión. Chromium probó el retorno tras desconexión en español e inglés. Falta el [recorrido físico](instalacion-acceso.md).

## Informe anual

Para 366 días sintéticos con una atención diaria se observaron 27 de 27 solicitudes de la versión indicada, sin errores, con CPU p95 de 6,263 ms y máximo de 7,963 ms. D1 registró 108 consultas, 9090 filas leídas y cero escrituras. La muestra anterior de 0325f9c quedó inconclusa con 26 de 27 solicitudes. No se mezclaron versiones.

## Cobertura y variabilidad

El presupuesto local exige p95 inferior a 7 ms y máximo de hasta 10 ms. La primera muestra de cartera registró 7,088 ms de p95, por encima del objetivo interno. En turnos se observaron 7,670 ms con recuento incompleto. Se conservan esos resultados en el recuento de lotes. Un segundo lote favorable no prueba estabilidad bajo concurrencia. Las ventanas corresponden a lecturas sintéticas aisladas. El cálculo de [cuotas compartidas](escenarios-capacidad.md) usa otro intervalo y comprende la cuenta completa.

| Ruta | Estado | Lotes |
|---|---|---:|
| alerts | verificada | 1 |
| calendar | verificada | 1 |
| consolidated | verificada | 1 |
| contracts | verificada | 1 |
| deliveries | verificada | 1 |
| events | verificada | 1 |
| filing-history | verificada | 1 |
| filings | verificada | 1 |
| fiscal-profile | verificada | 1 |
| installments | verificada | 1 |
| loan-calendar | verificada | 1 |
| loan-report | verificada | 1 |
| loan-statement | verificada | 1 |
| match-daily | verificada | 1 |
| portfolio | faltan solicitudes | 1 |
| portfolio | p95 desde 7 ms | 1 |
| portfolio | verificada | 1 |
| report | verificada | 1 |
| shifts | faltan solicitudes | 1 |
| shifts | verificada | 2 |
| statement | verificada | 1 |
| summary | verificada | 1 |
| trial | verificada | 1 |
| workpaper | verificada | 1 |

## Primera muestra verificada por ruta

Se usa capacity-report.py con --single-report. Los lotes iniciales usan cinco segundos de margen a cada lado. En las repeticiones verificadas de turnos y cartera se consultó también la ventana estándar de dos segundos antes y tres después ante resultados variables de la analítica. Cada fila exige el total esperado de solicitudes y las consultas D1 suficientes en una misma ventana. No se suman contadores de ventanas solapadas.

Worker `602df766-ff28-4c1c-bf75-f77bb7f5675c`

| Inicio UTC | Ruta | Solicitudes | CPU p95 ms | Máxima ms | Consultas D1 | Filas leídas |
|---|---|---:|---:|---:|---:|---:|
| 2026-12-27 21:53:25 | workpaper | 10 | 6.208 | 6.208 | 10 | 430 |
| 2026-12-27 21:54:18 | deliveries | 10 | 4.031 | 4.031 | 20 | 60 |
| 2026-12-27 21:54:36 | filings | 10 | 2.556 | 2.556 | 10 | 300 |
| 2026-12-27 21:54:53 | fiscal-profile | 10 | 5.377 | 5.377 | 20 | 100 |
| 2026-12-27 21:55:11 | filing-history | 10 | 3.085 | 3.085 | 10 | 170 |
| 2026-12-27 21:55:28 | match-daily | 10 | 3.633 | 3.633 | 30 | 250 |
| 2026-12-27 21:56:02 | trial | 9 | 3.670 | 3.670 | 18 | 15228 |
| 2026-12-27 21:56:15 | summary | 9 | 1.947 | 1.947 | 18 | 3393 |
| 2026-12-27 21:56:28 | report | 9 | 3.627 | 3.627 | 9 | 18558 |
| 2026-12-27 21:56:41 | calendar | 9 | 2.634 | 2.634 | 9 | 2772 |
| 2026-12-27 21:56:54 | alerts | 9 | 5.267 | 5.267 | 27 | 936 |
| 2026-12-27 21:57:07 | contracts | 9 | 2.964 | 2.964 | 27 | 36 |
| 2026-12-27 21:57:20 | consolidated | 9 | 3.668 | 3.668 | 18 | 891 |
| 2026-12-27 21:57:32 | statement | 9 | 3.383 | 3.383 | 18 | 40194 |
| 2026-12-27 21:58:01 | events | 9 | 4.425 | 4.425 | 27 | 135 |
| 2026-12-27 21:58:14 | loan-statement | 9 | 3.833 | 3.833 | 27 | 207 |
| 2026-12-27 21:58:27 | installments | 9 | 4.136 | 4.136 | 27 | 243 |
| 2026-12-27 21:58:40 | loan-report | 9 | 1.719 | 1.719 | 9 | 900 |
| 2026-12-27 21:58:53 | loan-calendar | 9 | 1.263 | 1.263 | 9 | 675 |
| 2026-12-27 22:00:03 | shifts | 10 | 6.236 | 6.236 | 10 | 130 |
| 2026-12-27 22:04:21 | portfolio | 10 | 2.105 | 2.105 | 10 | 300 |
