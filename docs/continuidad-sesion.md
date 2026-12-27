# Continuidad de sesiones y saldos al actualizar el Worker

Antes de una publicación, ejecuta desde la raíz del repositorio con Node 24, Git, tar y dependencias ya instaladas.

```sh
node scripts/rehearse-session-upgrade.mjs
```

La prueba requiere el puerto local 19941 libre y el objeto Git de `1a737a5` disponible. No acepta argumentos, URLs ni datos de usuarios. Si el puerto está ocupado, detén solo el proceso de pruebas que lo esté usando o espera a que concluya. No se debe reutilizar un Worker de desarrollo ya iniciado.

## Preparación aislada

El script extrae mediante `git archive` el código anterior A, fijado en `1a737a505cdf31f4bf7084daac2cfa6a6adf315c`. B se construye con una copia de los archivos actuales de código, catálogo y migraciones, incluidos los cambios aún no confirmados. El ensayo marca B con una huella local del contenido copiado y comprueba la versión esperada en cada respuesta. Esa huella sirve para distinguir ambos arranques y no identifica una publicación de Cloudflare.

Se utiliza un directorio privado en `/tmp`, una única base D1 desechable, un Durable Object de contraseña local y dos usuarios ficticios. Se generan claves, contraseñas y autenticadores para esta ejecución. No se leen configuraciones de cuenta o secretos del proyecto. Wrangler recibe configuración y directorio de usuario temporales, se ejecuta con `--local`, se desactivan llamadas salientes del Worker y el cliente solo envía solicitudes a `127.0.0.1:19941` sin seguir redirecciones. El estado se elimina al terminar normalmente o ante un error controlado. La salida omite credenciales, cookies y contenidos de respuestas.

Se compara la lista de migraciones SQL y su contenido antes de crear la base. Si difieren, se interrumpe el ensayo. En este caso se necesita una revisión de compatibilidad de esquema y una prueba específica de migración y recuperación.

## Controles por fase

| Fase | Comprobación |
| --- | --- |
| A inicial | El propietario y la administradora acceden con contraseña y autenticador. Ambos registran un dispositivo de confianza. Se verifica la vigencia de seis meses, un proyecto visible por usuario, denegación de otro proyecto con el mismo identificador en otra familia e ingreso de 123,45 USD. |
| B actualizada | Acepta las dos sesiones iniciales y conserva los vencimientos. La repetición del ingreso devuelve el asiento original. Se registra un egreso de 23,79 USD y se comprueba el saldo de 99,66 USD tanto en el resumen como en el extracto. Cada usuario inicia otra sesión con contraseña y la confianza original, sin renovar la credencial del dispositivo. |
| Bloqueo en B | El propietario bloquea el dispositivo de la administradora. Sus dos sesiones, emitidas respectivamente por A y B, pierden acceso a identidad, proyectos y saldos. La credencial bloqueada tampoco permite un nuevo inicio de sesión. |
| Retorno a A | Se reinicia la versión anterior sobre la misma D1. Las sesiones del propietario emitidas por ambas versiones funcionan. El egreso de B conserva su identificador al repetir la solicitud. El saldo y la revocación persisten. |
| Segundo arranque de B | Se repiten las comprobaciones de acceso, vencimiento, aislamiento, saldo, idempotencia y bloqueo sin volver a cargar datos. |

## Interpretación

La ejecución debe finalizar con código cero y el mensaje `OK D1 local única`. Cualquier estado HTTP inesperado, cookie cambiada en una lectura, acceso ajeno, duplicado, modificación de saldo o reactivación del dispositivo interrumpe la prueba. Conserva la fase y el mensaje de error, sin compartir datos de sesión.

Este ejercicio comprueba el Worker, las rutas HTTP y D1 al reiniciar código compatible. La clave de cifrado permanece igual entre versiones. El cliente local reproduce explícitamente las cookies recibidas. No simula seis meses de tiempo transcurrido, una ventana de indisponibilidad real, una restauración de copia, una rotación de claves, el almacenamiento de un navegador o la latencia de Cloudflare. Volver a una versión de código conserva los datos de la versión posterior, incluidas sus revocaciones. Restaurar una copia antigua de la base exigiría una estrategia independiente para evitar recuperar credenciales bloqueadas.

## Evidencia local

La ejecución completa con las migraciones 0001 a 0053 terminó correctamente en los cuatro arranques. Las dos sesiones del propietario siguieron operativas tras el retorno y las dos sesiones del equipo bloqueado siguieron denegadas. La cuenta mantuvo 99,66 USD. En dos ensayos negativos, el puerto ocupado y un argumento inesperado detuvieron el script durante la preparación. Este resultado corresponde a la copia local de desarrollo y debe repetirse sobre la versión que se vaya a publicar.
