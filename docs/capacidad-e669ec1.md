# Lecturas verificadas del piloto del 27 de diciembre de 2026

Versión e669ec1 sobre D1 0053. Cinco series completas aportan 26 intervalos independientes, 19 rutas y 241 solicitudes autenticadas con datos sintéticos. La mayor CPU observada en estos intervalos fue 3,768 ms. Cada fila refleja una ventana, sin promediar percentiles. Los totales de consultas y filas corresponden al intervalo completo.

El resumen de un proyecto pasó de tres consultas D1 a dos al compartir la comprobación de sesión con el permiso de familia. En acb0b24 hubo dos series de nueve lecturas con picos de 10,158 y 10,519 ms. En la tabla se muestran tres series del resumen tras el ajuste, cada una de nueve solicitudes en grupos de tres. No se redujo la cantidad de filas leídas del diario. Estos datos describen la muestra y pueden variar bajo carga real.

Se excluyeron dos series adicionales con contadores incompletos en el balance de comprobación y en conciliación e historial fiscal. Las rutas afectadas se verificaron en series completas. Las muestras parciales no cuentan como aprobadas. La validación de impuestos se hizo con datos ficticios y sin presentar declaraciones.

Para repetir la comprobación, seguir la [guía de sondas](capacidad-0051.md) y el procedimiento de [operación](operacion-cloudflare.md). Guardar los datos en un directorio privado fuera del repositorio. Tras verificar por separado cada archivo de sondas, ejecutar lo siguiente con la versión del Worker y únicamente las series completas de ese despliegue.

```bash
python3 scripts/capacity-report.py "$ver" "$d/summary55-cap.jsonl" "$d/statement55-cap.jsonl" "$d/events55-cap.jsonl" "$d/shifts55-cap.jsonl" "$d/trial55b-cap.jsonl"
```

Para validar muestras anteriores al cambio del resumen, añadir `--legacy-summary` a `verify-pilot-probes.py`. La tabla rechaza intervalos superpuestos, errores, escrituras, versiones distintas y muestras fuera de objetivo. No incluye usuarios, enlaces privados ni montos.

Worker `01c9d722-7f3c-4fc6-bf1f-f23818cf085f`

| Inicio UTC | Ruta | Solicitudes | CPU p95 ms | Máxima ms | Consultas D1 | Filas leídas |
|---|---|---:|---:|---:|---:|---:|
| 2026-12-27 14:06:26 | summary | 9 | 2.266 | 2.266 | 18 | 3393 |
| 2026-12-27 14:06:39 | report | 9 | 3.768 | 3.768 | 27 | 18504 |
| 2026-12-27 14:06:52 | trial | 9 | 1.583 | 1.583 | 18 | 15228 |
| 2026-12-27 14:08:16 | statement | 9 | 2.952 | 2.952 | 18 | 40194 |
| 2026-12-27 14:08:30 | calendar | 9 | 1.320 | 1.320 | 9 | 3636 |
| 2026-12-27 14:08:42 | consolidated | 9 | 2.036 | 2.036 | 18 | 891 |
| 2026-12-27 14:08:55 | alerts | 9 | 2.854 | 2.854 | 27 | 936 |
| 2026-12-27 14:09:08 | contracts | 9 | 1.934 | 1.934 | 27 | 36 |
| 2026-12-27 14:09:21 | report | 9 | 3.754 | 3.754 | 27 | 18504 |
| 2026-12-27 14:09:35 | summary | 9 | 1.283 | 1.283 | 18 | 3393 |
| 2026-12-27 14:09:48 | trial | 9 | 1.579 | 1.579 | 18 | 15228 |
| 2026-12-27 14:10:17 | events | 9 | 2.706 | 2.706 | 27 | 135 |
| 2026-12-27 14:10:30 | loan-statement | 9 | 2.285 | 2.285 | 27 | 207 |
| 2026-12-27 14:10:43 | installments | 9 | 2.059 | 2.059 | 27 | 243 |
| 2026-12-27 14:10:56 | loan-report | 9 | 1.813 | 1.813 | 27 | 828 |
| 2026-12-27 14:11:09 | loan-calendar | 9 | 0.823 | 0.823 | 9 | 711 |
| 2026-12-27 14:12:04 | alerts | 10 | 3.277 | 3.277 | 30 | 1040 |
| 2026-12-27 14:12:22 | shifts | 10 | 1.815 | 1.815 | 10 | 130 |
| 2026-12-27 14:12:40 | deliveries | 10 | 1.888 | 1.888 | 20 | 60 |
| 2026-12-27 14:12:57 | fiscal-profile | 10 | 1.785 | 1.785 | 20 | 100 |
| 2026-12-27 14:13:15 | filings | 10 | 1.452 | 1.452 | 10 | 300 |
| 2026-12-27 14:13:32 | filing-history | 10 | 1.225 | 1.225 | 10 | 170 |
| 2026-12-27 14:13:49 | match-daily | 10 | 2.541 | 2.541 | 30 | 250 |
| 2026-12-27 14:15:33 | trial | 9 | 1.419 | 1.419 | 18 | 15228 |
| 2026-12-27 14:15:45 | summary | 9 | 1.160 | 1.160 | 18 | 3393 |
| 2026-12-27 14:15:58 | report | 9 | 3.748 | 3.748 | 27 | 18504 |
