# Rendimiento de cortes anuales en local

La prueba genera un libro sintético por ejecución y varias cajas dentro del mismo libro. No abre conexiones externas ni usa datos del piloto. Cada día de 2024, cada caja recibe el número configurado de atenciones de 14 USD, repartidas en 9 USD en efectivo y 5 USD por transferencia. La prueba recorre 27 tramos por año, de 14 días como máximo y con dos solicitudes concurrentes. También abre el XLSX y el PDF con lectores independientes para contrastar fechas, referencias únicas, importes, métodos y aislamiento de la primera caja.

## Reproducción

Se necesitan Node 24, Python con openpyxl y pdftotext. Desde la raíz del proyecto ejecutar en Bash

```bash
work=$(mktemp -d)
FINANSAS_BENCH_PLAN=1 FINANSAS_BENCH_BOXES=5 FINANSAS_BENCH_DAILY=24 \
  FINANSAS_BENCH_ROUNDS=10 FINANSAS_BENCH_DIR="$work" node scripts/bench-cash-local.mjs
python scripts/check-annual-local.py "$work"
```

El directorio temporal conserva annual.xlsx, annual.pdf y samples.json con todas las muestras, incluidas las lentas. El cronómetro cubre la consulta, la construcción y la lectura de la respuesta. Se excluye la generación de archivos. Los dos tramos simultáneos comparten proceso. La CPU del proceso incluye SQLite y puede incluir trabajo concurrente. No se deben sumar esos tiempos ni usarlos como mediciones de Workers.

## Observación del 27 de diciembre de 2026

Cinco cajas, 24 atenciones diarias, 43 920 movimientos y 87 840 líneas de pago. En cada corrida se midieron 1 350 solicitudes. La primera se separa de las 1 349 posteriores.

| Consulta | Primera, ms | p50 posterior, ms | p95 posterior, ms | Máximo posterior, ms |
|---|---:|---:|---:|---:|
| Antes del índice parcial | 38,95 | 11,11 | 24,78 | 72,42 |
| Con 0041 | 43,93 | 10,27 | 22,59 | 168,50 |

El plan SQL con 0041 usa journal_reversals_by_date para hallar reversos del período y journal_one_reversal_per_entry para buscar el reverso de una atención concreta. La primera lectura y el máximo empeoraron en la segunda corrida. El p95 bajó, pero dos corridas con carga concurrente no bastan para atribuir ese cambio al índice. Se comprobó la integridad de 8 784 atenciones en cada formato y de 2 196 en el ensayo de seis por día. Queda pendiente la medición del piloto cuando el propietario autorice operaciones remotas.
