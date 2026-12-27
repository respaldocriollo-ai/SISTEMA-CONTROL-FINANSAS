# Medición de la versión e4fc0d8

Worker `8985a6a5-cc25-4f0f-81c8-dd6fd74a5c1a`, 27 de diciembre de 2026. Comprobado con 83 archivos de cliente y navegador anónimo de 390 y 1024 píxeles. La desconexión del entorno interrumpió la primera serie. La tabla toma las series completas iniciadas tras recuperar conexión, con reintento de dos rutas. No se asumió que las sesiones de la tanda interrumpida se hubieran cerrado. Son cuentas sintéticas sin confianza solicitada y con vencimiento.

El primer corte anual completo mostró 26 solicitudes en Workers frente a las 27 esperadas. Se excluye por atribución incompleta. La repetición dio 27 solicitudes sin errores, 108 consultas, 9090 filas leídas y cero escrituras. CPU p50 de 2,343 ms, p95 de 3,388 ms y máxima de 4,343 ms. Volumen de una atención por día durante 366 días. No extrapolar a doce cajas.

Reproducir el resumen con `python scripts/audit-pilot-samples.py UUID archivos-de-contadores`, después de verificar cada archivo mediante `scripts/verify-pilot-probes.py --single-report --isolated`. Se mantienen los lotes inconclusos. Una ruta con algún lote válido no garantiza que su rendimiento sea sostenido.

| Ruta | Estado | Lotes |
|---|---|---:|
| alerts | verificada | 1 |
| calendar | verificada | 1 |
| consolidated | verificada | 1 |
| contracts | verificada | 1 |
| deliveries | verificada | 1 |
| events | verificada | 1 |
| filing-history | faltan solicitudes | 1 |
| filing-history | verificada | 1 |
| filings | verificada | 1 |
| fiscal-profile | verificada | 1 |
| installments | verificada | 1 |
| loan-calendar | verificada | 1 |
| loan-report | verificada | 1 |
| loan-statement | verificada | 1 |
| match-daily | verificada | 1 |
| portfolio | verificada | 1 |
| report | verificada | 2 |
| shifts | faltan solicitudes | 1 |
| shifts | verificada | 1 |
| statement | verificada | 2 |
| summary | verificada | 2 |
| trial | verificada | 2 |
| workpaper | verificada | 1 |
