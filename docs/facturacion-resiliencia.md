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

## Lotes acumulativos

Algunos proveedores reenvían la historia de la factura cada vez que registran una novedad. El conector distingue la recepción del lote completo de los eventos que aún hay que revisar.

Por ejemplo, si una emisión ya está en la bandeja de comprobantes pero su entrega inicial sigue pendiente de confirmación, el siguiente lote con la misma emisión y un cobro nuevo deja **solo el cobro** en la segunda revisión. La entrega inicial sigue en su posición y se confirma por separado. El usuario puede revisar la vista previa resultante antes de guardar. No se contabiliza ni se concilia nada automáticamente.

| Situación | Resultado |
| --- | --- |
| Antecedente importado idéntico y hechos nuevos | La cola reserva solo los hechos nuevos tras validar la secuencia completa. |
| Antecedente en cola sin importar | No cuenta como historia. Si el nuevo envío reclama el mismo evento pendiente puede recibir 409. Importar y revisar la primera entrega antes de reintentar. |
| Antecedente alterado, incluso en el reparto del pago | Se rechaza el lote completo, incluidos documentos adicionales que por separado serían válidos. |
| Primer envío con todos los eventos ya importados | Se conserva la posibilidad de marcarlo como importado sin guardar duplicados. |
| Reintento de una entrega aceptada o de un identificador alternativo ya reservado | Se compara la huella normalizada de todo el envío, aunque en la cola solo figurasen las novedades. |

Conservar el envío completo para los reintentos. No sustituir el lote por el subconjunto visible en pendientes al reenviar con el mismo identificador. La cola no es un archivo del mensaje original. Las versiones previas se verifican al insertar y siguen en el histórico inmutable. El máximo de 10 eventos y 16 KiB se aplica antes de separar novedades. No se omiten las comprobaciones de emisor, asignación ni proyecto.
