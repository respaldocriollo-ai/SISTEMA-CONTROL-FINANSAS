# Alta inicial aislada del administrador de plataforma

## Estado operativo

El Worker exige que el identificador configurado en `PLATFORM_ADMIN_ID` corresponda a una cuenta ya habilitada y con autenticador verificado. El secreto por sí solo no crea esa cuenta. La aplicación carece de alta pública de primer administrador. El archivo `scripts/seed-local.ts` genera datos de demostración con permisos familiares y no sirve como instalación limpia.

El ensayo siguiente comprueba una propuesta de aprovisionamiento fuera de línea y el flujo HTTP existente. **Queda pendiente un mecanismo de aprovisionamiento real de D1** con entrega privada de la clave de alta, comprobación del autenticador humano y custodia de respaldos. El ensayo no habilita ese mecanismo en producción.

## Reproducir

Con Node 24 y las dependencias instaladas, ejecutar desde la raíz.

```sh
node scripts/rehearse-bootstrap-local.mjs
```

No acepta argumentos, rutas de bases, cuentas, archivos de secretos ni enlaces. Usa una carpeta privada desechable en /tmp con su propio esquema, Wrangler en modo local y un puerto efímero en 127.0.0.1. Bloquea solicitudes externas desde el Worker y redirecciones del cliente. Solo se copia el código, las migraciones y la dependencia de contraseñas. Las claves temporales del Worker se escriben en esa carpeta con permisos 0600. Las contraseñas y semillas de autenticador se generan en memoria. El ensayo no imprime datos de acceso y borra su estado al finalizar.

## Controles y evidencia

1. Instalar todas las migraciones en una base local nueva. Verificar cero usuarios, familias, libros, códigos, permisos y credenciales.
2. Con el servidor detenido, generar dos candidatos independientes mediante las funciones de identidad de la aplicación. Crear verificadores de contraseña, cifrar la semilla del autenticador y guardar solo las huellas de ocho respaldos. El ensayo simula ambos lados de la validación TOTP.
3. Inyectar un fallo de unicidad en el segundo respaldo y verificar que la transacción revierte incluso el usuario y la credencial. Repetir con dos conexiones SQLite independientes sincronizadas antes de iniciar `BEGIN IMMEDIATE`. Dentro de la transacción, insertar solo si siguen vacías las tablas de usuarios, familias y libros. Un candidato gana y los reintentos quedan excluidos. La cuenta carece de membresías.
4. Configurar únicamente la cuenta ganadora como administradora de plataforma con una versión de invitación aleatoria. Iniciar Wrangler. Verificar que requiere sesión, que el emisor no ve libros y que el código de emisión no se puede reutilizar.
5. Crear dos configuraciones de autenticador para un único enlace de familia. Intentar cuatro confirmaciones simultáneas y un reintento. Solo una devuelve sesión y respaldos. La persona ganadora tiene un hogar y rol de propietaria. El emisor continúa sin libros y no puede crear invitaciones de personal en esa familia.
6. Desde la cuenta propietaria, abrir un proyecto con dos cajas y un rubro de ingreso. Repetir la carrera para la invitación de asistente, concediendo únicamente una caja y el rubro. Verificar que la asistente no ve la segunda caja, el hogar, el nombre familiar ni la administración de plataforma.
7. Detener el servidor y verificar integridad referencial, tres usuarios, tres autenticadores, 24 respaldos, una familia, dos libros, una sola membresía y un permiso de caja. Reintentar el aprovisionamiento inicial y comprobar los mismos totales.

## Límites y condiciones para producción

El acceso directo a SQLite es exclusivo de la base temporal de Miniflare, con el servidor detenido. El ensayo depende de su estructura local de archivos y se detiene si no identifica una base única. No se debe aplicar este procedimiento a una base remota ni copiar esta base, sus cuentas o sus claves.

Para una instalación real se propone una herramienta de operador fuera de la aplicación, sin ruta pública. El responsable debe elegir su nombre y contraseña por canal privado y confirmar el código generado por su propio dispositivo antes de guardar las credenciales. Los respaldos deben entregarse una sola vez para su custodia. El alta inicial debería usar un lote atómico compatible con D1, una marca irreversible de instalación y verificación de base vacía en la misma transacción. La marca y el retiro del permiso temporal de aprovisionamiento impedirían reabrir el alta tras borrar o restaurar datos. En este ensayo la exclusión depende de que la base ya esté ocupada y de retirar el arnés al arrancar el servidor. No se prueba la eliminación total de datos ni existe una marca permanente nueva.

Una vez verificado el identificador de la cuenta, aplicar el procedimiento de [invitaciones de plataforma](invitaciones-plataforma.md). La autorización para emitir enlaces de familias no otorga acceso contable. Cada propietario administra a sus colaboradores.

## Segundo ensayo con sello de cierre y D1.batch

```sh
node scripts/bootstrap-plan-local.mjs
```

Este segundo programa funciona de manera independiente del anterior. Genera en memoria un plan parametrizado y lo comprueba mediante la API D1 local de Miniflare incluida con Wrangler. Crea el esquema actual en una carpeta temporal y añade una tabla de laboratorio y dos disparadores exclusivamente a esa copia. No escribe migraciones en el repositorio ni crea rutas de alta. El programa rechaza cualquier argumento, incluido el modo remoto. El Worker auxiliar solo responde 404 en bucle local.

El generador utiliza una identidad aleatoria, contraseña y autenticador simulados. Los datos de la clave, el secreto TOTP, la contraseña y los ocho respaldos legibles no se escriben en archivos ni se imprimen. La base local conserva temporalmente las representaciones cifradas o derivadas necesarias. El plan no se exporta. No requiere credenciales de Cloudflare.

### Composición del lote

| Posiciones | Condición y efecto |
|---|---|
| 1 | Reservar la única fila de cierre con un identificador aleatorio si el sello y las tablas de aplicación están vacíos. La condición se evalúa dentro del lote. |
| 2 y 3 | Crear usuario y autenticador verificado solo si la reserva corresponde al lote y sigue abierta. |
| 4 a 11 | Insertar las ocho huellas de respaldo con la misma condición. |
| 12 | Cerrar la reserva solo si existen el usuario habilitado, un autenticador verificado y ocho respaldos sin consumir. Una cantidad incorrecta provoca una violación de restricción que revierte todo el lote. |

El identificador de reserva no es una contraseña ni habilita acceso por sí solo. La repetición exacta tampoco reabre una reserva cerrada. Se reconoce al ganador por la fila devuelta al cerrar y se contrasta con el único usuario creado. Dos disparadores impiden la eliminación y modificación ordinarias del sello cerrado.

### Evidencia y alcance

El ensayo comprobó 70 tablas de la aplicación con el esquema vigente. Una familia aislada y un usuario deshabilitado, por separado, impidieron el alta. Un respaldo duplicado y un respaldo omitido provocaron la reversión de los lotes respectivos, sin dejar reserva, usuario ni credenciales. Cuatro lotes concurrentes con dos identidades produjeron una sola alta. El sello persistió tras reiniciar Miniflare. Incluso tras eliminar las tres clases de registros de identidad en la copia desechable, un nuevo intento quedó excluido.

**La prueba acredita viabilidad en D1 local.** La propuesta requiere un cambio de esquema antes de un uso real. El ensayo no incluye ese cambio en el producto ni ofrece una herramienta para producción. Los disparadores ordinarios no resisten la eliminación del esquema por un operador privilegiado o la restauración de una copia anterior a la instalación.

Antes de valorar una implantación, revisar por separado los siguientes puntos.

- Fijar el inventario y la versión del esquema aprobados. El ensayo descubre las tablas desde el esquema local y excluye las internas de SQLite y Cloudflare. Una tabla nueva de catálogo precargada, el historial de migraciones o un intento previo de acceso podrían impedir una instalación futura. Evitar borrar datos para saltar esta condición.
- Verificar límites de longitud, consultas, tiempo y escrituras en el entorno objetivo. El primer comando genera un predicado por tabla, sin leer filas completas. La prueba de Miniflare no mide CPU ni facturación de D1 remoto.
- Comprobar la identidad y el autenticador del operador real, definir la entrega protegida de los respaldos y custodiar la clave de cifrado. Nada de ello se sustituye por los valores aleatorios de laboratorio.
- Validar una vía privada que garantice una transacción indivisible de 12 instrucciones. No dividir el lote ni copiar parámetros a un archivo SQL o a la línea de órdenes. Tras un resultado de red incierto, cotejar el identificador de reserva y la cuenta ganadora en lugar de emitir otro juego de credenciales.
- Retirar el permiso temporal de instalación y conservar una evidencia de cierre independiente de la propia base antes de habilitar tráfico. Una restauración anterior al sello requiere revisión explícita y no debe reactivar por sí sola el aprovisionamiento.
