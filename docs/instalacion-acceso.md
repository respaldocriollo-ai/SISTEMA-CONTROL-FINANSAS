# Volver a entrar e instalar Sistema Control Finansas

## Si ya tienes usuario

La invitación sirve para crear tu cuenta. Para volver desde ese enlace, pulsa **Ir a iniciar sesión**. El sistema comprueba si conservas una sesión válida. Si sigue activa, abre tus espacios. Si necesitas identificarte, usa tu nombre de usuario y contraseña, y el autenticador cuando se solicite.

Si no pudiste completar el registro y el enlace ya no funciona, pide a quien te invitó que revise el acceso y te envíe otra invitación si corresponde. Si ya tienes usuario pero falta una caja, pide que revisen los permisos de ese usuario en el proyecto. No crees un usuario nuevo para solucionar una falta de permisos.

## Guardar un acceso permanente

Tras completar el alta, guarda los códigos de respaldo antes de continuar. En **Instalar acceso rápido** encontrarás la página de ingreso permanente. Si vuelves otro día, busca **Ayuda y acceso → Instalar acceso** en el menú. Guarda la dirección principal de Finansas, sin el código de invitación, y mantén privados los enlaces de alta o recuperación.

- En Chrome o Edge de escritorio, pulsa **Instalar aplicación** si aparece o usa la opción de instalación del navegador.
- En Android, busca **Instalar aplicación** o **Añadir a pantalla de inicio** en el menú del navegador.
- En Safari de iPhone o iPad, usa **Compartir → Añadir a pantalla de inicio**.
- En Safari para Mac, busca **Archivo → Añadir al Dock** si tu versión lo permite.
- Si el navegador no ofrece instalación, guarda la página de ingreso en tus marcadores o favoritos.

El icono muestra un libro abierto sobre fondo oscuro. Al abrirlo se usa la página principal. El acceso rápido requiere conexión y respeta las comprobaciones de la sesión y los permisos. Instalar el icono no convierte el equipo en un dispositivo de confianza.

## Alcance del ensayo local

`node scripts/check-invitation-return.mjs` usa la interfaz real en Chromium con datos sintéticos y solicitudes interceptadas. Comprueba el retorno a la sesión o al formulario de ingreso, los errores de invitación y autenticador, la retirada del enlace temporal de la barra de direcciones, la limpieza del QR, los iconos y la pantalla de instalación. La detección de navegadores y los eventos de instalación se simulan. El ensayo no instala aplicaciones en dispositivos físicos ni demuestra compatibilidad de una versión concreta de Safari o Android.
