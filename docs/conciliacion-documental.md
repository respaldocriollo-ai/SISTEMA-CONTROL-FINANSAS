# Conciliación manual de cobros y devoluciones

En un proyecto con titular vigente, la persona propietaria o administradora puede comprobar si un cobro o devolución de la bandeja ya figura en el diario. Elige la fecha efectiva del cobro o devolución, que puede ser distinta de la fecha de emisión. Compara número, establecimiento, punto de emisión, métodos y distribución. Cuando dos movimientos coincidan, comprueba la categoría, las cuentas, la hora de registro y la nota antes de elegir. Si no puedes identificar el movimiento con certeza, deja pendiente el vínculo.

El vínculo solo documenta la relación. No genera asientos, saldos, obligaciones ni declaraciones. Tampoco cambia la proyección de pagos de la factura. Cada evento se relaciona con un único movimiento ordinario por su importe completo. Una factura con pagos parciales admite un movimiento por cada evento. No se admite agrupar dos cobros documentales en un solo asiento ni repartir un cobro entre varios asientos.

## Reglas

- Mismo proyecto, familia, titular, asignación vigente, moneda, fecha efectiva e importe. Un cobro exige ingreso y una devolución exige egreso.
- Suma por método idéntica, aunque dos cuentas del diario usen el mismo método. Las cuentas ayudan a identificar el movimiento. Los importes viajan como texto en unidades menores.
- No se ofrecen reversos, asientos revertidos o vinculados a otra conciliación activa o a una obligación vigente. El intento inverso en obligaciones devuelve 409 OBLIGATION_CONFLICT.
- Si se revierte un asiento conciliado, la consulta devuelve `reversed`. Se puede elegir un reemplazo válido. Un retiro manual exige motivo. Se conserva la referencia anterior con actor, instante, revisión, acción y motivo en el historial de solo inserción.
- Las asignaciones anteriores quedan fuera de la consulta incluso tras volver a asignar el mismo titular. No se liberan vínculos históricos por reasignación. Revisar cualquier cambio de titular antes de hacerlo.
- La nota se devuelve exclusivamente a gestores autorizados como ayuda de selección. No incluir notas ni motivos en registros técnicos, telemetría o capturas de soporte.

## Contrato HTTP

`GET /api/v1/books/{book}/invoice-matches?familyId={family}&date=2024-02-28&offset=0` lista hasta diez eventos por página, en orden de identificador, con hasta diez candidatos por evento, ordenados por creación e identificador. `nextOffset` y `nextCandidateOffset` son números o null al terminar. Para ampliar candidatos usar la misma fecha con `eventId` codificado y `candidateOffset`, sin desplazamiento de eventos. Solo se devuelve el evento elegido. Estados `unmatched`, `matched`, `unlinked` o `reversed`. Solo `matched` permite retirar. La paginación refleja la disponibilidad del momento, por lo que si cambia el diario hay que refrescar.

`POST` a la misma ruta con familia, sesión, origen propio, JSON e `Idempotency-Key` independiente por intención. Enviar la revisión observada. Ejemplos de alta y retiro sucesivos con claves distintas:

```json
{"action":"link","eventId":"payment","entryId":"entry-1","revision":0}
```

```json
{"action":"unlink","eventId":"payment","entryId":"entry-1","revision":1,"reason":"Se eligió el recibo equivocado"}
```

Devuelve 201 con la nueva revisión. Un reintento idéntico del mismo actor y alcance devuelve el recibo original, que puede haber quedado superado por acciones posteriores. Ante 409 MATCH_CONFLICT recargar y revisar. Ante 409 IDEMPOTENCY_CONFLICT comprobar si la clave fue reutilizada con otros datos. El servidor revalida permisos y asignación. El disparador protege la revisión y el uso exclusivo dentro de la escritura.

## Comprobación local

Aplicar las migraciones hasta 0044 en orden. Ejecutar `node --test tests/invoice-matches.test.ts tests/obligations.test.ts` con Node 24. Se ejercitan los controladores con sesiones sintéticas y SQLite en memoria. Las solicitudes concurrentes se serializan en la base de prueba. Esta prueba no mide la latencia ni el consumo de CPU en D1 remoto.

## Excel diario

En la pantalla de conciliación, consulta la fecha y pulsa **Excel del día**. Incluye todos los cobros y devoluciones del día para el titular actual, aunque la pantalla muestre solo diez. La petición GET de la misma ruta con `export=daily` obtiene una única instantánea SQL sin sugerencias, notas ni cuentas candidatas. El libro contiene el desglose por método y un resumen por estado. Cada pago mixto suma una sola vez. Los importes mantienen la precisión de la moneda del proyecto.

Por encima de 500 eventos, la respuesta es 422 MATCH_LIMIT y se evita la descarga parcial. Al cambiar de fecha o proyecto se cancela la descarga en curso. El documento refleja el momento de consulta y no acredita autorización del SRI ni conciliación bancaria.
