# Volver a entrar e instalar Sistema Control Finansas

## Si ya tienes usuario

La invitación sirve para crear tu cuenta. Para volver desde ese enlace, pulsa **Ir a iniciar sesión**. El sistema comprueba si conservas una sesión válida. Si sigue activa, abre tus espacios. Si necesitas identificarte, usa tu nombre de usuario y contraseña, y el autenticador cuando se solicite.

Si no pudiste completar el registro y el enlace ya no funciona, pide a quien te invitó que revise el acceso y te envíe otra invitación si corresponde. Si ya tienes usuario pero falta una caja, pide que revisen los permisos de ese usuario en el proyecto. No crees un usuario nuevo para solucionar una falta de permisos.

## Guardar un acceso permanente

Tras completar el alta, guarda los códigos de respaldo antes de continuar. En **Instalar acceso rápido** encontrarás la página de ingreso permanente. Si vuelves otro día, busca **Ayuda y acceso → Instalar acceso** en el menú. Guarda la dirección principal de Finansas, sin el código de invitación, y mantén privados los enlaces de alta o recuperación.

Si abriste la invitación desde un chat, pulsa **Copiar enlace de ingreso** y pégalo en el navegador que quieras usar habitualmente. El botón copia únicamente la dirección principal del sitio. No transfiere tu sesión, claves, código QR, parámetros ni invitación. Si el navegador bloquea el portapapeles, aparece un campo de solo lectura con el texto seleccionado. Usa la acción Copiar del dispositivo. En un navegador diferente es posible que debas identificarte otra vez.

- En Chrome o Edge de escritorio, pulsa **Instalar aplicación** si aparece o usa la opción de instalación del navegador.
- En Android, busca **Instalar aplicación** o **Añadir a pantalla de inicio** en el menú del navegador.
- En Safari de iPhone o iPad, usa **Compartir → Añadir a pantalla de inicio**. Si no ves la acción, revisa **Editar acciones**. Activa **Abrir como app web** si aparece y pulsa **Añadir**.
- En Safari para Mac, busca **Archivo → Añadir al Dock** si tu versión lo permite.
- Si el navegador no ofrece instalación, guarda la página de ingreso en tus marcadores o favoritos.

El icono muestra un libro abierto sobre fondo oscuro. Al abrirlo se usa la página principal. El acceso rápido requiere conexión y respeta las comprobaciones de la sesión y los permisos. Instalar el icono no convierte el equipo en un dispositivo de confianza.

## Alcance del ensayo local

`node scripts/check-invitation-return.mjs` usa la interfaz real en Chromium con datos sintéticos y solicitudes interceptadas. Comprueba el retorno a la sesión o al formulario de ingreso, los errores de invitación y autenticador, la retirada del enlace temporal de la barra de direcciones, la limpieza del QR, los iconos y la pantalla de instalación. La detección de navegadores y los eventos de instalación se simulan. El ensayo no instala aplicaciones en dispositivos físicos ni demuestra compatibilidad de una versión concreta de Safari o Android.

`node scripts/check-install-platforms.mjs` comprueba los textos en español e inglés entre 320 y 1280 píxeles, iPad con identificación de escritorio, apertura en modo independiente, copia de la dirección limpia, bloqueo del portapapeles y eventos de instalación simultáneos. Usa respuestas locales y funciones simuladas. No escribe en el portapapeles real.

Los menús varían según la versión y las políticas del navegador. Si el navegador no ofrece el evento de instalación, no aparece un botón que finja instalar. La aceptación de una solicitud tampoco garantiza que el sistema haya terminado de crear el icono. Para cerrar la validación física hay que abrir el acceso desde la pantalla de inicio o escritorio de cada plataforma, comprobar que abre la raíz del sitio y verificar la autenticación cuando el sistema usa una sesión separada.

## Actualización y retorno tras una caída de red

Después de una primera visita con conexión, si el navegador autoriza el registro, el service worker de Finansas solicita siempre por red las navegaciones de inicio a `/` o `/index.html`. Si el transporte falla, muestra una página mínima en español o inglés según el navegador. **Volver a intentar** abre únicamente la raíz. Si aún tenías que activar tu usuario, vuelve a abrir el enlace original de invitación cuando recuperes la conexión.

El aviso no contiene información del usuario, no incluye formularios y no se almacena. El service worker no guarda el sitio, las respuestas de la API, el diario ni las credenciales. No intercepta la API ni reenvía operaciones. Los errores HTTP del servidor se mantienen. Al activarse o al recibir la señal de salida de la interfaz se retiran únicamente las cachés del espacio de nombres `finansas-pwa-`. El navegador administra por separado su caché HTTP de activos públicos. El cierre de sesión aún requiere que el servidor lo confirme. Sin registro previo o con políticas que bloquean este mecanismo puede aparecer la página de error propia del navegador.

### Ensayo de actualización

`node scripts/check-pwa-upgrade.mjs` requiere Chromium, Node, tar y acceso de lectura al objeto Git local `00d7758`. Sirve por la interfaz local los archivos reales de esa revisión y después los archivos candidatos en el mismo origen, sin borrar la caché HTTP. El servidor reproduce revalidación con ETag y respuestas 304 para activos sin cambios. La API se simula con información sintética.

La revisión inicial no tenía service worker. Una sesión comprueba el primer registro real durante la actualización. Otra introduce deliberadamente un registro anterior y una caché obsoleta sintéticos para verificar la sustitución, el aislamiento respecto de otros nombres de caché y la eliminación tras salir. Se provocan cortes de transporte antes y después de cerrar sesión. Se comprueba la respuesta 503 sin información privada, el retorno por teclado y la respuesta 401 de la API tras salir. El ensayo no verifica cabeceras reales del CDN, un despliegue remoto ni el comportamiento de Safari físico.

## Verificación en teléfono y tableta físicos

Repite el recorrido en cada equipo con datos sintéticos y una segunda sesión de control en escritorio. Usa nombres distintos para identificar los equipos de prueba. El bloqueo afecta al acceso elegido, así que conserva la sesión de escritorio.

1. Instala desde la dirección principal. Cierra el navegador y abre el icono. Comprueba que llega al ingreso o al espacio autorizado sin volver a pedir la invitación. Si exige iniciar sesión, identifica el nuevo acceso con un nombre propio.
2. En vertical y horizontal, abre el menú y un informe de prueba. Comprueba que puedes leer los importes y cerrar el informe sin que los controles se superpongan.
3. Cierra la aplicación, desconecta la red y vuelve a abrir el icono. Debe aparecer un aviso de conexión sin datos privados. Restablece la red y verifica el retorno al espacio.
4. Deja la aplicación en segundo plano. Desde el escritorio bloquea únicamente el acceso identificado en el paso 1. Con conexión, vuelve a la aplicación, pulsa Atrás si está disponible y abre de nuevo el icono. El informe debe permanecer inaccesible y la sesión del escritorio debe seguir funcionando.

Anota por equipo la fecha, versión de la aplicación, sistema operativo, navegador y versiones, tipo de acceso creado y resultado de cada paso. Marca como pendiente cualquier prueba omitida o realizada solo con marcador. Si reaparecen datos tras el bloqueo, detén la validación y registra la secuencia sin capturas privadas, nombres de usuarios, enlaces ni códigos.
