# Recepción opcional de comprobantes v1

El conector genérico recibe lotes firmados de **una sola conexión autorizada**. Se entrega apagado. No hay credenciales de un proveedor real ni integración homologada con un servicio comercial. No se invoca al SRI, no se modifican asientos, las obligaciones o las declaraciones y no se confirma automáticamente ningún comprobante.

## Revisión por una persona

1. La persona propietaria o administradora abre la bandeja del proyecto exacto. Las entregas pendientes están separadas de los documentos confirmados. Revisa emisor, terminal, facturas, fechas e importes.
2. Carga los eventos en la vista previa del importador manual. Comprueba el resultado y usa la confirmación habitual del importador. Si ya están los documentos, comprueba que los eventos coincidan.
3. Marca la entrega como confirmada. D1 lo permite únicamente si **todos** sus eventos normalizados figuran idénticos en la bandeja definitiva del mismo proyecto y asignación. Si el proceso se interrumpe tras importar, se puede retomar la confirmación sin volver a contabilizar nada.
4. Descarta una entrega si corresponde. La decisión conserva recibo, actor, estado y fecha. Descartar no borra comprobantes previamente importados. Una retransmisión idéntica de un lote descartado no lo reabre.
5. Los pagos, créditos o devoluciones que lleguen antes de estar disponible la historia requerida se rechazan. El adaptador debe reintentarlos tras confirmar los antecedentes o incluir en la misma entrega la secuencia completa cuando quepa.

## Configuración restringida del Worker

Aplicar primero la migración 0047. No guardar secretos en Git, en la aplicación cliente, en parámetros de URL ni en registros técnicos. Usar secretos del Worker específico, independientes de otros entornos.

| Variable | Uso |
|---|---|
| `INVOICE_CONNECTOR_ENABLED` | Solo el texto exacto `true` habilita el conector. Habilitar al final de la configuración. |
| `INVOICE_CONNECTOR_SECRET` | Clave dedicada de 32 bytes aleatorios, codificada en 64 caracteres hexadecimales. Compartir por un canal seguro solo con el adaptador autorizado. |
| `INVOICE_CONNECTOR_SCOPE` | Secreto JSON con exactamente los nueve campos de texto descritos abajo. |

La configuración contiene `connectionId`, `familyId`, `bookId`, `legalEntityId`, `assignmentId`, `issuerTaxId`, `currency`, `establishment` y `pointOfSale`. La asignación corresponde al último identificador de `book_legal_entity_events` del proyecto y familia por orden de inserción. Verificar que el titular siga vigente, que coincidan identificación y moneda, y que el punto no esté reservado a otro proyecto. El adaptador nunca determina estos permisos. Los códigos de establecimiento y punto admiten 1 a 32 caracteres ASCII alfanuméricos, guion o guion bajo y deben comenzar por un alfanumérico.

Al rotar la clave conservar el mismo alcance y el mismo identificador de conexión para mantener la deduplicación. Un nuevo alcance constituye otro espacio de entregas. Resolver los pendientes antes de reasignar un proyecto o sustituir el alcance. Desactivar la bandera corta la entrada y oculta los pendientes sin borrar el historial. No reutilizar claves entre conexiones. Para exposición pública añadir límites de tasa en el perímetro y supervisar CPU, escrituras y espacio D1. La protección local de cola no frena peticiones con firmas inválidas antes de llegar al Worker.

## HTTP de entrada

`POST /api/v1/integrations/invoices/v1` sin parámetros. Enviar JSON UTF-8 sin compresión, con `Content-Type: application/json`. El objeto raíz solo admite `events`, una matriz de 1 a 10 [eventos canónicos](facturacion-entrada.md), sin duplicados y con un máximo total de 16 KiB. Usar identificadores técnicos opacos. Excluir nombres, notas, adjuntos, datos de pacientes, información de tarjetas, identidades de clientes y datos internos de acceso. La validación de formato no verifica que un identificador técnico no encubra datos personales.

| Cabecera | Contenido |
|---|---|
| `X-Invoice-Timestamp` | Segundos Unix en 10 dígitos con tolerancia de 300 segundos en ambas direcciones |
| `X-Invoice-Delivery` | Identificador estable de entrega de 1 a 80 caracteres ASCII alfanuméricos, guion o guion bajo |
| `X-Invoice-Signature` | Prefijo `v1=` seguido de 64 caracteres hexadecimales minúsculos |

El emisor firma con HMAC SHA-256 y la clave **decodificada**. Concatena los bytes UTF-8 de la marca temporal, un punto, el identificador de entrega, otro punto y los bytes originales del cuerpo HTTP sin volver a serializarlo. Al reintentar con la misma entrega conserva el identificador y genera una marca temporal y una firma actuales. El Worker verifica con Web Crypto antes de procesar el contenido.

La respuesta 202 `{"accepted":true}` acusa recibo sin acreditar importación. El mismo identificador con distinto contenido normalizado da 409. Se deduplican cambios de orden de eventos, campos JSON y métodos de pago. Un identificador nuevo para el mismo contenido reserva solo el recibo. La deduplicación por huella corresponde al lote completo. Dos lotes distintos que reclaman eventos o referencias pendientes incompatibles no pueden quedar en cola simultáneamente. La validación comercial usa hasta 200 eventos entre historia confirmada y hechos nuevos.

- 400, 413 o 422 indican formato, tamaño o eventos inválidos.
- 401 indica firma, reloj o identificador de entrega inválido.
- 404 indica conector apagado, incompleto o fuera del alcance vigente.
- 409 indica colisión de referencias, versiones o entrega. Revisar antes de volver a enviar.
- 429 indica cola de 50 lotes pendientes o 60 identificadores nuevos en 60 segundos por alcance. Usar espera progresiva y no multiplicar identificadores.

## HTTP de gestión

`GET /api/v1/books/{book}/invoice-deliveries?familyId={family}&offset=0` requiere sesión de propietario o administrador. Devuelve `enabled`, `pending` de hasta cinco entregas y `nextOffset` o null. Cada entrega incluye un UUID interno, `receivedAt` en milisegundos Unix, terminal y eventos. Actualizar la lista desde el principio después de revisar. Para otros proyectos autorizados la lista aparece desactivada. No hay acceso para cajeros o lectores.

`POST` en la misma ruta requiere origen propio, sesión, `Idempotency-Key` y cuerpo JSON con `id` interno y `action` igual a `confirmed` o `discarded`. Un reintento idéntico devuelve el recibo 201. Ante 409 `DELIVERY_NOT_IMPORTED` revisar la importación. Ante `DELIVERY_CONFLICT` o `IDEMPOTENCY_CONFLICT` volver a cargar el estado antes de decidir.

La migración mantiene recibos y decisiones de solo inserción y libera los índices de pendientes al resolver. Conserva eventos normalizados y huellas, sin cuerpo bruto, firma ni clave. No hay purga automática del historial. No registrar payloads, secretos ni identificadores de negocio en diagnósticos. Ejecutar `node --test tests/invoice-connector.test.ts` en Node 24 para comprobar el contrato con datos artificiales y SQLite local.
