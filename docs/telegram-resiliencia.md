# Telegram ante interrupciones y cambios de acceso

Los ensayos se realizan con mensajes y cuentas sintéticos. La configuración sigue apagada por defecto. Esta mejora no registra un webhook, no envía mensajes a Telegram y no requiere migración.

## Qué hacer si falta una respuesta

- Si se interrumpe el registro de un gasto después de confirmarlo, consulta primero el diario del proyecto. Un gasto ya guardado puede quedar registrado aunque el chat no haya recibido la respuesta.
- Evita crear otro borrador con el mismo importe mientras verificas el anterior. Cada borrador nuevo representa una solicitud distinta.
- Si una acción sigue pendiente sin confirmación, revisa el diario antes de volver a intentarlo. El estado temporal vence a los cinco minutos. El sistema descarta las propuestas vencidas.
- Si perdiste un teléfono, bloquea el dispositivo web y revisa **Mi Telegram**. El vínculo con el chat es independiente de una sesión del navegador. Si hace falta, retíralo y revisa también las sesiones abiertas dentro de Telegram.

## Garantías del adaptador

**Entrega repetida.** Al registrar una operación pendiente en `telegram_state.pending_json`, el Worker conserva una huella SHA-256 de los campos relevantes del mensaje privado. Comprende el chat, el identificador de actualización, el identificador del mensaje, su fecha y su texto exacto. Se calcula tras validar el webhook, el remitente y el formato. La huella permite reconocer un reintento sin conservar una segunda copia del texto del comando ni registrar el secreto. La propuesta de gasto conserva los campos necesarios para registrarla, incluida su nota. La huella no sustituye la autenticación del webhook.

**Interrupción.** Si la primera entrega se detiene antes de escribir en el diario o después de escribir pero antes de terminar, una repetición idéntica puede retomar la acción dentro de su vigencia. Otro texto, fecha o mensaje con el mismo identificador no la ejecuta ni consume el pendiente. El diario sigue usando la clave idempotente del borrador original. Tres confirmaciones concurrentes del mismo pendiente producen un solo movimiento. Una entrega que ya terminó no vuelve a generar una respuesta financiera.

**Concurrencia.** Si otro comando actualizó primero la revisión del estado, se vuelve a leer y evaluar el mensaje una sola vez con el mismo vínculo y versión de permisos. Los mensajes anteriores al último procesado siguen descartándose. Un segundo conflicto no provoca un bucle de reintentos. Los mensajes nuevos no sustituyen una operación pendiente.

**Acceso.** Para crear, confirmar o retirar un vínculo y consultar o modificar permisos se comprueba la vigencia de la sesión del navegador en la consulta que realiza la operación. El acceso desde el chat sigue dependiendo del vínculo y del alcance concedido por proyecto. La retirada de permisos invalida el estado pendiente. Una actualización emitida en un segundo anterior a la concesión más reciente no puede usar ese permiso nuevo. Al finalizar una operación se comprueba nuevamente que la cuenta esté habilitada y que el vínculo, el estado temporal y la revisión sigan vigentes.

## Límites y actualización

La fecha de Telegram tiene precisión de segundos. Si un permiso cambia en el mismo segundo del mensaje, la fecha por sí sola no permite ordenar ambos hechos. Se mantienen los controles de vínculo, versión del alcance, proyecto y permisos actuales. No se promete entrega de la respuesta al dispositivo ni una cola persistente de reintentos. El Worker responde al webhook y no efectúa peticiones salientes.

Durante una actualización, los pendientes generados por una versión anterior sin huella o sin los alias del proyecto, la caja y el rubro no se reanudan automáticamente. Conviene esperar cinco minutos sin operaciones en curso antes del cambio y revisar cualquier gasto sin respuesta. No se modifica el historial del diario.

## Comprobación local

- `node --test tests/telegram*.test.ts` valida reintentos, carreras, controles de acceso y límites del chat en memoria.
- `npm run smoke:telegram` prepara D1 y un Worker locales desechables. Simula el webhook con dos sesiones y dos chats privados independientes. El propietario registra 5,25 USD por transferencia en la primera caja. La asistente recibe únicamente dos de las tres cajas y selecciona la segunda por su alias para un gasto de 9,50 USD en efectivo. La prueba comprueba la vista previa y rechaza una confirmación sin alias o con el de la primera caja. Repite la entrega y la confirmación y verifica que el total queda en 14,75 USD, con cada método en su caja. Solo el propietario accede al desglose.
- El propietario retira el acceso de la asistente mientras hay un borrador abierto. El reintento de confirmación ya no altera el saldo. También se comprueba la desvinculación del propietario durante otro borrador. El ensayo bloquea solicitudes salientes y borra su base local al terminar.

La habilitación de servicios reales continúa separada de estas pruebas. Véase [Telegram](telegram.md).
