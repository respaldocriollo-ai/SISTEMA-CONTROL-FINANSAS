# Superficie comprobada en Wrangler local

Las siguientes rutas se verifican con datos ficticios. La configuración conserva un identificador D1 de emulación, y no hay un Worker remoto activo. Los cuerpos de escritura web usan JSON y el mismo origen. Los identificadores de sesión y confianza son cookies HttpOnly. Los ejemplos de la prueba HTTP son la referencia ejecutable.

| Operación | Resultado actual | Pendiente |
|---|---|---|
| GET /api/v1/health | Salud básica, versión y request ID | Health de dependencias y versión remota |
| POST /api/v1/auth/login, GET /auth/me, POST /auth/logout | Contraseña + TOTP, sesión, dispositivo confiable y cierre | CPU remota, política de retención de límites |
| GET /api/v1/auth/devices, DELETE /auth/devices/:id | Enumerar confianza activa y revocarla | Etiquetas de dispositivo, diferenciación entre revocar confianza y cerrar sesiones |
| POST /api/v1/invitations, /invitations/enroll, /invitations/confirm | Invitación de un uso, QR, confirmación y respaldos | Alta de cajero externo sin crear membresía familiar |
| POST /api/v1/auth/recovery, /auth/recovery/confirm | Código de respaldo, nueva contraseña y nuevo autenticador, revocación y nuevos códigos | Alternativa para restablecer contraseña conservando el autenticador |
| GET/POST /api/v1/books, PATCH /books/:bookId | Leer, crear, renombrar y archivar un proyecto autorizado | UI para consultar/recuperar proyectos archivados |
| GET/POST /api/v1/books/:bookId/accounts, PATCH /accounts/:accountId bajo el libro | Cuentas de efectivo y rubros de ingresos/egresos; renombrado y archivo vía API | Catálogo general de cuentas, UI de edición y permisos por rubro más amplios |
| POST /api/v1/books/:bookId/cashiers, DELETE /cashiers/:grantId bajo el libro | Dar acceso por cuenta y rubro a usuario existente, revocar | Panel de concesiones y alta directa de cajero |
| GET/POST /api/v1/books/:bookId/entries, GET /summary bajo el libro | Ingresos/egresos, notas, fecha tardía, deduplicación, avisos y resumen neto que descuenta correcciones | Conversión de moneda y reporte formal |
| POST /api/v1/books/:bookId/entries/:entryId/reverse | Reverso completo, razón, fecha efectiva, relación con el original y una sola corrección; owner/administrator | Reversos parciales, ajuste de períodos cerrados y aprobaciones |
| GET/POST /api/v1/books/:bookId/transfers | Transferencia inmutable entre cuentas activas de efectivo del mismo libro/moneda, dos partidas equilibradas, clave idempotente y permiso owner/administrator | UI para más de dos cuentas ya disponible; conversiones entre monedas se registran como operación cambiaria futura |
| GET/POST /api/v1/books/:bookId/accounts/:accountId/reconciliations | Comparación inmutable por rango entre variación del estado de cuenta y movimientos netos débito/crédito; muestra movimientos posteriores; permiso owner/administrator | Importar estados de cuenta, conciliar cada renglón, adjuntos y reapertura auditada |

Para rutas de libro se requiere `familyId` en la consulta. Diario y resumen requieren `from` y `to`, inclusivos y con límite de rango. Los importes de API son cadenas en unidades menores. El cajero solo recibe su proyecto, cuenta y rubros concedidos y el recibo de sus altas; las rutas de diario y resumen se deniegan. El sistema genera sugerencias de estado de desarrollo y no acepta datos reales todavía.

## Repetir la validación

Con Node 24, instalar con `npm ci`, ejecutar `npm run db:local` y `npm run seed:local`. En otra terminal, arrancar `npm run dev -- --ip 127.0.0.1 --port 8787` y ejecutar luego `npm run smoke:auth`. El smoke modifica únicamente la base local y reinicia contadores/consumo TOTP de los usuarios sintéticos para poder repetir sus comprobaciones. También crea proyectos, asientos y un lector de prueba. El CI automatiza el mismo recorrido local. El D1 de emulación no debe confundirse con un ambiente remoto.

### Dispositivo perdido

Las invitaciones nuevas vencen a los cinco días hábiles, contando de lunes a viernes sin feriados. Un propietario puede consultar y bloquear dispositivos de otro miembro de su familia o de una cuenta de caja activa mediante `GET/DELETE /api/v1/device-management`, con `familyId`. El bloqueo corta las sesiones vinculadas al dispositivo y rechaza el token revocado. El sistema identifica el navegador por su credencial de confianza; no identifica físicamente un teléfono que borró sus datos.

`POST /api/v1/device-management?familyId=…` genera un enlace de reemplazo de un uso y 24 horas. Está ligado al usuario y al permiso vigente del propietario. El destinatario verifica la contraseña actual, configura y confirma el nuevo TOTP y nombra el dispositivo. La confirmación registra el nuevo dispositivo de confianza, invalida las sesiones, dispositivos y respaldos anteriores, y emite respaldos nuevos. Dos propietarios de la misma familia se pueden ayudar mutuamente. Conserva su contraseña; los respaldos personales siguen siendo el camino alternativo.

### Invitación directa a caja y cierre

El dueño puede emitir una invitación de cinco días hábiles de tipo `cashier`, asociada a un proyecto y a cuentas y rubros explícitos. Al aceptarla se crean la cuenta y la concesión de caja, sin membresía familiar. Si se revoca al emisor, se archiva el proyecto o se archiva un rubro vinculado, la invitación deja de estar disponible.

`POST /entries` admite hasta diez pagos por API (dos en la pantalla inicial), cada uno con `accountId`, `method` y `amountMinor`. Deben cuadrar con el total y todos los destinos deben estar autorizados. Los asientos antiguos conservan método sin clasificar; no se presupone efectivo. La deduplicación cubre el detalle de pagos y las partidas siguen equilibradas.

### Reversos, transferencias y conciliación

`POST /books/:bookId/entries/:entryId/reverse?familyId=…` requiere `Idempotency-Key` y el cuerpo `{ "effectiveDate": "AAAA-MM-DD", "reason": "…" }`. Es un reverso completo: el asiento original se conserva, se agrega otro de igual importe con lados opuestos y un vínculo único al original. El sistema descuenta el reverso de la categoría del original en el resumen. No hay edición ni borrado financiero. Solo owner/administrator puede revertir; el cajero no consulta el diario.

`POST /books/:bookId/transfers?familyId=…` requiere `Idempotency-Key` y `{ effectiveDate, currency, amountMinor, fromAccountId, toAccountId, note, lateReason }`. Solo mueve saldo entre dos cuentas activas de tipo efectivo del mismo libro y moneda; el monto debe ser positivo. La base registra débito y crédito balanceados, inmutables. Los traspasos internos no suman ingresos ni egresos y no cambian el total de efectivo consolidado. La fecha anterior requiere explicación; no se permiten fechas futuras.

`POST /books/:bookId/accounts/:accountId/reconciliations?familyId=…` requiere `Idempotency-Key` y `{ periodStart, periodEnd, statementOpeningMinor, statementClosingMinor, note }`. Los días del rango son inclusivos y se limita a 366 días. El movimiento del estado se calcula como saldo final menos saldo inicial; el del libro es débitos menos créditos sobre esa cuenta. `varianceMinor = movimiento del estado - movimiento del libro`; cero indica coincidencia. El registro queda inmutable con actor y hora. Si después se ingresan movimientos efectivos dentro del mismo rango, `laterMovements` lo señala como desactualizado. Esta primera versión compara totales del período; aún no importa el archivo bancario ni empareja renglones individuales.

`POST /cash-closure?familyId=…` guarda un corte por fecha con efectivo inicial y contado, neto por método, motivo si fue tardío y actor. El acceso de dueño/administrador agrega el libro; el acceso de caja agrega solo capturas identificadas de su concesión. Un reintento idéntico devuelve el mismo corte; otros cambios no reescriben el cierre. `GET /cash-closure?familyId=…&date=…` muestra actividad posterior sin alterar el comprobante y avisa si existen pagos sin clasificar. El cierre no emite otro asiento ni impide registrar a posteriori. Faltan reaperturas/revisiones autorizadas y conciliación con estados externos.
