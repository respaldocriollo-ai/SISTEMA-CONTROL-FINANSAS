# Instrucciones del repositorio

- Usa el checkout existente. El tablero de trabajo está en [docs/avance.md](docs/avance.md).
- Antes de operar Cloudflare, lee [docs/operacion-cloudflare.md](docs/operacion-cloudflare.md). La vía probada es Wrangler fijado por el proyecto, OAuth por código de dispositivo si falta sesión, y configuración explícita del piloto. La sesión del navegador y la de Wrangler son independientes.
- Conserva el aislamiento del piloto `sistema-control-finansas-piloto`. No toques Workers, bases D1, zonas ni el sufijo de cuenta de Mundo Aventuras al desplegar Finansas.
- Solo ejecuta despliegues y migraciones remotas si están autorizados para el turno. Registra el SHA, la versión y las comprobaciones realizadas. El HTTP 200 público no acredita que el inicio de sesión funcione.
