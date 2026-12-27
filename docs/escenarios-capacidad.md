# Estimar el consumo diario de Finansas

Usar Python 3.11 o superior. El cálculo es local. No se conecta a Cloudflare, no lee credenciales y no crea usuarios ni movimientos.

```sh
python3 scripts/estimate-capacity.py scripts/fixtures/volume-example.json
```

Para simular otra operación copiar el JSON de ejemplo fuera del repositorio. Utilizar únicamente conteos agregados y evitar nombres de cuentas o personas.

| Campo | Uso |
|---|---|
| boxes | Número de cajas activas en el día |
| perBox | Solicitudes por caja para cada ruta de lectura |
| shared | Solicitudes del conjunto, por ejemplo informes generales del propietario |
| otherUsage | Consumo total adicional en solicitudes del Worker, filas leídas y escritas en D1. Incluir el resto de la cuenta compartida y operaciones sin modelar como sesiones, escrituras, importaciones, descargas de cortes y reintentos |
| reservePercent | Porcentaje entero de cada límite que se desea mantener libre |

Las 19 etiquetas de lectura y sus mediciones figuran en [la tabla del piloto](capacidad-e669ec1.md). Para cada ruta se toma el mayor promedio observado de filas por solicitud, redondeado hacia arriba. Una pantalla puede hacer varias solicitudes. Al descargar otra copia de un archivo ya generado en memoria no se vuelve a cargar el informe. La consulta del corte anual de 366 días con una atención diaria hizo 27 solicitudes y leyó 9 063 filas en el piloto e669ec1. Si se añade ese caso al ejemplo, sumar esos importes una sola vez por consulta anual a otherUsage.

Los valores de ejemplo son hipotéticos. Cuatro cajas generan 120 lecturas HTTP entre todas y 81 674 filas leídas. Con el uso adicional propuesto, el escenario suma 10 120 solicitudes, 581 674 filas leídas y 15 000 escritas. El margen del 25 % en el ejemplo es configurable. Cada saldo remaining es la diferencia frente al límite reducido por el margen. Una cifra negativa significa que habría que revisar el escenario. Se devuelve estado 2 si no cabe o la entrada es inválida.

La estimación utiliza los [límites de referencia](cloudflare.md) del plan gratuito. No determina el plan contratado, la capacidad restante real, el costo de Durable Objects, el almacenamiento ni la CPU por operación. La densidad de movimientos, el período y los índices cambian el consumo. Repetir las sondas antes de extrapolar a otras cargas. No se aprueba la salida por el resultado de una simulación.

## Comparar la siguiente versión

Con `python3 scripts/estimate-capacity.py scripts/fixtures/volume-example.json --previous` se utiliza la [medición de 21 rutas](capacidad-1a737a5.md). La salida identifica la tabla usada en evidence. El escenario admite además las claves workpaper y portfolio. Una consulta anual de doce meses del papel de trabajo y su posterior descarga implican 24 solicitudes al revalidar los doce meses. Medir otra vez con el volumen previsto antes de planificar el lanzamiento.

## Piloto 00d7758

Con `--base-00d7758` se utiliza [la tabla de diciembre](medicion-00d7758.md). El ejemplo arroja 10 120 solicitudes, 581 722 filas leídas y 15 000 escritas. El corte anual sintético de baja densidad consume 27 solicitudes y 9090 filas adicionales si se incluye manualmente en otherUsage.

El campo perBoxIncrement muestra lo que agrega una caja idéntica en lecturas. readOnlyBoxCeilingAtFixedOtherUsage calcula hasta cuántas cabrían aritméticamente manteniendo fijos los consumos compartidos y adicionales. Si esos consumos ya agotan el margen y exceden el presupuesto, devuelve cero. Si ninguna lectura depende del número de cajas y el consumo fijo cabe, devuelve null. El resultado de 166 en el ejemplo excluye el crecimiento de escrituras, sesiones, usuarios simultáneos y tamaño del diario. No usarlo como aforo operativo.

## Cajas con actividad adicional

Para que el modelo incluya operaciones que se repiten por cada caja, añadir al objeto JSON un campo opcional como el siguiente. Las cantidades son hipotéticas.

```json
"additionalPerBox": {"requests":100,"rowsRead":200,"rowsWritten":30000}
```

Mover esos consumos fuera de otherUsage para evitar duplicarlos. Registrar filas de D1, incluidos índices, y no confundirlas con la cantidad de ventas. El cálculo multiplica los tres valores por las cajas activas. En este modo modeledBoxCeiling sustituye al límite de solo lecturas. limitingResources indica qué recursos se agotarían primero, incluidos empates. Si no hay estimación de escrituras por caja, omitir el campo y mantener explícita esa limitación. Los ensayos SQLite locales por sí solos no permiten estimar los índices cobrados por D1.

## Consumo diario observado del piloto

Con la sesión de Wrangler activa según [operación](operacion-cloudflare.md), ejecutar `python3 scripts/pilot-days.py --days 1 --end 2026-12-26`. Acepta hasta siete días contiguos completos según la retención de Cloudflare. Por defecto termina en el último día UTC que cerró hace al menos quince minutos. Si faltan contadores, reducir el intervalo y revisar la disponibilidad. El script rechaza series incompletas y nunca sustituye con cero una ausencia de datos.

| Día UTC | Solicitudes | Errores | Filas leídas | Filas escritas | CPU p95 ms | Máxima ms | Revisar |
|---|---:|---:|---:|---:|---:|---:|:---:|
| 2026-12-26 | 1078 | 0 | 493822 | 3569 | 7.718 | 15.946 | Sí |

Incluye todas las operaciones del piloto y versiones de ese día. La señal de revisión se activa ante errores, p95 de al menos 7 ms, máximo superior a 10 ms o alcanzar límites diarios de referencia. El origen se filtra al Worker y D1 de Finansas. La tabla excluye los demás proyectos y no permite deducir la cuota disponible de toda la cuenta. Evitar contar dos veces estas lecturas al usar el simulador.

## Consumo de la cuenta compartida

El 27 de diciembre se habilitó la consulta agregada de solo lectura con la sesión existente de Wrangler. Ejecutar `python3 scripts/shared-usage.py 2026-12-27` desde la raíz con la configuración privada del piloto. Solo se consultan sumas de cuenta, sin dimensiones, usuarios ni nombres de otros recursos. El script usa la cuenta y base verificadas, rechaza respuestas incompletas y redirecciones, y conserva quince minutos para la llegada de contadores.

| Intervalo UTC | Workers | D1 leídas | D1 escritas | Solicitudes Durable Objects |
|---|---:|---:|---:|---:|
| 26 de diciembre de 2026, día completo | 1 871 | 1 608 970 | 6 009 | 36 |
| 27 de diciembre de 2026, hasta 21:34 | 5 227 | 3 093 691 | 3 326 | 100 |
| Margen aritmético del segundo corte frente a Free | 94 773 | 1 906 309 | 96 674 | 99 900 |

La métrica más utilizada en la segunda ventana fue D1 con 61,87 % de las filas leídas. Con un margen de planificación del 25 % quedan 656 309 filas antes del umbral de 3 750 000 en ese corte parcial. Son sumas adaptativas del API de analítica que incluyen al piloto. No sumar otra vez el piloto. Los recuentos de invocaciones pueden incluir eventos que se facturan de otra forma. Esto no comprueba la suscripción, almacenamiento, duración de objetos, consumo por llamada o capacidad futura. Para dimensionar el lanzamiento se necesitan los volúmenes diarios elegidos y una comparación con días completos representativos.

### Sensibilidad a la actividad de caja

Ejecutar `python3 scripts/estimate-capacity.py scripts/fixtures/volume-shared-example.json --base-00d7758`. El ejemplo añade doce cajas hipotéticas a la actividad ya observada hasta las 21:34 UTC del 27 de diciembre. Cada una registra 96 ingresos mixtos, dos reversos y un cierre, con 14 reintentos de ingreso, uno de reverso y uno de cierre. La parte de lectura usa la referencia publicada de 00d7758 para poder reproducir este cálculo. Las cifras del diario proceden del [ensayo con D1 local](amplificacion-diario.md). Se mantiene una reserva del 25 %.

| Recurso | Proyección acumulada | Margen tras la reserva |
|---|---:|---:|
| Solicitudes | 6 943 | 68 057 |
| Filas leídas | 3 360 193 | 389 807 |
| Filas escritas | 22 190 | 52 810 |

En journalPerBox, mixedIncome, reverse y close cuentan operaciones por caja. retryIncome, retryReverse y retryClose cuentan reintentos adicionales. No duplicar estos eventos en additionalPerBox. Usar additionalPerBox para incluir las consultas del corte, inicios de sesión y otras llamadas que el escenario no recoge. El cierre de un diario con más actividad puede leer muchas más filas que en la muestra de una sola venta. Esta proyección es una prueba de sensibilidad sobre una ventana incompleta. No acredita disponibilidad para el resto del día, número máximo de cajas, consumo del bot, límites de CPU o capacidad de producción.

### Cierre de 96 atenciones por caja

Con `python3 scripts/estimate-capacity.py scripts/fixtures/volume-shared-example.json --latest --dense` se aplican los máximos por operación del [ensayo de 96 atenciones](amplificacion-diario.md) y las lecturas de [fbc7904](medicion-fbc7904.md). Se conservan los reintentos del escenario, aunque el ensayo repite cada operación para verificar su comportamiento.

Para doce cajas hipotéticas se estiman 6 943 solicitudes, 3 409 721 filas leídas y 22 190 escritas. Quedarían 340 279 lecturas antes del margen del 25 %. El cálculo añade 49 528 lecturas frente al ejemplo previo. El diario añade 52 992 y la nueva muestra de calendarios resta 3464. La mayor parte de la diferencia corresponde a cerrar y repetir el cierre. El parámetro denso usa costos fijos medidos para este tamaño de diario, sin extrapolar el costo del cierre a otros tamaños.
