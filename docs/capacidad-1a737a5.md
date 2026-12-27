# Comprobación de la versión 1a737a5

Se prueba el esquema 0053 con la cuenta sintética. La tabla incluye el primer intervalo con contadores completos y dentro del objetivo por cada ruta, en orden de ejecución. Se midieron 198 solicitudes en 21 intervalos. El mayor valor observado de CPU de estos intervalos fue 5,263 ms. Todos los intervalos incluidos tuvieron cero errores y cero filas escritas. Quedan fuera las operaciones de autenticación y los cambios en el diario.

Las muestras de 9 consultas se ejecutaron en grupos de 3. Las de 10 son secuenciales. Cada fila usa la suma de consultas y filas leídas en el intervalo. Un intento de preparar la sesión no superó la comprobación de alcance y se cerró antes de medir. En la primera serie de historial de declaraciones y conciliación diaria, la telemetría contó 9 y 8 solicitudes de 10. Se utilizaron las repeticiones completas para ambas. Las repeticiones de una ruta ya verificada no se suman. No se observó un pico superior al objetivo en las lecturas descartadas por falta de contadores.

La prueba de revisión mensual utiliza un titular ficticio sin proyectos y comprueba la advertencia correspondiente. La cartera tiene una factura pagada. La medición de estos casos no predice el costo de expedientes extensos ni certifica que los datos se ajusten a la normativa fiscal. La generación del archivo ocurre en el navegador.

Para reproducir las rutas nuevas usar `node scripts/probe-shifts-pilot.mjs --local workpaper,portfolio` en local. Para el piloto usar `--pilot` seguido del SHA completo publicado y las etiquetas en lugar de `--local`, siguiendo el [procedimiento operativo](operacion-cloudflare.md). Verificar cada intervalo con `scripts/verify-pilot-probes.py --isolated` y generar la tabla con `scripts/capacity-report.py`. Los intervalos deben pertenecer a la misma versión. Las marcas horarias están en UTC.

Worker `ae13c872-899d-4cf8-87fd-81f20af90928`

| Inicio UTC | Ruta | Solicitudes | CPU p95 ms | Máxima ms | Consultas D1 | Filas leídas |
|---|---|---:|---:|---:|---:|---:|
| 2026-12-27 15:10:52 | workpaper | 10 | 1.957 | 1.957 | 10 | 310 |
| 2026-12-27 15:11:09 | portfolio | 10 | 2.082 | 2.082 | 10 | 360 |
| 2026-12-27 15:11:51 | alerts | 10 | 5.263 | 5.263 | 30 | 1040 |
| 2026-12-27 15:12:10 | shifts | 10 | 2.443 | 2.443 | 10 | 130 |
| 2026-12-27 15:12:27 | deliveries | 10 | 1.808 | 1.808 | 20 | 60 |
| 2026-12-27 15:12:45 | fiscal-profile | 10 | 3.111 | 3.111 | 20 | 100 |
| 2026-12-27 15:13:03 | filings | 10 | 2.258 | 2.258 | 10 | 300 |
| 2026-12-27 15:14:12 | trial | 9 | 1.744 | 1.744 | 18 | 15228 |
| 2026-12-27 15:14:25 | statement | 9 | 3.335 | 3.335 | 18 | 40194 |
| 2026-12-27 15:14:39 | calendar | 9 | 1.551 | 1.551 | 9 | 3636 |
| 2026-12-27 15:15:05 | contracts | 9 | 2.637 | 2.637 | 27 | 36 |
| 2026-12-27 15:15:18 | summary | 9 | 1.420 | 1.420 | 18 | 3393 |
| 2026-12-27 15:15:30 | report | 9 | 3.138 | 3.138 | 27 | 18504 |
| 2026-12-27 15:15:44 | consolidated | 9 | 2.068 | 2.068 | 18 | 891 |
| 2026-12-27 15:16:13 | events | 9 | 2.495 | 2.495 | 27 | 135 |
| 2026-12-27 15:16:26 | loan-statement | 9 | 2.102 | 2.102 | 27 | 207 |
| 2026-12-27 15:16:39 | installments | 9 | 2.547 | 2.547 | 27 | 243 |
| 2026-12-27 15:16:52 | loan-report | 9 | 3.145 | 3.145 | 27 | 828 |
| 2026-12-27 15:17:05 | loan-calendar | 9 | 1.831 | 1.831 | 9 | 711 |
| 2026-12-27 15:17:51 | filing-history | 10 | 2.677 | 2.677 | 10 | 170 |
| 2026-12-27 15:18:08 | match-daily | 10 | 2.153 | 2.153 | 30 | 250 |

## Corte anual fuera de la tabla

La caja de prueba con 366 días y una atención diaria entregó PDF y Excel. El primer intento pasó funcionalmente, pero la telemetría contó 25 de 27 solicitudes. Al repetir se verificaron 27 solicitudes, 108 consultas D1, 9 063 filas leídas y cero errores o escrituras durante las lecturas. La CPU p50 fue 2,317 ms, p95 de 3,725 ms y máxima de 4,470 ms. La muestra de e669ec1 para la misma carga había dado 3,865 ms de p95 y las mismas filas. Esta variación por sí sola no acredita una mejora sostenida.

Las pruebas de 6 o 12 atenciones por día y 8 cajas son [locales](verificacion-anual-densa.md). Queda por validar ese volumen en la cuenta compartida cuando se defina la demanda real.
