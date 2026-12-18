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
| GET/POST /api/v1/books/:bookId/entries, GET /summary bajo el libro | Partidas de ingresos/egresos, notas, motivo tardío, deduplicación y resumen | Reversos persistidos, transferencias, caja con pagos mixtos, notificaciones y conversión |

Para rutas de libro se requiere `familyId` en la consulta. Diario y resumen requieren `from` y `to`, inclusivos y con límite de rango. Los importes de API son cadenas en unidades menores. El cajero solo recibe su proyecto, cuenta y rubros concedidos y el recibo de sus altas; las rutas de diario y resumen se deniegan. El sistema genera sugerencias de estado de desarrollo y no acepta datos reales todavía.

## Repetir la validación

Con Node 24, instalar con `npm ci`, ejecutar `npm run db:local` y `npm run seed:local`. En otra terminal, arrancar `npm run dev -- --ip 127.0.0.1 --port 8787` y ejecutar luego `npm run smoke:auth`. El smoke modifica únicamente la base local y reinicia contadores/consumo TOTP de los usuarios sintéticos para poder repetir sus comprobaciones. También crea proyectos, asientos y un lector de prueba. El CI automatiza el mismo recorrido local. El D1 de emulación no debe confundirse con un ambiente remoto.

### Dispositivo perdido

Las invitaciones nuevas vencen a los cinco días hábiles, contando de lunes a viernes sin feriados. Un propietario puede consultar y bloquear dispositivos de otro miembro de su familia o de una cuenta de caja activa mediante `GET/DELETE /api/v1/device-management`, con `familyId`. El bloqueo corta las sesiones vinculadas al dispositivo y rechaza el token revocado. El sistema identifica el navegador por su credencial de confianza; no identifica físicamente un teléfono que borró sus datos.

`POST /api/v1/device-management?familyId=…` genera un enlace de reemplazo de un uso y 24 horas. Está ligado al usuario y al permiso vigente del propietario. El destinatario verifica la contraseña actual, configura y confirma el nuevo TOTP y nombra el dispositivo. La confirmación registra el nuevo dispositivo de confianza, invalida las sesiones, dispositivos y respaldos anteriores, y emite respaldos nuevos. Dos propietarios de la misma familia se pueden ayudar mutuamente. Conserva su contraseña; los respaldos personales siguen siendo el camino alternativo.

### Invitación directa a caja y cierre

El dueño puede emitir una invitación de cinco días hábiles de tipo `cashier`, asociada a un proyecto y a cuentas y rubros explícitos. Al aceptarla se crean la cuenta y la concesión de caja, sin membresía familiar. Si se revoca al emisor, se archiva el proyecto o se archiva un rubro vinculado, la invitación deja de estar disponible.

`POST /entries` admite hasta diez pagos por API (dos en la pantalla inicial), cada uno con `accountId`, `method` y `amountMinor`. Deben cuadrar con el total y todos los destinos deben estar autorizados. Los asientos antiguos conservan método sin clasificar; no se presupone efectivo. La deduplicación cubre el detalle de pagos y las partidas siguen equilibradas.

`POST /cash-closure?familyId=…` guarda un corte por fecha con efectivo inicial y contado, neto por método, motivo si fue tardío y actor. El acceso de dueño/administrador agrega el libro; el acceso de caja agrega solo capturas identificadas de su concesión. Un reintento idéntico devuelve el mismo corte; otros cambios no reescriben el cierre. `GET /cash-closure?familyId=…&date=…` muestra actividad posterior sin alterar el comprobante y avisa si existen pagos sin clasificar. El cierre no emite otro asiento ni impide registrar a posteriori. Faltan reaperturas/revisiones autorizadas y conciliación con estados externos.
