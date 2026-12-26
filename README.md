# Sistema Control Finansas

Control financiero de familias y proyectos con separación por titular. El módulo fiscal de Ecuador sigue en diseño.

Empieza por el [mapa general](docs/estructura.md). Para retomar el trabajo, consulta el [tablero de avance](docs/avance.md).

| Documento | Qué resuelve |
|---|---|
| [Producto](docs/producto.md) | Alcance y experiencia de usuario |
| [Arquitectura](docs/arquitectura.md) | Capas, datos, seguridad y reglas contables |
| [Mapa funcional](docs/mapa.md) | Pantallas, controles, endpoints y permisos |
| [Plano de implementación](docs/plano.md) | Contratos preliminares, pruebas y orden de entrega |
| [Fiscal Ecuador](docs/fiscal-ecuador.md) | Separación por RUC, preparación, emisión y presentación |
| [Facturación externa](docs/integracion-facturacion.md) | Conectores y conciliación |
| [Cloudflare](docs/cloudflare.md) | Validación remota, cuotas y publicación |
| [Operación Cloudflare](docs/operacion-cloudflare.md) | Reconectar Wrangler, desplegar el piloto y verificar su versión |
| [Contratos locales](docs/contratos-locales.md) | Rutas implementadas, límites y prueba reproducible |

## Desarrollo local

Con Node.js 24, ejecutar:

```sh
npm ci
npm run db:local
npm run dev
```

Wrangler indica la dirección local. La interfaz de desarrollo consulta `GET /api/v1/health`. El identificador D1 de `wrangler.jsonc` es un marcador para emulación local; el proyecto aún no tiene una configuración remota de publicación.

`npm run avance` calcula el porcentaje por hitos. `npm run check` valida TypeScript, coherencia del tablero y cola de incidencias, `npm test` ejecuta las pruebas y `npm run build` ensambla el Worker en modo dry-run. Si el entorno impide que Wrangler escriba en su ubicación de configuración por defecto, apunta `XDG_CONFIG_HOME` a un directorio escribible.

### Cuenta sintética local

Con las migraciones aplicadas, ejecutar `npm run seed:local` antes de iniciar Wrangler. La cuenta de pruebas es `piloto`; su contraseña y material de prueba se guardan en `.wrangler/local-fixture/account.json` y la clave de cifrado en `.dev.vars`, ambos ignorados por Git. No reutilizar estas credenciales fuera de la emulación. Con Wrangler en el puerto local 8787, `npm run smoke:auth` comprueba inicio de sesión, aislamiento de proyectos y revocación de la sesión. La comprobación requiere un código TOTP nuevo si ya se usó el del intervalo anterior.
