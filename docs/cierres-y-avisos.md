# Cierre por caja, turno y proyecto

Cada persona con permiso de caja trabaja en el proyecto y las cuentas asignadas. Los responsables de la familia pueden consultar cierres de cualquier caja del proyecto y recuperar turnos anteriores incluso después de retirar el permiso. Las cuentas archivadas admiten consulta histórica por los responsables. Una cuenta archivada ya no admite cierres nuevos.

- **Caja** agrupa los movimientos de una cuenta concreta de todos los operadores. Selecciona la caja del profesional correspondiente para obtener su corte.
- **Turno** identifica el permiso de un empleado y el día. Una persona que atiende dos cajas puede consultar su turno conjunto. Si necesita un informe por profesional debe elegir una caja. La suma de los turnos y las cajas contaría dos veces las mismas operaciones.
- **Proyecto** ofrece un cierre general reservado a propietarios y administradores.

Para registrar un día anterior, indica la fecha real y el motivo del retraso. Las fechas futuras se rechazan. La fecha local procede de la zona horaria del proyecto. La hora real del servidor, el responsable, la fecha contable, la nota, el motivo y el desglose permanecen en el recibo. No incluyas datos personales, nombres de pacientes ni información clínica. La nota del cierre de una cuenta puede verla otro operador con permiso sobre esa cuenta.

Una repetición idéntica del mismo responsable recupera el cierre existente. Un segundo intento con importes, nota o motivo diferentes devuelve un conflicto. Las entradas posteriores no cambian el recibo. Revisar el corte y el diario si aparecen diferencias. Un cambio de permiso no traspasa los cierres de turno al nuevo permiso.

## Avisos internos

`GET /api/v1/books/{book}/notifications?familyId={family}` muestra hasta diez novedades del proyecto por orden de registro a propietarios y administradores. No envía correo, SMS ni mensajes externos. No sustituye la consulta histórica.

- `late_closure` identifica cierres tardíos de cuenta, turno o proyecto, incluidos los previos a la migración. Incluye motivo, fecha efectiva, hora registrada, identificador y alcance. La nota y la identidad del operador quedan en la consulta del recibo.
- `cash_activity` identifica revisiones del recuento o registros de actividad con motivo.
- `entry_after_close` identifica los asientos ordinarios del día insertados tras cerrar el proyecto, el turno del empleado o una de las cuentas afectadas. Se genera desde la migración 0048 y usa el orden real de inserción. Un asiento con motivo tardío conserva su único aviso anterior `late_entry`.
- Se mantienen los avisos existentes de financiación. Las transferencias internas y otros hechos posteriores se comprueban en el recibo o el corte. No todos los movimientos tienen un aviso independiente.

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

Ejecutar `node --test tests/cash*.test.ts tests/finance-events.test.ts tests/journal.test.ts` en Node 24. Se comprueban permisos, cierre fuera de fecha, aviso sin duplicados, consulta de turnos, separación entre proyectos y familias, acceso tras revocación, efectos de los pagos mixtos y conservación de los registros.
