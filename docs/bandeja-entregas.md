# Entregas del facturador

El propietario o administrador abre **Entregas del facturador** dentro de la bandeja de comprobantes del proyecto autorizado. Si el conector está apagado, no se habilitan acciones sobre lotes. El proveedor no recibe datos al pulsar **Actualizar**.

## Identificar el lote

Cada tarjeta muestra la posición en la lista, la fecha y hora de recepción en la zona del proyecto y el número de eventos de cada tipo. El número de posición puede cambiar al actualizar. No identifica al documento fiscal. **Ver fechas e importes** permite distinguir lotes sin exponer claves técnicas, nombres ni números de factura en la lista. No sumes las emisiones y los cobros como si fueran ingresos diferentes.

1. Pulsa **Revisar lote**. Se reemplazará la selección de archivo actual. Revisa el emisor, el punto, los documentos y los importes antes de confirmar **Guardar en bandeja**.
2. Abre nuevamente **Entregas del facturador** y elige **Marcar como importado**. Si los eventos ya estaban guardados, basta con este segundo paso. Si falta alguno, la entrega sigue pendiente.
3. En **Conciliar cobros y devoluciones**, usa el día del pago. Contrasta los métodos e importes con el diario antes de vincular un asiento. Importar el documento o retirar la entrega no registra pagos ni concilia movimientos.

**Descartar lote** retira el pendiente sin borrar los comprobantes guardados ni revertir movimientos. Un reenvío idéntico no lo vuelve a agregar. Si no reconoces un lote, cancela la decisión y revisa la vista previa.

## Recuperarse de un fallo

- Si la importación o el descarte se verificaron y luego falló la actualización, **Actualizar** vuelve a consultar la cola sin repetir la decisión.
- Si el resultado no pudo verificarse, actualiza antes de volver a decidir. Si otro administrador cambió el lote, usa el estado actual. Una sesión vencida o un cambio de permisos requiere comprobar el acceso.
- Un lote rechazado por falta de versiones no aparece en pendientes. Importa primero los eventos anteriores y pide al proveedor que reenvíe el lote. Consulta [reintentos del conector](facturacion-resiliencia.md).
- Si necesitas soporte, informa de la hora y del tipo de error. Evita compartir documentos, identificadores y capturas de los importes.

La prueba local `node scripts/check-delivery-ui.mjs` intercepta el tráfico de Chromium y utiliza respuestas sintéticas en español e inglés.

## Reconocer una continuación

Si los eventos de una factura empiezan después de la versión 1, la tarjeta indica que continúa una factura ya importada. Esto puede ser un envío de novedades o un lote acumulativo al que el servidor retiró antecedentes idénticos. No se afirma que hubo un reenvío si no se conoce ese dato. En **Ver fechas e importes** se muestra la versión de cada evento.

La vista previa calcula el saldo con el historial anterior. Los contadores de eventos nuevos y repetidos se limitan a los que llegaron a revisión. Si ya estaban todos registrados, no hace falta volver a guardar. Usa **Volver a las entregas** después de revisar o guardar. La bandeja señala el lote correspondiente por su identidad, aunque otro lote haya cambiado el orden de las tarjetas. Si no aparece, revisa las siguientes páginas o actualiza. No confirmes un lote distinto por coincidir en importe o posición. Esa señal se conserva solo durante la revisión actual, sin guardar identificadores en el navegador.

## Descargar la cartera

La cartera muestra páginas de 25 documentos. **Descargar PDF** y **Descargar Excel** incluyen todos los documentos del filtro hasta 500. Por ejemplo, una descarga desde la tercera página de 51 documentos incluye los 51. Si hay más de 500, restringe el filtro antes de descargar. Al cambiar una página ya consultada, incluso si los importes totales se mantienen, se cancela la descarga y hay que consultar otra vez. Las páginas revisadas se comparan en memoria y se descartan al cambiar de período, filtro, acceso o proyecto o al cerrar la consulta.

`node scripts/check-delivery-ui-sequence.mjs` comprueba el recorrido con cambios de posición y eventos repetidos, la confirmación por teclado, ambos formatos desde la tercera página, un cambio de documento con totales idénticos y el límite de descarga en Chromium local a 320 px en español e inglés.
