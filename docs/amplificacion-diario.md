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
