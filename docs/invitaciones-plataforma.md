# Alta independiente de una familia

El administrador de plataforma puede entregar un enlace a otra familia. La persona que lo canjea elige usuario, contraseña, nombre de familia, nombre de hogar, moneda y zona horaria. Queda como única propietaria inicial. El emisor conserva únicamente los permisos que ya tenía. Para incorporar empleados de una familia existente se usa el menú de equipo de esa familia.

## Activación controlada

Aplicar 0050 después de 0049. Por defecto la función permanece apagada. El piloto no necesita activarla. Para habilitarla, configurar en secretos del Worker PLATFORM_ADMIN_ID con el identificador interno de una cuenta habilitada con TOTP verificado. PLATFORM_INVITATION_EPOCH admite una versión opcional de 1 a 128 letras ASCII, dígitos, guiones o guiones bajos. Usar un valor nuevo e irrepetible en cada cambio de administrador y en cada reactivación. Se requieren también la clave TOTP_KEY y el mecanismo de contraseña del servicio de identidad.

La huella del ámbito incluye el identificador y la versión. Se valida en las dos etapas del canje, al emitir, listar y revocar. Desactivar el secreto impide el canje. Restaurar una pareja anterior de valores puede rehabilitar enlaces aún vigentes, de ahí la rotación de versión. Revocar antes del cambio si se precisa anulación definitiva. Deshabilitar la cuenta emisora o retirar su autenticador invalida los enlaces por disparador de base de datos.

## Operación

La raíz HTTP es `/api/v1/platform/invitations`. Toda escritura exige origen coincidente y JSON. Mantener fuera de registros los fragmentos de URL, QR, contraseñas, claves y códigos.

| Acción | Datos | Resultado |
| --- | --- | --- |
| GET raíz | Sesión | enabled e invitations con id, createdAt y expiresAt. Sin escrituras ni información de los hogares |
| POST raíz | code | id, path y expiresAt. Entregar el enlace por canal privado una sola vez |
| POST /revoke | id, code | id y revoked |
| POST /enroll | token, username, password, familyName, homeName, currency, timeZone | enrollment, setupKey, uri y expiresAt para configurar el autenticador |
| POST /confirm | enrollment, code | username, ocho backupCodes que deben guardarse y cookie segura de sesión |

El enlace contiene el secreto en el fragmento. Cualquier persona con una copia puede intentar el alta hasta el primer canje. En D1 se conserva su huella. Vence 192 horas después de la emisión. Hasta 30 enlaces activos por ámbito. Emitir o revocar exige un código de autenticador nuevo con cinco intentos conjuntos cada quince minutos.

Hasta tres configuraciones simultáneas por enlace y seis intentos de inicio en quince minutos. Cada configuración admite cinco verificaciones durante diez minutos como máximo, siempre dentro de la vigencia del enlace. El secreto queda cifrado y la contraseña se almacena como verificador. Al revocar o consumir se eliminan las configuraciones asociadas. La emisión depura hasta cien configuraciones caducadas. Las fechas de caducidad se verifican incluso antes de la depuración.

La confirmación consume el enlace y crea usuario, hogar, pertenencia, credenciales y sesión en un lote atómico. Una marca aleatoria identifica al ganador si hay dos solicitudes simultáneas. Ante un fallo del lote se revierte el conjunto y permanece registrado el intento. El usuario debe guardar los respaldos al recibirlos.

## Prueba local

Ejecutar `node --test tests/platform-invitations.test.ts` y `npm run check`. Los casos sintéticos cubren permisos, aislamiento entre libros, TOTP, concurrencia, vencimiento, rotación, revocación y reversión ante un fallo forzado al crear el hogar.

## Directorio y control de acceso desde 0055

En **Gestión → Administración de plataforma** se generan enlaces de un solo uso. Con administrador configurado, la creación directa de otro hogar por POST /api/v1/families queda cerrada. El titular sigue invitando integrantes y colaboradores a su familia. Cada invitación dura ocho días completos desde su emisión, salvo uso o revocación. Un enlace vencido se puede retirar de la lista y sustituir por uno nuevo. Nunca se reconstruye el secreto original.

Rutas relativas a /api/v1/platform/invitations con sesión de plataforma y autenticador verificado.

| Ruta | Datos | Efecto |
|---|---|---|
| GET /directory | after opcional | 25 familias, estado, recuentos, hasta 30 vencidas pendientes de retirar |
| GET /directory?family=ID | after opcional | 25 usuarios con rol y número de proyectos de caja. Sin movimientos ni saldos |
| POST /remove | id de familia, userId, code | Retira al integrante o colaborador en esa familia. Protege al titular y al propio administrador |
| POST /archive | id de familia, code | Baja lógica reversible, cancela accesos y enlaces pendientes del equipo |
| POST /restore | id de familia, code | Repone únicamente permisos activos en la baja. No reactiva enlaces anteriores ni permisos de Telegram |
| POST /revoke | id de invitación, code | Retira una invitación pendiente o vencida y conserva auditoría |

Cada cambio requiere un código TOTP nuevo y confirmación. La baja no borra el historial ni las cuentas compartidas con otras familias. Las acciones y permisos retirados quedan en platform_actions y platform_access_snapshot. La baja no sustituye un proceso legal de supresión de datos.
