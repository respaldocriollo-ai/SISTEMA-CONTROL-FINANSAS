# Amplificación de escrituras del diario

Ejecutar desde la raíz con Node 24 y las dependencias instaladas.

```sh
node scripts/bench-journal-writes.mjs
```

El ensayo usa el Worker real en proceso, una sesión sintética y SQLite en memoria con todas las migraciones locales. No abre una conexión de red ni necesita claves del piloto. Reutiliza la misma función de carrera que `node scripts/smoke-finance-pilot.mjs --local-journal`. Excluye la creación de cuentas, el inicio de sesión y las lecturas de verificación del contador de cada tanda.

## Resultado de referencia

Node 24.22.3 y SQLite 3.54.1. Se registra una atención histórica del 15 de febrero de 2025 por 10,00 USD, con 6,00 en efectivo y 4,00 por transferencia. Cada tanda envía tres solicitudes concurrentes idénticas con la misma clave. La segunda pasada conserva la base y las claves de la primera.

| Tanda | Solicitudes | Diario | Pagos | Avisos | Cambios totales |
|---|---:|---:|---:|---:|---:|
| Alta de la atención | 3 | 1 | 2 | 1 | 4 |
| Reverso | 3 | 1 | 2 | 1 | 4 |
| Reintento del alta | 3 | 0 | 0 | 0 | 0 |
| Reintento del reverso | 3 | 0 | 0 | 0 | 0 |

Las 12 solicitudes producen ocho inserciones lógicas. Las dos operaciones económicas quedan en el diario con sus respectivos desgloses. La fecha histórica justifica los avisos. El reverso conserva el original. El balance verifica seis apuntes, débitos y créditos por 20,00 USD cada uno y neto final cero.

## Qué se comprueba

Se toma la diferencia de `total_changes()` de la conexión entre la entrada de la primera solicitud de cada tanda y la última respuesta. Los disparadores temporales cuentan en JavaScript cada inserción, actualización y borrado por tabla, sin guardar filas de instrumentación. La suma debe coincidir con la diferencia. El ensayo falla si cambian las operaciones previstas, si un reintento altera datos, si devuelve un identificador distinto para la misma clave o si se descuadra el balance.

Las dos primeras líneas JSON las emite el ensayo compartido. El objeto final contiene la versión de SQLite y los resultados por tanda. Si se añade un nuevo registro de auditoría deliberadamente, revisar su coste antes de actualizar esta referencia y la aserción.

## Límites

Se mide la tanda completa porque las respuestas se solapan. Las promesas concurrentes usan una conexión SQLite local, sin simular varios nodos de Cloudflare. Los cambios lógicos no incluyen el mantenimiento de índices ni representan páginas físicas, consumo de CPU, lecturas, latencia de red o la métrica de filas facturables de D1. Los reintentos aún requieren autenticación y lecturas. No extrapolar el resultado a una jornada de operaciones puntuales, cierres previos o combinaciones de pago distintas. Para dimensionar el plan gratuito se necesitan mediciones separadas de las métricas del piloto.

## Contadores de D1 en Miniflare

Ejecutar `node scripts/bench-d1-journal.mjs` con Node 24 y dependencias instaladas. El ensayo prepara todas las migraciones mediante Wrangler local en una carpeta temporal, usa una sesión sintética y elimina la carpeta al salir. Ejecuta el Worker en el proceso de Node con el enlace D1 de Miniflare en loopback. No requiere configuración de cuenta.

Con Miniflare 5.20261216.0, cada solicitud se ejecutó por separado, en este orden.

| Solicitud | Sentencias | Filas leídas | Filas escritas |
|---|---:|---:|---:|
| Ingreso histórico de USD 10, 6 en efectivo y 4 por transferencia | 4 | 23 | 16 |
| Reintento del ingreso | 3 | 5 | 0 |
| Reverso del ingreso | 7 | 20 | 16 |
| Reintento del reverso | 4 | 7 | 0 |
| Cierre tardío de la caja con apertura y arqueo de USD 1 | 4 | 53 | 4 |
| Reintento del cierre | 6 | 59 | 0 |
| Total | 28 | 167 | 36 |

Se suman `meta.rows_read` y `meta.rows_written` de cada sentencia, incluidos los controles de acceso, excluyendo preparación y comprobaciones finales. Para recuperar metadatos de las consultas de primera fila, el adaptador ejecuta la sentencia una sola vez mediante `all()` y devuelve el primer resultado. El ensayo falla si falta un contador, se repite una escritura, cambia el recibo o el saldo de caja no cuadra. Se verifican dos movimientos, cuatro pagos y un solo cierre.

El mantenimiento de índices también consume escrituras. Para esta alta mixta D1 local informa 16 filas escritas frente a las cuatro inserciones lógicas de SQLite. Repetir el cierre consume más lecturas porque debe recuperar el recibo existente. El escenario usa un solo proyecto y un diario inicialmente vacío. El tamaño del historial, las consultas, las migraciones y la versión del emulador pueden cambiar el resultado. Las cifras no acreditan consumo remoto, facturación, CPU ni capacidad diaria disponible.

## Cierre con 96 atenciones

Ejecutar `node scripts/bench-d1-journal.mjs --dense` con D1 desechable. Cada atención tiene USD 6 en efectivo y USD 4 en transferencia. Tras dos reversos quedan 94 ingresos vigentes. El efectivo esperado y contado es USD 664, incluidos USD 100 de apertura. Las transferencias suman USD 376. Hay 98 asientos, 196 líneas de pago y un único cierre. Se repite cada solicitud con su clave original y se comprueban la respuesta y la ausencia de nuevas escrituras.

| Operación | Máximo leído inicial | Máximo leído al repetir | Máximo escrito inicial | Máximo escrito al repetir |
|---|---:|---:|---:|---:|
| Ingreso mixto | 24 | 5 | 16 | 0 |
| Reverso | 20 | 7 | 16 | 0 |
| Cierre | 2165 | 2267 | 4 | 0 |

El costo de lectura del cierre depende de la actividad. Repetir el cierre también vuelve a consultar el diario. Estos valores locales sirven para contrastar escenarios con `--dense`. No son cotas para otros volúmenes ni mediciones de CPU remota.
