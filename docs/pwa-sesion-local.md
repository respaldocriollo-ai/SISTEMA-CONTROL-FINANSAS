# Actualización de la PWA y bloqueo de dispositivo

Ejecutar `bash scripts/smoke-pwa-session-local.sh` con las dependencias del proyecto, Node 24 y Chromium instalados. Se puede elegir otro puerto libre mediante `FINANSAS_SMOKE_PORT` y otro ejecutable mediante `CHROMIUM_PATH`.

El ensayo prepara una copia desechable con sus propias migraciones, D1, autenticador y credenciales sintéticas. Arranca Wrangler en 127.0.0.1, inicia sesión en dos perfiles de Chromium de 320 y 1280 píxeles y marca ambos dispositivos como confiables. El programa de prueba nunca necesita las credenciales de una cuenta del piloto.

1. Con las dos sesiones abiertas, se sustituye un service worker anterior simulado por el archivo actual. Se comprueba que retire la caché de prueba y mantenga el acceso a los cortes del proyecto.
2. Al perder la conexión y recargar, el service worker debe responder con una página estática de reintento y sin datos de la cuenta. Al regresar la red, la sesión autorizada debe volver a abrir el espacio.
3. Tras otro corte, se revoca el teléfono desde la sesión de escritorio mediante la API de dispositivos. Al volver, el teléfono debe quedar en el ingreso. La consulta de espacios debe devolver 401 y el intento de ingreso con la cookie del dispositivo bloqueado debe devolver 403 con DEVICE_REVOKED. El escritorio conserva su sesión.

La prueba comprueba el comportamiento de Chromium y las API locales. No instala un paquete nativo ni cubre iOS, Android físico, el ciclo de publicación en Cloudflare o todos los comportamientos de caché HTTP de una red de distribución. La alerta sin conexión sirve para regresar al ingreso. No da acceso sin red a los registros.

**Revalidación de activos.** Wrangler en desarrollo puede servir los bytes nuevos a una consulta normal mientras todavía devuelve 304 a la etiqueta ETag anterior. El ensayo espera una respuesta 200 con el contenido esperado al presentar esa etiqueta antes de llamar a `registration.update()`. Un tiempo de espera agotado en este paso indica que el servidor local no confirmó la nueva versión. Conviene distinguirlo de un fallo de actualización del navegador.
