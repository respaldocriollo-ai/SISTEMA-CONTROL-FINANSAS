# Evidencia local de reintentos de facturación

## Qué se corrigió

Dos confirmaciones simultáneas del mismo lote y clave podían terminar en una respuesta 201 y otra 409 aunque el lote ya estuviera registrado. La escritura era única, pero el segundo usuario de la misma sesión podía interpretar que falló y repetir la gestión. Se reprodujeron ambos órdenes de ejecución antes de modificar la ruta.

| Momento en que la segunda solicitud finaliza y confirma el lote | Respuesta anterior de la primera | Resultado verificado |
| --- | --- | --- |
| Después de leer el recibo inexistente y antes de consultar el historial | 409 INBOX_PREVIEW_CHANGED | 201 con el mismo recibo, un lote y un evento |
| Después de leer el historial y antes de comprobar referencias | 409 INBOX_REFERENCE_CONFLICT | 201 con el mismo recibo, un lote y un evento |

La ruta de confirmación hace una consulta adicional solo cuando encuentra uno de estos conflictos. Recupera el recibo si la familia, el libro, el actor, la clave y la huella canónica coinciden. La lectura verifica en la misma sentencia SQL que siguen vigentes la sesión, la cuenta, el rol de propietario o administrador, la moneda, el titular y la asignación. La misma clave con otro contenido devuelve 409 IDEMPOTENCY_CONFLICT. Ningún reintento se interpreta como una autorización para registrar asientos.

## Cómo comprobarlo

Con Node 24 y las dependencias instaladas, ejecutar `node --test tests/invoice*.test.ts`. El archivo `tests/invoice-http.test.ts` se puede ejecutar por separado. La referencia local registra 26 pruebas satisfactorias, incluidas nueve de HTTP.

El servidor efímero escucha en 127.0.0.1 y entrega la solicitud HTTP a worker.fetch. El adaptador conecta una SQLite en memoria con las migraciones del proyecto y sesiones aleatorias desechables. La prueba de concurrencia detiene una de las lecturas en una barrera hasta que otra solicitud completa la transacción. Las respuestas, la autorización y el almacenamiento siguen la lógica de la aplicación. Los otros casos verifican lo siguiente.

- Origen ajeno, sesión ausente, lector, personal de caja, otra familia, administrador revocado entre vista previa y confirmación, carga JSON truncada o demasiado grande.
- Titular o punto de venta incorrectos, moneda ajena, fechas inválidas, año bisiesto, emisión futura y vencimiento anterior a la emisión.
- Duplicados dentro del lote, reenvío en otro orden, otro actor y otra familia con los mismos identificadores. Una venta de 115,00 con cobro mixto de 60,00 mantiene 55,00 pendientes. La otra familia conserva su propio saldo.
- Revocación o reducción de permisos, suspensión de usuario y cierre de sesión entre la comprobación inicial y la lectura del recibo. Ningún caso devuelve el recibo anterior.
- El flujo documental deja sin cambios el diario, los vencimientos y los eventos financieros.

El alcance sigue siendo la **importación manual**. El ensayo no valida firma del proveedor, compatibilidad con un facturador comercial, entrega de webhooks, replicación o límites de D1 en Cloudflare. No requiere credenciales reales, enlaces externos ni datos de clientes.
