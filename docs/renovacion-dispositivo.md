# Bloqueo durante la renovación de confianza

El inicio de sesión comprueba el dispositivo al validar las credenciales y otra vez dentro de la escritura de la sesión. No añade viajes a la base de datos. Se mantienen los seis meses naturales de confianza y la duración independiente de cada sesión.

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
