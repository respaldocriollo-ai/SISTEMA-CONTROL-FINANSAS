# Contratos y superficie de rutas

Las rutas se verifican con datos ficticios en Wrangler local. El piloto remoto también existe; su último corte y lo comprobado se registran en [avance](avance.md). La configuración predeterminada usa D1 de emulación. Los cuerpos de escritura web usan JSON y el mismo origen. Los identificadores de sesión y confianza son cookies HttpOnly. Los ejemplos de la prueba HTTP son la referencia ejecutable.

| Operación | Resultado actual | Pendiente |
|---|---|---|
| GET /api/v1/health | Salud básica, versión y request ID | Health de dependencias y versión remota |
| POST /api/v1/auth/login, GET /auth/me, POST /auth/logout | Contraseña + TOTP, sesión, dispositivo confiable y cierre | CPU remota, política de retención de límites |
| GET /api/v1/auth/devices, DELETE /auth/devices/:id | Enumerar confianza activa y revocarla | Etiquetas de dispositivo, diferenciación entre revocar confianza y cerrar sesiones |
| POST /api/v1/invitations, /invitations/enroll, /invitations/confirm | Invitación de un uso, QR, confirmación y respaldos | Alta de cajero externo sin crear membresía familiar |
| POST /api/v1/auth/recovery, /auth/recovery/confirm | Código de respaldo, nueva contraseña y nuevo autenticador, revocación y nuevos códigos | Alternativa para restablecer contraseña conservando el autenticador |
| GET/POST /api/v1/books, PATCH /books/:bookId | Leer, crear, renombrar y archivar un proyecto autorizado | UI para consultar/recuperar proyectos archivados |
| GET/POST/PATCH /api/v1/families/:familyId/legal-entities | Titulares jurídicos editables, país/identificación tributaria, archivo y reactivación; historial inmutable | Solo owner/administrator; cada cambio guarda actor, fecha, motivo y antes/después |
| POST /api/v1/books, PATCH /books/:bookId?familyId=… | Asociar proyecto a titular activo de su familia; motivo requerido al cambiar asociación | Identidad fiscal y titular del proyecto quedan protegidos tras actividad contable |
| GET /api/v1/families/:familyId/legal-entities/:entityId/events; GET /books/:bookId/legal-entity-events | Auditoría de titular y asignación a proyecto | Solo owner/administrator; páginas acotadas y orden cronológico |
| GET/POST /api/v1/books/:bookId/accounts, PATCH /accounts/:accountId bajo el libro | Cuentas de efectivo y rubros de ingresos/egresos; UI de renombrado, archivo y reactivación conserva IDs históricos | Catálogo general y permisos por rubro más amplios |
| POST /api/v1/books/:bookId/cashiers, DELETE /cashiers/:grantId bajo el libro | Dar acceso por cuenta y rubro a usuario existente, revocar | Panel de concesiones y alta directa de cajero |
| GET/POST /api/v1/books/:bookId/entries, GET /summary bajo el libro | Ingresos/egresos, notas, fecha tardía, deduplicación, avisos y resumen neto que descuenta correcciones | Conversión de moneda y reporte formal |
| GET /api/v1/books/:bookId/report bajo el libro | Informe por rango con totales y rubros; CSV, XLSX y PDF generados en el navegador | Detalle de movimientos e importación |
| POST /api/v1/books/:bookId/entries/:entryId/reverse | Reverso completo, razón, fecha efectiva, relación con el original y una sola corrección; owner/administrator | Reversos parciales, ajuste de períodos cerrados y aprobaciones |
| GET/POST /api/v1/books/:bookId/transfers | Transferencia inmutable entre cuentas activas de efectivo del mismo libro/moneda, dos partidas equilibradas, clave idempotente y permiso owner/administrator | UI para más de dos cuentas ya disponible; conversiones entre monedas se registran como operación cambiaria futura |
| GET/POST /api/v1/books/:bookId/accounts/:accountId/reconciliations | Comparación inmutable por rango entre variación del estado de cuenta y movimientos netos débito/crédito; muestra movimientos posteriores; permiso owner/administrator | Importar estados de cuenta, conciliar cada renglón, adjuntos y reapertura auditada |

Para rutas de libro se requiere `familyId` en la consulta. Diario, resumen e informe requieren `from` y `to`, inclusivos y con límite de 366 días. El informe agrupa por la categoría estable de cada asiento, conserva el nombre actual del rubro, resta reversos completos del tipo contable original en la fecha efectiva del reverso y excluye transferencias. Si hay más de 1.000 rubros con actividad, devuelve `REPORT_CATEGORY_LIMIT` y no entrega una matriz parcial. Solo owner, administrator y reader pueden consultarlo. Los importes de API son cadenas en unidades menores. El cajero solo recibe su proyecto, cuenta y rubros concedidos y el recibo de sus altas; las rutas de diario, resumen e informe se deniegan. El CSV se produce en el navegador, nunca ejecuta fórmula en campos de texto que empiecen con caracteres peligrosos y usa separadores decimales según el idioma.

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

`GET /books/:bookId/report?familyId=…&from=AAAA-MM-DD&to=AAAA-MM-DD` devuelve el rango, moneda del libro, ingresos, egresos, neto y rubros con importes y cantidad de asientos. El total del informe debe coincidir con `GET /summary` para el mismo rango. La interfaz agrega el nombre del proyecto y genera localmente un CSV BOM con metadatos y protección de fórmulas, un XLSX de una hoja con resumen y valores numéricos, y un PDF A4 paginado con resumen y rubros. Ningún archivo se envía ni se guarda en el Worker. Aún no se exporta el detalle de cada movimiento, no se consolidan monedas y no se importan archivos.

`GET /books/:bookId/accounts?familyId=…&includeArchived=true` lista cuentas y rubros activos o archivados, paginados con `after`; solo owner/administrator pueden pedir el catálogo archivado. `PATCH /books/:bookId/accounts/:accountId?familyId=…` acepta `{ name }`, `{ archived: true }` o `{ archived: false }`. Renombrar conserva el ID; archivar no borra asientos ni permite nuevas operaciones con esa cuenta; reactivar restituye su uso.

### Titulares jurídicos y RUC

`GET/POST /families/:familyId/legal-entities` lista hasta 100 titulares por página y crea `{ name, country, taxIdentifier? }`. `country` acepta dos letras y se normaliza a mayúsculas; aún no se contrasta con el catálogo oficial ISO 3166-1 alfa-2. La app tampoco verifica la validez del identificador ni consulta el RUC al SRI. Solo `owner` y `administrator` pueden ver identificaciones tributarias o administrar titulares.

`PATCH /families/:familyId/legal-entities/:entityId` reemplaza `{ name, country, taxIdentifier, reason }` y acepta `archived: true|false`. El motivo debe tener 3–500 caracteres. Los cambios de identidad, archivo y reactivación generan eventos inmutables con actor, fecha y valores anteriores/nuevos. Si algún proyecto asociado ya tiene asientos, transferencias, cierres de caja o conciliaciones, se bloquea el cambio de país/identificación. Archivar conserva vínculos e historial, pero impide nuevas asignaciones; reactivar vuelve a habilitarlas.

`POST /books` acepta `legalEntityId` opcional. `PATCH /books/:bookId?familyId=…` acepta `legalEntityId` y requiere `reason` si cambia la asociación. El titular debe pertenecer a la misma familia y estar activo. Con actividad financiera, cierres o conciliaciones, el proyecto ya no se puede reasignar; se crea otro proyecto para otro titular. `GET /books` incluye el identificador del titular solo para responsables; el historial usa `GET /books/:bookId/legal-entity-events?familyId=…` con permiso owner/administrator.

`POST /cash-closure?familyId=…` guarda un corte por fecha con efectivo inicial y contado, neto por método, motivo si fue tardío y actor. El acceso de dueño/administrador agrega el libro; el acceso de caja agrega solo capturas identificadas de su concesión. Un reintento idéntico devuelve el mismo corte; otros cambios no reescriben el cierre. `GET /cash-closure?familyId=…&date=…` muestra actividad posterior sin alterar el comprobante y avisa si existen pagos sin clasificar. El cierre no emite otro asiento ni impide registrar a posteriori. Faltan reaperturas/revisiones autorizadas y conciliación con estados externos.
