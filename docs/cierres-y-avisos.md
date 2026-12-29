# Cierre por caja, turno y proyecto

Para un cajón compartido usa **Registros → Recepción** y la [guía de apertura y cierre](guia-recepcion.pdf). La primera apertura se cuenta a mano. En adelante se compara el conteo con el fondo previsto para la siguiente apertura. El cierre distingue el conteo completo, la entrega y el fondo que queda. Una diferencia de apertura, relevo o cierre genera un aviso para los titulares. Las entregas también generan avisos. En el proyecto, **Caja por revisar** muestra al titular o administrador familiar el último importe pendiente. En **Recepción → Por revisar** se ven los demás, con sus motivos. La nota del gestor y su respuesta se consultan en Registro del día y en los archivos descargados después de la revisión. Los cortes independientes se explican a continuación.

Cada persona con permiso de caja trabaja en el proyecto y las cuentas asignadas. Los responsables de la familia pueden consultar cierres de cualquier caja del proyecto y recuperar turnos anteriores incluso después de retirar el permiso. Las cuentas archivadas admiten consulta histórica por los responsables. Una cuenta archivada ya no admite cierres nuevos.

- **Caja** agrupa los movimientos de una cuenta concreta de todos los operadores. Selecciona la caja del profesional correspondiente para obtener su corte.
- **Turno** identifica el permiso de un empleado y el día. Una persona que atiende dos cajas puede consultar su turno conjunto. Si necesita un informe por profesional debe elegir una caja. La suma de los turnos y las cajas contaría dos veces las mismas operaciones.
- **Proyecto** ofrece un cierre general reservado a propietarios y administradores.

El efectivo esperado incluye el cambio dejado a favor y descuenta las devoluciones y los saldos aplicados del período. El ingreso corresponde al precio de la atención. Las cortesías solo afectan al conteo. Consulta el [ejemplo completo con un vale](guia-caja-compras.md#si-faltó-suelto).

Para registrar un día anterior, indica la fecha real y el motivo del retraso. Las fechas futuras se rechazan. La fecha local procede de la zona horaria del proyecto. La hora real del servidor, el responsable, la fecha contable, la nota, el motivo y el desglose permanecen en el recibo. No incluyas datos personales, nombres de pacientes ni información clínica. La nota del cierre de una cuenta puede verla otro operador con permiso sobre esa cuenta.

Una repetición idéntica del mismo responsable recupera el cierre existente. Un segundo intento con importes, nota o motivo diferentes devuelve un conflicto. Las entradas posteriores no cambian el recibo. Revisar el corte y el diario si aparecen diferencias. Un cambio de permiso no traspasa los cierres de turno al nuevo permiso.

## Avisos internos

`GET /api/v1/books/{book}/notifications?familyId={family}` muestra hasta diez novedades del proyecto por orden de registro a propietarios y administradores. No envía correo, SMS ni mensajes externos. No sustituye la consulta histórica.

- `late_closure` identifica cierres tardíos de cuenta, turno o proyecto, incluidos los previos a la migración. Incluye motivo, fecha efectiva, hora registrada, identificador y alcance. La nota y la identidad del operador quedan en la consulta del recibo.
- `cash_activity` identifica revisiones del recuento o registros de actividad con motivo.
- `entry_after_close` identifica los asientos ordinarios del día insertados tras cerrar el proyecto, el turno del empleado o una de las cuentas afectadas. Se genera desde la migración 0048 y usa el orden real de inserción. Un asiento con motivo tardío conserva su único aviso anterior `late_entry`.
- `transfer_after_close` avisa de un traslado interno registrado tras cerrar la caja de origen, la de destino o el proyecto para la misma fecha efectiva. Un traslado produce un solo aviso aunque afecte dos cajas cerradas. El traslado no altera el total conjunto del proyecto. El recibo de cada cuenta afectada permite revisar los movimientos posteriores. El turno no incluye traslados internos.
- `finance_after_close` avisa de un movimiento de financiación del día con entrada o salida de dinero después del cierre de su caja, del proyecto o de un turno que incluía esa cuenta. Una operación tardía o un reverso conserva su aviso financiero original y no recibe uno adicional. Las operaciones sin movimiento de caja no generan este aviso.

Los avisos nuevos de traslado y financiación están disponibles para registros posteriores a la migración 0049. El registro usa el orden de inserción incluso cuando coinciden los milisegundos. No reconstruye avisos previos ni altera los importes de los cierres. Estos dos tipos de aviso omiten importes, motivos, notas, nombres de cuenta o contrato, referencias externas y datos del responsable. El usuario autorizado puede consultar el documento en su módulo correspondiente.

## Consulta de gestores

Ruta `GET /api/v1/books/{book}/cash-closure?familyId={family}&date=YYYY-MM-DD`.

| Parámetros adicionales | Resultado |
|---|---|
| Ninguno | Cierre general para gestores o turno propio para empleados |
| `accountId` | Cierre por cuenta autorizada |
| `shifts=1&offset=0` | Hasta veinte turnos del día, incluidos los puntuales, y `nextOffset` para continuar |
| `shiftId` | Recibo del turno con el identificador del cierre obtenido de la lista o del aviso |

La lista y el detalle por `shiftId` requieren permisos de gestión vigentes. No se admite combinar modos. El identificador del cierre no concede acceso por sí mismo. Cada consulta queda limitada a familia, proyecto y fecha. En la lista, `closedByUsername` es el nombre de usuario actual y `closedAt` el momento original en milisegundos Unix. El recibo contiene también el identificador persistente del operador. El campo adicional de nombre de usuario se devuelve como null a quien usa un permiso de caja.

## Verificación

La migración 0048 crea índices para avisos y turnos, protege contra el borrado de cierres históricos y registra una referencia por asiento posterior al cierre. Los proyectos con cierre por cuenta o recuento de actividad ya no pueden cambiar de titular aunque no existan asientos. La retirada del permiso comprueba el identificador actualizado directamente, incluso cuando también se desactiva una autorización de Telegram.

Ejecutar `node --test tests/after-close.test.ts tests/cash*.test.ts tests/finance-events.test.ts tests/journal.test.ts` en Node 24. Se comprueban permisos, cierre fuera de fecha, aviso sin duplicados, consulta de turnos, separación entre proyectos y familias, acceso tras revocación, efectos de los pagos mixtos y conservación de los registros.

Para verificar el límite de cinco términos por consulta compuesta con D1 local, ejecutar `node scripts/smoke-after-close-local.mjs`. El ensayo levanta un Worker desechable en la interfaz local, carga dos cajas de prueba, registra cierres y comprueba que reintentar un traslado y un desembolso solo genera dos avisos. La cuenta y los datos de prueba se eliminan al finalizar.

## Recibos y cortes

En Cierre de caja elige la caja, el turno propio o el proyecto según los permisos. Añade una nota si lo necesitas. Un cierre tardío requiere además el motivo. El recibo individual en PDF y Excel incluye los importes, diferencia, fecha efectiva, hora con zona, moneda y alertas. Por privacidad omite usuario, caja, nombre del proyecto, nota y motivo. El identificador permite distinguir recibos. El archivo refleja la última consulta. Consulta de nuevo antes de enviarlo si hubo actividad posterior.

Para ver el detalle de las atenciones y sus medios de pago, usa el informe de cortes por caja. Para revisar un turno del personal, el gestor abre Turnos del personal, elige fecha y pulsa Consultar turnos. Los resultados se muestran de veinte en veinte. También puede abrir directamente un cierre tardío desde Avisos del diario.

La consulta de avisos agrupa las fuentes de cierre y operaciones posteriores en una subconsulta para respetar el máximo de cinco términos por SELECT compuesto de D1. En Wrangler local se reprodujo el fallo con siete términos y se verificó la corrección con cuentas de responsable y personal de caja. El listado de avisos muestra los diez más recientes.

### Correcciones de atenciones

El titular ve los avisos de cambio de método, devolución y reprogramación sin exponer la anotación. El importe de caja se calcula con los métodos netos. El cobro reprogramado conserva el ingreso del día original y figura como reprogramado en el detalle del corte. Cuenta como atención pagada antes el día que se utiliza. Un reverso y su original no son atenciones vigentes. El conteo manual debe reflejar lo efectivamente atendido. [Guía de cobros](guia-cambios-atenciones.pdf).

Un descarte conserva el pago y no cuenta como una atención. Un reintegro de un código pendiente o descartado usa la fecha efectiva de devolución y se refleja como un reverso del ingreso en los métodos originales. Si el cobro fue ayer y se reintegra hoy, el corte de ayer conserva sus importes y el de hoy refleja la salida. El detalle distingue el descarte de la devolución. No se crea un gasto adicional.
