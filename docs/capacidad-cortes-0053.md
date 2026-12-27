# Selección de jornadas por caja

El índice de atenciones se recorría antes de aplicar la cuenta autorizada. La consulta de fechas ahora parte de la fila autorizada y busca en el intervalo de fechas por familia, proyecto y caja. En reversos se acota primero por familia, proyecto y fecha y se verifica la cuenta de la operación original. No se modifican saldos, permisos ni migraciones.

## Resultados locales del 27 de diciembre

Comparación frente a 2084d6b. En SQLite 3.53.1, consulta del 16 al 29 de febrero de 2024 para una caja con ocho cajas en el proyecto. Se comprueban resultados idénticos para el titular y cero filas para un usuario sin acceso. El contador de instrucciones tiene una resolución de 100.

| Atenciones diarias por caja | Instrucciones anteriores | Instrucciones nuevas |
|---:|---:|---:|
| 6 | 92 600 | 3 700 |
| 12 | 182 900 | 5 200 |
| 24 | 363 600 | 8 100 |
| 48 | 725 000 | 13 800 |

El tiempo incluye el controlador local, el detalle y SQLite. Se alternaron cuatro ejecuciones por escenario en orden anterior, nueva, nueva y anterior con seis rondas anuales por ejecución. Cada celda es la mediana de dos percentiles 95 de las consultas por tramo, excluyendo la primera lectura de cada ejecución. Había otras pruebas locales simultáneas.

| Cajas | Atenciones diarias por caja | Antes, ms | Ahora, ms |
|---:|---:|---:|---:|
| 1 | 6 | 34,27 | 34,52 |
| 2 | 12 | 63,47 | 28,35 |
| 4 | 24 | 43,60 | 46,16 |
| 8 | 24 | 58,99 | 43,85 |
| 8 | 48 | 124,96 | 78,13 |

Se conserva la optimización porque evita recorrer los datos de otras cuentas al consultar una sola. La latencia no mejoró en todos los escenarios. Las cifras locales no son la CPU de Cloudflare ni su número de filas leídas.

## Reproducción en un checkout con historial

- Ejecutar `python scripts/measure-cash-steps.py` para comparar instrucciones y resultados.
- Ejecutar `python scripts/compare-cash-index.py` para repetir los tiempos. Ambos requieren el commit 2084d6b.
- Ejecutar `node --test tests/cash-cut-index.test.ts` para comprobar que las tres búsquedas aplican los índices de rango. No necesita historial Git.
- Para probar los archivos del año, usar el [validador de cortes](verificacion-anual-densa.md). A 24 y 48 atenciones diarias por caja se comprobaron 70 272 y 140 544 registros respectivamente en la línea base.

## Repetición local del 27 de diciembre a las 18:34 UTC

Con `python scripts/compare-cash-index.py`, la comparación emparejada contra 2084d6b produjo estos p95 de tiempo transcurrido en milisegundos. Las mediciones reflejan el entorno local de la prueba y varían con la carga simultánea.

| Cajas | Actividades diarias por caja | Base | Actual |
|---:|---:|---:|---:|
| 1 | 6 | 18,258 | 19,418 |
| 2 | 12 | 22,302 | 21,835 |
| 4 | 24 | 34,789 | 35,425 |
| 8 | 24 | 41,145 | 29,557 |
| 8 | 48 | 72,831 | 48,585 |

La ganancia más clara se concentra en ocho cajas. Controlar las pequeñas regresiones en una y cuatro cajas antes de asumir mejoras en cualquier volumen. Para CPU del Worker ver [el piloto](medicion-00d7758.md).
