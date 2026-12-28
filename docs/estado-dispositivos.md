# Comprobar el bloqueo de un dispositivo perdido

En **Gestión → Dispositivos familiares**, el propietario elige el equipo de una persona a la que puede asistir. El nombre es el indicado por esa persona. Conviene comprobar también la fecha de alta antes de bloquearlo. Para un dispositivo propio, usar **Dispositivos de confianza**.

1. «Con sesión vigente» significa que el servidor acepta al menos una sesión vinculada a esa confianza en el momento de la consulta. No indica actividad en directo. Una confianza sin sesiones también puede bloquearse.
2. «Bloquear» revoca la credencial de confianza y termina todas las sesiones vinculadas en la misma operación mediante el disparador de la migración 0011. En versiones anteriores podía quedar una sesión de hasta doce horas al final de los seis meses de confianza. El equipo sigue visible y se puede bloquear en ese intervalo, pero ya no se puede renombrar.
3. «Ver bloqueos de los últimos 30 días» permite confirmar la fecha de retirada y el estado de las sesiones. Incluye las revocaciones por recuperación de cuenta, sin atribuirlas a una persona ni a un motivo desconocido. No hay función de desbloqueo. Al cambiar de teléfono hay que autenticarse de nuevo.
4. Los permisos y sesiones se vuelven a consultar al actualizar. Si el propietario pierde su rol, o el miembro deja de estar bajo su supervisión, su historial deja de ser consultable por esta vía. Un administrador delegado conserva solo la lista de equipos que puede bloquear.
5. Este control corresponde al navegador y la cuenta. No bloquea físicamente un teléfono, sesiones abiertas sin confianza, otros navegadores ni Telegram. Ante una pérdida, revisar también el vínculo en **Mi Telegram** y la seguridad de la cuenta en Telegram.

## Contrato

GET `/api/v1/device-management?familyId=…&view=active` o `view=blocked`, exclusivamente para el propietario de esa familia. Se conserva el contrato original sin `view`. La consulta comprueba en el mismo SELECT la sesión vigente, la relación de supervisión y el rol. Un solicitante autenticado sin alcance recibe una lista vacía. Un modo desconocido o duplicado devuelve 400. La credencial supervisada es de cuenta y puede estar asociada a varias familias. No se divulgan las demás familias ni sus movimientos. Solo se devuelve `hasSession` como indicador, sin recuentos, direcciones de red, identificadores de sesión ni tokens. `blockedAt` es una fecha de servidor en milisegundos UTC. En todas las listas activas, `trustExpired: true` señala el caso excepcional de sesión aún válida con confianza vencida.

Páginas de 50 por fecha de alta o de revocación e identificador público descendentes. El cursor no concede acceso. La ventana de 30 días limita la consulta sin eliminar registros. No se cambia el esquema. Validación local con `node --test tests/device-*.test.ts` y `npm run smoke:devices`.
