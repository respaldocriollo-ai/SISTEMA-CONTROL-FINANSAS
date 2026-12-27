# Reintentos del conector de facturación v1

La aplicación solo acusa recibo de una entrega completa. Una respuesta 202 no significa que se haya importado, conciliado o contabilizado. El proveedor debe conservar el lote y el identificador de entrega hasta recibir la respuesta.

## Qué hacer según la respuesta

| Respuesta | Acción del emisor |
| --- | --- |
| 202 | Terminar el envío. Un reintento idéntico devuelve el mismo acuse, incluso después de la revisión. |
| 422 `DELIVERY_SEQUENCE_PENDING` | Falta la emisión o una versión anterior en la historia importada de al menos un comprobante. Esperar a que se importe esa versión, luego reenviar el mismo lote. |
| 422 `INVALID_DELIVERY` | Corregir los datos antes de intentar de nuevo. |
| 409 `DELIVERY_CONFLICT` | Revisar referencias, versiones y contenido previamente aceptado. No cambiar el identificador para forzar una segunda entrega. |
| 429, 5xx o pérdida de conexión | Conservar el identificador y el contenido. Aplicar esperas crecientes con un máximo de intentos y escalar a revisión si persiste. |

Cada reenvío se firma con la hora actual y los bytes exactos que se enviarán. La ventana de autenticación es de cinco minutos. La espera de una versión anterior puede requerir revisión humana. Evitar ciclos automáticos de consulta. Si se descartó el antecedente o se superó el plazo operativo, remitir el caso al responsable del proyecto.

## Ejemplo operativo

1. El proveedor manda un pago de versión 2 antes de la emisión. La respuesta es 422 con `DELIVERY_SEQUENCE_PENDING`. El servidor no reserva el identificador, no agrega el lote a la cola ni acepta otros documentos de ese lote.
2. La emisión de versión 1 entra en la bandeja. Hasta que se importe por el flujo de revisión, el pago sigue pendiente en el emisor. Una entrega en cola no sirve como antecedente.
3. Tras la importación, el proveedor reenvía la versión 2 con el mismo identificador de entrega. Si el lote pasa todas las validaciones, la respuesta es 202. Dos intentos simultáneos idénticos generan un solo elemento en la cola.

Dentro de un lote se admite otro orden si todas las versiones son consecutivas al ordenar por documento y versión. Un salto en la secuencia no revela identificadores, importes ni datos de terceros. Un antecedente bajo otra familia o terminal no habilita la entrega. Mantener credenciales independientes por conexión y rotarlas al cambiar de ámbito. El conector no reintenta por el proveedor ni crea movimientos en el diario.

## Verificación local

Ejecutar `node --test tests/invoice-connector.test.ts`. La prueba emplea SQLite en memoria, solicitudes sintéticas y claves efímeras. Verifica reintentos en paralelo, rechazo atómico de lotes mixtos, aislamiento de dos familias con iguales referencias comerciales y ausencia de asientos automáticos.
