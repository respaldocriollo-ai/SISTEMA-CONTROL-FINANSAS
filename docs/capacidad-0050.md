# Capacidad del piloto 0050 · 27 de diciembre de 2026

Worker `6006e47` · versión `abadd1a5-e664-4e3c-a0e3-20bbef582413`

Datos sintéticos, diez lecturas consecutivas por fila. Cada grupo se separó por once segundos como mínimo. Las filas D1 son la suma del grupo, los milisegundos son CPU del Worker por petición. El objetivo interno es p95 inferior a 7 ms y el límite de referencia es 10 ms. Con diez consultas el percentil puede coincidir con el máximo. Conservar las repeticiones por separado.

| Ruta de la prueba | Inicio UTC | Solicitudes | p95 ms | Máx. ms | Consultas D1 | Filas leídas | Resultado |
|---|---|---:|---:|---:|---:|---:|---|
| alerts | 07:48:31 | 10 | 8.335 | 8.335 | 30 | 1040 | Sobre objetivo |
| shifts | 07:48:49 | 10 | 4.398 | 4.398 | 10 | 130 | Verificada |
| deliveries | 07:49:07 | 10 | 3.107 | 3.107 | 20 | 60 | Verificada |
| fiscal-profile | 07:49:25 | 10 | 4.416 | 4.416 | 20 | 100 | Verificada |
| filings | 07:49:42 | 10 | 2.254 | 2.254 | 10 | 300 | Verificada |
| filing-history | 07:49:59 | 10 | 2.427 | 2.427 | 10 | 170 | Verificada |
| match-daily | 07:50:17 | 10 | 4.271 | 4.271 | 30 | 250 | Verificada |
| trial | 07:50:58 | 10 | 2.407 | 2.407 | 20 | 28060 | Verificada |
| statement | 07:51:16 | 10 | 4.705 | 4.705 | 20 | 44660 | Verificada |
| calendar | 07:51:35 | 10 | 1.836 | 1.836 | 10 | 4040 | Verificada |
| consolidated | 07:51:52 | 10 | 2.794 | 2.794 | 20 | 910 | Verificada |
| contracts | 07:52:10 | 10 | 3.697 | 3.697 | 30 | 40 | Verificada |
| summary | 07:52:29 | 10 | 6.213 | 6.213 | 30 | 3770 | Verificada |
| report | 07:52:47 | 10 | 6.839 | 6.839 | 30 | 20560 | Verificada |
| events | 07:53:23 | 10 | 4.364 | 4.364 | 30 | 150 | Verificada |
| loan-statement | 07:53:42 | 10 | 2.621 | 2.621 | 30 | 230 | Verificada |
| installments | 07:54:00 | 10 | 4.21 | 4.21 | 30 | 270 | Verificada |
| loan-report | 07:54:19 | 10 | 3.031 | 3.031 | 4 | 94 | Por verificar |
| loan-calendar | 07:54:38 | 10 | 2.633 | 2.633 | 10 | 790 | Verificada |
| alerts | 07:55:24 | 10 | 4.258 | 4.258 | 18 | 820 | Por verificar |

## Seguimiento

1. Repetir avisos con más actividad y medir los índices antes de sustituir la consulta. Una comparación local de 15 pares de cien ejecuciones situó la mediana en 186,88 ms frente a 185,90 ms al reducir el conjunto antes de resolver el nombre de cuenta. Se mantiene la consulta original.
2. Revisar el estado de cuenta, el balance de comprobación y el informe del proyecto por volumen de lecturas. Comparar los totales con los asientos de origen antes de aceptar cualquier optimización.
3. Para repetir, usar las cuentas sintéticas privadas y los programas probe-shifts-pilot.mjs y probe-pilot-reads.mjs. Verificar cada salida con verify-pilot-probes.py --isolated y el UUID desplegado. Esperar la recepción de los contadores. No sumar versiones ni eliminar resultados desfavorables.
4. Estas pruebas cubren lecturas secuenciales. Faltan mediciones de concurrencia y escrituras antes de admitir uso comercial. Los presupuestos gratuitos se comparten con otros servicios de la cuenta.
