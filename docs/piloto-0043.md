# Piloto de Finansas · 27 de diciembre de 2026

Entorno de prueba [sistema-control-finansas-piloto](https://sistema-control-finansas-piloto.mundo-aventuras-saber.workers.dev). Se conservó el Worker exclusivo de Finansas. Sin cambios en las otras aplicaciones de la cuenta.

## Respaldo y despliegue

- Versión de partida e93b41e, Worker 46959a45-c22f-4edf-ab66-4086b72ebc3f y esquema 0030.
- Respaldo de D1 y SHA-256 fuera de Git. Se restauró en memoria y se ensayaron una a una las migraciones 0031–0043. Después de migrar en Cloudflare se exportó y restauró de nuevo la base antes de iniciar sesiones de prueba. En las 40 tablas originales coincidieron las 4.344 filas sobre sus columnas anteriores. Verificados integridad SQLite, claves externas, esquema, moneda de cada asiento y las 43 entradas del historial. Incluye 924 registros de diario preexistentes.
- 06:12 UTC. fe6533b, Worker 75809aa2-3eff-4600-8586-384506843218. Confirmados versión, salud D1, 58 archivos públicos, manifest y bloqueo de rutas privadas sin sesión. La financiación se activó solo para la familia sintética. No se habilitaron correo ni mensajería externos.
- Prueba autenticada con la identidad existente. Proyecto sintético independiente de financiación en USD, desembolso, pago vinculado a cuota, reverso y abono corregido. Se comprobaron corte de caja, resultado, separación por proyecto, saldos y cierre de sesión. No repetir el proyecto a mano. Usar el marcador privado y las claves idempotentes del ensayo.
- 06:19 UTC. 604cb44, Worker e05edc69-b88e-4aff-a737-90bc966044f7. Empaquetado del estado de cuenta y saldo acumulado a cargo de D1. Misma verificación pública de 58 archivos. Sin migración adicional.

## Mediciones de la primera versión

Los tiempos son CPU por solicitud en milisegundos del Worker, no duración de la descarga. Para los grupos pequeños, el p95 puede coincidir con el máximo. Las lecturas indicadas son filas totales de la ventana completa. En los períodos con contadores confirmados no hubo escrituras ni errores. No extrapolar a todos los libros.

| Ventana o función | Solicitudes | p95 | Máximo | Filas D1 |
|---|---:|---:|---:|---:|
| Anual 366 días a 20 dic 2026, una atención diaria | 27 | 4,147 | 4,916 | 3.504 |
| Balance de comprobación | 5 | 2,084 | 2,084 | 14.030 |
| Estado de cuenta | 5 | 9,581 | 9,581 | 20.445 |
| Calendario | 5 | 5,649 | 5,649 | 1.960 |
| Consolidado de financiación | 5 | 2,211 | 2,211 | 415 |
| Avisos | 5 | 2,519 | 2,519 | 175 |

El corte anual de 06:13:10 a 06:13:16 UTC generó 366 días y 366 atenciones. El intervalo de medición fue 06:13:08 a 06:13:19 UTC. El usuario de caja no pudo acceder a la otra caja y se revocó la sesión. En la segunda serie se usó el período terminado el 19 de diciembre de 2025. En los 31 días activos de ese año hay 186 atenciones. Los cuatro intervalos de uno, siete, catorce y treinta y un días devolvieron respectivamente 6, 42, 84 y 186. Un día sin movimiento ni cierre no crea una fila ficticia.

El p95 de extractos incumplió el objetivo interno de 7 ms. Se conserva esa muestra para comparar con la optimización. El resumen general y el informe de rubros tuvieron p95 de 2,552 y 5,554 ms con cinco solicitudes cada uno. Faltaba confirmación de D1 para esas dos muestras al consultarlas. Las lecturas de contratos del libro base no sustituyen la prueba de operaciones reales en el proyecto de financiación.

## Comprobación de 604cb44

La muestra de 06:19:21–06:19:27 UTC contiene las diez solicitudes del estado de cuenta, versión única e05edc69-b88e-4aff-a737-90bc966044f7, sin errores. Mediana de CPU 3,560 ms frente a 5,396 ms en el grupo anterior. El p95 y el máximo fueron 6,324 ms. Al consultar a las 06:21:13, D1 indicaba cero escrituras, 12 consultas de lectura y 29.034 filas. Es un recuento preliminar, dado que diez solicitudes de extracto requieren al menos veinte consultas de lectura. Verificar la integridad de los contadores de D1 antes de comparar el coste por solicitud. El reintento del flujo de financiación en este Worker respetó las operaciones ya existentes y volvió a cerrar la sesión correctamente.

La consulta posterior completó las 20 lecturas D1 y 48.390 filas del estado de cuenta. La cifra preliminar de 29.034 no era comparable. Se añadió un mínimo de consultas por función al verificador para evitar conclusiones con muestras parciales. La optimización del Worker bajó el p95 pero aumentó la lectura de 4.089 a 4.839 filas por solicitud de extracto. La revisión siguiente elimina una tabla intermedia.

| Muestra adicional de 604cb44 | Solicitudes | p95 ms | Máximo ms | Filas D1 |
|---|---:|---:|---:|---:|
| Balance de comprobación | 10 | 3,278 | 3,278 | 28.060 |
| Resumen | 10 | 3,286 | 3,286 | 3.770 |
| Rubros | 10 | 9,586 | 9,586 | 16.870 |
| Calendario | 10 | 8,120 | 8,120 | 3.920 |
| Consolidado de financiación | 10 | 2,553 | 2,553 | 830 |
| Anual sintético con 366 atenciones | 27 | 6,590 | 10,176 | 3.504 |

Avisos y contratos no tuvieron el recuento de solicitudes esperado y se excluyen del dictamen. Los informes de rubros y el calendario superaron el objetivo interno. La muestra anual superó el límite de CPU en el máximo sin registrar errores de respuesta. Se conserva el tamaño del tramo de 14 días mientras se optimizan los datos devueltos al Worker.

## Revisión de equivalencia

Se compararon 144 resultados con la versión 604cb44 sobre el respaldo restaurado de 0043. Para cada mes de enero de 2024 a diciembre de 2026 se contrastaron informe por rubro, estado de cuenta, calendario y corte de caja de la cuenta sintética. Se ignoró solo la hora de generación del corte. Fechas, desgloses y saldos coincidieron, incluidos los meses sin actividad. La medición no representa a clientes reales.

## Medición tras optimizar las lecturas · 27 de diciembre, 06:31–06:34 UTC

Worker 27e7e1a, versión b534cb10-c044-4804-827c-b9f2f0c6beae. Se verificaron el SHA, el manifiesto, 58 archivos, el rechazo anónimo y la separación de caja. El tercer recorrido de financiación verificó el desembolso, cuota, reverso, resultado, corte, aislamiento y revocación de sesión.

| Lectura sintética | Solicitudes | p95 ms | Máximo ms | Filas leídas D1 |
|---|---:|---:|---:|---:|
| Rubros | 10 | 5,752 | 5,752 | 20.560 |
| Calendario | 10 | 1,775 | 1,775 | 4.040 |
| Extracto | 10 | 3,929 | 3,929 | 44.660 |
| Resumen | 10 | 3,197 | 3,197 | 3.770 |
| Balance de comprobación | 10 | 2,535 | 2,535 | 28.060 |
| Consolidado | 10 | 3,674 | 3,674 | 830 |
| Alertas | 10 | 2,751 | 2,751 | 350 |
| Contratos | 10 | 2,759 | 2,759 | 40 |
| Eventos de financiación | 10 | 4,170 | 4,170 | 150 |
| Extracto de préstamo | 10 | 3,816 | 3,816 | 230 |
| Cuotas | 10 | 3,161 | 3,161 | 270 |
| Informe con préstamo | 10 | 3,210 | 3,210 | 920 |
| Calendario con préstamo | 10 | 2,181 | 2,181 | 790 |
| Corte anual de 366 atenciones | 27 | 4,905 | 5,071 | 8.289 |
| Cortes de 1, 7, 14 y 31 días, seis atenciones al día | 6 | 4,334 | 4,334 | 5.515 |

Las 163 solicitudes medidas cumplieron el objetivo de lectura en las muestras, sin errores ni escrituras. En contratos y cortes densos los primeros contadores de D1 estaban incompletos. Se comprobó de nuevo con un segundo de margen previo y dos posteriores, conservando todas las solicitudes de esos grupos y el mismo máximo. Se emplearon ventanas aisladas de una versión, fuera del inicio y cierre de sesión. No se extrapola a otras versiones, al coste de escrituras ni a una garantía de capacidad. El extracto requiere vigilar especialmente la cuota de filas leídas.

Los ensayos locales incluyen 5.000 movimientos, 10.000 líneas de pago, 1.000 obligaciones, 1.002 eventos, 5.001 atenciones en 21 lotes, comparación de 251 atenciones contra el cálculo anterior y rechazo de una fila con once pagos. La comparación de resultados y los ensayos de volumen son independientes de la medición remota.

## Seguimiento con 0048 · 275c4ca

Muestra de 70 lecturas privadas sobre siete rutas. La primera consulta de analítica devolvió contadores D1 incompletos. Una vez ingeridos se verificó el mismo conjunto con margen previo de un segundo y posterior de dos. Los máximos de CPU se mantuvieron y no se detectaron errores ni escrituras en estas ventanas.

| Ruta | Solicitudes | p95 y máximo ms | Filas leídas |
|---|---:|---:|---:|
| Avisos | 10 | 5,318 | 1.040 |
| Turnos | 10 | 9,937 | 40 |
| Entregas desactivadas | 10 | 2,648 | 60 |
| Perfil fiscal | 10 | 2,827 | 100 |
| Declaraciones | 10 | 4,484 | 400 |
| Historial fiscal | 10 | 8,269 | 340 |
| Excel de conciliación | 10 | 3,781 | 250 |

Turnos e historial superaron el margen de 7 ms de p95 sin exceder los 10 ms. Muestra pequeña, sin extrapolar a cuentas reales ni al webhook firmado.
