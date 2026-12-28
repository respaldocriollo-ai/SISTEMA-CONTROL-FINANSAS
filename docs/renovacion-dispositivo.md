# Bloqueo durante la renovación de confianza

El inicio de sesión comprueba el dispositivo al validar las credenciales y otra vez dentro de la escritura de la sesión. No añade viajes a la base de datos. Para familias y colaboradores, la sesión de un dispositivo marcado como de confianza vence al terminar los seis meses naturales contados desde su alta. El plazo no se amplía al entrar. En un reemplazo asistido, el dispositivo nuevo recibe su propio plazo. Las sesiones sin confianza y las de administración de plataforma duran como máximo 12 horas.

Al abrir la aplicación, una sesión antigua de 12 horas todavía válida puede adoptar el vencimiento de su dispositivo si se presentan ambas cookies correspondientes y el dispositivo sigue activo. No se reconstruyen sesiones caducadas ni cerradas. Al cerrar sesión manualmente se requiere la contraseña para volver. Las operaciones sensibles conservan sus verificaciones adicionales.

| Situación | Resultado |
|---|---|
| La confianza sigue vigente | La contraseña permite acceder sin ampliar el plazo ni emitir otra cookie de confianza. |
| El plazo vence durante la comprobación de contraseña | La operación se rechaza sin crear sesión. Al repetir el ingreso se requiere autenticador. |
| La confianza venció y el titular renueva con autenticador y nombre | Se emite una nueva confianza de seis meses naturales. |
| Un supervisor bloquea el registro de un teléfono aún conectado mientras se renueva | Si el bloqueo se confirma primero, esa renovación no abre sesión ni registra otro dispositivo. Una solicitud posterior que presente la cookie bloqueada recibe DEVICE_REVOKED. |

El bloqueo identifica una credencial de dispositivo. No identifica físicamente un teléfono después de borrar las cookies. Si el teléfono perdido alojaba el autenticador, conviene completar también la recuperación asistida, que sustituye el autenticador y retira las sesiones y los vínculos anteriores. Un código aceptado durante una carrera puede quedar consumido aunque la sesión se rechace.

## Verificación local

- `node --test tests/device-renewal.test.ts` reproduce las dos carreras en el Worker con SQLite en memoria. En un caso el supervisor bloquea el equipo entre la autenticación y la escritura. En el otro avanza el reloj de la base hasta el vencimiento. Se prueban además el acceso normal y la renovación válida.
- `node --test tests/device*.test.ts tests/team-recovery.test.ts` cubre aislamiento familiar, delegación, dispositivos y recuperación.
- `node scripts/smoke-team-race-local.mjs --devices` comprueba la gestión de equipos en Wrangler local y Chromium, en ambos idiomas, con cuentas de prueba.

## Continuidad entre versiones del Worker

Para ensayar la versión anterior identificada por `00d77589a9c6a58a471bb72f20f6e3caacda09ea`, ejecutar desde la raíz con el puerto local 19941 libre.

```sh
node scripts/rehearse-session-upgrade.mjs --base 00d7758
```

El selector acepta únicamente `00d7758` o `1a737a5`. Sin argumentos conserva el recorrido original de `1a737a5` documentado en [Continuidad de sesión](continuidad-sesion.md). Las bases se fijan a identificadores completos. No se aceptan ramas, HEAD ni rutas. Si falta el objeto local de Git o las migraciones difieren, el programa detiene el ensayo. No descarga una versión ni ejecuta cambios en Cloudflare.

En la base `00d7758`, además de los controles del propietario y administrador, se comprueba un lector de prueba. Las cuatro instancias sucesivas de Wrangler comparten una sola base D1 temporal.

| Etapa | Comprobación |
|---|---|
| Versión anterior | La sesión existente del lector aún es válida aunque su confianza haya vencido. La contraseña sola no abre otra sesión. |
| Versión actual | El autenticador permite renovar por seis meses naturales. Se bloquea el registro anterior desde el propietario. El bloqueo termina su sesión sin afectar la nueva. |
| Regreso a la anterior | La credencial bloqueada sigue rechazada. El nuevo registro conserva su identificador y vencimiento y permite iniciar una segunda sesión sin otro código. |
| Regreso a la actual | Las dos sesiones del registro renovado siguen presentes hasta que el propietario lo bloquea. Desde entonces ambas fallan y la contraseña con esa credencial se rechaza. El propietario mantiene su acceso y su saldo. |

El ensayo presenta explícitamente la cookie caducada para comprobar al servidor incluso si un cliente conserva esa credencial. No presupone que un navegador siempre conserve la cookie pasada su fecha. El recorrido con `00d7758` pasó en las cuatro instancias, con saldo final de 99,66 USD y sin duplicar los movimientos de prueba. El resultado cubre un cambio de código con el mismo esquema y la misma clave de cifrado sintética. No acredita una migración, restauración o despliegue remoto.
