# Entrada de facturación externa

Reservar un módulo de integraciones independiente del núcleo y de Ecuador. Contífico y Alegra son candidatos, sin compromiso de proveedor. Se observó HTTP 401 sin credenciales en https://api.contifico.com/sistema/api/v1/documento/ y https://api.alegra.com/api/v1/invoices. Esto acredita que respondieron rutas protegidas, no el alcance por plan, el acceso a datos ni la disponibilidad de webhooks. La ficha oficial del SRI quedó sin verificar por timeout/403. No se enviaron credenciales ni se conectó una cuenta.

## Contrato inicial

Proveedor → conector por titular → bandeja de recepción → normalización → conciliación o borrador contable → aprobación/configuración de contabilización. Una conexión pertenece a un titular; un mapa explícito asigna establecimientos y puntos de emisión a proyectos. Identidad del titular se comprueba en el servidor. Si falta el mapa o no coincide el RUC, retener para revisión.

- Entrada por webhook verificado si el proveedor lo soporta; en su defecto, consulta incremental paginada con cursor y solapamiento para cambios tardíos. Importación manual por archivo como ruta alternativa. Primera integración unidireccional, sin modificar el facturador.
- Modelo común: proveedor, conexión, ID externo, clave fiscal si existe, emisor, establecimiento, tipo, número, estado, versión, fechas, moneda, líneas, bases, impuestos, retenciones y totales. Pagos referenciados por separado. Guardar solo datos necesarios; excluir contenido clínico y textos innecesarios.
- Dedupe por conexión/documento y clave fiscal por titular cuando aplique. Guardar clave de evento y versión. Conciliar con factura o cierre previo antes de publicar. Una factura a crédito crea cuenta por cobrar bajo reglas del libro; el cobro liquida esa cuenta, sin reconocer de nuevo el ingreso. Nota de crédito y anulación se registran como hechos vinculados y auditables.
- Credenciales en almacenamiento seguro, permisos mínimos, rotación y revocación. Reintentos acotados y reproceso con trazabilidad. Procesar lotes pequeños y medir cuotas del proveedor, CPU y escrituras D1. Un webhook confirma recepción durable antes de responder éxito.
- UI propuesta: Integraciones → Conectar → elegir titular → asignar establecimientos → simular importación → activar. Mostrar última sincronización, documentos sin asignación, discrepancias y pausa. Confirmar modo automático solo tras reconciliar una muestra sintética.

Antes de seleccionar proveedor: validar documentación oficial y plan, sandbox, autenticación, paginación, filtros por modificación, eventos, límites y documentos disponibles. Demostrar importación repetida, factura de otro RUC rechazada, nota de crédito, cobro asociado, ingestión por archivo y recuperación tras interrupción.
