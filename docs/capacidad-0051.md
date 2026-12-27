# Lecturas simultáneas en el piloto 0051

Worker d802853, versión 937ee7dc-fd20-4d8f-8b0e-0c326ccbd17c, 27 de diciembre de 2026. Se verificaron 117 solicitudes sintéticas en grupos de tres con una sesión. Ningún error ni escritura en los intervalos de lectura. El inicio y cierre de sesión quedan fuera de cada intervalo. Estos resultados no estiman el máximo de usuarios concurrentes.

| Ruta | Solicitudes | CPU p95 ms | Máximo ms | Consultas D1 | Filas D1 |
|---|---:|---:|---:|---:|---:|
| trial | 9 | 3.181 | 3.181 | 18 | 25254 |
| statement | 9 | 2.662 | 2.662 | 18 | 40194 |
| calendar | 9 | 1.708 | 1.708 | 9 | 3636 |
| consolidated | 9 | 2.576 | 2.576 | 18 | 819 |
| alerts | 9 | 4.484 | 4.484 | 27 | 936 |
| contracts | 9 | 2.892 | 2.892 | 27 | 36 |
| summary | 9 | 2.939 | 2.939 | 27 | 3393 |
| report | 9 | 3.946 | 3.946 | 27 | 18504 |
| events | 9 | 4.573 | 4.573 | 27 | 135 |
| loan-statement | 9 | 3.19 | 3.19 | 27 | 207 |
| installments | 9 | 3.166 | 3.166 | 27 | 243 |
| loan-report | 9 | 2.692 | 2.692 | 27 | 828 |
| loan-calendar | 9 | 1.544 | 1.544 | 9 | 711 |

Para reproducir, pasar a scripts/probe-pilot-reads.mjs el SHA desplegado, las rutas separadas por coma (máximo ocho), 9 como cantidad total y 3 como simultaneidad. Conservar el JSONL privado. Confirmar el cierre de sesión, esperar los contadores y ejecutar scripts/verify-pilot-probes.py --isolated con el archivo y el UUID del Worker. Usar las mismas fechas, familia y permisos para comparar cambios.
