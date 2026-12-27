# Verificación local de exportaciones anuales densas

Esta verificación usa una copia temporal del checkout actual, incluido el `manualCount` vigente de `public/cash-cut.js`. No modifica el checkout, Git ni Cloudflare. Los datos son sintéticos y se crean en SQLite en memoria mediante `scripts/bench-cash-local.mjs`.

## Ejecución

Desde la copia temporal:

```sh
python3 scripts/verify_dense_annual_cash_exports.py
```

El proceso ejecuta el benchmark dos veces, con 8 cajas y 366 días: 6 y 12 atenciones por caja y día. Produce PDF y XLSX internos por caja en `artifacts/dense-annual/daily-6/` y `artifacts/dense-annual/daily-12/`. `openpyxl` inspecciona el contenido del libro; `pdftotext -layout` inspecciona el texto de cada PDF.

También se puede verificar una carpeta ya generada sin volver a ejecutar Node:

```sh
python3 scripts/verify_dense_annual_cash_exports.py --verify artifacts/dense-annual/daily-6 6
python3 scripts/verify_dense_annual_cash_exports.py --verify artifacts/dense-annual/daily-12 12
```

## Qué comprueba

- Cada archivo corresponde a una sola caja y contiene todos y solo sus identificadores de atención.
- Cada PDF y libro tiene las 366 fechas de 2024, ordenadas y con la densidad seleccionada en cada día.
- Los conteos manuales faltantes se rotulan `Sin registro`; no aparecen como cero. El conteo itemizado es independiente y suma las atenciones con detalle de pago.
- Cada atención tiene USD 14,00 netos: USD 9,00 en efectivo y USD 5,00 por transferencia. Los otros métodos suman cero.
- Los totales se calculan y comparan con `Decimal` en Python; el conteo de identificadores y filas verifica duplicados y omisiones.

## Resultado observado

| Atenciones por caja al día | Filas detalladas por caja | Neto anual por caja | Efectivo | Transferencia |
| ---: | ---: | ---: | ---: | ---: |
| 6 | 2.196 | USD 30.744,00 | USD 19.764,00 | USD 10.980,00 |
| 12 | 4.392 | USD 61.488,00 | USD 39.528,00 | USD 21.960,00 |

Los 8 PDF y 8 XLSX de cada densidad pasaron las verificaciones. Son mediciones funcionales locales de exportación, no una medida del CPU de Workers ni de D1 remoto.
