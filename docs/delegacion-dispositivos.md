# Ayuda de un administrador para recuperar los dispositivos del propietario

Cada propietario puede autorizar individualmente a un administrador vigente de su familia. El permiso está desactivado inicialmente. El administrador autorizado puede ver la lista de dispositivos de confianza de **ese propietario**, bloquear uno de ellos y generar un enlace de recuperación para él. Los dispositivos son de la cuenta de usuario y su bloqueo cierra las sesiones de ese dispositivo en todos sus espacios. La autorización no modifica roles, derechos contables ni permisos sobre los demás usuarios.

El enlace de recuperación asistida dura 24 horas y se usa junto con la contraseña actual del propietario. Quien asiste no debe recibir esa contraseña, el código del autenticador, el QR ni los códigos personales de respaldo. La recuperación requiere configurar y confirmar un nuevo autenticador y nombrar el dispositivo. La capacidad original de los propietarios para ayudar a miembros y empleados se conserva.

## Autorización y revocación

- El propietario debe tener una sesión vigente y confirmar cada cambio con su propio autenticador. Si acaba de usar un código para iniciar sesión, debe esperar al siguiente. Se comparte el contador de pasos ya aceptados con el ingreso normal. Hay cinco verificaciones por ventana de quince minutos y propietario.
- La migración 0042 guarda una secuencia inmutable por familia, propietario y administrador. Cada cambio incluye hora, revisión, acción y causa. Para acciones del propietario queda el intervalo temporal verificado. La bitácora no almacena códigos, claves, enlaces ni secretos del autenticador.
- En la misma instrucción SQL se comprueban nuevamente sesión, cuenta activa, pertenencia, rol, revisión, credencial y paso temporal. Se registra el cambio y se invalidan los enlaces emitidos por esa persona para ese propietario dentro de esa familia.
- Cambiar de rol, retirar o eliminar la membresía o deshabilitar cualquiera de las dos cuentas termina la delegación. Restaurar la membresía o la cuenta exige una autorización nueva. Ningún enlace anterior se reactiva.
- La vista available_recovery_codes verifica autoridad y caducidad antes de comenzar, al preparar el enrolamiento y al consumir el enlace dentro de la transacción de recuperación. Si se revoca durante el proceso, no se sustituye el autenticador. Los códigos personales de respaldo permanecen independientes.
- Revocar impide nuevas actuaciones, sin deshacer un bloqueo o una recuperación ya completados. Cada relación se evalúa por separado. Un derecho distinto concedido en otra familia permanece vigente.

## API

`GET /api/v1/device-delegations?familyId=...` entrega role y members con username, enabled y revision. El propietario ve administradores elegibles. El administrador ve únicamente los propietarios que lo han autorizado. Más de cien filas produce DELEGATION_CAPACITY sin resultados parciales.

`PUT` a la misma dirección acepta únicamente username, enabled, revision y code de seis dígitos. Se exige el origen de la aplicación. El propietario viene de la sesión. Para cambiar un permiso se utiliza la revisión devuelta por la consulta. Un conflicto 409 obliga a recargar antes de decidir de nuevo. Un código inválido o reutilizado genera 401 INVALID_TOTP. Se mantienen las rutas de device-management para listar, bloquear y emitir enlaces.

Pruebas sintéticas locales con `node --test tests/device-delegation.test.ts tests/device-trust.test.ts`. Incluyen revocación durante la recuperación, pérdida de sesión durante el cambio, reactivación, doble envío y aislamiento entre familias.
