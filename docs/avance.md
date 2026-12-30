# Línea base del trabajo

Avance = hitos aceptados y registrados en Git / 20. Cada hito pesa lo mismo para seguimiento, no para estimar esfuerzo. Estados: pendiente, en curso, bloqueado, aceptado. Registrar evidencia y referencia Git por hito; cambios de alcance requieren revisión de la línea base y conservar su historial.

| ID | Entrega y evidencia de aceptación | Estado |
|---|---|---|
| 01 | Documentación inicial de producto, arquitectura, mapa y seguimiento | Aceptado al registrar esta entrega |
| 02 | Decisiones del piloto, límites verificados y contratos detallados | En curso |
| 03 | Base PWA, Worker, migraciones y comprobaciones CI locales | Aceptado (base local) |
| 04 | Diagnóstico, códigos de error, auditoría y presupuesto de CPU | Aceptado (lecturas sintéticas 27e7e1a) |
| 05 | Pruebas aisladas, cuenta estable y ensayo de copia/restauración | Aceptado (piloto sintético y respaldo restaurado) |
| 06 | Invitaciones, acceso, TOTP, confianza y recuperación probados | Aceptado (piloto sintético) |
| 07 | Familias, proyectos con nombre editable y roles con pruebas de aislamiento de empleados entre proyectos y familias | Aceptado (HTTP y Chromium local) |
| 08 | Registro de ingresos, gastos y transferencias con conciliación, rubros editables y una moneda por proyecto | Aceptado (HTTP y matriz local) |
| 09 | Diario, calendario, notas y proveedores desde la UI | Aceptado (15925b8) |
| 10 | Dashboard y consolidación conciliados con datos de prueba | Aceptado (USD y PEN verificados en el piloto) |
| 11 | Préstamos, tarjetas, inventario y cuentas por cobrar/pagar conciliados | Aceptado (pruebas locales y piloto 27e7e1a) |
| 12 | Inversiones, presupuestos y metas con balances verificados | Aceptado (piloto sintético) |
| 13 | Reportes por fecha, PDF, XLSX e importación histórica reconciliados con formato local y agrupación por moneda nativa | Aceptado (537 descargas verificadas) |
| 14 | Monitor con alertas explicables e historial insuficiente | Aceptado (piloto y Chromium local) |
| 15 | Telegram e integración de facturación con permisos y reintentos probados | En curso |
| 16 | Icono original, manifest, instalación y ayuda por plataforma | Aceptado (Chromium en Linux) |
| 17 | Temas, navegación plegable y verificación en móvil, tablet horizontal y PC | Aceptado (Chromium local) |
| 18 | Ayuda contextual y recorridos guiados probados | Aceptado (Chromium local) |
| 19 | Piloto sintético, validación fiscal Ecuador, cuota Free, migración y rollback | En curso |
| 20 | Publicación autorizada en Worker/dominio propios y verificación | Pendiente |

**Corte registrado:** 16 de 20 hitos aceptados (80 %), 3 en curso y 1 pendiente. Hitos aceptados: 01 (documentación), 03 (base local), 04 (diagnóstico y CPU), 05 (cuenta sintética y restauración), 06 (identidad), 07 (familias y accesos), 08 (diario y conciliación), 09 (diario y calendario), 10 (dashboard y consolidación), 11 (deuda e inventario), 12 (presupuestos, metas e inversiones), 13 (informes e importación), 14 (monitor), 16 (instalación), 17 (navegación y temas) y 18 (ayuda guiada). Las condiciones de publicación final siguen en 19–20.

## Estado operativo · 27 de diciembre de 2026

[Controles de cierre de los hitos 02, 15, 19 y 20](cierre-piloto.md). El hito 19 está en curso. El porcentaje solo aumenta al aceptar un hito completo. La información más reciente de pruebas y publicaciones se añade al final de este registro.

## Trabajo en GitHub · 27 de diciembre de 2026

### 06:36 UTC · Hitos 04 y 11

[Capacidad de 27e7e1a](piloto-0043.md). Se completó la evidencia pendiente de CPU y lecturas en 15 grupos, incluido el año bisiesto y los cinco grupos de financiación. Los registros anteriores permanecen como antecedentes. Repetir tras cambios de consumo o volumen.

### Piloto autorizado a las 06:08 UTC

[Registro de respaldo, versiones y capacidad](piloto-0043.md). Se aplicó hasta 0043 en Finansas y se publicaron fe6533b y 604cb44. Se restauraron ambas copias de D1. La segunda versión reduce el trabajo en el Worker al generar el estado de cuenta. La muestra de diez consultas de extracto cumple el objetivo de CPU. La guía de operación incluye las pruebas de financiación y los instrumentos de medición.

### Primera etapa desde las 05:26 UTC

Hasta las 06:08 UTC solo se trabajó en GitHub. El piloto conservaba 0030. En local se probó hasta 0043. La opción de captura de financiación sigue apagada por defecto.

- 3506d4d, 9b1189e y 8912595. Informes con devoluciones, [abonos y reversos por cuota](financiacion-vencimientos.md), previsión histórica y calendario de pendientes por fecha.
- 1329e8d. Identidad tributaria protegida al registrar documentos, movimientos de inventario o financiación.
- a9db6e0 y fdbe71c. Se corrigió un falso conflicto después de guardar en D1. Los disparadores de partidas también sumaban cambios. Ahora se verifica el identificador devuelto. Chromium probó pérdida de respuesta, reintento sin duplicado y reverso.
- [Revisión mensual por RUC](papel-trabajo-ecuador.md) y exportación en Excel. Prueba local reproducible con `FINANSAS_FINANCE_TEST=1 bash scripts/smoke-agenda-local.sh`. Crea una base aislada y activa financiación únicamente en ese proceso. Prueba de Ecuador en español e inglés, 320 y 1024 píxeles.
- 0fa1046 y 079e1a0. Cartera por fecha y estado y papel de trabajo de Ecuador, con Excel. Requieren revisión tributaria antes de usarse para declarar.
- 57790e4, 89adfb0 y ea0e40e. [Corte anual por caja](prueba-cortes-local.md), [carga y contención](carga-financiacion.md). El balance usa índices de familia, proyecto y fecha en todas las ramas. Los tiempos locales no acreditan CPU Free.
- d52024b. Ensayo de Telegram con transporte simulado, reintento sin duplicación y permisos. Falta un bot real autorizado.
- b57c6c9 y c0056ea. Diagnóstico con módulo y línea sin datos financieros. Restauración local de 0030 hasta 0043 con 4.413 filas anteriores intactas en 40 tablas.
- 571e01c y 0197aee. Extracto de caja o banco y [simulación de cuotas](simulador-cuotas.md) exportables. Se probaron plazos de 600 meses, capital constante, cuota fija y febrero bisiesto.
- 80c0801. [Delegación de recuperación de acceso](delegacion-dispositivos.md) por titular. Dos sesiones en Chromium, autorización explícita, enlace, retirada y posterior ocultación. Migración 0042 solo local.
- 58c9c59 y 3bc18df. Lectura de financiación independiente de las altas, opción de limitar el piloto a una familia y avisos de reverso o registro tardío. Compras de tarjeta propia sin salida de caja diferenciadas del método de pago del diario.
- d325c16 y 9e3fc16. [Calendario de caja](calendario-financiacion.md) y [consolidado de financiación](consolidado-financiacion.md). El ciclo en USD, JPY y KWD prueba 1.000 recibidos, cuota de 110, saldo de caja 890, deuda 900, interés y presupuesto 10, reverso y cuota independiente intacta.
- 1238dbb. Primera comprobación de 49 descargas en siete monedas con lectores independientes. En el hito 11 sigue pendiente la evidencia de CPU y lecturas D1 del piloto publicada en sus criterios. Ninguna operación remota de Cloudflare en esta sesión.

### Estado anterior al bloque 0040

**Pendiente de publicación por decisión del propietario.** El piloto conserva 0030. En la rama de trabajo, 0031 permite al titular y a la administración familiar invitar y gestionar personal de caja del proyecto. Solo el titular concede membresías familiares. Ver [guía de invitaciones, mascotas y pruebas](guia-familiar.md). No publicar el nuevo código sin aplicar antes la migración autorizada en su entorno.

- Hito 07 ampliado. Registro con enlace de cinco días hábiles, activación mediante autenticador, alcance de caja y comprobación del emisor al activar.
- Hitos 17 y 18 ampliados. Tema claro Porcelana, navegación, ocho personajes, preguntas y recorridos por perfil. Ayuda para importes, pagos mixtos y motivo de registro tardío. Revisión visual final del propietario pendiente.
- Pruebas locales. Se reprodujo una discrepancia de Playwright al comprobar una opción deshabilitada dentro de una etiqueta. El navegador sí deshabilitaba Tarjeta al cambiar a Por cobrar. Ahora se comprueban la propiedad nativa y el selector :disabled, además de volver a habilitar la opción al cambiar a Por pagar.

### Continuidad de la rama arquitectura-piloto

El piloto remoto sigue en 0030. Las migraciones 0031 a 0039 se prueban en local. Para un futuro despliegue hay que autorizar, respaldar, verificar restauración y aplicar la serie completa en orden antes de cambiar el Worker. Los informes ya consultan las vistas de 0039.

- 600bcde, 2070c8f, 44227e7 y 2b690b4. [Ver las capturas](guia-familiar.md#revisión-visual-del-navegador). La guía recuerda la selección en este navegador. Se comprobó el alta por invitación y el acceso limitado a un rubro de ingreso, la navegación con teclado y el zoom al 200 %.
- 791bb79, a650a6d, 09694df y 6742230. Contratos y previsiones de préstamos y tarjetas. Separar capital, intereses y comisiones. El cupo disponible no representa efectivo.
- 00f9fd5. Vinculación y comandos de Telegram probados mediante simulación. Mantener apagada la integración real.
- e033aca. Bandeja de comprobantes con vista previa y reintentos, sin contabilización automática ni envío al SRI. Balance de comprobación con exportación a PDF y Excel.
- 0039. Movimientos de financiación en pruebas. Mantener FINANCE_EVENTS_ENABLED desactivado. La siguiente comprobación es conciliar el detalle de informes y cierres con los totales, vincular los pagos con los vencimientos, probar reversiones y completar la interfaz antes de habilitar movimientos.

## Prioridad de diseño · Revisión visual pendiente

**El propietario considera que el dashboard del piloto es demasiado oscuro y que los colores chillones cansan la vista.** El hito 10 acredita la conciliación de cifras. La presentación visual sigue pendiente de aprobación antes de la publicación final (hito 20). Revisar el conjunto desde el acceso hasta los informes, incluidos formularios, gráficos y tablas.

- **Paleta y lectura.** Probar una base más luminosa, superficies neutras y acentos moderados. Usar letra grande de trazo firme y contraste mínimo de 4,5 a 1 para texto normal. Evitar grises débiles. Diferenciar ingresos, gastos y alertas también con signos y etiquetas.
- **Dashboard.** Dar prioridad al saldo, ingresos y gastos del período. Mostrar con claridad el proyecto activo. Separar las acciones frecuentes de las secundarias para evitar que todos los botones compitan con las cifras.
- **Botones.** Revisar ubicación, tamaño táctil y etiquetas. Probar respuesta al pulsar, foco de teclado, carga y confirmación. Usar animaciones breves y discretas sin desplazar controles.
- **Menú.** Agrupar por tarea, permitir desplegar y replegar con transiciones suaves, mantener visible la sección activa y respetar la preferencia de movimiento reducido.
- **Validación.** Comparar capturas antes y después con los mismos datos sintéticos en móvil, tablet horizontal y PC. Comprobar lectura al 200 % y recorrer con teclado y tacto el registro de un gasto y la consulta de un corte. Presentar la propuesta al propietario para revisión visual.

## Punto de reanudación · 26 de diciembre de 2026

**Piloto publicado.** Aplicación `e93b41e`, versión Cloudflare `46959a45-c22f-4edf-ab66-4086b72ebc3f`, D1 hasta `0030_inventory.sql`. El historial de Git en `arquitectura-piloto` incluye después pruebas y documentación. Para comprobar los archivos públicos usa el SHA del código publicado. El SHA del último documento puede ser distinto.

- **Hogar y proyectos.** El titular puede crear una familia independiente, nombrar proyectos, asignar cajas y rubros, revisar los accesos y revocarlos. El empleado de caja solo recibe los proyectos autorizados. Prueba de alta de familia realizada en local.
- **Control financiero.** Presupuestos, metas e inversiones basadas en saldo, vencimientos por cobrar y pagar, monitor a 7, 30 y 90 días, inventario físico y simulador de préstamos/tarjetas. El inventario no contabiliza automáticamente compras. El simulador no crea asientos.
- **Integridad.** Restaurados los respaldos anterior y posterior a 0030 con comprobación de claves e integridad. Las filas de las ocho tablas comparadas son idénticas, incluidos 924 movimientos y 1482 pagos. Producto sintético archivado con saldo cero. Sin migraciones pendientes.
- **Pruebas.** 88 casos de Node y cuatro de Python, TypeScript, compilación en seco, integración HTTP con D1 aislada, navegación y descargas con Chromium. La prueba de instalación real usó Linux y perfil temporal. No se ha instalado en un teléfono real. Se verificaron los 37 recursos principales publicados, el acceso anónimo denegado y los cortes de caja con TOTP.
- **Siguiente tarea de operación (04).** Revisar p95 anual de CPU con un libro denso y separar primer acceso de accesos posteriores. Conservar muestras completas de Cloudflare, incluyendo las que superan el objetivo. No declarar resuelta la capacidad de producción por un único resultado.
- **Siguiente tarea contable (11).** Seguir [el diseño de deuda](diseno-deuda.md). El asiento de principal, intereses y comisiones debe cuadrar con cierres, calendario, presupuestos y reportes. Los préstamos y tarjetas de Obligaciones siguen como previsiones. Los pagos de facturas y otros conceptos sí se enlazan a movimientos del diario.
- **Otros pendientes.** 02 cierra decisiones y límites. 15 requiere enlace, entrega y persistencia reales de Telegram y proveedor de facturación. 19 exige validación tributaria por RUC, capacidad y reversión. 20 corresponde a la publicación final. La conexión al piloto no habilita la presentación de declaraciones.
- **Seguimiento.** Ejecutar `npm run avance` y `npm run check`. Consultar la [cola de incidencias](#cola-de-incidencias) antes de cambiar de bloque. No almacenar credenciales, respaldos de D1 ni tokens en Git.

### Evidencia de cierre del piloto e93b41e

Tres rondas locales de 179 monedas, cada una con un CSV, un XLSX y un PDF por moneda. Se comprobaron detalles y totales de 1611 archivos en total. La tercera ronda empleó importación CSV y la corrección del resumen. El reinicio del selector y del panel al cambiar de proyecto se probó aparte. Cada libro mantiene una sola moneda, sin conversión.

| Corte sintético | Peticiones | CPU p95 (ms) | CPU máxima (ms) | Filas D1 leídas |
|---|---:|---:|---:|---:|
| Anual, primera medición | 27 | 7,746 | 7,969 | 4074 |
| Diario repetido | 10 | 2,560 | 2,560 | 350 |
| 1, 7, 14, 31 y 93 días | 13 | 3,863 | 3,863 | 1676 |
| Anual, segunda medición | 27 | 3,291 | 4,866 | 4074 |

Cloudflare registró 77 peticiones de informes sin errores ni escrituras en D1 en estas ventanas. La primera medición anual excedió el objetivo interno de p95 inferior a 7 ms. Ambas conservaron las 366 fechas y quedaron bajo 10 ms por petición. Falta medir días con más actividad antes de cerrar el hito 04.

## Registro histórico

Los cortes siguientes conservan la situación de cada entrega. El estado actual está en la tabla inicial y en el punto de reanudación.

## 26 de diciembre · presupuestos y proveedores

- El respaldo previo a 0027 se restauró en memoria. Integridad, claves foráneas y sumas verificadas en 924 asientos. La migración añadió revisiones de presupuesto sin alterar esos asientos. Piloto bec26b6, versión aaa1e155-f303-4c96-bd45-2b709a651617. El titular sintético creó un límite, verificó el rechazo de una edición concurrente, revisó el mes siguiente y retiró el límite sin crear movimientos.
- Versión 6332d994-2f3f-4ec5-8922-bb605733d561, commit de49328. Resumen por proveedor en pantalla, PDF, CSV y hoja filtrable del Excel. El recorrido local verificó alta, exceso de gasto, cambio y retirada del límite, archivo de proveedor, nombre original y descargas. 44 pruebas Node y dos Python. El smoke público comprobó los diez archivos, SHA y restricciones de lectura. En la prueba autenticada se repitieron diez consultas de calendario y diez de presupuestos, comprobando 126 movimientos durante diciembre de 2025. La sesión se revocó.
- El hito 12 sigue abierto para metas e inversiones. El 14 debe comparar obligaciones próximas con efectivo disponible.

## 26 de diciembre · calendario y proveedores

Hito 09 aceptado con 15925b8 y Worker c7965321-3694-4e5c-afe0-2d0fd635123d. Se exportó D1 fuera del repositorio con permisos 600. Se restauró en memoria y se aplicó 0026 comprobando integridad, claves foráneas, recuento y suma de 924 asientos. Tras aplicarla al piloto no quedaron migraciones pendientes. Se verificaron SHA, ocho recursos, rechazo anónimo y sesión sintética con TOTP.

Chromium local con D1 nueva verificó proveedor, gasto, comprobación diaria, recordatorio atendido, cambios de mes, renombre, archivo, informe y descargas con el nombre original. Anchos probados de 360 a 1440 px. HTTP local confirmó el aislamiento de caja. La prueba remota creó una anotación sintética dos veces con la misma clave y confirmó una sola fila. Se completó y se archivó un proveedor de prueba sin movimientos contables.

Incidencia CAL-01. A las 21:42 UTC el primer POST /notes posterior a publicar devolvió 404, sin requestId capturado por el lanzador. Tras verificar SHA y rutas se repitió con la misma clave y pasó. Causa exacta sin confirmar. Se conserva el caso para vigilarlo tras el próximo despliegue. La referencia prematura a la fecha en smoke-auth se corrigió antes de publicar y el recorrido completo pasó.

## 26 de diciembre · publicación y continuidad

- Publicado eb914ff, versión 1c8dc352-9a07-4763-9278-269e56bc681d. Después se publicó 3a9c095, versión cc3147fa-9bde-4f2f-9e5c-d7e221e42857. Sin migraciones pendientes. SHA y siete archivos del cliente cotejados con Git. Se confirmó la denegación del monitor a usuarios anónimos.
- El titular sintético confirmó los mismos importes con y sin monitor. El período denso mostró excedente en USD, sin actividad en PEN. Ninguno de los 186 ingresos se contó como gasto. Gastos hormiga en Informe por rubro incluye máximo temporal, cantidad, reversos y total por rubro. Se verificó el límite inclusivo de 12,34 en Chromium móvil, con descarga CSV, XLSX y PDF. Las consultas obsoletas quedan canceladas al editar fechas.
- Se conciliaron importes, rubros, cantidad de movimientos y pagos antes de exportar. Pasaron 38 pruebas Node, dos pruebas Python, TypeScript y recorrido HTTP local con D1 limpia. El monitor sigue en curso hasta incorporar presupuestos y vencimientos.
- Las consultas de caja usan 14 días por tramo. Con eb914ff, diez solicitudes de 14 días con seis atenciones diarias registraron CPU máxima 8,417 ms (21:25:12–21:25:22 UTC). Siete días dieron 4,367 ms. Para 31 días solo figuraron cuatro de diez solicitudes y la muestra se descartó. El año dividido en 27 solicitudes dio 8,779 ms de máximo. El XLSX reunió 366 pagos mixtos verificados y el PDF tuvo 75 páginas.
- Última ejecución automatizada del año, 21:31:14–21:31:18 UTC. El evaluador recibió 27 solicitudes, cero errores y CPU máxima 3,316 ms. La prueba comprobó las firmas de ambos archivos y el cierre de sesión.
- En la versión 3a9c095 la caja de seis atenciones diarias registró 10 consultas de 14 días, CPU mediana 2,117 ms, máxima 3,238 ms y cero errores (21:30:37–21:30:48 UTC). Se verificaron además las cabeceras de PDF y Excel en el modo anual.
- En 3a9c095 dos recorridos anuales completos dieron máximos de 2,981 ms (21:29:17–21:29:27 UTC) y 4,941 ms (21:30:14–21:30:24 UTC), con 27 solicitudes y cero errores cada uno. No extrapolar a otros volúmenes. El seguimiento del presupuesto general de CPU continúa abierto. El script anual y la lectura de telemetría están documentados en operacion-cloudflare.md.
- Siguiente trabajo: verificar capacidad de los informes por rubro con más transacciones y completar el calendario y proveedores del hito 09. La cuenta de hitos se mantiene en 5/20.

## 26 de diciembre · integridad de los cortes

Antes de mostrar o exportar, el cliente comprueba fechas únicas por fila diaria, referencias únicas por atención, moneda común, métodos, signos de reversos y suma exacta de pagos. Pruebas locales de TypeScript, 32 casos y empaquetado en seco aprobados. El módulo local consultó la caja sintética remota del 19 de noviembre al 19 de diciembre de 2025. PDF de 27 páginas y XLSX con 186 filas de atenciones verificadas individualmente (10 USD, 6 efectivo y 4 transferencia). Pendientes publicación del cliente y telemetría del lote anterior.

## 26 de diciembre · cortes de caja (ec3bc2e)

Cloudflare confirmó la muestra sintética del 21 de diciembre de 2026, 00:46:50–00:46:55 UTC, versión f692a03a. En 12 solicitudes de hasta 31 días se registraron cero errores, CPU mediana 3,948 ms y máxima 8,168 ms. D1 informó 36 consultas, 3.638 filas leídas y cero escrituras. Los cuatro tramos de hasta 93 días habían alcanzado 12,147 ms. Reducir el pico implica más solicitudes por año.

El navegador usa ahora tramos de hasta 31 días y dos consultas simultáneas. Si la API responde ATTENDANCE_REPORT_LIMIT, subdivide solo el tramo afectado hasta un día. Si persiste el exceso, cambian los datos de identificación del informe o falla un permiso, se cancela la exportación. Pruebas locales de año bisiesto, división, cancelación y permisos aprobadas. Pasaron 30 pruebas, TypeScript y empaquetado en seco con XDG_CONFIG_HOME configurado.

Publicado 66b2cb2 en el piloto, versión aad59120-33cf-4775-aaa4-602b88ecbe08, sin migraciones pendientes. Verificados SHA público y rechazo anónimo. En la caja sintética se añadieron 31 cierres del 19 de noviembre al 19 de diciembre de 2025 con seis atenciones por día, cada una con efectivo y transferencia. Diez consultas mensuales devolvieron 31 días y 186 atenciones cada una. El control adicional verificó seis por fecha, identificadores únicos, pagos balanceados, caja ajena oculta y sesión revocada. La muestra anual original conserva 366 días y 366 atenciones. Separar los ingresos por pasos TOTP distintos para evitar un 401 por reutilización.

Pendiente para 04 y 13: consultar CPU con pilot-capacity.py entre 2026-12-26T21:12:21Z y 2026-12-26T21:12:26Z (10 solicitudes). Avance global sin cambios, 5/20.

## Corte del 21 de diciembre · piloto

- Con la versión publicada, la consulta anual dividida en cuatro tramos devolvió 366 fechas y 366 atenciones únicas. Se verificó el XLSX abierto, incluidos los importes de efectivo y transferencia por atención. Se generó también el PDF A4 de 75 páginas. Los datos vinieron de Cloudflare y la exportación usó el módulo de la app en Node. Chromium remoto detuvo la navegación por el certificado de su entorno.
- La ventana de los cuatro tramos en la versión actual mostró CPU máxima de 12,147 ms y cero errores. El recorrido funciona con la muestra sintética, pero la holgura del plan Free sigue en verificación. Una comparación con 12 tramos de hasta 31 días produjo las mismas filas de fechas, atenciones y pagos en Excel. La ventana de esa comparación todavía no devolvió métricas de CPU. Confirmarlas antes de cerrar el hito 04.

- Segundo despliegue del corte: commit `800de6b`, versión `f692a03a-3509-4851-8481-65e5da366c23`, sin migraciones pendientes. Pasaron GitHub Actions y el smoke público. Con el titular sintético en Cloudflare, archivar retiró el proyecto del listado activo y restaurarlo devolvió el mismo resumen. Registrar 18 PEN en un segundo proyecto añadió la fila PEN y dejó intacta la fila USD.
- La caja sintética contiene 366 atenciones de prueba, una por día, con cierres diarios. Diez consultas de 93 días devolvieron 93 días y 93 atenciones cada una. Diez consultas directas de 366 días devolvieron 366 días y 366 atenciones cada una. La muestra de 93 días del Worker anterior tuvo CPU p50 de 5,065 ms y máxima de 8,114 ms. La solicitud anual directa tuvo p50 de 8,284 ms y máxima de 13,708 ms. Hubo cero errores HTTP en ambas muestras. Se conserva el recorrido de la interfaz en tramos de hasta 93 días para generar el reporte anual.

- El piloto ya tiene una familia reservada para pruebas con un titular y una cajera sintéticos. El alta de ambas cuentas pasó por invitación y confirmación de TOTP. La invitación inicial se preparó solo para esa familia y la identidad emisora quedó inhabilitada al terminar. El material de acceso vive en el directorio privado de la instancia, con permisos 600 y fuera de Git.
- El corte autenticado pasó en Cloudflare para 1, 31, 93 y 366 días. Confirmó una atención pagada con pago mixto, devolvió 404 para la caja restringida y revocó la sesión. Los tiempos de red de esta muestra pequeña rondaron 323–353 ms por solicitud.
- Propietarios y administradores pueden consultar los proyectos archivados de su familia y reactivarlos con confirmación. El recorrido HTTP local comprobó que conserva el asiento y rechaza a lectores y otras familias. Chromium confirmó que el proyecto vuelve al selector.

- Los cortes largos validan el intervalo y las fechas de cada respuesta antes de combinar los tramos. El panel de atenciones usa la misma selección de días que la descarga. El resumen familiar explica rangos inválidos y oculta exportaciones hasta obtener una respuesta válida. Chromium confirmó el rechazo y la recuperación de un tramo alterado, el mensaje de fecha, las descargas y el aislamiento de caja mediante invitación local.
- Los registros técnicos usan nombres fijos para el diario, los cierres y los reportes. Omiten identificadores y datos de consulta. TypeScript y 27 pruebas pasaron.

- Cloudflare aplicó `0025_project_currency.sql` y publicó `dacec986a0457ce4daa47a30604c68779e37035f` como versión `d06680ed-ca5d-4a16-aa33-9f8ebd3c6edb` en `sistema-control-finansas-piloto`. La consulta posterior confirmó los tres disparadores de moneda, 371 asientos y cero diferencias de moneda. El smoke público confirmó el SHA y la protección de rutas sin sesión.
- Al publicar ese corte se ejecutó primero el smoke público. La prueba autenticada se realizó después con la nueva cuenta sintética.

## Cola de incidencias

Sin incidencias abiertas. La revisión integral de cuotas queda en el hito 02.

| ID | Estado | Detección UTC, impacto y resolución |
|---|---|---|
| CPU-27 | Cerrada | 27 dic 06:13 UTC. El estado de cuenta llegó a 9,581 ms de CPU. 604cb44 reduce el procesamiento por línea. Segunda medición con diez solicitudes, p95 de 6,324 ms y cero errores o escrituras. |
| REC-27 | Cerrada | 27 dic 06:07 UTC. Dos confirmaciones simultáneas idénticas de un lote de comprobantes podían devolver un conflicto en lugar de recuperar el recibo confirmado. Reproducido con dos peticiones HTTP locales. Se recupera el recibo tras revalidar la sesión, el permiso y la huella. Nueve pruebas HTTP correctas. |
| FIN-27 | Cerrada | 27 dic. D1 contabilizaba escrituras de disparadores y el registro mostraba conflicto tras confirmarse. a9db6e0 comprueba la fila devuelta y fdbe71c reproduce la pérdida de respuesta. |
| D1-27 | Cerrada | 27 dic. El cambio de titular excedía el límite de términos de una consulta compuesta. c0056ea usa EXISTS y pasó la integración HTTP local. |
| BAL-27 | Cerrada | 27 dic. El balance recorría datos de otros libros antes de filtrar. ea0e40e limita las cinco ramas de consulta por índice y añade prueba de plan. |
| CSV-26 | Cerrada | 26 dic. Tras importar, el mensaje de éxito se adelantaba al resumen y el selector de archivo podía desbordar la pantalla móvil. Se espera la actualización, se distingue el fallo de lectura y se descarta el archivo al cambiar de libro. scripts/check-import-refresh.mjs confirmó el neto tras reabrir el proyecto. |
| UI-26 | Cerrada | 26 dic. Una tarjeta de presupuesto obsoleta podía recibir cambios al abrir el panel mientras cargaba. 7af7e33 descarta datos anteriores. Chromium confirmó el exceso. |
| WEB-26 | Cerrada | 26 dic. Propagación del Worker 415c67c con un 404 y un recurso anterior. Se validaron los archivos de nuevo. 7a098cf comprueba también entrada e iconos. |
| PAG-26 | Cerrada | 26 dic. Se omitían proyectos desde el 51 y cuentas desde la 101. e65af79 y 415c67c recorren los cursores. Ver matriz local y pruebas de 205 cuentas. |
| CPU-26 | Cerrada | 26 dic. La muestra de capacidad alcanzó 9,67 ms. e84100a redujo p95 a 5,534 ms en una muestra posterior. Mantener vigilancia en 04. |

Para añadir una incidencia usar estado Abierta, En corrección o Cerrada. Quitar la línea de cola vacía al abrir una incidencia. npm run check bloquea el avance si queda alguna abierta.

Registrar ID, detección (fecha, versión, módulo, ruta y requestId), pasos, esperado, observado, impacto, responsable, estado, corrección y evidencia. Una regresión de seguridad, integridad, pérdida de datos o fallo del flujo activo detiene el avance; resolver y verificar antes de abrir el siguiente hito. Capturar otros defectos y resolverlos dentro del hito o acordar explícitamente un aplazamiento acotado.

## Memoria de decisiones

- D01. Inicio: arquitectura primero, publicación al finalizar, Worker independiente, acceso desde PWA y compatibilidad futura Android.
- D02. Inicio: trazabilidad en Git, diagnóstico temprano, un usuario sintético estable y cola con bloqueo.
- D03. Propuestas pendientes: alcance fiscal, visibilidad por rol, recuperación, Telegram, dominio, volúmenes y adjuntos. Registrar resolución y consecuencias en cada cambio de este documento.

- D04. Confirmado: proyectos con nombre libre, rubros editables y sugerencias opcionales, navegación plegable y animaciones accesibles. Validar renombrado y archivo sobre datos históricos, aplicación repetida de sugerencias y navegación por teclado en los tres tamaños.

- D05. Confirmado: orientación internacional con monedas, países e idiomas independientes; empleados con captura acotada al proyecto; recuperación solo con TOTP. Pendientes: idiomas de lanzamiento, fiscalidad, titulares jurídicos, importación y permisos de Telegram. Probar precisión de unidades menores por código, permisos, revocación y protección contra reutilización de TOTP; no agregar monedas distintas.

- D06. Revisadas las lecciones de Aventura Saber. Se incorpora una prueba vertical sintética remota antes de ampliar módulos, medición por ruta y verificación de SHA y esquema al publicar. Ver [plan de validación](cloudflare.md). Las cuotas del proyecto siguen pendientes.

- D07. Plano de backend, frontend, APIs, recorridos y dependencias listo para revisión. Hito 02 en curso; programación pendiente de la indicación del propietario. Ver [plano](plano.md).

- D08. Alcance confirmado: núcleo contable y Excel para cualquier país; módulo fiscal Ecuador por titular/RUC. La revisión de formularios y guías específicas queda pendiente de acceso a fuentes oficiales. Plan y criterios en [módulo fiscal](fiscal-ecuador.md).

- D09. Reservado el contrato de importación automática de facturación externa, con conectores por titular y conciliación antes de contabilizar. Ver [diseño de integración](integracion-facturacion.md).

- D10. Vigente: recuperación con autenticador o respaldos de un uso, sin correo; reemplaza la decisión anterior de solo TOTP. Español/inglés, Telegram con gasto rápido y resúmenes, y caja con fecha efectiva anterior, motivo y auditoría. Se conserva la línea base de 20 hitos y se explicitan las subentregas ampliadas.

- D11. Correo opcional para invitaciones y avisos, apagado por defecto; activar por ambiente tras verificar remitente y entrega. Ver [arquitectura](arquitectura.md).
- D12. Catálogo ISO 4217 compartido y versionado para monedas y exponentes; el idioma localiza sus nombres y no altera el cálculo. El catálogo habilita captura correcta por moneda, pero no autoriza conversión ni suma entre códigos. Los informes sí pueden presentar grupos separados por código. Ver [fuente y actualización](../shared/README.md).

- D13. Cada proyecto usa una sola moneda, elegida al crearlo y aplicada a todos sus usuarios. El resumen familiar y sus exportaciones agrupan por moneda sin conversión ni suma entre monedas distintas. Los snapshots históricos de conversión se conservan en D1.


## Registro de implementación

Los apuntes anteriores a D13 son evidencia histórica. D13 sustituye las propuestas previas de conversión por una sola moneda por proyecto, reportes agrupados y ninguna suma entre monedas.

### Moneda por proyecto

- El recorrido HTTP confirmó que crear un proyecto PEN añade su fila al resumen familiar y deja intacta la fila USD. Chromium verificó las descargas CSV, Excel y PDF con filas separadas, el aviso del selector en español e inglés y el ancho de página a 390, 1024 y 1440 px. GitHub Actions pasó en `5f5dea3`.
- El script del corte comprueba que el rango devuelto coincida con el solicitado y permite exigir una atención pagada en la prueba sintética. Una simulación local confirmó que un reporte válido pasa y que un rango vacío o incorrecto falla con esa opción activa. Falta ejecutar ese recorrido autenticado en Cloudflare.

- D1 remoto reportó cero asientos con moneda distinta a la del proyecto y 0025 como única migración pendiente. Restauré un respaldo nuevo en SQLite y apliqué 0025 sobre la copia. Los 371 asientos y el contenido de las demás tablas se conservaron. Integridad y claves foráneas correctas.
- El recorrido autenticado contra D1 de emulación pasó e incluyó rechazo de un asiento en PEN para un proyecto USD tanto con el propietario como con la persona de caja. Durante un intento, la preparación de recursos reinició el Worker local en plena solicitud. El generador ahora evita reescribir archivos cuando el contenido coincide. La prueba repetida pasó.

- Ensayo de actualización con el respaldo del piloto anterior a 0024. Restauré la copia en SQLite y apliqué 0024 y 0025 en orden. En ambos pasos pasaron la comprobación de integridad y la de claves foráneas. Comparé el contenido de todas las columnas preexistentes en 31 tablas, incluidos 371 asientos. Los datos coincidieron y no hubo asientos en una moneda distinta a la de su proyecto. El ensayo utilizó una copia en memoria.

- La migración 0025 fija el código de moneda al crear el proyecto y rechaza asientos con otro código en D1. La API valida la misma regla para todos los usuarios. Proyectos de una misma familia pueden tener códigos distintos y el resumen muestra sus subtotales separados.
- La prueba local verificó el bloqueo de cambios al código del proyecto y el rechazo de asientos con otra moneda, además del agrupamiento y las exportaciones. El smoke público confirmó la versión ya publicada. Falta aplicar la migración en el piloto y ejecutar el recorrido autenticado con datos sintéticos.

### Corte local actual · 2026-12-20

- **D13 aplicado al piloto local:** el consolidado agrupa ingresos, egresos y neto por moneda y jamás publica una suma cruzada. CSV, XLSX y PDF contienen las mismas filas separadas. El formulario y las rutas de cotización se retiraron; POST de conversión y rutas antiguas de snapshots devuelven 410. Snapshots históricos e inmutables siguen en D1 y no se borran. Sin migración de esquema.
- **Moneda por proyecto:** la selección se hace en el alta del proyecto y todos sus usuarios comparten la misma moneda.
- **Verificación local:** las pruebas de API, aislamiento entre familias, exportaciones y plan SQLite pasan; la consolidación usa el índice por libro/fecha ya existente. Suite completa: 25/25; `npm run check`, `node --check scripts/smoke-cash-cut.mjs`, `git diff --check` y build dry-run de Wrangler pasan. No se ejecutó smoke autenticado remoto ni se desplegó este corte. El hito formal sigue en 3/20 aceptados (15 %); este trabajo no cierra un hito.
- **Git:** commit `d6931b0` enviado a `origin/arquitectura-piloto`. El Worker sigue en su versión anterior hasta publicar el siguiente corte.
- **Cloudflare, solo lectura:** `wrangler whoami` coincide con la cuenta prevista, `d1 migrations list DB --remote` confirma cero pendientes y el smoke público de SHA `cbeb6088487caafbca59eed2df96cfbad507cbba` pasa. Es la versión ya desplegada, no el commit nuevo. No se hicieron escrituras remotas ni smoke autenticado. El tablero quedó actualizado en `545c4d7`.
- **Capacidad, lectura agregada (24 h):** 30 invocaciones fetch, 0 errores, 16 consultas D1, 2.641 filas leídas y 6 escritas. La versión desplegada `efc8ffeb` (SHA `cbeb608`) tuvo 8 solicitudes y máximo de CPU 4,736 µs; la versión anterior `0c930a30` tuvo una ventana de 6 solicitudes con máximo 10,711 µs. Cloudflare no atribuyó la ruta y la muestra es pequeña; queda pendiente aislar el informe autenticado. El máximo superior a 10 ms se observó en la versión anterior al ajuste del índice, sin errores reportados, y no prueba por sí solo un fallo de cuota.
- **Recolector de capacidad:** `scripts/pilot-capacity.py` normaliza intervalos con offset a UTC y etiqueta `workerMetricRowLimit` como límite de grupos devueltos, no como límite de CPU. Un intervalo de prueba en hora `-08:00` salió correctamente como `12:42–13:42Z`; no hubo métricas en esa ventana.

### Sesión 01 · límite de 20 minutos

- **03 aceptado, base local:** interfaz inicial ES/EN con manifest e iconos, Worker TypeScript, D1 inicial, comandos reproducibles y flujo de CI declarado. Confirmados el HTML, el manifest y la respuesta HTTP de diagnóstico en Wrangler local. La validación de instalación por plataforma sigue en 16.
- **04 en curso:** diagnóstico de salud sin caché, versión e ID de solicitud. Faltan auditoría persistida y medición remota de CPU.
- **Adelantos sin cerrar hitos:** contrato opcional de transporte de correo sin proveedor y reglas puras de partida doble, préstamo y reverso. La API aún no registra operaciones ni implementa autenticación.
- **Validación:** TypeScript, 5 pruebas, primera migración D1 y segunda ejecución sin pendientes, build dry-run. La ejecución inicial del build necesitó un directorio XDG escribible para Wrangler; se repitió con éxito. El workflow hospedado y el runtime remoto no se verificaron.
- **Siguiente bloque:** crear ambiente de pruebas aislado y definir identidad local con alta, TOTP, recuperación y sesión. Conectar casos de uso financieros a D1 después de la autorización y medir el corte remoto. El hito 02 conserva pendientes de cuenta y cuotas, y las reglas fiscales se verifican antes de su propio módulo.
- **Balance:** 2/20 hitos aceptados (10 %), 18 sin cerrar. El porcentaje mide entregas, no tiempo restante.
- **06 iniciado:** segunda migración para usuarios, membresías, TOTP, respaldos, sesiones y dispositivos. Regla de seis meses calendario validada al fin de mes, al vencer y al revocar. La autenticación todavía no está conectada a la API. Validación final: 6 pruebas, dos migraciones aplicadas localmente y build dry-run correcto.
- **Cronómetro:** 2 min 40 s hasta la validación y registro del segundo bloque, dentro del límite de 20 min.

## Registro de implementación · sesión 02

- **06 en curso:** Worker conectado a D1 para login con PBKDF2 y TOTP, sesión y confianza revocables, límite de intentos y recuperación por código de respaldo. La pantalla de acceso funciona con la cuenta sintética. Falta alta por invitación, provisión de TOTP y respaldos desde la aplicación, y medir el coste criptográfico remoto.
- **05 en curso:** cuenta sintética estable provisionada de manera repetible y exclusivamente en D1 local. Falta ensayo remoto de copia/restauración.
- **07 en curso:** lista de libros autorizados y creación de proyectos por propietario o administrador. El recorrido HTTP verificó lectura y creación en la familia propia y denegación en la ajena. Faltan altas de miembros, revocación de concesiones y catálogo editable.
- **06, ampliación:** enlace de invitación manual de 48 h para lectura o administración, alta con QR generado en el navegador, ocho códigos de respaldo al confirmar, y recuperación que sustituye contraseña y TOTP y revoca las sesiones, dispositivos y códigos anteriores. Verificado por HTTP. El navegador móvil verificó alta, QR, códigos, ingreso, idioma y cierre. Pendiente medir CPU remota y ofrecer la alternativa de usar TOTP en recuperación sin cambiar autenticador.
- **07, ampliación:** concesión de caja para una cuenta existente, limitada al proyecto y las cuentas autorizadas. La prueba verificó que no ve hogar, reportes ni rubros no concedidos y que la revocación surte efecto. Falta invitar directamente a una cuenta nueva como cajero.
- **08–10 en curso:** captura inicial de ingresos/egresos con partida doble representada en D1, diario y resumen por rango. El recorrido verificó fecha anterior con justificación, rechazo sin motivo, reintento idéntico y conflicto al cambiar el importe. En Chromium móvil se registró un gasto con coma decimal y se comprobó que apareció en el diario. Faltaban reversos persistidos, transferencias, cierres de caja y resumen familiar; D13 descarta conversión de divisas.

### Corte al final de la sesión 02

- **06–07:** consola de dispositivos con revocación comprobada; pantalla de creación y cambio de nombre de proyectos y creación de cuentas/rubros. Archivo, renombrado y reactivación de rubros probados por HTTP. Alta directa de cajero externo y panel de concesiones siguen pendientes.
- **08–10:** intento doble simultáneo comprobado, con un solo asiento y un solo aviso a responsables por registro tardío. El diario presenta el aviso y respeta el aislamiento; permanece pendiente el cierre de caja con métodos de pago, el reverso persistido y el consolidado.
- **Evidencia final:** TypeScript, 6 pruebas unitarias, 10 migraciones locales, recorrido HTTP completo y build dry-run correctos. Chromium móvil verificó ingreso, creación de proyecto/cuenta, captura y diario, invitación con QR, respaldos e idioma. El flujo de CI incluye la prueba HTTP local; su ejecución hospedada queda por observar.
- **Bloqueo remoto:** Wrangler respondió que la sesión no está autenticada. No se crearon recursos ni se desplegó a Cloudflare. El piloto remoto requiere una conexión de cuenta autorizada y sus propios Worker, D1 y secretos.
- **Siguiente corte local:** completar alta de cajero sin membresía familiar y su panel, continuar pagos mixtos y cierre auditado. En remoto, medir CPU de autenticación y consulta antes de afirmar compatibilidad con Free.
- **Balance:** 2/20 aceptados (10 %), 8 en curso (02, 04, 05, 06, 07, 08, 09, 10) y 10 pendientes. Quedan 18 hitos sin cerrar.
- **Cronómetro:** 18 min 38 s hasta registrar la verificación del corte final, dentro de la ventana de 20 minutos.
- **Reproducción limpia (19 min 26 s):** verifiqué el recorrido desde el archivo del commit con instalación congelada, base nueva y cuenta sintética recién sembrada. El primer intento encontró ocupado el puerto habitual; se parametrizó el puerto y se repitió en uno independiente con éxito.

## Corrección de invitaciones y dispositivos

- **06–07 en curso:** las invitaciones nuevas pasan a cinco días hábiles. El propietario puede generar enlaces de reemplazo y bloquear dispositivos identificados de otro propietario, miembro o cajero autorizado de su familia. Se verifica la contraseña del destinatario antes de sustituir el autenticador. Bloquear corta las sesiones vinculadas. La autenticación y el rendimiento remotos siguen pendientes.
- **Validación:** siete pruebas unitarias, migración 0011, build dry-run y recorrido HTTP correctos. El recorrido comprueba bloqueo de caja con sesión abierta, reemplazo del cajero conservando sus permisos, reemplazo entre propietarios, rechazo de contraseña errónea y de reutilización. Sin cambio en hitos aceptados; queda la prueba remota.

## Corte remoto · piloto Cloudflare

- Cuenta confirmada con OAuth de Wrangler. Worker y D1 propios: `sistema-control-finansas-piloto`. URL: https://sistema-control-finansas-piloto.mundo-aventuras-saber.workers.dev. El sufijo workers.dev pertenece a la cuenta; se conservaron las aplicaciones y rutas existentes.
- D1 remoto: 11 migraciones aplicadas. Worker publicado con SHA `acac9139036559f7f58e3b25f6f9afc7216174c5` (verificar el SHA completo con el endpoint) y versión Cloudflare `da7c756d-02da-4ab8-a0eb-a50d6e22f732`. Sin datos reales; correo apagado.
- Pasaron HTML, manifest, SHA exacto y acceso anónimo denegado. Una sesión sintética breve creada solo para la prueba remota verificó el aislamiento entre familias y una sola escritura frente a dos solicitudes simultáneas; se cerró al terminar.
- **Bloqueo en 04/06/19:** el runtime remoto rechaza la derivación PBKDF2 actual, de 600 000 iteraciones. El diagnóstico devuelve HTTP 503 `PASSWORD_RUNTIME_UNSUPPORTED`. Falta rediseñar/verificar la autenticación compatible con Free y medir CPU del flujo real. Mantener el requisito criptográfico y no tratar la sesión de prueba como evidencia de login.

## Continuación del corte remoto

- **04/06:** el piloto remoto completó contraseña y TOTP con PBKDF2-SHA256 de 600.000 iteraciones y los mismos verificadores. La función nativa también falló en remoto; se mantuvo la derivación mediante una biblioteca fijada y probada, ejecutada dentro de un Durable Object SQLite privado. El corte remoto inicial verificó SHA, aislamiento y un solo gasto frente a dos envíos simultáneos. La medición de CPU/capacidad y el piloto con usuarios reales siguen pendientes.
- **07:** invitación directa de caja limitada a proyecto y cuentas/rubros permitidos. Se comprobó enrolamiento y acceso solo al proyecto, y rechazo de rubros de otra familia o libro.
- **08–10:** pagos mixtos, cierre de libro por responsables y cierre separado de las capturas de cada cajero. Se comprobó diferencia de efectivo, tarjeta separada, razón por fecha anterior, reintento, conflicto de cierre e inmutabilidad ante capturas posteriores. Aún faltan transferencias, conciliación externa, reversos persistidos y consolidado.

- **Corte remoto verificado:** versión `f6a159c9-234b-49a7-9472-67374b1d3e46`, SHA `5199cef`. Antes de aplicar las migraciones 0012–0015, se exportó el D1 del piloto y se comprobó su restauración en SQLite aislado con integridad y referencias correctas. Pruebas remotas: contraseña, TOTP, alta de cajero, acceso limitado, dos solicitudes simultáneas, cierre propio y renovación de credenciales sin correo con revocación de la sesión previa. Dos observaciones de respuesta de login fueron 3,1 y 4,0 s, tiempo de extremo a extremo y no CPU.
- **Corte de interfaz:** verificado en Chromium a 390 px: alta de proyecto y cuentas de prueba, gasto/ingreso mixto y cierre con diferencia negativa y tarjeta separada. Se corrigieron un aviso de guardado persistente y un desbordamiento horizontal.
- **Balance al cierre de ese corte histórico:** 3 de 20 hitos aceptados (15 %), 8 en curso y 9 pendientes. El plan vigente tiene 10 en curso y 7 pendientes. El siguiente corte es ampliar informes, conciliación individual y medición de CPU/capacidad en remoto.

- **Última versión verificada de este corte:** SHA `aa2c489`, versión Cloudflare `1d8d3059-e041-4e36-9a40-d472d4be943f`. Validación posterior al despliegue: HTML, manifest, SHA y denegación de libros a usuarios anónimos.

## Continuación · reversos, transferencias y conciliación

- **08 en curso:** migración local `0016_transfers_reversals_reconciliation.sql`. Los movimientos originales no se editan: el propietario o administrador puede registrar un reverso completo, con motivo y vínculo único; el resumen neto lo descuenta de la categoría original. Se añadió transferencia inmutable entre cuentas activas del mismo libro/moneda, con partida doble en `journal_postings` y sin impacto en ingreso/egreso.
- **Conciliación inicial:** compara por rango (máximo 366 días) el cambio del saldo bancario con los débitos/créditos netos de una cuenta. Guarda un snapshot inmutable con actor, fecha y nota, devuelve diferencia y avisa si hubo movimientos posteriores dentro del período. No importa todavía archivos del banco ni empareja sus renglones; ese límite queda visible en el contrato.
- **Permisos y repetición:** las tres operaciones se limitan en backend a owner/administrator. La prueba HTTP cubre denegación a caja, bloqueo de cuenta de otro libro, reintentos paralelos con una sola transferencia/reverso, conflicto al reutilizar una clave con otro contenido, diferencia cero y aviso de conciliación desactualizada.
- **Interfaz:** el diario incorpora formularios adaptables para transferencia y conciliación, estado de conciliación, lista histórica y reverso desde el asiento. Textos en español e inglés. Se mantienen ocultos a lectores y cajeros; el servidor aplica la misma regla aunque llamen la API directamente.
- **Evidencia local:** migración 0016 en D1 aislada, `npm run check`, 9 pruebas unitarias, `node --check public/journal.js`, build dry-run, recorrido HTTP y Chromium móvil (390 px) pasan. La restauración anterior a 0016 conserva 4 asientos sintéticos; SQLite confirmó `integrity_check=ok` y cero infracciones de claves foráneas antes y después del ensayo.
- **Evidencia remota (2026-12-18):** exportación previa preservada localmente en scratch privado y restaurada/verificada antes del cambio. La migración `0016_transfers_reversals_reconciliation.sql` se aplicó a la D1 `01c75917-b1ef-4ea1-ab78-eca102a8a707`; el listado remoto confirma que no quedan migraciones pendientes. Wrangler publicó el SHA `bc778c06ef37da2eb2e47c5970f9e5a9bf6ec2f1` en `sistema-control-finansas-piloto`, versión `c932d00a-6e5b-4ade-9c7a-909a23612608`. `smoke-pilot.mjs` confirmó HTML, manifest, SHA exacto y rechazo de acceso anónimo. Esto verifica el corte público, no autentica usuarios ni mide CPU.
- **Informe y catálogo — publicado:** commit `e5afb00f5c62cadcb09b2fe58eb43d0eef81507c`, Worker piloto versión `366e71c7-6d91-4a1a-9cfe-9bbf7fffbb8b`. No requirió migración. El smoke remoto confirmó HTML con informe y catálogo, manifest, SHA y `AUTH_REQUIRED` tanto para `/books` como para la nueva ruta de informe sin sesión. No ejecutó un informe autenticado remoto ni midió CPU.
- **Avance del tablero en ese corte histórico:** 3/20 hitos aceptados (15 %); el hito 08 seguía en curso por los cortes contables pendientes. D13 descarta la conversión multimoneda. La conciliación individual/importación y la medición de capacidad siguen pendientes. No se realizaron cambios en el proyecto externo de historial ni se incorporaron sus imágenes.
- **13 iniciado:** informe con fechas inclusivas, moneda del libro, resumen y totales por rubro editado. Los reversos se descuentan en el período donde se registraron y permanecen en el rubro original; las transferencias internas quedan fuera de ingresos/gastos.
- **Exportación ampliada (local):** CSV con BOM y protección de fórmulas; XLSX nativo de una hoja con nombre de proyecto, resumen, categorías y cantidades, importes numéricos exactos a la unidad menor y formato monetario por moneda; PDF A4 paginado con proyecto, período, moneda, totales y detalle por rubro. Los tres se generan en el navegador desde el informe autorizado, sin subir ni guardar archivos en el Worker. El PDF aún no contiene cada movimiento ni adjuntos; la fuente WinAnsi cubre español/inglés, pero otros glifos pueden sustituirse.
- **Permisos y límites:** propietarios, administradores y lectores pueden consultar el informe; cajeros reciben 404 sin resumen ni rubros. Intervalo máximo de 366 días y límite explícito de 1.000 rubros activos en la respuesta. Siguen pendientes el detalle de movimientos y la importación; no se planea conversión entre monedas.
- **Validación local de exportación:** `npm run check`, 11 pruebas, smoke HTTP y Chromium con filtro de fecha descargaron CSV/XLSX/PDF en español; también se cambió a inglés y se generaron XLSX/PDF traducidos, todo sin errores de página ni desborde a 390 px. `unzip -t` y `openpyxl` abrieron el XLSX y verificaron su formato numérico y estilo; `pdfinfo` y `pdftotext` confirmaron un PDF A4 legible con acentos españoles. Incluye nombre de rubro con caracteres XML especiales. CPU y rendimiento remoto aún no medidos.
- **07 · catálogo editable:** desde Administrar espacio, owner/administrator ya pueden cambiar el nombre y archivar/reactivar cuentas y rubros. La lista incluye archivados sin borrarlos y conserva IDs históricos; el backend reserva la consulta archivada a responsables. Chromium verificó renombrado, archivo y reactivación; el smoke HTTP verificó acceso de caja denegado. El hito 07 sigue en curso por permisos de categorías y otras partes de gestión.
- **02/19 · cuotas Cloudflare:** consultadas las páginas oficiales el 18-12-2026. Workers Free publica 100.000 solicitudes/día y 10 ms CPU por solicitud HTTP; D1 publica 5 M filas leídas y 100 k escritas/día, 50 subconsultas por invocación, 500 MB por base, 5 GB por cuenta y 7 días de Time Travel; Durable Objects SQLite publica 100 k solicitudes/día, 30 s CPU por invocación DO y 1 GB por objeto. Ver [fuentes y consecuencias de diseño](cloudflare.md). Falta confirmar el plan activo con una lectura de cuenta y medir CPU/filas del piloto; estas cifras no prueban capacidad.
- **Investigación SRI (Ecuador):** las páginas oficiales consultadas confirman que IVA puede declararse mensual o semestral según el contribuyente y el régimen; no se puede inferir la obligación solo por giro. La ficha electrónica vigente publicada al corte es versión 2.34 (julio 2026), con XML, firma electrónica, ambiente de pruebas obligatorio y servicios SOAP de recepción/autorización asíncrona. La guía de Renta mantiene tablas hasta 2025 en su página al momento de consulta; no se codifican tasas ni obligaciones 2026 sin fuente actual por RUC. Preparar borradores es viable; producción requiere certificar, credencial/certificado del titular y autorización expresa. Ver [módulo Ecuador](fiscal-ecuador.md).
- **07 · titulares por familia (local):** migration `0017_legal_entities.sql`; crear, editar, archivar/reactivar titular con código de país de dos letras e identificación; asociar cada proyecto a un titular activo del mismo espacio; nombres de proyecto permanecen libres. El historial inmutable guarda actor, fecha, motivo y valores previos/nuevos. País e identificación quedan bloqueados tras movimientos, cierres o conciliaciones; la asociación del proyecto también queda bloqueada. Owner/administrator es el único rol con acceso a identificadores y auditoría. El formato país todavía no se verifica contra catálogo ISO ni el identificador contra el SRI.
- **Verificación del corte local:** `npm run check`, `npm test`, migration 0017 y seed en D1 aislada, smoke HTTP de autenticación/permisos/aislamiento y Chromium a 390/1024/1440 px con creación, asignación, edición, historial, archivo/reactivación e inglés pasan. El smoke confirmó que lector no accede a titulares ni a su auditoría y no recibe `legalEntityId` de proyectos. Se exportó la D1 remota antes del cambio; restauración SQLite en scratch y aplicación de la migration en ensayo acabaron con `integrity_check=ok` y cero infracciones de claves foráneas. Sigue sin validar RUC en SRI ni preparar declaraciones. El tablero permanece en 3/20 hitos aceptados (15 %) y 8 en curso.
- **Despliegue de titulares (2026-12-18):** la migración `0017_legal_entities.sql` se aplicó a D1 `01c75917-b1ef-4ea1-ab78-eca102a8a707` después del respaldo y ensayo de restauración. El Worker `sistema-control-finansas-piloto` publica el código `ca622e744bd3ca797d83ba3b6b218880c40b9eaa`, versión `d64d1723-6199-47c9-a11b-332069f86503`; la lista remota confirma cero migraciones pendientes. Tras la propagación, el smoke público validó SHA, HTML, manifest y `AUTH_REQUIRED` en libros e informes. Se amplió el smoke para incluir titulares y su historial. No se ejecutó flujo autenticado nuevo en remoto ni se midió CPU; el despliegue no equivale a validar RUC o declaraciones SRI.
- **Exportación XLSX/PDF (local):** `public/report-export.js` arma XLSX OOXML sin dependencias y PDF A4 en el navegador; nombres seguros con proyecto y rango. El smoke del piloto comprueba botones y descarga del módulo JavaScript sin sesión, pero la generación con datos autorizados se validó solo localmente.
- **Despliegue de exportación (2026-12-18):** commit `7e81d01bdcee895cf3058e183bc43e13a7ddd20a`, Worker `sistema-control-finansas-piloto`, versión `6db92cb6-cf59-4ff0-baf9-bcfa792cc248`. Sin cambios de D1. Luego de propagación, `smoke-pilot.mjs` verificó SHA, HTML con botones XLSX/PDF, módulo `report-export.js`, manifest, y `AUTH_REQUIRED` en libros, informes, titulares e historial. No se generó reporte autenticado en el piloto ni se midió CPU. El hito 13 sigue en curso por detalle, importación histórica y validación de informes por moneda nativa.
- **07 · sugerencias de rubros (local):** migration `0018_category_templates.sql` vincula una clave estable opcional a los rubros. Los responsables eligen plantillas para hogar o para proyectos genéricos; salud/seguro, educación y deporte están disponibles para hogares. No se fuerza el nombre ni el giro del proyecto. La UI permite marcar solo lo necesario, cambiar español/inglés, renombrar los rubros y archivar/restaurar desde el catálogo. Repetir no duplica ni sobrescribe, incluso si la cuenta manual tiene el nombre equivalente en el otro idioma; las plantillas archivadas siguen archivadas hasta una restauración explícita.
- **Permisos y validación local:** GET/POST de plantillas se restringe en servidor a owner/administrator. `npm run check`, 12 pruebas, smoke HTTP completo (incluye aplicar dos veces, coincidencias manuales español/inglés, libro hogar/proyecto, rubro archivado y denegación al lector) y Chromium a 390 px pasan. La prueba visual agregó un rubro de hogar, lo renombró, aplicó “Training” en inglés a un proyecto limpio y confirmó que `document.documentElement.scrollWidth` sigue en 390 px. Se validó migration 0018 y seed en D1 aislada; CPU no se midió.
- **Despliegue de sugerencias (2026-12-18):** commit `cfef43eb900797ef57c9b71a7033cf7404e3588b`; se aplicó `0018_category_templates.sql` al D1 autorizado `01c75917-b1ef-4ea1-ab78-eca102a8a707` tras exportar, restaurar el respaldo en SQLite y verificar integridad y claves foráneas; el ensayo de 0018 pasó y la lista remota quedó sin pendientes. Worker `sistema-control-finansas-piloto`, versión `2e00b9aa-0225-4e7c-a100-f196064ab9c2`. El smoke público confirmó SHA exacto, HTML con panel de sugerencias, manifest y `AUTH_REQUIRED` en libros, informes, titulares, historial y sugerencias. La consulta de esquema confirmó que ninguna plantilla fue aplicada automáticamente (`0` rubros de plantilla remotos). No se ejecutó alta autenticada en el piloto ni se midió CPU/capacidad; hito 07 sigue en curso.
- **13 · detalle de movimientos (local):** el informe por rango agrega cada movimiento con fecha efectiva y hora UTC de registro, tipo y rubro, importe firmado, métodos/importes de pago también firmados, nota, tardanza y reverso enlazado. Los importes firmados por tipo cuadran con los totales; un reverso resta del rubro original y de cada método de pago. Se incluyó tabla plegable y detalle en CSV, XLSX y PDF sin subir archivos. Respuesta limitada a 1.000 movimientos/rubros y fecha máxima de 366 días; exceder el límite devuelve un error explícito, no un informe truncado. `npm run check`, 12 pruebas, smoke HTTP (incluye pagos mixtos y conciliación de reversos) y Chromium a 390 px pasaron; el navegador descargó los tres formatos, openpyxl confirmó el XLSX y `pdfinfo`/`pdftotext` el PDF A4 y sus notas. Importación sigue pendiente; conversión multimoneda queda descartada por D13; no se midió CPU.
- **Despliegue de detalle del informe (2026-12-18):** commit `f0eb141c94b07d7ffb9822913503b9acca668016`, Worker `sistema-control-finansas-piloto`, versión `8468d2b5-60c1-41b9-a28e-cc97c8f9f3c2`. Sin migraciones pendientes. El primer smoke inmediato leyó un recurso estático anterior durante la propagación; al repetirlo, el smoke confirmó el SHA exacto, HTML/JavaScript con detalle, manifest y denegación anónima en libros, informe, titulares, historial y sugerencias. El chequeo autenticado del informe y la medición de CPU no se ejecutaron en remoto; el recorrido autenticado local sí pasó. La extensión queda desplegada; importación y validación de reportes por moneda quedan pendientes. No se midió CPU.
- **13 · importación histórica CSV (local y piloto):** migración `0019_historical_imports.sql`; flujo exclusivo para owner/administrator de proyecto activo, con plantilla, vista previa sin escrituras, confirmación idempotente en una operación D1 atómica e historial visible de los últimos 25 lotes, con estado, filas, fechas y nombres de quién previsualizó/confirmó. Acepta hasta 100 ingresos/egresos de máximo 32 KB, en moneda del proyecto y con cuentas/rubros existentes; pide razón auditable para fecha efectiva anterior y rechaza fechas futuras. Conserva lote, hash, autor y número de fila, limpia el contenido temporal al confirmar y enlaza la procedencia en informes y sus CSV/XLSX/PDF. Chromium móvil (390 px) comprobó plantilla, previsualización, confirmación, historial en español/inglés, CSV de informe con trazabilidad y ausencia de overflow/errores. Smoke HTTP local cubre roles, aislamiento, filas inválidas, repetición de vista previa, hash alterado, confirmación, reintento sin duplicados e informe.
- **Despliegue de importación histórica (2026-12-18):** commit `a7dbd789815fdf33aae93bf5453d48a63108d628` publicado en `arquitectura-piloto`; antes de migrar se exportó D1 `01c75917-b1ef-4ea1-ab78-eca102a8a707` a scratch privado (SHA-256 `e908eebd593ed5efb8d35d270daba49467428d93f227f655c5720927747ba7d7`). La restauración SQLite tuvo `integrity_check=ok` y cero infracciones foráneas antes y después del ensayo de `0019`; cuatro asientos existentes quedaron intactos. Wrangler aplicó la migración y la verificación remota confirma cero lotes importados, cero asientos con procedencia y cero migraciones pendientes. Worker `sistema-control-finansas-piloto`, versión `0e24d02b-6d0e-4d2e-8015-eb903d8f271d`. El smoke público confirmó HTML, módulos de importación y reporte, manifest, SHA exacto y denegación anónima en libros, informes, titulares, historial, sugerencias e importación. Un chequeo inicial de `/imports.js` devolvió 404 durante propagación; la lectura directa posterior y el smoke repetido pasaron. No se hizo una operación autenticada de importación en D1 remoto ni se midió CPU/capacidad. No incluye conversión multimoneda, inventario, facturas, saldos iniciales ni importación bancaria; no es contabilidad tributaria.
- **Guardia de cuota (local):** el límite de 10 vistas previas activas por proyecto se verifica dentro de la inserción D1, incluso con solicitudes simultáneas; los lotes confirmados no cuentan. La UI informa al llegar al máximo y permite reintentar un archivo que ya tenga vista previa. El smoke autenticado cubre 11 solicitudes paralelas, 10 aceptadas, una limitada y repetición idempotente.
- **Despliegue de la guardia de cuota (2026-12-18):** commit `1da006fbd3a94c2c03aa800218a956ebe50a6423`; Worker `sistema-control-finansas-piloto`, versión `6e61827e-e7df-45dc-b965-88bb04c09dd6`. Sin cambios de esquema ni filas. El smoke público confirmó versión, UI de carga, módulos estáticos y rutas privadas cerradas. No se importó información autenticada en D1 remoto ni se midió CPU. Hito 13 continúa en curso por validación de informes y otros formatos; importación CSV básica queda implementada.
- **Despliegue del historial de importación (2026-12-18):** commit `63533b5428465778cf690e1e564208fe9f434eb7`; Worker `sistema-control-finansas-piloto`, versión `628bfc10-7dbc-41d3-9d72-ae6c36f2504b`. Sin migración. Se desplegó el listado ES/EN de 25 lotes recientes con nombres de los responsables, estado y filas; las rutas de escritura siguen reservadas a owner/administrator y el GET conserva auditoría de proyectos archivados. `smoke-pilot.mjs` confirmó SHA, HTML y módulos con historial, manifest y denegación anónima. Chromium local verificó historial antes/después de una importación, CSV de informe trazable y 390 px en ambos idiomas. No se registró una importación en la D1 remota ni se midió CPU.
- **Diagnóstico D1 (desplegado):** `GET /api/v1/health` consulta `SELECT 1 AS ready` y distingue `ok` de `degraded`; el fallo devuelve 503, SHA, ID de solicitud y dependencia `d1: unavailable`, sin exponer el detalle de base. Commit `24a657183522ad05f7bd3c4a5850e5a4b4a5683b`; Worker `sistema-control-finansas-piloto`, versión `9bd93063-0209-4335-a94e-34562d3862f5`. Sin migración. Smoke público confirmó SHA, D1 disponible y acceso anónimo denegado. No consulta escritura ni mide CPU.
- **Trazabilidad técnica (desplegada):** los errores 5xx y las dependencias degradadas generan eventos estructurados con código, requestId, versión, método, módulo API y duración. Las rutas se agrupan por módulo y excluyen IDs, query strings y contenido de solicitudes. Commit `54c1122af123ceb17a1def7c61f0c9ebe7625fdc`; Worker `sistema-control-finansas-piloto`, versión `2678fa6b-f2ce-4b0e-bc98-c607b4e96644`. Sin migración. TypeScript, 18 pruebas unitarias y build dry-run correctos; smoke público confirmó SHA, health y denegación anónima. La recuperación de logs usa Observability de Cloudflare y retención/alertas siguen por configurar.
- **Monedas ISO (local):** un catálogo versionado de 179 códigos, con exponente, nombre y países, controla los nuevos proyectos, importes y exportaciones. La interfaz usa lista ES/EN. Se verifican USD/RUB/MXN/PEN y exponentes de JPY, BHD y CLF. `XXX` queda excluido. El snapshot base proviene de ISO 4217 publicado 2024-06-25 y añade XCG; se debe actualizar contra fuente oficial antes de promover producto. Sin migración. 20 pruebas unitarias, TypeScript y build dry-run pasaron; Chromium a 390 px comprobó el selector en ambos idiomas, rechazó `ZZZ` en la API y creó un proyecto PEN en D1 local. D13 reemplazó la conversión propuesta por agrupación separada por moneda.
- **Despliegue del catálogo ISO (2026-12-18):** commit `c45009611524ea96a2cf9018f8b19714d66271ab`; Worker `sistema-control-finansas-piloto`, versión `aee978fe-8381-443d-a913-7aa105ee0fca`. Sin migración y sin escrituras en D1 remota. El dry-run confirmó los bindings del Worker dedicado y el smoke público verificó SHA, asset del catálogo, salud D1 y denegación anónima. El recorrido autenticado con creación de un proyecto PEN ocurrió únicamente en D1 local; no se midió CPU.
- **Instalación de la PWA (local):** en el espacio autenticado hay instrucciones según dispositivo y un botón que usa `beforeinstallprompt` cuando el navegador lo ofrece; registra aceptar/cancelar y detecta `appinstalled`. Safari/iOS y Android reciben pasos manuales. No se añade caché sin conexión: los datos financieros siguen requiriendo red. Chromium a 390 px ejercitó el evento, estado y traducciones ES/EN. El diálogo de instalación nativo y la creación del acceso real dependen del navegador/dispositivo y quedan por verificar antes de aceptar el hito 16.
- **Despliegue de la guía PWA (2026-12-18):** commit `7d5f32db698ddb6630ded01ac73df002c848bd6e`; Worker `sistema-control-finansas-piloto`, versión `2992abef-df7b-4d8a-a5ef-9e542782b56f`. Sin migración ni cambios de D1. El smoke público confirmó SHA, manifest con iconos 192/512, guía/botón de instalación, health y acceso anónimo denegado. La simulación del evento y selector móvil se validaron localmente; el diálogo real sigue pendiente por plataforma.
- **Cálculo de conversión (prototipo histórico):** existió una función pura con `BigInt`, exponentes ISO y redondeo en destino. D13 descarta el alcance de conversión; el helper y sus pruebas se retiraron en este cambio. No hay ruta, tasa guardada ni cálculo de conversión vigente.

## Atenciones por caja

- Hito 09 en curso. El registro de movimientos ya permitía elegir cuentas de caja y la invitación permite conceder varias a una sola asistente. El nuevo panel registra un total diario por cuenta y una descripción general. La caja puede nombrarse por profesional o actividad.
- La ruta conserva hasta 20 revisiones visibles por caja y fecha. Cada corrección guarda motivo, autor y hora. La escritura rechaza revisiones obsoletas y vuelve a comprobar el permiso. El conteo se guarda aparte de los pagos y el cierre de efectivo.
- La migración 0020 y la ruta se probaron en SQLite con una asistente, dos cajas autorizadas y una tercera denegada. Se verificaron correcciones, conflicto de revisión y revocación.
- Piloto Cloudflare actualizado al commit `41e6f378105e8b06ec4897e1f62b2cd5724fa3e1`, versión `d6460f11-f533-49e6-a6c6-d730dd291e2f`. Antes de aplicar 0020 se restauró el respaldo en SQLite y se comprobó integridad y claves foráneas antes y después de la migración. La prueba pública verificó versión, panel, módulo y rechazo anónimo. El recorrido autenticado se ejercitó en local.

## Métodos de pago y corte del proyecto

- Hitos 08, 09 y 13. Se distinguen efectivo, transferencia, depósito bancario, tarjeta de crédito, tarjeta de débito y otros. Los registros anteriores de tarjeta se muestran como «Tarjeta sin especificar». El mismo catálogo se usa en pagos mixtos, importación histórica, cierre y exportaciones.
- La migración 0021 conserva cada línea histórica y añade los totales al cierre de proyecto y turno. El efectivo esperado solo incluye pagos en efectivo. Se verificaron 23 pruebas, TypeScript, restauración del respaldo del piloto y un cierre sintético con los seis métodos bancarios y de caja.
- El piloto ya reúne identidad, permisos por proyecto, diario con reversos, cierres, conciliación por rango, atenciones por caja, importación y reportes. El avance formal se mantiene en 3 de 20 hitos aceptados. Permanecen abiertos el arqueo individual por caja, presupuesto de CPU, instalación real por plataforma y los módulos financieros, fiscales y de integración posteriores.
- La cola no registra una incidencia activa. El fallo histórico de PBKDF2 quedó resuelto en el piloto mediante el ejecutor privado descrito arriba.
- Piloto actualizado con el commit `04c387e` y la versión Cloudflare `802190cd-a285-4cac-a4fd-27f22e54d8c4`. D1 aplicó 0021 tras verificar el respaldo. Las primeras lecturas devolvieron el SHA anterior durante la propagación. La repetición confirmó el SHA nuevo, las tres opciones y el acceso privado. El cierre autenticado se comprobó localmente.

## Arqueo individual por caja

- Pendiente operativo cerrado en código y validación local. El cierre permite elegir una caja autorizada y una fecha, anotar efectivo inicial y contado, y recuperar el comprobante. El cálculo suma los pagos en efectivo y el traslado neto de la caja. Tarjetas, transferencias de clientes y depósitos quedan desglosados. Se considera físico todo traslado interno que afecta a la cuenta elegida como caja física.
- Una caja tiene un cierre inmutable por día. Una captura posterior activa un aviso al consultar el comprobante. El cajero puede operar solo en cuentas asignadas. Se mantienen los cierres anteriores por proyecto o turno.
- Verificación: 23 pruebas, TypeScript y recorrido SQLite con dos cajas, traslado entre ellas, reintento, conflicto, consulta y revocación. Se restauró y verificó el respaldo del piloto con 0022 y se compararon los cierres anteriores.
- Piloto actualizado con `031d43094217ff805a3adc5964757d5d6f6b38bb` (referencia corta `031d430`) y versión Cloudflare `93afed70-48a4-4f41-b853-c384755943bc`. Se aplicó 0022 después de comprobar el respaldo. El chequeo público confirmó versión, controles de caja y rechazo anónimo. La prueba autenticada se hizo en SQLite local.

## Consolidación familiar

- Hitos 08, 10 y 13. El resumen por fechas agrupa los espacios activos de una familia por moneda y conserva los importes en sus unidades originales. Usa la fecha efectiva, descuenta los reversos y excluye traslados internos. El acceso requiere membresía familiar vigente.
- La estimación a una moneda de destino requiere tasa manual por moneda, fecha y fuente. Aplica una tasa a los totales por moneda, con redondeo en la unidad menor de destino. La interfaz muestra las tasas usadas. No se crean asientos ni se conservan cotizaciones. Quedan pendientes cotizaciones históricas persistidas y exportaciones del consolidado.
- Verificación local con USD y EUR, reverso, espacio archivado, cajero, familia ajena, tasa faltante, tasa inválida y total convertido.
- El consolidado se publicó inicialmente en `7d17f29`, Worker `cb6cdbbc-b260-41b1-afd0-bbd3d0577e86`, sin migración. La ampliación exporta CSV, Excel y PDF con monedas originales, estimación, fuente, fecha y tasas. Chromium autenticado a 390 px descargó los tres formatos; se verificaron el CSV, el libro Excel y el texto PDF. Las cotizaciones históricas persistidas siguen pendientes.
- Exportaciones CSV, Excel y PDF publicadas en `d9bb344`, versión `b3d05d11-31c2-4dfe-9d9d-c9b335afecc0`. Excel conserva como texto los números que excederían su precisión. Instalación real probada en Chromium Linux mediante un perfil aislado: instalar, abrir y retirar. Android, iOS y Edge pendientes.
- Historial de estimaciones con migración 0023: propietario o administrador guarda una copia inmutable de la estimación vista, con tasas, fuente, autor y hora. Si cambió el cálculo se exige recalcular. Reintentos idénticos devuelven la misma referencia. La familia puede abrir y exportar cualquiera de las últimas 20 estimaciones mostradas. Chromium móvil comprobó guardar, reabrir y exportar; SQLite comprobó permisos, conflicto y deduplicación. La recuperación de una estimación no recalcula montos a partir del diario actual.

## Reportes de cortes por profesional

- Desde el cierre individual se genera un PDF diario. En Reportes de cortes por caja se puede elegir un día, semana actual, mes actual, mes anterior, un mes por nombre y año o fechas libres. Los formatos disponibles son PDF y Excel. Excel incluye una fila por día, distingue cero de conteo faltante y conserva totales numéricos. Ambos formatos incluyen contexto de caja/proyecto, conteo de atenciones y flujos netos de los cierres guardados.
- El reporte se limita a cada caja autorizada y excluye notas libres. Distingue conteos revisados y movimientos posteriores al cierre. El PDF se puede guardar y compartir por el sistema del dispositivo cuando esté disponible. Se verificaron la última revisión, la caja ajena, el permiso revocado, el día sin cierre y el cero explícito en SQLite, y las descargas desde Chromium móvil.
- El historial de estimaciones monetarias del corte anterior quedó desplegado en `2f69be9`, Worker `d9ba7cbb-f4be-4d97-bf25-efacf7bc8c34`, con migración 0023.
- El primer corte de reportes se publicó en `2bcca72`, Worker `bb60e02f-ee5f-4f6a-9819-4d594a4f73a1`, sin migración. El smoke público pasó. La cuenta sintética del piloto autenticó con TOTP, consultó un año de su caja (200, sin cierres en ese período de prueba), recibió 404 para una caja inexistente y cerró sesión.
- Refinamiento de exportación: Excel tiene dos hojas, «Detalle diario» y «Resumen», con filtros y encabezados fijos. Se admite exportar todo el rango, solo días cerrados o días marcados. PDF repite la identificación del proyecto/caja al paginar. Chromium móvil, con asistente invitada, comprobó la caja asignada, la denegación de la caja ajena y que el archivo PDF llega a la interfaz de compartir simulada. La lectura de Excel confirmó 31 filas para diciembre y selecciones de uno y dos días. La prueba de regresión cubre 29 días de febrero bisiesto, el cero explícito y la selección.
- Los filtros de exportación y el Excel con hojas de resumen y detalle se desplegaron en `f252489`, Worker `3674e5d6-73f6-4bac-96db-aaaf7fde26b4`, sin cambios de esquema.
- Capacidad: la API GraphQL devolvió telemetría del piloto y quedó reproducible en `scripts/pilot-capacity.py`. Primera muestra de la versión de reportes `bb60e02f`: 12 invocaciones fetch, cero errores, CPU p50 1,416 ms, p95/p99 y máximo 7,767 ms. Es una muestra agregada con poco tráfico; faltan mediciones bajo carga representativa y atribución por ruta.
- Prueba de capacidad de cortes en Cloudflare: proyecto sintético de 30 cierres diarios, con 20 lecturas autenticadas del mismo mes a las 18:27 UTC. Resultado: 20 respuestas correctas, p50 de CPU 1,901 ms, p95 2,607 ms, máximo 2,705 ms, latencia mediana de extremo a extremo 291,5 ms. D1 registró 40 consultas de lectura, 10.420 filas leídas y ninguna escritura en ese minuto. El proyecto de prueba se archivó y se cerró la sesión. El endpoint de suscripciones respondió HTTP 403 con el OAuth vigente, por lo que no queda verificada la suscripción de la cuenta. Esta muestra no certifica las demás rutas ni el comportamiento concurrente.
- Revisión de informes: controles comprobados a 320, 390, 1024 y 1440 px. Excel de año bisiesto con 366 días y PDF con fechas completas. El PDF diario conserva el detalle de medios y referencia. El PDF de varios días usa formato resumido. Se optimizó el cálculo de offsets del PDF para evitar volver a codificar todo el documento por página. El smoke autenticado completo pasó sobre D1 local nueva e incluye arqueo, atención, reporte y revocación.
- Pulido y Prueba HTTP autenticada en `1ebe393`, Worker `974d606e-48c5-47c1-b646-37b7365b1047`. PDF más compacto por período y generación lineal. Sin cambios de esquema.
- Ayuda inicial para cierre, atenciones, cobros y exportación. Los responsables también ven orientación sobre invitaciones y consolidado según su rol. Los botones de ayuda llevan a la sección operativa sin publicar datos. Hito 18 queda en curso.
- Tras aceptar una invitación se abre el aviso de acceso rápido con la página estable de ingreso. La invitación se elimina de la URL. El nombre y el icono se declaran también para el acceso en dispositivos Apple. Se ensayó el recorrido completo con una asistente sintética y la instalación real en un perfil aislado de Chromium Linux.
- Ayuda y acceso estable publicados en `87fb10f`, Worker `4a19d6cd-0787-4c94-b9f9-af3b4dff1ef4`. El smoke público confirmó la versión, guía, manifest y aislamiento del reporte privado. El ciclo autenticado de invitación comprobó la guía, la presentación de la página de ingreso estable y la navegación al reporte.
- El reporte anual autenticado devolvió los 366 cierres de un año bisiesto. En 10 lecturas aisladas de la ruta anual directa hubo cero errores, CPU p50 de 6,604 ms y máximo de 12,207 ms. La pantalla divide los rangos largos en tramos de hasta 93 días y reúne el resultado antes de habilitar las descargas. La API anual sigue disponible para clientes anteriores. El máximo del corte directo queda registrado como pendiente de capacidad para esa vía.
- División de rangos largos publicada en `d5c97e5`, Worker `bb708550-de84-45ee-a1f3-505e4b447ae0`. El smoke de producción del piloto confirmó la versión y la protección de la ruta. En Chromium se registraron cuatro solicitudes para 2024 y se descargó un Excel con 366 fechas únicas. El folio anual de prueba quedó archivado y la sesión cerrada. La segunda medición remota de los tramos no se completó porque la API devuelve 404 al intentar reactivar ese proyecto archivado. La verificación funcional local sí pasó.
- Pendiente de capacidad anual remota. La telemetría de 10 consultas directas con 366 cierres registró 2.704.870 filas D1 leídas. La consulta fue reescrita para conducir por `journal_by_date` y buscar pagos por clave de entrada; transferencias se consultan con índices separados de origen/destino. `EXPLAIN QUERY PLAN` local confirma ambos índices y las regresiones cubren pago posterior, pago de otra caja, transferencia en ambos sentidos y movimiento previo al cierre. La división en tramos sigue limitando cada respuesta a 93 días. Falta repetir la medición remota para confirmar la reducción de lecturas; no se recomienda todavía el reporte anual masivo hasta observarla.

### Atenciones con método de pago individual

- Migración `0024_attendance_payment_details.sql`: cada ingreso puede marcarse como una atención pagada. Reutiliza las líneas contables del ingreso; no duplica importes. Solo admite métodos explícitos en la caja profesional elegida. El límite se valida en API y D1. Las cuentas de otras profesionales quedan fuera del alcance de una cajera.
- El corte conserva el conteo manual y añade el número de atenciones con pago detallado, para que se puedan detectar diferencias sin reconstruir registros históricos. Cada fila individual lleva fecha, referencia, importe y métodos; no exporta notas, pacientes ni contenido clínico. Un reverso aparece como ajuste negativo en su propia fecha y mantiene la visita original enlazada.
- Excel agrega una hoja **Atenciones** con importes numéricos por método; PDF incluye cada referencia y su desglose. La consulta limita a 5.000 entradas por tramo; la interfaz ya divide rangos largos en tramos de 93 días.
- Validación local: 26 pruebas pasan, incluida la respuesta sin parcial al superar 5.000 filas; TypeScript y `EXPLAIN QUERY PLAN` pasan. Chromium autenticado verificó pago mixto efectivo/transferencia, las descargas PDF/XLSX y los anchos 320, 390, 1024 y 1440 px sin desbordamiento. El build dry-run pasó.
- **Piloto publicado:** commit `f68284d57206fd4c6addd9bd03cc112f54e6f911`, Worker `sistema-control-finansas-piloto`, versión `0c930a30-dee9-40a3-a482-e8270ffa4518`. Antes de la migración se exportó la D1 del piloto a un respaldo privado fuera de Git (793.291 bytes, SHA-256 `ea4f7d30ee09a4e9a5901cd737079ec9f8f46d300fb405123d2b09c2e309b9a9`); la restauración en SQLite verificó `integrity_check=ok` y cero infracciones de claves foráneas. Wrangler aplicó `0024` y después confirmó que no quedan migraciones pendientes. El smoke público verificó el SHA completo, HTML, manifest y rechazo anónimo de rutas privadas; las descargas, el checkbox y la hoja Atenciones aparecen en los recursos servidos. No se añadieron movimientos financieros de prueba al D1 remoto.
- **Pendiente de cierre de capacidad:** ejecutar el flujo autenticado contra datos sintéticos aislados y medir tramos de 1, 31, 93 y 366 días. El smoke público no demuestra el detalle de métodos por rol ni el coste de CPU de esta ruta. El cambio está desplegado en el piloto dedicado; producción y promoción siguen fuera de este bloque.

## 26 de diciembre · monitor y capacidad

- Piloto 739a197, versión cbe53df3-7ee8-4465-b054-3003c837e22d. SHA público, rechazo anónimo y consulta con TOTP de 186 atenciones verificados. La muestra anterior de diez consultas mensuales (21:12:20–21:12:27 UTC) llegó a 14,185 ms de CPU, mediana 6,248 ms, 10.820 filas D1. La de 7 días también tuvo un pico superior a 10 ms. La de 14 días fue inconclusa por diferencia en el conteo.
- La ruta de cortes entra directamente al controlador con su autenticación habitual. Solo se reutilizan hasta 16 formateadores de zona horaria.
- Hito 14 iniciado. Resumen familiar con monitor=1 entrega concentración de ingresos por moneda si al menos dos espacios participan y uno genera al menos el 80 % del ingreso, sin subtotales de ingreso negativos. Umbral inicial de producto. La comparación de egresos se solicita al pulsar el botón y cubre los días inmediatamente anteriores. Se omite si los datos no son comparables. Pendientes gastos pequeños, compromisos y presupuestos.
- El ensayo HTTP detectó una alteración del contrato clásico, corregida al hacer opcional el monitor. Chromium con respuestas simuladas a 360, 1024 y 1440 px, 36 pruebas Node y dos de Python.

### 26 diciembre · navegación y capacidad
Hito 17 probado en Chromium local con D1 aislada, incluidos 1024 × 768 y 1440 × 900, teclado, ES/EN y tres temas. Al reabrir presupuesto podía verse una tarjeta anterior durante la consulta. Se invalidan datos y lecturas en vuelo al actualizar con el panel cerrado, también en calendario. Se repitió la prueba de exceso de 2,34 y retiro del límite con éxito.

Piloto de49328, 10 lecturas autenticadas por módulo. Calendario 21:59:41–51 UTC, mediana CPU 4,481 ms, máximo 6,300 ms y 1340 filas leídas. Presupuestos 21:59:52–59 UTC, mediana 2,609 ms, máximo 6,874 ms y 2630 filas. Sin errores en la muestra.

26 diciembre. Publicado 7af7e33, versión 6ee22815-11cc-448e-b9f6-3f711a93b50c. SHA, manifest, doce archivos y rutas privadas comprobados. Hito 12 con 0028 ensayado en copia de 924 movimientos, integridad y claves foráneas correctas. Pruebas locales HTTP, Chromium y 46 casos de Node aprobados.

26 diciembre · Hito 12. Publicado 09e1fe2, versión 30a65409-8fc7-4891-a1bb-d52cb9823f35 con D1 0028. Al instante de publicar, health aún indicó la versión previa. Se repitió la prueba tras propagación con SHA correcto y 14 archivos idénticos a Git. En el piloto sintético se creó una meta, se rechazó una revisión vieja, se guardó valoración y se retiró el plan sin modificar el saldo. Sesión cerrada.

26 diciembre · Hito 18. Chromium y D1 local verificaron avance, retroceso, Escape, retorno de foco y finalización del recorrido. Incluye guías para proyectos y metas. Hito 16 sigue abierto para instalación nativa real. Manifest, iconos y eventos simulados verificados. El comprobador de despliegue espera hasta cinco reintentos solo cuando el SHA aún no coincide y la salud y D1 están correctas.

Guía cd2361e publicada en versión e435b37c-5dcf-4c08-9784-cf8fa1cc20a9. Hito 11 en curso. D1 0029 restaurada y ensayada sobre copia de 924 movimientos. Pruebas locales de abono de 12,34 sobre 20, desvinculación con motivo, reversos, paginación y concurrencia. Faltan inventario y contabilidad de capital e intereses.

26 diciembre. D1 0029 aplicada después de respaldo y restauración, 924 movimientos preservados. 2db4116 en versión 46e4ee00-b724-461f-a01a-7b11b126540c. SHA, dieciséis archivos y rutas protegidas verificados. En la familia sintética del piloto se creó y canceló una factura de prueba. El mismo identificador devolvió la misma factura y un importe distinto produjo conflicto. Totales finales sin cambios.

Hito 14 en prueba. Los casos cubren zona horaria local, atrasos, importes netos de abonos, exclusión de movimientos futuros, fondos reservados y falta de datos. En SQLite local con 5000 movimientos, 10000 líneas de pago y 1000 obligaciones, la consulta optimizada tomó 8,60 ms de mediana. Este tiempo de base de datos es independiente del CPU del Worker.

26 diciembre · Monitor 138eff9, versión 78bacc16-5c78-4b9b-8462-26044b4ae729. Verificados SHA y 18 archivos, diez lecturas autenticadas de horizontes 7, 30 y 90 días, sin diferencias de saldo. Se abrió una comprobación del selector de espacios al detectar que ignoraba nextCursor. Pruebas nuevas con 123 espacios, ID repetido entre familias, página repetida y fallo parcial de red.

Monitor antes de optimizar · 22:23:25–31 UTC, diez lecturas aisladas, 22.320 filas D1, cero escrituras o errores. Mediana CPU 3,099 ms. Máximo y p95 9,670 ms, por encima del objetivo interno de 7 ms. Se adelantan las rutas financieras específicas, conservando su autenticación, y se reutilizan hasta 32 formateadores de fecha sin datos de usuario.

26 diciembre · e84100a, versión 401cd432-5bc4-4dcb-9031-0132beb0fa4c. Diez lecturas aisladas de capacidad 22:29:39–45 UTC. Mediana CPU 2,941 ms, p95 y máximo 5,534 ms sin errores. Hito 14 aceptado con alertas de cobertura, fondos reservados, concentración, gastos hormiga, historial insuficiente y reintento tras 503.

Hitos 08 y 13 aceptados con pruebas de moneda única, rubros, transferencias, conciliación, rechazo de importes en otra moneda e importación CSV de 12,34 con reintento sin doble asiento (scripts/smoke-auth.ts). En Chromium local se crearon 179 proyectos con tres cuentas/rubros por proyecto. En cada moneda se guardaron ingreso y gasto, alternando ES/EN y 375, 1024 y 1440 px. Las 537 descargas coincidieron en totales y detalle con lectores externos. Para repetir, usar FINANSAS_CURRENCIES=179 FINANSAS_MATRIX_DIR=directorio_privado bash scripts/smoke-agenda-local.sh y python scripts/check-currency-exports.py directorio_privado 179. Catálogo de referencia del repositorio, sin promesa de vigencia monetaria en cada país.

07 en curso. Comprobaciones de permisos de caja en interfaz y HTTP. Prueba del propietario concede dos permisos específicos sin el tercero, cancela y confirma la revocación, cambia a hogar y comprueba que no queden datos. El lector y el asistente no pueden administrar. Resta alta de familias desde pantalla.

26 diciembre · 415c67c publicado en bc294e4b-2123-4a4e-bc8b-00a03be62a9c. Durante propagación, un recurso devolvió 404 y luego journal.js aún tenía el contenido anterior. Tras estabilizar, todo el comprobador pasó. Se añadió comparación del HTML, manifest e iconos y reintentos acotados para archivos pendientes.

Familias y simulación. Prueba HTTP de creación simultánea con la misma clave y conflicto al cambiar moneda. Prueba local en Chromium de confirmación y hogar PEN independiente. Simulador de capital e intereses sin escrituras, probado con préstamo de 1000 y cuota de 110 que dejan caja 890, deuda 900 y resultado −10. Pendiente integrar contabilidad de financiación real.

26 diciembre. Hito 07 aceptado. 7a098cf publicado como 29fc4bff-7400-4913-b1b4-9f7b041c4401 tras pruebas locales de acceso, aislamiento y creación de familia desde pantalla. Piloto validado por versión, recursos y monitor autenticado. La prueba de alta de familia se realizó únicamente en local.

Hito 16 aceptado para Chromium de escritorio. scripts/check-standalone.cjs probó en Chromium 156 el manifest, instalación real en perfil temporal, configuración explícita de ventana independiente, arranque en /, título y formulario de ingreso y desinstalación. Para repetir, FINANSAS_CHECK_STANDALONE=1 junto con la prueba de agenda en Linux. Falta validación manual en Android y iOS. Las instrucciones para ambos están en la ayuda.

Hito 11. Inventario físico local con D1 0030. Se restauró el respaldo previo de 924 movimientos, integridad y claves foráneas correctas antes y después del ensayo. En Chromium se verificaron 2,345 − 1,111 − 0,234 = 1,000, alertas, bloqueo de saldos negativos, historial, ajuste y exportación completa. El primer intento HTTP devolvió 503 al recargar Wrangler durante cambios. Tras estabilizar el código la prueba pasó.

26 diciembre · Inventario 31a0c20 publicado en versión 6f5a9954-ef79-44da-a902-059c972bab70. Respaldo de D1 restaurado e integridad confirmada antes de aplicar 0030. Quedaron 924 movimientos. Verificación autenticada con cuenta sintética de entrada repetida sin duplicación, ajuste exacto, mínimo, bloqueo de saldo negativo, cuatro eventos, exportación y archivo en cero. Se cerró la sesión.

Segunda matriz local con idioma invertido, renombrado del proyecto, transferencia y tarjeta de crédito en 320, 720 y 1280 px, 179 monedas. Dos matrices de 537 archivos, 1074 descargas leídas correctamente. Usar FINANSAS_MATRIX_EXTENDED=1 para la variante. La lista está basada en el catálogo del repositorio.

04 y 15 en curso. El diagnóstico local se probó con un 503 simulado, descarga y borrado. Los contratos de Telegram y facturación funcionan en pruebas. Una propuesta de 7,35 confirmada y reintentada creó un solo gasto en la D1 local y su resumen cuadró. Sin bot, webhooks, conexión de proveedor o escrituras de integración remotas. Ver [Telegram](telegram.md) y [facturación entrante](facturacion-entrada.md). Seguimiento automático en npm run avance.

26 diciembre · 96f25b4 en versión b9495df1-06c2-4111-b888-d85964804fc0. SHA y los 37 archivos de primer nivel verificados. Prueba autenticada anual de 366 días y 366 atenciones, PDF y XLSX, acceso ajeno denegado, sin escribir movimientos y sesión revocada.

| Muestra UTC del 26 de diciembre | Solicitudes | CPU p95 y máximo (ms) | Filas D1 leídas | Escrituras | Errores |
|---|---:|---:|---:|---:|---:|
| Capacidad 22:47:51–56 | 10 | 3,962 | 22320 | 0 | 0 |
| Corte anual 22:48:08–15 | 27 | 5,492 | 4074 | 0 | 0 |

Ambas muestras pasaron la comprobación estricta de versión y ventana. No se extrapola a todos los módulos. El diagnóstico del cliente permite descargar eventos técnicos de esta pestaña. Validaciones locales del registro incluyen exclusión de datos sensibles, limpieza y descarte de respuestas tardías.

### 27 de diciembre · 06:40 UTC · Conciliación de cobros

- c5c46dd, Worker 71648296-90e3-491c-a334-cc4ac6f1265d. Respaldo SHA-256 verificado y restaurado antes de aplicar únicamente 0044. Restauración posterior con 55 tablas originales y 4.405 filas idénticas, integridad y claves foráneas válidas.
- [Conciliación y Excel por día](conciliacion-documental.md). 204 pruebas, capacidad, regresión local y Chromium en pantalla de 320 px. El índice de la migración considera la moneda. Se verificó que el plan de obligaciones sigue acotado a familia, proyecto y fecha. Se corrigió la expectativa del ensayo de atenciones con una fila deliberadamente inválida.
- Piloto con 60 recursos y rutas anónimas protegidas. El recorrido privado registró 10 USD en efectivo más 5 USD por transferencia, enlazó, repitió y retiró el vínculo manteniendo 15 USD. Aislamiento y cierre de sesión verificados. Para repetir con permiso de escritura, usar `node scripts/smoke-match-pilot.mjs --pilot <SHA completo del Worker>` con el mismo entorno privado que financiación. Conservar los dos marcadores del titular y proyecto junto a la cuenta. Cada repetición añade historial de conciliación.
- Matriz local ampliada de importación y descargas. Se comprobaron CSV, XLSX y PDF por cada una de 179 monedas, más XLSX y PDF de extractos y de cuotas en cada moneda. Total 1.253 archivos verificados con lectores independientes. Las pruebas de monedas se iniciaron antes de la migración 0044 y no cubren el nuevo Excel de conciliación.

### 27 de diciembre · 06:55 UTC · Fiscalidad opcional y CSV

- deda23b, versión f69449b2-2618-4e57-8040-8b27cd8fbf9b. [Perfil fiscal por titular](perfil-fiscal-ecuador.md) y [CSV de comprobantes](comprobantes-csv.md). Antes y después de aplicar 0045 se verificaron 56 tablas y 4.422 filas. 212 pruebas, Chromium, 62 archivos y denegación anónima correctos. El piloto verificó dos revisiones y el papel vacío mediante un titular ficticio que quedó inactivo. Conservar fiscal-holder-v1.json para repetir con scripts/smoke-fiscal-pilot.mjs.
- CSV-27 resuelto en ensayo. Después de cancelar la vista previa de cinco eventos, el formulario restablece los códigos de emisión. La prueba vuelve a ingresarlos para el siguiente JSON. Chromium verificó ambas rutas.
- D1-46, 06:51 UTC, resuelto antes de despliegue. POST fiscal-filings produjo 500 en D1 local al evaluar un patrón GLOB de 52 bytes de la restricción de referencias. Se normalizan dígitos y se busca una secuencia de diez con instr. Se agregó tests/d1-patterns.test.ts para SQL literal. El reensayo con Wrangler y Chromium verificó pago de 37,25, dos revisiones y Excel. El ensayo HTTP independiente comprobó seis revisiones y conflictos en dos ciclos. [Guía](declaraciones-internas.md).

### 27 de diciembre · 07:09 UTC · Publicaciones verificadas y pruebas repetibles

- 73ec81e, versión b34c8195-4563-47c8-afb7-9499437a4365. 0046 restaurada antes y después con 57 tablas anteriores y 4.427 filas sin cambios. 224 pruebas y 64 archivos. Prueba privada de declaración, pago y sustitutiva con seis revisiones, sin actividad de diario. El titular sintético independiente queda activo con IVA solo para pruebas.
- 1c1328a, versión 3c4926fc-4251-4402-993c-d700536bfb9c. 0047 restaurada con 58 tablas previas y 4.437 filas idénticas. 229 pruebas, 65 archivos, bloqueo anónimo fiscal y documental y rechazo del webhook sin firma. [Conector genérico](conector-facturacion-v1.md) desactivado en piloto. La prueba de firma, revisión y descarte usa solo D1 local. La integración real necesita un adaptador compatible y un proveedor.
- 0a4f7c4, versión 1d1508a1-00e7-4a48-a8a9-8068549590ac. Letra normal, grande o muy grande, con preferencia local de idioma. Corregido el desbordamiento de ayuda de paneles cerrados en móvil al crear hogar. Verificados seis anchos de pantalla, alta de hogar y cambio de idioma. 65 recursos del piloto correctos.
- 8c31b35. Playwright fijado en dependencias de desarrollo. Con Node 24 y Chromium se probaron desde instalación limpia npm run smoke:finance, smoke:connector, smoke:telegram y smoke:browser. La configuración de GitHub Actions ejecuta los recorridos con Chrome del runner. El resultado de CI alojada se verifica por separado.

### 27 de diciembre · 07:19 UTC · Turnos y accesibilidad

- 275c4ca, versión 100bd3f6-d4bf-46ff-9360-1098c188469c. 0048 restaurada antes y después, 62 tablas previas y 4.437 filas conservadas. 233 pruebas, 66 archivos y permisos verificados. La segunda matriz complementaria verificó 1.253 archivos en 179 monedas con idioma alternado y anchos de 375, 1.024 y 1.440 px. Total de ambas rondas 2.506.
- CAJA-48. Faltaba aviso para el cierre tardío del asistente y el propietario no podía consultar ese turno. Corregido y verificado con cuentas distintas en navegador y HTTP. El primer ensayo de la consulta combinada excedió los cinco términos permitidos en D1. Se agrupó la rama de cierres y se repitió la prueba con D1 local, avisos y lectura del recibo con nota restringida. Se añadió protección de borrado y de reasignación con actividad.
- Nueva medición de lectura del piloto. El corte anual alcanzó p95 de 7,314 ms y máximo de 9,747 ms en 27 solicitudes sin errores. Supera el objetivo de margen, requiere nueva optimización. Los cuatro tramos densos pasaron con seis solicitudes y máximo de 5,839 ms. Las consultas leyeron 8.289 y 5.515 filas respectivamente, sin escrituras. En el segundo inicio de sesión cercano al primero se obtuvo 401, la repetición con un intervalo TOTP nuevo pasó.

### 27 de diciembre · 07:31 UTC · Alta independiente y cortes

- Piloto bd967cf, D1 0049. Respaldo y restauración comparada de 63 tablas anteriores y 4440 filas. SHA y 67 archivos verificados. Diez solicitudes por ruta. P95 en ms para avisos 4,649, turnos 4,571, entregas 3,222, perfil fiscal 2,856 y conciliación 4,672. Declaraciones e historial sin conclusión por discrepancia de métricas, repetir. Las mediciones corresponden a lecturas sintéticas.
- 0050 incorpora invitación de plataforma separada de Equipo. Ver [operación y rotación](invitaciones-plataforma.md). El piloto mantiene la función apagada. Prueba local con dos navegadores aislados y nueva familia en PEN, sin acceso cruzado en el selector. Se agrega npm run smoke:platform a CI.
- Se materializa la autorización compartida de las cinco ramas del corte. Comparación SQLite local de 12 pares anuales con 366 operaciones, mediana 139,3 a 115,6 ms con el mismo contenido salvo fecha de generación. Pendiente contrastar CPU real.
- Pasaron 250 pruebas de Node, 7 de capacidad, navegador general, finanzas y alta independiente. Se mantienen 16/20 hitos.

### 27 de diciembre · 07:48 UTC · Piloto 0050 y medición reproducible

- GitHub 6006e47, Worker abadd1a5-e664-4e3c-a0e3-20bbef582413. D1 0050 aplicada tras comprobar respaldo y restauración de 65 tablas previas, 4441 filas sin cambios. Acceso anónimo a invitaciones denegado y 68 archivos comprobados. Administrador global sin asignar.
- Dos informes de 366 días, 27 solicitudes cada uno, 108 consultas, 9063 filas por informe frente a las 8289 anteriores. P95 de CPU 5,121 y 4,721 ms. Máximos 6,030 y 7,155 ms. Reservar 9063 lecturas por informe de este tamaño en el presupuesto compartido. La cifra depende del volumen y del plan SQL.
- Cortes con seis actividades diarias a 1, 7, 14 y 31 días. Primer intervalo descartado por solapamiento con escrituras de sesión. Dos repeticiones aisladas, 6 solicitudes, 24 consultas, 5867 filas, p95 de 6,623 y 4,419 ms. Declaraciones e historial repetidos con separación de 11 segundos, 10 solicitudes y 10 consultas por ruta, 300 y 170 filas, p95 1,462 y 1,011 ms. Muestras aceptadas sin errores ni escrituras. Falta validar carga concurrente y operaciones de escritura.
- Incidencia resuelta en scripts/pilot-capacity.py. La entrega parcial de D1 permitió clasificar un corte con solo 12/24 consultas. Ahora --smoke exige cuatro consultas por solicitud al verificar la versión. La misma muestra pasó de pendiente a verificada al llegar las 24. Se mantiene el formato anterior para registros históricos. Para probe-shifts-pilot.mjs con pausas de once segundos usar verify-pilot-probes.py --isolated. Nunca ampliar intervalos sobre solicitudes ajenas.
- En copia aislada pasaron check, 250 pruebas, navegador con descargas, finanzas, invitación y revocación con TOTP, conector y Telegram simulados, y siete pruebas de telemetría. No se activaron integraciones externas.

### 27 de diciembre · 07:58 UTC · Control de cierre

- [Matriz de capacidad 0050](capacidad-0050.md) con 19 rutas y una repetición de avisos. Mantener separado el objetivo interno de 7 ms del límite de 10 ms. Las filas marcadas por verificar requieren completar la telemetría antes de aceptarse.
- El escenario de quince cierres mezcla turnos, cajas y proyecto. Verifica el orden global de diez avisos, el nombre de caja cuando corresponde y la privacidad de la nota interna. Pasaron 251 pruebas de Node y 7 de capacidad.
- Próximo trabajo técnico del hito 19. Medir concurrencia y escrituras controladas con datos sintéticos, reducir lecturas de estados de cuenta, revisar avisos y comprobar restauración antes de producción. En paralelo quedan 02, 15 y 20 según el tablero. La activación de administración global requiere seleccionar una cuenta real con autenticador y rotar la versión de invitación. No otorgar este privilegio al usuario sintético.

### 27 de diciembre · 12:33 UTC · Reanudación del piloto

Relectura de los intervalos originales de 0050. Cloudflare completó los contadores de D1 del informe de préstamo (30 consultas, 920 filas) y de avisos (30 consultas, 1040 filas). Se cerraron los dos pendientes de telemetría. El p95 inicial de avisos de 8,335 ms permanece documentado junto a la repetición de 4,258 ms.

### 27 de diciembre · 12:49 UTC · Invitaciones de equipo y concurrencia

- En Invitar → Enlaces pendientes se pueden revisar y cancelar enlaces de cinco días hábiles. La lista incluye permiso, proyecto si corresponde, referencia abreviada, creación y vencimiento. Solo se muestra el secreto al emitirlo. La ayuda explica cómo cancelar. El propietario gestiona su familia y la administración familiar solo las invitaciones de caja. La API exige sesión, familia, origen de escritura y rol activo. Los datos de gestión permanecen separados del token.
- 0051 cancela el alta incluso después de preparar el QR. Registra actor y hora y conserva el historial. Para retirar un acceso ya canjeado usar la gestión del permiso activo. GET /api/v1/invitations usa familyId y cursor after de 48 caracteres hexadecimales. Devuelve hasta 20 elementos, recientes primero. POST /api/v1/invitations/revoke recibe familyId e id de gestión.
- npm run smoke:team-race comprueba en Wrangler local canje simultáneo, conflicto de usuario, revocación y denegación posterior. npm run smoke:cash-race prueba 16 envíos con una clave, 8 reintentos, 8 claves distintas, total de 9 operaciones, desglose por método y 16 cierres para un solo comprobante. La preparación inicial usaba BEGIN incompatible con D1 y se corrigió antes de integrar. Ambas pruebas quedan en CI.
- Verificados check, 253 pruebas, navegador con descargas, plataforma, finanzas, facturación y Telegram simulados. El ensayo de actualización local conservó 4413 filas de 40 tablas. Una matriz de 179 monedas verificó los importes de 537 archivos de exportación.

### 27 de diciembre · 13:07 UTC · Publicación y revisión fiscal

- Piloto d802853, versión 937ee7dc-fd20-4d8f-8b0e-0c326ccbd17c. Restauración antes y después de 0051 con 4452 filas intactas en las 67 tablas anteriores. Verificados 69 archivos y bloqueo anónimo. [117 lecturas simultáneas en grupos de tres](capacidad-0051.md).
- Revisión Ecuador con descarga local en PDF y Excel para mes, semestre y año. Discrimina monedas, documentos y diario. El PDF de declaraciones solo muestra la versión vigente por obligación, advierte del uso interno y conserva el RUC en cada página. Se rechazan periodos incompletos, importes fuera del límite y referencias inválidas. Probadas descargas en Chromium.
- El balance de comprobación agrupa antes de contar, conserva el límite de 50000 líneas y los importes enteros. Comparación de 100 pares por periodo en la copia sintética restaurada. Medianas locales mensuales 1,81 y 1,56 ms, anuales 1,84 y 1,62 ms, resultados idénticos. Requiere contrastar filas leídas en D1.
- Segunda matriz de 179 monedas con movimientos de financiación, estados de cuenta y amortización. Lectura independiente de 537 CSV, Excel y PDF de informes y 716 archivos adicionales de estados y tablas de cuotas.

### 27 de diciembre · 13:29 UTC · Gestión y control

- Publicado 0c8a43b, versión 14b85830-ea4a-47e3-9ffb-985d7d141664. D1 0052 conservó 67 tablas previas y 4454 filas. Se restauraron ambas copias. El Worker anterior funcionó con el esquema nuevo en el ensayo de navegador. 70 archivos y acceso anónimo comprobados. Emisión y revocación de un enlace sintético con cierre de sesión. Cuatro solicitudes de operación, ocho consultas de lectura y dos de escritura, seis filas escritas, CPU máxima 2,466 ms. Sin errores.
- Miembros de familia permite a propietarios retirar a lectores y administradores y ver el historial. Un código nuevo de autenticador confirma cada baja. El comando de pagos de Telegram tiene prueba local y sigue pendiente la validación con un bot real.
- 0053 incorpora edición atómica de cajas y rubros, historial de permisos anteriores y nuevos, y un turno separado. La edición deja intactos los cortes previos. Se revalida el acceso al volver a la pestaña y se protege la pantalla durante la comprobación. Si cambia el acceso se descartan los borradores anteriores. Al perder el último permiso de caja se invalidan los enlaces de recuperación asociados. La recuperación de cuenta desvincula Telegram, el bloqueo de un dispositivo por sí solo mantiene la vinculación.
- Corregidos antes de publicar la proyección SQL al crear proyectos, la preparación del generador QR en pruebas aisladas y la comprobación de errores por fila de CSV. Nueva ayuda según rol, tres accesos configurables, correcciones de legibilidad y PDF de actividades para compartir sin conciliaciones ni financiación interna.
- Chromium en español a 320 px con zona Pacific/Kiritimati y proyecto de Ecuador conservó la fecha del proyecto para 179 monedas. Verificados los importes de 1253 archivos sintéticos, incluidos PDF y Excel de estados y tablas de amortización.

### 27 de diciembre de 2026 · Verificación de 0053 y siguiente entrega

- Piloto 8dcbf60, Worker 1ef7f464-4ac6-431e-871f-d101c1377937. Sobre el proyecto sintético se enviaron tres solicitudes concurrentes de un ingreso mixto y tres para anularlo. Resultado verificado en el diario, un asiento, un reverso y saldo neto cero. Entre 13:36:59 y 13:37:17 UTC, seis solicitudes sin errores, CPU p95 y máxima de 5,270 ms, D1 con 101 filas leídas y 32 escritas. Esta muestra no acredita la capacidad diaria de la cuenta compartida.
- Balance de comprobación con nueve lecturas en grupos de tres. Las filas bajaron de 25 254 en 0051 a 15 228 en 0052 y 0053. En 0053 la CPU p95 fue 3,537 ms.
- Preparado para la siguiente entrega el filtro de faltantes y sobrantes con revisión de un día independiente de las fechas de exportación. Ejecutar `bash scripts/validate-cash-cut-exports.sh` con openpyxl y pdftotext para verificar los archivos compartibles e internos.
- Se incorporan el cambio explícito de sesión al aceptar invitaciones, la paginación y el cambio de nombre de equipos propios, el simulador de reducción de pequeños gastos, los [presupuestos descargables](presupuesto-exportacion.md) y el [calendario privado](calendario-ics.md).
- `npm run avance` muestra controles por hito y `npm run avance -- --json` enumera los pendientes de [salida](cierre-piloto.md). El porcentaje oficial sigue dependiendo únicamente de los hitos aceptados.

### Piloto acb0b24 · Seguimiento de CPU y mejoras de acceso

Se verificaron 80 archivos, manifiesto, identidad del despliegue y rechazo de acceso anónimo. Se corrigió la edición de presupuestos en pantalla pequeña y el cambio de idioma sin perder borradores. En el resumen del proyecto se observaron picos de 10,158 y 10,519 ms en dos series de nueve lecturas concurrentes en grupos de tres. Otra serie dio 7,467 ms de p95. Se prioriza medir de nuevo tras combinar sesión y pertenencia familiar y dirigir el diario directamente al controlador. Sin cambios de esquema.

Se añadió ayuda contextual para la revisión de jornadas, filtros y privacidad, con cuatro preguntas frecuentes y seis pasos según los permisos. Prueba móvil reproducible con `node scripts/smoke-cash-cut-ui-chromium.mjs` (Chromium, openpyxl y pdftotext). Los filtros no cambian la selección de exportación. Los enlaces de familia y plataforma muestran el vencimiento en la zona del dispositivo. Se cuentan cinco días desde el siguiente, de lunes a viernes UTC, sin descontar festivos. Al vencer se retira la opción de copiar.

Incidencia RES-405 resuelta el 27 de diciembre antes de desplegar. La prueba financiera local del cambio 45e2b59 detectó que el diario interceptaba la creación de cuentas del catálogo. Se restringió la prioridad al GET de resumen. La prueba de regresión en tests/summary-access.test.ts verifica creación, lectura y resumen a través del Worker. El recorrido financiero volvió a pasar.

### Verificación e669ec1 · 27 de diciembre de 2026

- Piloto verificado con 81 archivos, manifiesto y rechazo de acceso anónimo. El reintento de ingreso mixto y reverso mantuvo el diario sin duplicados. [Mediciones de 19 rutas](capacidad-e669ec1.md) con 241 lecturas verificadas. Se cerró la revisión del pico del resumen para la carga sintética. Sigue pendiente acordar el volumen real.
- Pasaron 304 pruebas de Node, la compilación, los recorridos de administración, acceso, dispositivos, cajas, finanzas, conectores locales y el ensayo de vuelta al Worker acb0b24 con esquema 0053. El primer ensayo de instalación tuvo un conflicto de puerto entre procesos de prueba. Se repitió aislado con instalación, acceso independiente y desinstalación en Chromium local.
- Dos matrices de regresión en inglés a 1024 y 390 px verificaron 179 monedas por separado, 1 253 archivos por recorrido. Comprueban importación, diario, cuentas, préstamos, estados y calendarios. Corresponden a compilaciones intermedias de esta sesión. Cada proyecto conserva su propia moneda.
- En el código publicado e669ec1 se repitió la validación local en español y zona America/Guayaquil con 24 monedas en 360 px y 18 en 1440 px. Se verificaron otros 294 archivos. El comando aislado `npm run smoke:auth-local` pasó y se añadió al flujo de GitHub junto a las comprobaciones independientes de los cortes. Se validó el flujo localmente, sin confirmar el estado del ejecutor de GitHub Actions.

### Ampliación de la sesión · Caja, acceso y planificación

- Las asistentes con varias cajas eligen la primera cuenta explícitamente. El pago mixto sigue esa selección salvo indicación expresa. Una atención no admite mezclar cajas. La guía identifica los destinos antes de guardar.
- El informe de actividades para compartir se descarga si faltan permisos de envío o compatibilidad. Cancelar no descarga nada. El diálogo nativo se simuló en Chromium y se comprobaron los archivos reales. El conteo manual ausente se distingue de cero y un conteo parcial se identifica en el resumen.
- Pasaron las [pruebas de 8 cajas](verificacion-anual-densa.md) con 6 y 12 atenciones diarias. En e669ec1 el año sintético de 366 días con una atención diaria requirió 27 solicitudes, 108 consultas D1 y 9 063 filas leídas, CPU p95 3,865 ms, máximo 4,748 ms, cero errores y escrituras en el intervalo de lecturas.
- Los propietarios pueden consultar [bloqueos de 30 días](estado-dispositivos.md) y cerrar las sesiones todavía vigentes de equipos cuya confianza ya venció. El calendario admite lista y teclado. Capacidad de pago permite simular reservas adicionales y cobros parciales, sin asientos y con redondeo conservador.
- Se añaden [escenarios de cuota](escenarios-capacidad.md) y [diagnóstico de configuración sintética](diagnostico-integraciones.md). Ninguno activa canales reales.

### Exportaciones de cartera y Ecuador

- Se añadieron PDF de cartera y del papel de trabajo mensual junto al Excel. La cartera usa todas las páginas del filtro y conserva fecha de corte y emisor. La revisión mensual separa monedas y distingue los totales contables de documentos. No verifica el RUC, calcula impuestos ni presenta declaraciones.
- Al descargar se vuelven a consultar permisos y datos. El informe de período comprueba cada mes de nuevo, con 1, 6 o 12 solicitudes según el alcance. Si algún mes falla o cambia, se cancela el archivo completo. En declaraciones se comprueba de nuevo el año. Las lecturas de cartera y papel de trabajo verifican sesión, membresía y titular en la consulta del informe.
- Se resolvieron antes de publicar dos desajustes de pruebas. La etiqueta accesible del calendario separa el concepto del valor con dos puntos y las nuevas descargas se identifican por formato. Se cubre retirada de permisos, cambio de cifras y respuestas atrasadas en scripts/check-report-isolation.mjs y scripts/check-fiscal-download.ts.

### Cierre de la ventana ampliada del 27 de diciembre de 2026

GitHub, rama arquitectura-piloto. Aplicación 1a737a5 publicada en el Worker de Finansas ae13c872-899d-4cf8-87fd-81f20af90928, D1 0053. Verificados el SHA, 81 archivos del cliente, manifiesto y rechazo de acceso anónimo. Ensayado en local el regreso a e669ec1. No se tocaron otros proyectos. La versión del código de aplicación se compara por src, shared, public y migrations, pues las pruebas y documentos se guardan en commits posteriores.

- 324 pruebas de Node pasaron sin omisiones, junto con 15 de Python, compilación y recorridos de navegador. Se repitió el ingreso mixto sintético y su reverso en el piloto sin duplicar asientos. El recorrido de la aplicación instalada en Chromium Linux pasó. Los dispositivos físicos siguen pendientes.
- La matriz completa a 360 px en español con horario de Ecuador pasó en la compilación intermedia 804e199. En 1a737a5 se repitió con 82 monedas alternando ES/EN y 320, 720 y 1280 px, con 574 archivos verificados. Conservan la moneda nativa del proyecto.
- [Consumo de la publicación](capacidad-1a737a5.md), [mapa de acciones](mapa.md), [control de salida](cierre-piloto.md). La comprobación de alcance que se interrumpió se repitió correctamente. Se añadieron diagnósticos de versión, estado HTTP y política de caché sin datos de la cuenta.
- Próxima sesión. Ejecutar npm run avance -- --json. Confirmar demanda y límites de la cuenta compartida, probar un bot real y un proveedor cuando estén elegidos, validar las obligaciones fiscales con el contador y comprobar instalación física. Definir destino y responsable de producción antes de activar usuarios reales. Sin correo habilitado. La aplicación sigue en piloto.

### 27 de diciembre de 2026 · Ventana de 15:39 a 18:39 UTC

Se mantienen 16 de 20 hitos aceptados (80 %). El [control de salida](cierre-piloto.md) conserva las decisiones externas pendientes. No se activaron servicios reales ni se cambió el esquema 0053.

- Piloto inicial 4c3c69c, Worker 7c22ed27-f570-461b-b2d7-087f8067c5e8. Piloto actualizado a 00d7758, Worker e0e2fd64-7ec7-441e-8f0d-fb03edd14c52. Se comprobaron SHA, manifiesto, 81 archivos, rechazo anónimo, lecturas autenticadas y reintentos de pago mixto con anulación y neto cero.
- 02 · [Mediciones de 21 rutas](medicion-00d7758.md), [cortes anuales](capacidad-cortes-0053.md), [simulador de cuotas](escenarios-capacidad.md) y [escrituras del diario](amplificacion-diario.md). El informe por rubro integra autorización y movimientos en una consulta. El ensayo local de 500 facturas verificó 20 páginas, 2000 eventos y aislamiento entre familias.
- 15 · [Telegram](telegram-resiliencia.md) exige la caja correcta al confirmar entre varias autorizadas. Prueba con dos visibles, una oculta y revocación pendiente. Los pagos mixtos siguen en la web. [Facturación](bandeja-entregas.md) conserva el resultado ante fallos de actualización y permite corregir la secuencia de documentos. Quedan las pruebas externas de bot y proveedor.
- 19 · [Validación anual](validacion-fiscal-anual.md) con dos titulares ficticios, doce meses y monedas separadas. PDF y Excel ofrecen desglose opcional de cobros y devoluciones. Ocho archivos verificados con lectores independientes. Falta revisión fiscal profesional.
- 20 · Respaldo y restauración local verificados con 68 tablas y 4457 filas. Ensayo de actualización, reversión y vuelta a actualizar con sesión, saldo y bloqueo de equipo conservados. Faltan pruebas físicas, responsable y destino definitivo.
- Evidencia local de la versión publicada y sus herramientas hasta 7bf3ced. Pasaron 352 pruebas, compilación y flujos de navegador, API y autenticación en hora de Ecuador y UTC+14. En la aplicación publicada se completaron rondas de 179 monedas en Lima, Los Ángeles, Kiritimati, Pago Pago y Guayaquil. Cada ronda verificó CSV, PDF y Excel de movimientos, además de estados y cronogramas. Sin conversión entre monedas.
- Retomar con volumen y cuotas compartidas, calendario de préstamos y lecturas por rubro bajo carga. No deducir disponibilidad real de un escenario sintético. Mantener separado el piloto y preservar el control de salida.

### 27 de diciembre de 2026 · Ventana 18:42–21:42 UTC

16/20 hitos aceptados (80 %). Se conservan 11/21 controles de salida. Ninguna validación externa se ha sustituido por ensayos sintéticos.

- **02**. [Ocho jornadas locales](carga-multicaja.md) con 6144 altas, 896 reintentos, 80 cierres sin diferencia y 160 rechazos de acceso ajeno. [Medición del piloto e4fc0d8](medicion-e4fc0d8.md) y [calendario denso](agenda-densidad.md). Repetir con volumen confirmado y margen compartido antes de dar por aprobada la capacidad.
- **15**. 82a80b7 permite recibir lotes acumulativos del proveedor y revisa los reintentos de Telegram sin duplicar el gasto. Proveedores locales simulados. Confirmar con el bot y proveedor de pruebas autorizados por separado. El aviso del bot podría repetirse si el proveedor lo recibió pero no respondió.
- **19**. [Papeles fiscales](validacion-fiscal-anual.md) con bases e impuestos documentados, netos por RUC y moneda, paginación y [ensayo de 1800 facturas](carga-fiscal.md). El límite de 5000 eventos históricos por titular se admite y 5001 se rechaza sin totales parciales. Hace falta [revisión contable](revision-contable-ecuador.md) con el titular y las obligaciones reales. Sin envío al SRI.
- **20**. [Alta limpia local](alta-inicial-aislada.md), [actualización de PWA con sesión](pwa-sesion-local.md), [renovación del equipo](renovacion-dispositivo.md) y 224 interrupciones simuladas de migraciones en SQLite. Faltan instalación física y alta definitiva con credenciales reales separadas.
- **Correcciones**. [Reversos en cortes](reversos-en-cortes.md), equipo revocado durante la renovación, CSV mal entrecomillado, identificadores de vista previa, revocación en confirmación e importación duplicada tras reordenar. Las vistas previas guardan las filas de la primera carga. Los lotes ya aplicados con el formato anterior solo reconocen el orden original. Revisar también lotes parcialmente coincidentes y cualquier par de vistas que ya coexistiera antes del cambio.
- **Publicación intermedia**. Worker 8985a6a5-cc25-4f0f-81c8-dd6fd74a5c1a con e4fc0d8 y esquema 0053. Verificados 83 activos, desconexión simulada, reconexión y denegación anónima. Las desconexiones del entorno de desarrollo obligaron a reiniciar pruebas y excluir tandas incompletas. GitHub conserva la candidata 8007308 con 376 pruebas Node aprobadas.

#### Publicación del 27 de diciembre a las 21:20 UTC

La versión `0325f9c` quedó desplegada como Worker `b260a721-3380-4971-9947-bd0867d052c4` sobre el esquema 0053 del piloto. Incluye la validación de CSV, los cambios de calendario, la consulta fiscal y la separación de reversos. En la comprobación de teclado se detectó una consulta duplicada al abrir el conteo mientras ya cargaba la selección. Se corrigió y se repitió con un evento de apertura durante la carga. TypeScript, compilación y 376 pruebas pasaron en esta versión. Las pruebas integradas se completaron por bloques tras las desconexiones. En el origen publicado se verificaron versión, manifiesto, 83 archivos, rutas privadas, reconexión y aislamiento de la PWA en Chromium de 390 y 1024 px. No se activaron integraciones reales ni se migró la base.

#### Piloto fbc7904 y cierre de la incidencia de teclado

El CI de c7c69b3 falló al conservar el foco de una fila al pasar de móvil a escritorio. El menú lateral capturaba el teclado durante el cambio de tamaño. Se reprodujo el fallo y se corrigió la apertura automática en [7e13f06](https://github.com/respaldocriollo-ai/SISTEMA-CONTROL-FINANSAS/actions/runs/52176510182), con regresión incluida. Pasaron los cuatro trabajos de [fbc7904](https://github.com/respaldocriollo-ai/SISTEMA-CONTROL-FINANSAS/actions/runs/52176633530), las 376 pruebas locales, compilación, legibilidad, atajos y bienvenida.

Se publicó fbc7904 en el piloto como Worker 602df766-ff28-4c1c-bf75-f77bb7f5675c sin cambio de esquema. Ver [medición por ruta y prueba anual](medicion-fbc7904.md). Se comprobaron firmas y rechazos con credenciales sintéticas, sin activar proveedores. [ddfe2e5](https://github.com/respaldocriollo-ai/SISTEMA-CONTROL-FINANSAS/actions/runs/52177173607) incorpora el modelo de escrituras. Consultar [escenarios de capacidad](escenarios-capacidad.md) y [decisiones del propietario](acciones-propietario.md). Continúan 16 de 20 hitos aceptados y 11 de 21 verificaciones de cierre. No se habilitó producción.

#### Revisión de alcance y Telegram

Por decisión del propietario se retiran dos condiciones del cierre, la prueba del proveedor externo y la revisión profesional tributaria. Permanecen los módulos de apoyo y la interfaz de importación. Quedan 11 de 19 controles completos y 16 de 20 hitos aceptados. [Telegram](telegram.md) añade QR local y registro del webhook probado en simulación. Falta bot real. Las [capturas de escritorio](capturas/escritorio.png), [móvil](capturas/movil.png), [tableta](capturas/tableta.png) e [ingreso](capturas/ingreso.png) usan el hogar sintético vacío en Chromium.

La recuperación existente usa un código de respaldo y un nuevo autenticador. Para el propietario se propone conservar dos copias independientes fuera de Git y mantener el acceso a GitHub separado. No usar preguntas personales para autorizar cambios. El correo sigue apagado. [Cloudflare Email Sending](https://developers.cloudflare.com/email-service/get-started/send-emails/) requiere un dominio configurado con DNS. Si se habilita después, verificar previamente cada destinatario, limitar intentos, exigir otro factor y notificar a ambas direcciones ante cambios.

#### Revisión visual de ingreso y panel familiar

[Bienvenida](capturas/bienvenida.png) e [ingreso móvil](capturas/ingreso.png) con imagen local optimizada de una familia ficticia. Configuración agrupa idioma, tema y letra. Se mantiene disponible antes y después del ingreso. [Panel](capturas/escritorio.png), [tableta](capturas/tableta.png) y [teléfono](capturas/movil.png) muestran dos movimientos sintéticos. Los egresos de USD 965 equivalen al 33,9 % de los ingresos de USD 2850. El gráfico usa el resumen autorizado del período y se retira para caja. [Ocho guías](capturas/personajes.png) conservan las preferencias anteriores y respetan movimiento reducido. Verificados en Chromium local con datos sintéticos. No sustituye la prueba en dispositivos físicos.

Se confirma recuperación por códigos de respaldo y autenticador. Sin preguntas personales. Para Telegram se mantiene pendiente la consulta por caja autorizada, el conteo de atenciones por profesional y el cuadre de efectivo con separación de medios de pago. El QR vincula el chat y no concede permisos financieros por sí solo.

#### Gráficos por pregunta financiera y recuperación de autenticador

Se incorpora [análisis visual](analisis-visual.md) con una ventana independiente y vistas de egresos, ingresos o frecuencia. El calendario ofrece acumulados diarios. Verificados en Chromium con datos sintéticos, teclado, movimiento reducido y cuatro anchos. La prueba de recuperación personal cubre titular, administrador y colaborador de caja mediante el contenido del QR. No se utilizó una cámara física. Gestión → Dispositivos de confianza explica el recorrido personal. Gestión → Dispositivos de la familia y del equipo mantiene la recuperación asistida separada. No se modifican permisos ni factores de seguridad. Se mantiene el corte de 16 de 20 hitos.

#### Regreso a Telegram tras recuperar el teléfono

Se añadió un acceso opcional desde los nuevos códigos de respaldo. La prueba scripts/check-invitation-return.mjs cubre recuperación personal, enlace de reemplazo, integración desactivada y ausencia del botón en altas por invitación. Telegram simulado. Sin cambios de permisos, esquema ni despliegue.

#### Publicación del piloto y preparación de Telegram

- Git ce6c3d0fdbcbaef587f7074d1b338f81389dba7b en arquitectura-piloto. Los cuatro trabajos de GitHub Actions 52205135363 pasaron. Se comprobó la configuración y el empaquetado local.
- Antes de publicar se restauró una exportación de D1 en SQLite y se verificaron integridad, referencias y monedas. Sin migraciones pendientes tras 0053.
- Worker sistema-control-finansas-piloto. Versión anterior 602df766-ff28-4c1c-bf75-f77bb7f5675c, publicación 9d234edb-baf7-4b7c-88f0-f0fabf993e27 y configuración de vínculo de Telegram d9437e8e-70ad-43f6-90d6-b81fa6a1b1c3.
- Verificados SHA, D1, 91 archivos, imagen de portada, rechazo de acceso anónimo, PWA en móvil y tablet simulados, recuperación de conexión e inicio con contraseña y autenticador sintéticos con consulta de un día sin movimientos nuevos.
- El webhook rechazó la petición sin secreto y aceptó el evento vacío autenticado. Falta confirmar el registro en Telegram y probar un vínculo personal antes de activar comandos. La cuenta administradora de plataforma requiere completar el alta privada y verificar TOTP antes de otorgar permisos. Mantener la cuenta sintética sin privilegios adicionales.

#### Confirmación de Telegram

Telegram confirmó el registro del webhook del piloto con setWebhook y se verificó el destino con getWebhookInfo. Dos intentos previos devolvieron HTTP 400. En el reintento diagnosticado Telegram indicó un fallo temporal al resolver el dominio. Se comprobaron los registros A con dos resolutores y el siguiente registro por nombre funcionó sin fijar direcciones IP. No rotar el token por un error DNS. Quedan pendientes el vínculo individual de un chat y el ensayo de comandos con permisos explícitos. El alta de administrador se inició sin confiar en el equipo de la nube.

#### Administración de plataforma y ocho días de invitación

- El administrador del piloto confirmó TOTP. Se verificó su alta y se configuró el identificador con una versión de invitaciones nueva. Worker intermedio 94a861e9-69a2-4259-b2c2-abc1dcc6557b. Sin elevar la cuenta sintética.
- Desde ahora toda invitación de familia, integrante o caja dura 192 horas de reloj desde su emisión. Esta decisión sustituye los plazos anteriores del historial. El canje y la revocación invalidan inmediatamente el enlace. El QR de alta mantiene su plazo independiente.
- Gestión → Administración de plataforma abre el directorio, permisos y bajas reversibles. Una cuenta sin libros ve el panel abierto. Con administrador configurado el alta de familias independientes exige invitación. El titular conserva la gestión de su propio equipo. Ver docs/invitaciones-plataforma.md.
- Se corrigió la prueba de restauración que esperaba como destino 0053. Migraciones 0054 y 0055 aplicadas en el piloto y exportaciones anterior y posterior restauradas y comparadas, 70 tablas originales y 4559 filas intactas. Se ensayaron 264 puntos de interrupción.
- Publicado d7a73038e225b305ecf53f78914c909a93db4eeb, versión fb34a090-4361-4836-b1c5-7939a51c4043. GitHub Actions 52208982117 completó los cuatro trabajos. Pasaron las pruebas específicas de administración, la caducidad en navegador y la vista sin libros con datos sintéticos a 360 y 1280 px. En remoto se verificaron salud, 91 archivos, rechazo anónimo del directorio, PWA, acceso sintético con TOTP y consulta sin escritura financiera, así como el webhook con y sin secreto. No se efectuaron bajas reales ni se accedió a la sesión personal del administrador.

#### Instalación visible para colaboradores

- Botón Instalar aplicación junto a Tus espacios en todos los perfiles. Abre el instalador cuando está disponible o la guía específica del dispositivo con URL estable. Se oculta al detectar la aplicación instalada en modo independiente.
- Git 05755daa121881e9f2aaab9607fd1ef33ecd4967, cuatro trabajos correctos en Actions 52210178580. El ensayo de caja comprueba la oferta inicial, reapertura, URL raíz y aislamiento del administrador. Chromium simuló plataformas y tamaños de pantalla. Pendiente validación de instalación física por el usuario.
- Worker piloto 2b04e064-8384-4035-b82a-5ea7420768de, sin cambios de esquema. Se verificaron SHA, 91 archivos, PWA móvil y tablet, rechazo anónimo y autenticación sintética con TOTP sin escritura financiera.

#### Sesiones de confianza para familias y colaboradores

- Hasta seis meses naturales desde el alta del equipo, sin renovación deslizante. Sesiones vigentes anteriores de 12 horas se actualizan al consultar /auth/me con ambas cookies válidas. Una sesión caducada o cerrada no se recupera automáticamente. La administración de plataforma y equipos sin confianza conservan el límite de 12 horas.
- Las 32 pruebas locales de dispositivos y recuperación pasaron, incluidos el bloqueo de caja y el reemplazo asistido. Con reloj simulado se comprobó el vencimiento del 31 de agosto de 2027 al 29 de febrero de 2028. Pasaron los cuatro trabajos de GitHub Actions 52211242157.
- Piloto 73a46ec958613a10d2fdb5ab3724c7c8a9fea9b8, Worker dc527e3b-01a6-47e0-8d32-578ad17a0377 sin migraciones. Salud D1, 91 archivos, bloqueo anónimo e ingreso sintético con contraseña y TOTP verificados sin crear movimientos.

#### Honorarios por profesional y recuperación desde plataforma

- Análisis → Honorarios por profesional, solo titular y administración familiar en proyectos. GET y POST /api/v1/books/{book}/fees con familyId, cashId y month. La caja identifica al profesional aunque una misma persona registre varias cajas. Acuerdos desde un mes hasta el próximo cambio, con revisiones inmutables, actor y control de versión. Migración 0057.
- Registrar cada servicio o laboratorio como ingreso de su rubro en esa caja. Crear rubros de egreso para materiales, envío y demás costos. Asignar cada costo a un solo rubro de ingreso, o dividir el gasto real en movimientos que sumen su importe si se comparte. Reservar un egreso exclusivo para honorarios. Ejemplo de prueba, 100 cobrados menos 20 de envío al 25 % dan 20 de honorarios. Sin costos se aplica sobre 100.
- Base mínima cero y redondeo a la unidad monetaria menor más próxima, mitades hacia arriba por rubro mensual. Se cuentan cobros mixtos una vez. Las anulaciones recalculan el mes original. Informe PDF/XLSX con costos, base, porcentaje, pago y diferencia mensual. Es una estimación revisable, sin cierre de nómina, arrastre ni imputación de anticipos entre meses. El pago real se registra una sola vez en el diario en esa caja. Los movimientos fuera de acuerdo siguen en el balance.
- Administración de plataforma → Familias → integrantes → Recuperar dispositivo. POST /api/v1/platform/invitations/recover, con sesión de plataforma, TOTP nuevo, familia y usuario activo. Verificar identidad por un canal conocido antes de compartir. Enlace individual de 24 horas con contraseña vigente y QR nuevo, inválido al sustituirlo, retirar el acceso o cambiar el ámbito de plataforma. La confirmación revoca sesiones, dispositivos y Telegram previos. Si olvidó la contraseña debe usar su código personal de respaldo. Sin cambios en las invitaciones de ocho días. Migración 0056.

- Publicación del piloto en Cloudflare, SHA b66b62c0b3e171f71f01bc53a292855eb4fb96fa, Worker 287905cb-60d8-4cb1-a263-6b10b2373032. Cuatro trabajos correctos en Actions 52213758373. Respaldo restaurado antes y después de 0056 y 0057, sin diferencias en las 4.562 filas originales de 73 tablas. Verificados SHA, 92 archivos, D1, rechazo anónimo y acceso sintético con contraseña y TOTP sin registrar movimientos. Durante la propagación /fees dio 404 inicialmente y luego 401 como se esperaba. QR y honorarios ensayados con datos sintéticos locales.
- El ensayo del Worker anterior 73a46ec con esquema 0057 detectó un ancho residual en la ayuda plegada del autenticador. Al volver al servidor anterior conservar la regla CSS de b0709ee. Ese ensayo combinado pasó, incluida la creación de un hogar. También se corrigió el cierre prematuro de las solicitudes interceptadas en la prueba de reanudación. Sin cambios en la autenticación por ese ajuste de pruebas.

#### Caja local cifrada e instalación

- Se añade preparación opcional desde configuración e instalación para usuarios de confianza con acceso de escritura. Procedimiento, límites y pruebas en docs/pwa-sesion-local.md. Sin migraciones nuevas. El modo local complementa el registro tardío y mantiene el cierre definitivo en línea.
- Chromium local con D1 sintética superó el reinicio sin internet, rechazo de clave incorrecta, cobro mixto, PDF y Excel, reconexión, misma referencia tras reintento y denegación con dispositivo distinto. Una credencial de plataforma virtual verificó el descifrado WebAuthn PRF y el control de escritura entre pestañas. Queda verificar móviles físicos. No implica distribución en Play Store.

- Publicado en el piloto desde 4eeac5d68ebdb1777da84ff3fcf5ae8a005ede05, Worker 88226617-af61-4c3c-962c-883c7f6c7ae2, sin migración. Actions 52216052764 con cuatro trabajos correctos, 391 pruebas locales, actualización de PWA anterior y prueba de caja restringida a un proyecto y un rubro con cuenta sintética local. En Cloudflare se comprobaron SHA, manifest, 96 archivos del cliente, rechazo anónimo de /api/v1/offline y sesión sintética con contraseña y TOTP sin movimientos financieros. Las pruebas de desconexión y WebAuthn se realizaron en Chromium local.

#### Instalación y continuidad de caja entre equipos

- «Instalar aplicación» ofrece preparar la caja en el mismo panel. Cada equipo de confianza requiere su propia clave local, descarga y plazo. Un registro existente se conserva. En sistemas con almacenamiento separado, verificar desde el icono instalado.
- Al perder la red, el usuario elige entre quedarse y abrir la caja local previamente preparada. Los borradores del formulario en línea no se copian automáticamente. Ante una respuesta perdida hay que verificar el diario antes de repetir una operación.
- La caja desbloqueada reintenta el envío al recuperar red, al volver a la pantalla y cada minuto con pendientes recuperables. Si se bloqueó por inactividad o se cerró, abrir y desbloquear en el equipo de origen. Cada cobro conserva su identificador de reintento.
- Los otros dispositivos consultan el diario del espacio visible cada 90 segundos y al reanudar o reconectar. El personal ve hasta diez confirmaciones propias con permiso vigente. El cuadre local sigue siendo provisional y no se le suman de nuevo los datos del servidor. Cierres y reportes definitivos se consultan en línea.

- Piloto publicado desde 03932f2eee5ccc7554e3f070c78a4c1748a1d832, Worker 9a6713dc-da60-427b-8126-e0dd3ea3d741. Sin migraciones pendientes. Pasaron 392 pruebas locales, Actions 52217605417 (cuatro grupos), verificación pública de SHA, manifiesto, 99 archivos y denegación anónima, y acceso sintético con contraseña y TOTP sin escribir asientos remotos.
- Chromium local con D1 sintética y dos contextos derivados de la misma sesión. Instalación simulada, aviso de desconexión, reinicio cifrado, pago mixto, reintento sin duplicación y refresco del otro contexto con borrador conservado. Ensayo separado con colaboradora e intervalo acelerado. Queda validar instalación, bloqueo y reconexión entre equipos físicos independientes.

#### Actualizaciones de la caja y ahorro de solicitudes

- La regla anterior de 90 segundos queda sustituida. Pantalla visible en uso con caja activa 2 minutos, panel 5 minutos, tras 3 minutos sin actividad 15 minutos. Pausa de sondeos ocultos y sin red. Revisión inmediata al volver, reconectar y pulsar «Sincronizar ahora». Cada espacio se carga al seleccionarlo. Los cobros pendientes desbloqueados mantienen su envío prioritario. Cierre en línea con verificación de pendientes locales y cálculo del servidor.
- Actualización de archivos públicos al abrir, recuperar red, detectar versión nueva del Worker y cada seis horas de uso. Descarga diferencial verificada por SHA-256. La caché conserva su lote anterior si la descarga se interrumpe o falla la integridad. No cambia la base cifrada. La página abierta se actualiza con confirmación o al siguiente inicio. La recuperación automática cubre fallos de descarga, no defectos lógicos de una versión publicada.
- Monitor administrativo opcional de Cloudflare. El ahorro por actividad funciona sin credenciales de Analytics. Las mediciones de cuenta y el ajuste adicional por consumo requieren secreto independiente de solo lectura. Ver docs/operacion-cloudflare.md.

- Publicado en el piloto desde 5e9a79e93bd8e8b2e6522230207e2bae88588900, Worker 7ada2026-6d08-4641-a01e-fea38ed935d4, sin migración. Pasaron las 394 pruebas locales y los cuatro grupos de Actions 52219725589. Las pruebas que confundían los dos desplegables administrativos quedaron corregidas en 1087db9 y 5e9a79e. Verificados SHA, manifiesto, 100 archivos, rechazo anónimo del monitor y acceso sintético por contraseña y TOTP sin escrituras financieras.
- Ensayo de ocho horas simuladas por modo, 240 sondeos activos de caja, 96 de panel, 32 en reposo y cero con pantalla oculta o sin red. Ensayo de fallo de integridad y descarga de un solo archivo, borrador y marca de pendientes conservados. Analytics de cuenta consultado por CLI, sin credencial dedicada en el Worker. El monitor automático de cuotas queda pendiente de ese secreto. Pendiente validación en equipos físicos.

#### Diagnóstico de Analytics · preparación local sin despliegue

- El panel administrativo muestra una categoría predefinida y segundos hasta el próximo intento ante una medición fallida. Los demás usuarios conservan el comportamiento anterior. Las respuestas externas y los valores de configuración quedan fuera del diagnóstico.
- Verificados localmente npm run check, 396 pruebas sin fallos y scripts/check-platform-recovery.mjs en Chromium. Casos sintéticos de respuestas fallidas, acceso denegado, expiración de caché, configuración cambiada, credenciales ficticias en mensajes y códigos desconocidos. Guía en docs/operacion-cloudflare.md.
- Sigue pendiente conocer el código del incidente real en el Worker. No se cambió la configuración ni se desplegó esta revisión.

#### Diagnóstico de Analytics publicado en el piloto

- Despliegue autorizado de 0b10d0f8a5a67c6e14c953151c74f2c0b7b44c64 en sistema-control-finansas-piloto, Worker d9aca895-9b5d-4040-835d-308f0d960032. Actions 52221799802 superó los cuatro grupos. Sin migraciones. Se confirmó la presencia de CF_ANALYTICS antes y después, sin consultar su valor.
- Verificados SHA, manifiesto, 100 archivos y rechazo anónimo. La cuenta de caja sintética entró con contraseña y TOTP, comprobó que no recibe diagnósticos ni métricas y cerró sesión. Las tres lecturas de sincronización funcionaron sin devolver nivel de consumo. Esto no identifica la causa. El código exacto requiere una sesión de administración en Consumo de Cloudflare o GET /api/v1/platform/invitations/usage. Compartir solo diagnostic.code.

#### Corrección del fallo NETWORK en Analytics

La fecha de compatibilidad 2025-04-01 del piloto rechaza el modo de redirección error antes de emitir la petición. Se reprodujo NETWORK con el módulo real bajo workerd y datos simulados. El modo manual permite el envío al origen fijo y rechaza respuestas 3xx sin reenviar la credencial. La prueba tests/usage-worker.mjs comprueba medición y redirección 307 en cada ejecución de Checks.

- Piloto publicado desde ad3a8696c66a5df694f9ead52bf6c37c805e59ab, versión 89eec441-b371-4da5-8878-226a23445545. Sin migraciones ni cambios de secretos. Actions 52222746768 aprobó las cuatro suites, incluida la regresión de workerd. Se verificaron SHA, manifiesto, 100 archivos y rechazo anónimo.
- Prueba real del piloto con la cuenta sintética de caja y TOTP. El monitor privado siguió restringido. La primera sincronización inició la medición y la segunda devolvió un nivel de consumo válido en x-finansas-pressure. Sesión cerrada, sin escribir movimientos. No se accedió a la pantalla privada del administrador.

### 2026-12-28 · Financiación por rol y comandos privados de Telegram

- El titular autorizó publicar en el Worker existente sin importar datos ficticios. SHA 738c55a68f6c66d47686ff269c405455001e2fdf, Actions 52224241367 con los cuatro trabajos correctos, versión 975c4d30-773d-43bf-8e67-efa5ce850b36 al 100 %. Anterior 89eec441-b371-4da5-8878-226a23445545. No se aplicaron migraciones, semillas remotas ni cambios de secretos.
- Exportación privada D1 fuera del repositorio, SHA-256 comprobado y restauración en memoria con integridad, relaciones y monedas válidas para 57 migraciones y 74 tablas de aplicación. Se usó una única captura para el ensayo, sin comparación con una segunda base. El titular confirmó la lectura del monitor desde Administración. La medición compartida parcial hasta 04:14 UTC registró 516 solicitudes, 10 de Durable Objects y 143773 filas leídas y 729 escritas. No es una prueba de carga.
- npm run check y 397 pruebas correctas. Telegram local verificó vínculo, permisos, confirmación única, resúmenes, selección de caja y revocación. La primera ejecución financiera local no arrancó por el directorio de configuración de Wrangler. Con XDG_CONFIG_HOME temporal se repitió sobre la misma D1 local y pasaron financiación, cortes, PDF, Excel, fiscal y conciliación.
- Verificados SHA, manifiesto, 100 archivos y rechazo anónimo. La versión activa tiene FINANCE_EVENTS_ENABLED y TELEGRAM_COMMANDS_ENABLED en true, sin FINANCE_EVENTS_FAMILY ni restricción de lectura. Con propietario sintético ya existente y TOTP se consultaron contratos con escritura habilitada y estado de Telegram activo. Sesión revocada sin registrar operaciones. No se crearon cuentas ni familias en la nube.
- Pendiente de contraste personal en el chat privado del titular con /start, /ayuda y /proyectos tras guardar los permisos. No se envió ningún mensaje ni se vinculó Telegram en su nombre. Las pruebas en dispositivos físicos se realizan durante el uso.

### Telegram por demanda · preparado en GitHub, sin despliegue

- Decisión del titular incorporada en [guía de uso](telegram.md). Solo botones y reglas de texto, sin IA, voz, imágenes, Mini App, avisos periódicos ni medición continua. Quedan fuera del chat el cierre definitivo, ajustes con fecha anterior y exportaciones. El atajo de repetición recupera la selección, sin guardar favoritos permanentes.
- Código 804bd0f y ajuste de prueba a126813. Se corrigió la expectativa del resumen negativo para comprobar importe y aviso juntos. Resultado final de npm test 400/400. npm run check, cinco pruebas de respaldo, recorrido Chromium local y los cuatro trabajos de [Actions 52226769379](https://github.com/respaldocriollo-ai/SISTEMA-CONTROL-FINANSAS/actions/runs/52226769379) correctos.
- Simulación local con D1 temporal y llamadas salientes del Worker bloqueadas. Una muestra por paso en ms de tiempo transcurrido local. Rubros 123, selección 101, borrador 102, confirmación 155, reintento 96 y turno 92. No representan CPU ni tiempos reales de Telegram. Comprobado un solo cobro mixto ante reintento y una única atención. Sin escrituras en Cloudflare.
- Ensayo de actualización local 0057 a 0058 con datos sintéticos. Conserva el alias de caja anterior, ambos permisos nuevos empiezan apagados y un cambio a lector retira el acceso. Para publicar, respaldar D1 y probar restauración, aplicar 0058, verificar y desplegar el Worker. Sigue pendiente una comprobación real autorizada del chat privado. No se etiquetó la 1.0.

### Supervisión de cajas y ayuda contextual · solo rama de desarrollo

- 0059 sigue a 0058. No se transforma a lectores ni a personal operativo. El titular invita por 192 horas y asigna, sustituye o retira cajas por proyecto. La identidad dedicada solo consulta con conexión. Sin registro, recepción, cambios, cierre, gestión o Telegram. La autorización se comprueba en cada petición y antes de devolver el informe. Al retirar la última asignación se invalidan las sesiones. Una vista ya abierta se revalida al volver o consultar, sin sondeo. Las copias ya descargadas siguen en el dispositivo.
- El informe distingue cobro, efectivo esperado, contado, diferencia y otros medios. No suma cierres de turno al diario ni expone turnos compartidos entre cajas. Prueba local npm run smoke:supervisors en Chromium con dos familias sintéticas, dos altas con autenticador y dos cajas, escritorio y móvil simulado, PDF, Excel, negativas, reasignación y revocación. npm test 406/406. Pruebas de restauración 5/5.
- Auditoría de ayuda. Se conservan los recorridos de cortes, filtros y exportación. El centro de ayuda y el personaje comparten temas y permisos. help-cash amplía entradas, cobros divididos, actividad, precuadre, cierres, invitaciones y supervisión. help-fees añade acuerdos por mes, costos, porcentajes, pago y reversos únicamente donde se muestran honorarios. help-access cubre dispositivos, recuperación, instalación, caja sin conexión, sincronización y comandos privados del bot según perfil. Los enlaces de los módulos abren esos mismos temas. Pruebas de rutas, idioma, búsqueda y aislamiento en npm run smoke:welcome.
- Sin migraciones remotas, despliegue, invitaciones reales ni pruebas físicas. Para publicar en el futuro, comprobar la versión del piloto, respaldo y restauración antes de aplicar en orden las migraciones pendientes y verificar con las cuentas autorizadas.

### Publicación de supervisión, ayuda y Telegram · 28 de diciembre de 2026 UTC

- Piloto sistema-control-finansas-piloto. Código 0d10d51c1cd20b0c363c387cb891cc3710698cca, GitHub Actions 52235467384 correcto. Wrangler confirmó 0d84a6fa-99d8-49d7-ac15-ef2ebb01f35b al 100 % en sustitución de 975c4d30-773d-43bf-8e67-efa5ce850b36. Se conservaron las siete vinculaciones de secretos. Sin etiqueta de versión 1.0.
- npm run check y 406 pruebas correctas, cinco de respaldo y simulación del paquete. Copia privada D1 fuera de Git con SHA-256 y restauración en memoria. El control genérico de igualdad detectó inserciones en 0058. Se comprobó el conjunto exacto de ocho alias nuevos para ingresos, sin cambios de filas originales. Permisos nuevos a cero y sin asignaciones de supervisión iniciales.
- 0058 y 0059 aplicadas. Segunda exportación restaurada con 59 migraciones, integridad, monedas y relaciones válidas. Comparación con el ensayo de las 75 tablas, filas, columnas, índices, vistas y disparadores. Sin migraciones restantes.
- Salud y SHA remotos correctos. Tras la propagación coincidieron los 107 archivos comprobados y se rechazaron consultas anónimas. Cuenta sintética existente con contraseña y TOTP, corte diario con atención cobrada, segunda caja denegada, sesión revocada. Sin altas, invitaciones ni escrituras financieras. Queda contrastar los nuevos comandos con el titular en Telegram y el uso en dispositivos físicos.

### Pendiente para la próxima actualización · eliminación de rubros sin uso

Permitir al titular eliminar definitivamente un rubro nunca utilizado, previa confirmación. Verificar en el servidor el espacio y la ausencia de historial o referencias activas, incluidos acuerdos, presupuestos, permisos y registros anulados. Proteger frente a operaciones simultáneas. Si tiene uso, conservar el historial y ofrecer archivar o reactivar. Probar desde móvil con rubros manuales y sugeridos. No ejecutar limpieza automática.

### Urgente · diferidos de tarjetas con cuotas ya pagadas

**Estado pendiente para la próxima actualización.** En Contratos de financiación → Tarjeta propia → Movimientos → Pago, «Revisar movimiento» bloquea la confirmación si el pago supera la deuda registrada. Una tarjeta recién creada parte de cero aunque el usuario ya tenga diferidos. El aviso debe mostrar el saldo registrado y ofrecer configurar la deuda anterior.

- Al crear una tarjeta o abrir una existente, permitir añadir varios diferidos independientes con descripción, fecha de referencia, saldo pendiente, letras restantes, importe por cuota y próximo vencimiento. Admitir el total original, plazo y cuotas pagadas cuando se conozcan. Si se conocen los tres conteos, comprobar que pagadas más pendientes sumen el total. Mostrar el calendario mensual y los totales por tarjeta antes de confirmar.
- Conciliar el saldo inicial con movimientos existentes sin duplicarlos. Separar cupo, deuda, intereses y comisiones. No inventar compras, descontar pagos históricos del banco ni cargar la deuda anterior como gasto actual.
- Al pagar, seleccionar cuenta de origen y diferido, mostrar saldos y cuotas antes y después, admitir abonos parciales y anticipos. Solo al confirmar descontar una vez el pago de la cuenta, actualizar la deuda y avanzar los vencimientos cubiertos. Mantener trazabilidad y permitir reversos.
- Prueba móvil pendiente. De 24 cuotas de 50 USD sin intereses, 9 pagadas dejan 15 pendientes y 750 USD. Tras confirmar 50 USD deben quedar 14 y 700 USD. Verificar también alta directa con 14 pendientes, abono parcial, reintento, reverso y otro diferido sin cambios. Actualizar la ayuda contextual.

### Urgente · incorporar préstamos recibidos en curso

Pendiente para la próxima actualización, junto a los diferidos de tarjetas. En Contratos de financiación → Préstamo recibido, permitir empezar desde una fecha de corte en contratos nuevos o existentes. Guardar capital pactado, plazo total, cuotas completas pagadas, total histórico pagado y capital pendiente según la entidad. Separar capital amortizado, intereses, seguros y comisiones cuando consten. Nunca restar el total pagado al capital original para deducir la deuda. Mostrar letras restantes, número, fecha e importe de la próxima y cronograma conciliado con el banco.

La apertura no debe generar un desembolso nuevo, repetir gastos anteriores ni duplicar movimientos o vencimientos existentes. Revisar y confirmar el saldo antes de pagar. Probar en móvil un crédito de 48 letras con 25 pagadas. Deben quedar 23, empezando por la 26. Un abono parcial no completa la letra. Al completarla quedan 22 y sigue la 27. Verificar reversos, anticipos, reintentos, desglose y ayuda contextual.

### Menú móvil compacto · pendiente de publicación

El menú abre con sus grupos replegados. Al cambiar de sección desde el menú se cierran los paneles anteriores. Volver al inicio o cerrar el menú móvil regresa arriba sin recargar. En Chromium local se comprobó navegación, teclado, idiomas, tamaños de pantalla y conservación de una nota en el formulario al pasar por Gestión y Presupuesto. Falta probar en teléfono físico.

### Actualización 0060 · implementación de los pendientes anteriores

- En Inicio → Mis espacios → Primeros pasos se comprueban cuentas y rubros del espacio activo. La guía lleva a crear una cuenta, añadir solo los rubros necesarios y abrir el registro. No hace falta un proyecto para los gastos del hogar. Ayuda en español e inglés junto a los campos, sin enviar ni guardar lo escrito. Las guías de catálogo, registro y financiación explican los nuevos pasos.
- El menú móvil se repliega al navegar. El titular puede cambiar el nombre del hogar y eliminar con confirmación un rubro sin uso. Sincronizar primero todos los dispositivos. Con dependencias se conserva el rubro y se ofrece archivarlo. No hay borrado automático.
- En Contratos de financiación → Movimientos se puede añadir un diferido anterior por cada compra o registrar un préstamo en curso. Copiar el capital pendiente del extracto, las cuotas restantes y la próxima fecha. El importe ya pagado puede incluir intereses. La apertura reconoce deuda contra patrimonio, sin nuevos cobros ni gastos. Confirmar cada pago por separado. El calendario estima cuotas por importe acumulado y cuota de referencia, sin importar el cuadro bancario ni ejecutar pagos automáticos.
- Pruebas reproducibles en scripts/check-start-guide.mjs, scripts/check-finance-opening.mjs, tests/catalog-removal.test.ts y tests/finance-events.test.ts. Corregida la consulta de 0060 que superaba cinco ramas en D1 local. La validación con teléfonos físicos sigue a cargo de los usuarios.

La ayuda de los campos se incluye en el paquete público de caja local. Se puede consultar sin conexión una vez actualizado el paquete. Cerrar la explicación conserva el monto y las casillas. Los dispositivos con un paquete anterior pueden seguir abriendo su caja aunque falte ese recurso. Para actualizar, sincroniza lo pendiente, guarda el formulario y vuelve a abrir la aplicación con conexión. No borres datos del navegador.

### Piloto actualizado · 29 de diciembre de 2026 UTC · migración 0060

Publicación comprobada en sistema-control-finansas-piloto con Wrangler 4.176.0. Código 32c6d72fdd48e9384e5adb60e315f08c0b8de7f7, versión de Cloudflare 73947b44-9ade-4f3a-b775-fe49d7d4abb7 al 100 %. [Verificación en GitHub](https://github.com/respaldocriollo-ai/SISTEMA-CONTROL-FINANSAS/actions/runs/52423680285) con los cuatro trabajos aprobados y 412 pruebas unitarias y de integración. Los recorridos vuelven a abrir el panel al regresar de otra sección del móvil.

Respaldo previo verificado por SHA-256, restauración aislada y ensayo. Segunda exportación restaurada tras aplicar 0060. Coinciden el esquema previsto y los datos originales de las 75 tablas. D1 sin migraciones pendientes. Se verificaron salud, manifiesto, 111 archivos publicados, denegación de rutas privadas, PWA anónima en español e inglés y acceso sintético con contraseña y autenticador, sin asientos financieros remotos. Sesión de prueba revocada. Chromium usó la CA del entorno en perfiles aislados según la guía operativa.

Los flujos de alta, deudas, cuotas, eliminación de rubros, caja cifrada y sincronización se ensayaron con datos sintéticos locales. Queda comprobar la experiencia en teléfonos físicos. Para corregir un saldo ya incorporado, revisar movimientos y reversos antes de volver a cargarlo.

### 0061 · tarjetas y diferidos anteriores

- Menú → Análisis → Contratos de financiación → Movimientos → Añadir diferido anterior. «Fecha de la compra original» acepta, por ejemplo, un 20 de diciembre anterior al alta. «Fecha del saldo inicial» sigue limitada por el contrato y el día local. La primera cuota pendiente puede estar vencida. La migración reemplaza solo la validación del plan y conserva los controles contables. No modifica asientos existentes.
- Se incluye la compra en el corte si ocurre hasta el día de corte inclusive. El vencimiento sugerido es el primer día límite estrictamente posterior al corte. Se ajustan los meses cortos y se recupera el día pactado al siguiente mes. El usuario puede indicar el primer vencimiento real y el contrato fija el día de las cuotas siguientes. Al informar cuotas pagadas se adelanta la sugerencia, conservando cualquier fecha corregida manualmente.
- Inicio → Tarjetas muestra el pendiente de este mes del espacio seleccionado, lo atrasado y los próximos 7 días. Los avisos se superponen con el total, no deben sumarse a él. Solo se muestran cuando hay deuda. Son avisos internos, sin envíos externos, débitos automáticos ni consultas periódicas adicionales. Al entrar y actualizar, GET /api/v1/books/:book/finance/contracts?familyId=…&view=card-dates devuelve datos agrupados para las tarjetas activas, con el mismo control de acceso que financiación. Más de 1.000 grupos da error explícito en lugar de un total incompleto.
- Los diferidos calculan las cuotas desde el saldo y el valor de referencia, descontando abonos parciales. El último pago estimado absorbe la diferencia. Para consumos ordinarios se estima el pago completo del corte, los abonos se aplican primero al corte más antiguo y las devoluciones a la compra original. Si hay vencimientos manuales vinculados pendientes, sustituyen la estimación ordinaria de esa tarjeta. Las obligaciones sin contrato quedan en Por cobrar y pagar. Contrastar siempre con el extracto por feriados, intereses y pagos mínimos.
- Registrar pago realizado → Revisar movimiento → Confirmar registro refleja un pago que ya salió de la cuenta. No ordena transferencias al banco. Verificación con scripts/check-card-cycle.mjs, scripts/check-finance-opening.mjs y tests/finance-events.test.ts.

### Piloto actualizado · 29 de diciembre de 2026 UTC · migración 0061

- Código publicado `2f64e02c7ae3bf2857eadb9ba6b61019be23b96d`, Worker Finansas al 100 % en versión `7445ef40-1ac3-4858-bebe-a3b1952dec47`. [Pruebas de GitHub](https://github.com/respaldocriollo-ai/SISTEMA-CONTROL-FINANSAS/actions/runs/52426434016) correctas en los cuatro grupos, con 413 pruebas de Node.
- Respaldo D1 previo verificado por SHA-256 y restaurado. Migración ensayada y aplicada. La segunda restauración confirma el esquema esperado y la conservación de las 4.634 filas de las 75 tablas originales. Sin migraciones pendientes.
- Verificación remota de salud, D1, manifiesto, 113 archivos del cliente, rechazo anónimo y PWA en Chromium a 390 px y 1024 px, español e inglés, con desconexión simulada y reintento. Acceso sintético con contraseña y TOTP, sesión revocada y cero movimientos financieros de prueba en el piloto.
- En Chromium local a 390 px con datos ficticios, compra del 20/12/2026 anterior al alta de tarjeta, corte 15 y vencimiento 30. Comprobados el ajuste manual, la recuperación de la sugerencia, las cuotas de 30/01, 28/02 y 30/03 de 2027 y la aparición en Inicio tras guardar. Pendiente la experiencia en el selector nativo de cada teléfono físico.

### 0062 · Créditos y compromisos · solo GitHub, pendiente de autorización de publicación

- Gestión de contratos en Análisis → Contratos de financiación → Movimientos. Un préstamo ya recibido se abre con Registrar préstamo en curso, fecha original opcional, capital pendiente, cuotas previas y primera cuota sin pagar aunque ya esté vencida. La fecha del saldo inicial sigue limitada al contrato y no genera efectivo ni otro desembolso. Para un préstamo nuevo recibido por completo, en Desembolso se puede activar Programar cuotas mensuales. Para desembolsos parciales o ya registrados se conservan los vencimientos manuales en Por cobrar y pagar. No duplicar el calendario.
- Historial y fechas estimadas separa capital, intereses sobre el saldo mensual y gastos para cuota fija con tasa nominal anual informada, incluido el cero explícito. Seguro y gastos mensuales están incluidos en la cuota de referencia. Meses cortos respetan el día contractual. Sin tasa se muestra la referencia del banco sin inventar el desglose. La última cuota, los abonos parciales y el plazo son estimaciones. No se calculan moras, feriados ni intereses diarios.
- Registrar pago realizado distingue cuota o abono parcial, reducción de plazo, reducción de cuota con nuevo valor del banco y liquidación. Solo la confirmación registra una salida. El seguro queda identificado dentro del gasto de comisiones, sin duplicar el importe. Los abonos extraordinarios en planes automáticos no consumen cuotas ordinarias. Si ya hay una cuota parcialmente pagada conserva su importe al reducir las siguientes. Reversos y reintentos se comprueban contra el historial.
- Inicio → Compromisos usa la misma consulta de recordatorios con view=commitments, sin temporizadores nuevos. Separa tarjetas, préstamos, otras obligaciones por pagar, pagos netos del mes calendario y saldos sin programación. Vencidos y próximos siete días pueden solaparse con el mes. Importes por espacio en moneda nativa. Los préstamos otorgados a terceros no son deudas del hogar. El límite de grupos sigue impidiendo mostrar totales parciales.
- Guía, personaje y ayudas por campo en español e inglés. Pruebas locales con saldos sintéticos, confirmación, reversión, cuota 26 y desembolso con calendario. Ensayo aislado de migraciones con 326 interrupciones, 40 tablas previas y 4.413 filas conservadas. Ningún cambio en D1 remoto o el Worker. Tras autorización, respaldar y restaurar antes de aplicar 0062 y publicar.

## Caja móvil, saldos de clientes y proveedores familiares · 0063–0066

Entrega en Git sobre la reforma de créditos de `523f9cf`. Sin publicación ni operaciones en D1 remoto. [Guía de caja y compras](guia-caja-compras.md) y [primer turno en siete capturas](guia-primer-turno.pdf). Datos sintéticos.

| Parte | Función y control | Comprobación |
|---|---|---|
| Caja móvil | Selección de caja, atención cobrada, otro ingreso, egreso, cálculo mixto y cierre. Filtros para editar permisos sin quitar asignaciones ocultas. | `check-cashier-quick`, `check-cashier-filters` |
| 0063 | Atenciones sin cobro y prepagadas con motivo, autorización, fecha, observaciones y anulación auditable. Conteos separados de importes, desglose en cortes y supervisión. | `desk-events`, `cash-cut-free-visits`, `check-free-visit-cuts` |
| 0064 | Vinculación explícita de proveedor familiar, ficha opcional compartida para titulares, precios por producto y presentación, comparación con envío y selección al registrar el egreso. | `supplier-directory`, `check-supplier-directory` |
| 0065 | Cambio por devolver, devolución efectiva hoy y aplicación parcial o total en la caja de origen. El pasivo no aumenta ingresos. No se archiva la caja con saldo pendiente ni se admite un saldo histórico negativo. | `desk-events`, `check-desk-guide` |
| 0066 | Un egreso pagado puede recibir hasta 20 artículos distintos del mismo rubro. El gasto y las existencias se confirman o revierten juntos. | `desk-events`, `check-supplier-directory` |

- Para cada cambio de formulario se revisan los textos ES/EN, el signo **?**, la ruta con los permisos del usuario y los ejemplos de la guía. Si cambia el recorrido se renuevan las capturas mediante `GUIDE_SHOTS=/ruta/local node scripts/check-desk-guide.mjs` con datos ficticios. Verificar el PDF antes de compartirlo.
- Pruebas locales con `npm run check`, `npm test` (429 aprobadas), `npm run smoke:desk` (cinco recorridos añadidos a CI), guías de inicio y corte, actualización de recursos, validación de PDF/Excel y compilación local en seco. El ensayo hasta 0066 verificó 358 interrupciones, 40 tablas previas y 4.413 filas sin alteraciones. En la revisión se corrigieron declaraciones duplicadas de vencimientos en agenda. El turno simulado con 40 recibidos, 4 devueltos, 6 canjeados en un nuevo servicio de 20 y una cortesía cerró en 50 sin diferencia.
- Alcance de esta entrega con conexión en la web. Los vales requieren pago simple en efectivo y acceso a la caja con ingresos. No se habilitaron estos flujos nuevos en Telegram ni en la cola desconectada. La recepción conjunta es para compras pagadas y recibidas. No sustituye una orden a crédito ni una entrega parcial.
- Siguiente control tras autorización de publicación. Revisar migraciones pendientes desde 0062, respaldar D1, verificar la restauración aislada, aplicar en orden solo las pendientes y comprobar en el piloto con una familia de prueba. Validar en dispositivos físicos antes del uso operativo. Esta entrega no cambia por sí sola el estado de aceptación de los hitos.

### Piloto actualizado · 29 de diciembre de 2026 UTC · migraciones 0062–0066

- Publicación autorizada de créditos, compromisos, caja móvil, atenciones sin cobro, cambio a favor, proveedores, recepción de inventario, informes y ayudas. El Worker `sistema-control-finansas-piloto` atiende el 100 % con la versión `b945070a-e7ee-4607-a0ba-5bac9b9b3ad8` y código `a38944e5bd12cc9f5b08045792d71d6cc50f5f64`. Se comprobaron las siete vinculaciones de secretos, sin registrar valores. Financiación y comandos de Telegram conservan sus indicadores activos.
- Incidencia resuelta antes de migrar. La primera prueba local con Wrangler detectó que 0065 superaba los cinco términos por consulta compuesta de D1. Se separaron las partes de la vista de apuntes y del calendario del corte. La regresión en `tests/test_upgrade.py` impone ese límite al instalar el esquema y preparar el corte. Verificados cuatro ensayos de actualización, 358 puntos de interrupción, 429 pruebas de Node, cinco recorridos de caja y compras, configuración y compilación en seco. El Worker anterior `2f64e02` superó el ensayo local con el esquema 0066.
- Respaldo privado con SHA-256 antes de migrar, restauración aislada, ensayo y comparación con la segunda exportación posterior. Se conservaron las 4.671 filas originales de 75 tablas. Integridad, referencias, monedas y esquema verificados. D1 en 0066 sin migraciones pendientes.
- Comprobación remota tras la propagación. Salud y D1 correctas, SHA exacto, manifiesto y 122 archivos coincidentes, rechazo anónimo. Inicialmente hubo recursos en propagación y dos esperas agotadas del controlador. La repetición completa de la PWA pasó en Chromium a 390 px en español y 1024 px en inglés con desconexión simulada, reintento y caché anónima vacía.
- Acceso sintético por contraseña y TOTP, corte de siete días con siete atenciones de prueba ya existentes. En la repetición se validaron también las listas de atenciones sin cobro y vales en la caja asignada, denegación para otra caja y para el directorio privado de proveedores. Sesiones revocadas sin crear movimientos financieros. Las pruebas en teléfonos físicos siguen a cargo de los usuarios. Las nuevas operaciones de saldos y recepción conjunta requieren la web con conexión.

### Telegram · respuestas y menús privados · 29 de diciembre de 2026 UTC

- El filtro del webhook descartaba saludos y preguntas antes de interpretar el mensaje. Corregido en `bc098d4`. Se admiten variaciones de consultas, registros y saludos. El teclado muestra acciones según permisos, selección por nombre, seis períodos de resumen, métodos de pago y confirmación individual. Se mantienen comandos previos, límites de vigencia, aislamiento, deduplicación y revisión del borrador. Sin IA, consultas programadas ni nuevos servicios. Guías en [Telegram](telegram.md) y [uso familiar](guia-familiar.md).
- Publicación autorizada de `8d2de5760f6b513bcca631f8238563e3347933a9` en [sistema-control-finansas-piloto](https://sistema-control-finansas-piloto.mundo-aventuras-saber.workers.dev/), versión `e228341b-d8f0-4de1-a3c3-3a25787e6d08` al 100 %. Sin migraciones pendientes, sin cambio de token ni datos financieros de prueba en el piloto. Se conservaron los siete nombres de secretos.
- Pasaron la configuración y compilación en seco, `npm run check`, 433 pruebas de Node incluidas 44 de Telegram, el recorrido del webhook con Wrangler y D1 aislados, el perfil simulado de Telegram en Chromium y las guías iniciales en ambos idiomas. Se corrigió el entorno de prueba local que omitía el archivo de créditos compartido. Un ensayo adicional de 20 frases con cuatro prefijos y tres terminaciones clasificó las 240 variantes previstas. Esto no mide comprensión universal.
- Verificación remota de SHA, D1, manifiesto y 122 archivos publicados. Webhook sin secreto rechazado con 403 y vínculo anónimo con 401. PWA en Chromium a 390 y 1024 px con desconexión simulada, reintento y caché anónima vacía. No se enviaron mensajes a usuarios. Queda por comprobar la entrega en el chat privado con un saludo nuevo.
- El recorrido general de Chromium detectó dos expectativas antiguas de la guía. Ahora comprueba las tres preguntas de atenciones, incluido el control sin costo, y los cuatro pasos de cobros con cambio a favor y canje. La repetición completa de `npm run smoke:browser` pasó en una copia sintética aislada. El ajuste posterior a la publicación solo afecta a pruebas y documentación.

### Telegram · cambio de perfil · 29 de diciembre de 2026 UTC

- Un intento de vincular el mismo chat con otro usuario se descartaba sin aviso. Ahora un enlace válido abierto en un chat privado ya vinculado explica cómo cambiar de perfil, sin identificar al otro usuario, entregar un código ni transferir permisos. Se mantiene un único vínculo activo por chat. Se actualizó Mi Telegram, la ayuda y la [guía de cambio de perfil](telegram.md#cambiar-de-usuario-en-el-mismo-teléfono).
- Publicación autorizada de `9fadec21d94dc542822120b4fba4e78ff43b9ac1` en [sistema-control-finansas-piloto](https://sistema-control-finansas-piloto.mundo-aventuras-saber.workers.dev/), versión `dfaa8772-235f-44a9-bd27-62e52f2f44da` al 100 %. Sin migraciones, con los mismos siete nombres de secretos. Sin cambios en el token del bot.
- Pasaron la compilación en seco, `npm run check`, 434 pruebas de Node incluidas 45 de Telegram, la simulación local con D1 y Wrangler, primeros pasos y el recorrido completo de Chromium. Prueba con dos usuarios sintéticos de conflicto, desvinculación explícita y nuevo vínculo sin permisos heredados. Verificación remota de SHA, D1, manifiesto, 122 archivos y PWA en dos tamaños. Rechazo del webhook sin secreto con 403 y del vínculo sin sesión con 401. La entrega del aviso de conflicto se probó en simulación.

### Recepción compartida · apertura por conteo físico · 29 de diciembre de 2026 UTC

- El responsable configura una recepción por proyecto y una cuenta exclusiva de gastos generales. El personal necesita todas las cuentas incluidas. Las cajas independientes conservan sus cortes. La apertura, el relevo, las entregas y el cierre físico se registran con conexión, fecha efectiva, hora y usuario. Los avisos internos muestran entregas y diferencias. El motivo queda en el detalle.
- El único importe de apertura es el total contado. Se compara con el último cierre de recepción aunque hayan pasado días. Si ayer se contaron 25 y hoy se cuentan 75, quedan 75 en custodia, una variación de 50 y cero ingresos por la apertura. El motivo depende del signo. Para Otro motivo y registros tardíos se exige explicación. Se descarta la entrada experimental por incremento.
- [Guía móvil de siete páginas](guia-recepcion.pdf), recorridos ES/EN, preguntas del personaje y ayudas de campo. Telegram orienta hacia la recepción de la aplicación. El recibo PDF y Excel distingue el saldo anterior, el motivo, el total de apertura y los movimientos del turno.
- Verificación local con datos sintéticos. Pasaron 443 pruebas de Node, comprobaciones estáticas, compilación en seco, ensayo de actualización hasta 0067 con 369 puntos de interrupción y 4.413 filas anteriores, y apertura con Worker y Miniflare D1. El recorrido Chromium de recepción reproduce 75 + 15 en efectivo − 5 de gasto general − 10 entregados = 75. Se verificaron el PDF y el Excel con lectores independientes. Se corrigió antes de guardar una omisión del botón de confirmación detectada en la prueba móvil.
- Sin despliegue remoto. Antes de habilitar el piloto se requiere el respaldo y ensayo de restauración, aplicar la migración 0067 y publicar el Worker con sus recursos. La primera apertura requiere conteo físico. No se infiere el saldo del cajón compartido sumando cierres históricos individuales.

### Recepción · reparto del cierre y revisión del titular · 29 de diciembre de 2026 UTC

- Código y guía en `40181e2d5ee4fcd8c2d811f7a7a40f54bdc7bcd8`. La migración 0068 amplía 0067. El cierre distingue dejar todo, reservar un fondo o entregar todo. La apertura propone el fondo, permite confirmar el conteo o cambiarlo y requiere escribir el total si hubo desacuerdo. El fondo y los retiros no generan ventas ni gastos.
- Al entrar o sincronizar el proyecto, Caja por revisar muestra el último pendiente ajeno. En Recepción se revisan las aperturas, los fondos, los retiros y los cierres. El titular o administrador familiar distinto del autor confirma, registra desacuerdo o precisa la cantidad. Un retiro del propietario antes de abrir se calcula por diferencia. Sin cambios en los permisos del supervisor de lectura ni del administrador de plataforma. No se añadieron consultas periódicas.
- El registro conserva ambos usuarios, fechas, propuesta, importes recibidos y notas. Las diferencias requieren explicación. La primera respuesta es definitiva. No se supone que el dinero rechazado se devolvió al cajón ni se reescribe una apertura previa. [Guía de nueve páginas](guia-recepcion.pdf), [instrucciones](guia-caja-compras.md), ayuda ES/EN, Telegram y recibos PDF y Excel actualizados.
- Verificación local con datos ficticios. Worker y D1 local pasaron el cierre de 325 con 40 de fondo y 285 recibidos, seguido por una apertura de 40 sin ingresos. En Chromium se simularon dos sesiones y la sincronización de los avisos. Se comprobó una entrega de cierre de 35, fondo de 40 y un desacuerdo en la entrega de 10 durante el turno. Se verificaron PDF y XLSX con lectores independientes.
- El primer recorrido general usó una base temporal que se había instalado antes de terminar la vista SQL de 0068. El recurso de avisos devolvió 500. Se repitió el recorrido completo con una base local limpia y el esquema final, sin errores. El ensayo de actualización y restauración verificó 379 interrupciones y 4.413 filas previas. Una prueba adicional conservó una entrega ya confirmada de 0067.
- Pendiente de publicación. Sin cambios en la base remota. Antes de habilitarlo, respaldar y comprobar restauración, aplicar 0067 y 0068 en orden y publicar Worker y recursos juntos. La guía refleja la nueva versión.
- Pasaron las 449 pruebas de Node, las comprobaciones estáticas, la compilación en seco y los recorridos locales de caja y navegador. Sin pruebas con teléfonos físicos ni datos de la familia.

### 2026-12-29 · Cobros corregibles y códigos de consulta · 0069

- Recepción y Atenciones permiten cambiar métodos, devolver todo o reprogramar una atención pagada del día, antes del cierre. El motivo y el historial quedan registrados. Las facturas vinculadas y los saldos relacionados impiden la devolución y el cambio de método. Hace falta verificar manualmente las facturas externas.
- Códigos de consulta guarda anotación y referencia al reprogramar. Búsqueda de pendientes de todas las cajas y rubros autorizados en el proyecto. El uso confirmado sale del listado y conserva el pago y la trazabilidad. Una anulación del uso por el titular vuelve a habilitarlo. El servicio no se suma dos veces a los cortes.
- [Manual móvil](guia-cambios-atenciones.pdf), ayudas por campo y recorridos ES/EN. La búsqueda es a demanda, con conexión. Sin escritura en agendas, bancos o facturadores externos.
- Corregidos los tres fallos iniciales de compatibilidad del detalle de cortes y el tipo del cursor. Pasaron npm run check, 454 pruebas de Node, smoke:desk, el recorrido local en D1 y el ensayo de actualización con 391 interrupciones y 4.413 filas sintéticas intactas. Copia privada anterior restaurada y tres migraciones ensayadas sin alterar las filas originales. No se realizaron cobros reales.

### 2026-12-29 · Cerrar una reprogramación sin atención · 0070

- Titulares y administradores familiares pueden descartar un pendiente con motivo conservando el ingreso o registrar la devolución total por los medios originales. Se admite el reintegro posterior a un descarte desde el día del cobro. La aplicación no descarta automáticamente por antigüedad.
- El cierre sin atención no crea visitas. La salida queda en su fecha efectiva, sin cambiar un cierre anterior. Las referencias permiten cotejar el reintegro con la gestión de facturación externa. Las devoluciones parciales, por otro medio o en una jornada cerrada quedan fuera de este flujo.
- Se comprobaron los dos perfiles en pantalla móvil emulada, el canje único, el retiro de pendientes, la salida al día siguiente y la conservación del ingreso tras el descarte. Las 456 pruebas de Node, el chequeo estático, las operaciones locales con D1 y el ensayo de 403 interrupciones con 4.413 filas intactas pasaron. [Guía actualizada de siete páginas](guia-cambios-atenciones.pdf).

### 2026-12-29 · Piloto publicado · Recepción y gestión de cobros

- Worker `sistema-control-finansas-piloto`, SHA `03b454c4f6d9f72abf8f004bb71cf09bdf69339a`, versión Cloudflare `14efc923-f4c5-4a94-b1e4-8d4c6ad314d3`. Se aplicaron 0067 a 0070 en orden. Sin migraciones pendientes. Los nombres de secretos existentes se conservaron.
- Exportaciones privadas con SHA-256 antes y después. Restauradas y comparadas con el resultado esperado de migrar la primera copia. Sin diferencias en las 80 tablas originales ni en sus 4.728 filas durante la migración. Verificadas integridad, divisas, claves foráneas, esquema y datos posteriores. Sin importar datos de demostración en el piloto.
- Pasaron la versión candidata y el Worker anterior `9fadec21d94dc542822120b4fba4e78ff43b9ac1` con el esquema nuevo en local. También pasaron smoke:desk, smoke:browser y el ensayo de actualización de recursos. Se comprobaron páginas de 30, 30 y 5 pendientes, aislamiento, carrera entre canje y reintegro y lectura independiente de PDF y Excel de pago mixto sin notas privadas.
- Remoto tras propagación. Salud con SHA exacto y D1 disponible, manifiesto y 125 archivos comprobados. Usuario sintético existente con contraseña y TOTP, pendientes y cobros HTTP 200, caja ajena 404, cortes de 1, 31, 93 y 366 días, sesión revocada. Sin movimientos financieros de prueba en remoto.
- Chromium requirió cargar la CA configurada del entorno en un perfil efímero. Sin desactivar TLS, pasaron la PWA publicada en español a 390 px e inglés a 1024 px, desconexión simulada, reintento, ausencia de datos privados en Cache Storage y denegación anónima. Queda la validación de uso en dispositivos físicos por el equipo.

### 2026-12-30 · Liquidaciones por atención y guía de análisis

- Titulares y administradores pueden revisar semanas o fechas, detallar costos de cada servicio, aprobar, pagar parcialmente y registrar anticipos. Los egresos anteriores se vinculan. El siguiente período respeta lo aprobado. Se conserva la estimación mensual.
- [Guía ilustrada](guia-honorarios.pdf), [guía familiar](guia-familiar.md) y [contrato de liquidaciones](contratos-locales.md). La ayuda del programa incluye cómo encontrar los gráficos por rubro.
- El recorrido móvil genera PDF y Excel y comprueba el saldo. La prueba D1 local cubre al titular sin asistente con apertura de 25, cobro de 60, anticipo en efectivo de 5, transferencia de 10 y cierre de 80. Datos sintéticos en entornos desechables.

### 2026-12-30 · Piloto publicado · Honorarios y gráficas

- Worker `sistema-control-finansas-piloto`, SHA `4b6a7ab905fceb1fcc3151e6e3da4bc4143518b3`, versión Cloudflare `d73654d6-c321-4857-8deb-350a25a2221c`. Se aplicó solo 0071. D1 al día y nombres de secretos conservados.
- Se restauraron dos exportaciones privadas con SHA-256. Coinciden las definiciones previstas y las 4.745 filas de las 84 tablas originales. Integridad, monedas y claves foráneas verificadas.
- Pasaron 460 pruebas, check, smoke:desk, smoke:browser, smoke:fees, check-fees-d1, la actualización de la aplicación, el ensayo de 421 interrupciones y la versión anterior con el nuevo esquema. PDF leído con pdftotext y Excel con openpyxl. Ejemplo sintético con honorario de 23, transferencia de 10 y pendiente de 13.
- Remoto con SHA exacto, D1 disponible, manifiesto y 126 archivos verificados. La cuenta sintética de caja con contraseña y TOTP consultó cortes de 1, 31, 93 y 366 días. Se comprobó el aislamiento de otra caja y el rechazo de la ruta de liquidación. Sesión revocada. Sin asientos de prueba remotos.
- PWA en Chromium a 390 px en español y 1024 px en inglés con desconexión simulada, reintento y protección del acceso anónimo. Queda la comprobación física de los usuarios. La liquidación y el pago requieren conexión. Las aprobaciones son definitivas y el egreso se registra en la caja profesional.

### 2026-12-30 · Lectura de PDF y Excel

- Se rediseñó el generador común del navegador. PDF con tablas medidas, secciones, cabecera de continuación, importes alineados, contraste y paginación. Excel con filas alternas, alturas y anchos adaptados, formatos por precisión y, en tablas filtrables, fila y columna inmovilizadas y repetidas en impresión.
- Liquidación aprobada con honorarios, abonos y pendiente del corte separados del acumulado de la caja. Desglose por servicio, costos y pagos con fecha y método. Las referencias unen las hojas. El borrador se identifica como estimación. Se actualizó Ayuda en ambos idiomas y la guía familiar.
- Ajustes específicos en cierres, cortes, recepción, resumen mensual, informes por rubro, consolidación, balance, trabajo sin conexión y documentos fiscales. Los exportadores comparten los estilos. Sin nuevas dependencias ni cambios de esquema, operaciones, permisos o cálculos del diario.
- En la primera prueba de financiación una referencia de reverso se dividió al imprimirla en una columna estrecha. Ahora ocupa una fila propia y la prueba encuentra cada identificador exactamente las veces previstas. Los documentos ya descargados se conservan. Para obtener el nuevo diseño se debe descargar otra copia.

### 2026-12-30 · Documentos publicados y verificados

- Worker `sistema-control-finansas-piloto`, SHA `01c88bcee74a4474a5fd8c06b540c38a26f812fe`, versión de Cloudflare `dad8c4bc-d40a-4552-9e38-4c2bef84993d`. D1 disponible, sin migraciones pendientes ni aplicadas en este despliegue. Nombres de secretos conservados.
- Check, 463 pruebas sin fallos ni omisiones, prueba de actualización y simulación del despliegue correctas. Se probaron las descargas de caja, recepción, financiación, presupuestos, inventario, liquidaciones, cartera, informes generales y fiscales. Prueba anual de caja con 366 días y 2.196 cobros mixtos sin duplicados ni registros de la otra caja.
- Ejemplos sintéticos en Chromium con 23 USD de honorarios, 10 pagados y 13 pendientes, método y referencias coincidentes. Se comprobaron cálculos y tipos con openpyxl, paginación y márgenes con PyMuPDF y la impresión desde LibreOffice, incluido el ejemplo de 100 servicios. Sin validación física ni prueba en Excel de escritorio de Microsoft.
- Piloto con SHA exacto, manifiesto y 127 archivos del cliente comprobados. La cuenta sintética con contraseña y TOTP consultó los cortes de 1, 31, 93 y 366 días. Otra caja y la liquidación resultaron inaccesibles al cajero. Sesión revocada y cero asientos remotos de prueba. PWA en Chromium a 390 px en español y 1024 px en inglés, con fallo de conexión simulado, reintento y protección del acceso anónimo.

### 2026-12-30 · Desglose de Telegram, guía de caja y acceso a Gráficas

- La consulta por fecha efectiva podía mostrar cero aunque se hubieran ingresado movimientos retroactivos ese día. Ahora separa ambos grupos sin inflar el resultado. «Ingresos registrados el 20/12/2025 en Tienda Norte» busca por día de registro y conserva la fecha efectiva en cada línea. Desglose paginado de ingresos y egresos, seguimiento del período, barras por rubro en el chat y permisos verificados antes y después de la lectura. Sin notas, consulta periódica, servicios de IA ni cambios de esquema.
- Guía de caja, cálculo de entrega y consulta del turno y de hasta doce eventos propios de recepción. El chat explica cómo abrir, recibir turno, cerrar, corregir o registrar cortesías y cambio pendiente. Los movimientos de efectivo compartido siguen confirmándose en Recepción. Ayuda bilingüe en Finansas y [guía de Telegram](telegram.md).
- Menú → Gráficas en el primer nivel. Respeta los permisos del informe por rubro. Usa el período seleccionado o los 30 días iniciales y reutiliza el informe válido. Una consulta vacía muestra cómo cambiar las fechas. El diálogo no se abre si cambió el espacio o se abandonó el panel durante la carga.
- QA local en Chromium y Playwright (Browser plugin not available), con datos sintéticos. Menú móvil, escritorio, cambio de pestaña del gráfico, cierre y período vacío a 390 px. Reapertura en 1440 y 320 px sin lecturas adicionales del informe. Se observaron el 401 previo al ingreso y el 404 de financiación desactivada en la configuración local. Sin errores de JavaScript en el recorrido.
- Prueba fuera de línea con 1.000.000 de combinaciones del clasificador, 1.003 comprobaciones del recorrido y otras 2.000 consultas del perfil de caja. Es una prueba de reglas conocidas, no una medición de comprensión de conversaciones reales.
- El primer ensayo de invitación de personal recibió un 503 justo al recargarse el Worker local. Se repitió el recorrido completo sin editar durante el alta. Ambos registros respondieron 201 y pasaron el acceso delegado, los controles por rol y las descargas. En otra prueba se buscaba una fila de diez solo en la primera página de ocho. La comprobación ahora recorre ambas páginas. Se verificaron aparte 1.000 rubros en 125 páginas, ajustes negativos y totales en cero.
- Telegram local con D1 desechable, teclado interactivo, apertura y cierre guiados, entrega calculada, métodos mixtos, selección de cajas, confirmación sin duplicados, desglose por fecha, barras por categoría y revocación de permisos. Sin entregas a usuarios reales. Prueba de actualización de PWA con archivo dañado, reversión y borrador preservado.

### 2026-12-30 · Publicación de Gráficas y Telegram comprobada

- [Piloto de Finansas](https://sistema-control-finansas-piloto.mundo-aventuras-saber.workers.dev/), SHA `7c2c1590cd32ee0524a53aafd7a363691e7eb336`, versión Cloudflare `9ce8ef5c-5193-4b23-b4e9-3025fa7e536b`. Simulación correcta, arranque informado de 6 ms, D1 disponible, sin migraciones pendientes ni aplicadas, nombres de secretos conservados. El arranque no mide el consumo de CPU por petición.
- `npm run check`, 469 pruebas aprobadas sin omisiones, simulación de preguntas, webhook local, actualización del cliente y prueba de navegador completas. Las doce opciones de gráficos del chat en ES/EN y tres formatos de fecha se probaron por separado con perfiles sintéticos.
- Verificación pública de versión exacta, manifiesto, 127 archivos y rechazo anónimo. PWA publicada a 390 px ES y 1024 px EN con desconexión simulada y reintento. Ingreso remoto de caja con contraseña y TOTP, comprobación de cobros, caja ajena oculta y honorarios denegados. Cero asientos remotos de prueba, sesión revocada. El webhook publicado rechazó una solicitud sin credenciales con HTTP 403. La entrega a un chat real queda sin verificar.
