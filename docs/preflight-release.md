# Control local de configuración antes del lanzamiento

El verificador compara una configuración candidata con un destino aprobado independientemente. No elige recursos, no consulta Cloudflare, no abre configuraciones locales ni variables de entorno, no realiza despliegues y no emite autorizaciones. No necesita credenciales.

## Preparar la entrada

Entregar por entrada estándar un objeto JSON UTF-8 estricto de hasta 32 KiB, sin comentarios, duplicados ni claves desconocidas. Usar solo metadatos públicos de configuración. No introducir secretos, archivos de credenciales, volcados del entorno ni el contenido de archivos privados de Wrangler. Para probarlo sin datos reales, ejecutar `node --test tests/release-config.test.ts`.

- `config` contiene el objeto candidato de Wrangler. Debe representar todas las opciones de despliegue, sin ocultar claves desconocidas para forzar un resultado favorable. Si una variable contiene un secreto, detenerse antes de pasar el documento al verificador. Moverla a la gestión de secretos y revisar si se expuso.
- `approved` se omite en local y es obligatorio en los otros dos modos. Lo prepara quien revisa el destino, a partir de la autorización de publicación. Nunca copiar automáticamente los valores de `config` a este objeto.
- Los campos obligatorios de `approved` son `accountId` (32 dígitos hexadecimales), `revision` (40 dígitos hexadecimales), `workerName`, `databaseName`, `databaseId` (UUID en minúsculas) y `workersDev` (booleano). La revisión debe coincidir con `vars.APP_VERSION`. No se admite elegir el destino mediante opciones adicionales o nombres de archivo.

Ejecutar solo el modo correspondiente al documento recibido.

```sh
node scripts/check-release-config.mjs local < candidato-local.json
node scripts/check-release-config.mjs pilot < candidato-piloto.json
node scripts/check-release-config.mjs production < candidato-produccion.json
```

| Modo | Controles |
| --- | --- |
| local | Emulación con el nombre del repositorio, D1 local de marcador nulo, versión local, sin cuenta ni publicación explícita. No utilizar ese archivo para desplegar. |
| pilot | Nombre reservado y huella del UUID histórico de la base del piloto. Si la base cambia, revisar la autorización y actualizar la huella en el código. Exige workers.dev y desactiva las URL de vista previa. La financiación activa se admite solo con la familia sintética del piloto. |
| production | Exige una decisión explícita sobre cuenta, Worker, D1, versión y workers.dev. Rechaza la D1 histórica del piloto, nombres de prueba y URL de vista previa. No existe un destino de producción predeterminado. |

Todos los modos restringen la configuración al Worker, sus recursos estáticos, el ejecutor de contraseñas y una sola base enlazada como `DB` con directorio `migrations`. Un segundo binding, cambio de runtime, rutas, entornos anidados o configuración adicional requieren revisión previa. Esta primera política no cubre dominios propios.

En producción, `EMAIL_ENABLED`, `TELEGRAM_ENABLED`, `TELEGRAM_COMMANDS_ENABLED` e `INVOICE_CONNECTOR_ENABLED` deben contener exactamente el texto `false`. En local y piloto se admite omitir los tres últimos por sus valores desactivados de origen. La financiación se mantiene desactivada al lanzar producción. Cualquier activación posterior requiere un procedimiento específico.

## Interpretación y límites

La salida solo contiene mensajes fijos. El estado 0 indica que el documento cumple la política local. El estado 1 indica una discrepancia de recursos, bindings, variables o exposición. El estado 2 indica modo incorrecto o entrada ilegible, ambigua o demasiado grande. Ante cualquier fallo, detener la publicación y revisar el documento con su responsable. No imprimir la entrada en logs.

Este control no verifica la existencia de recursos, la identidad de quien aprueba, el SHA real del checkout ni los valores efectivos del servidor. Antes de publicar hay que comprobar esos datos, los secretos y canales remotos, las migraciones y la restauración del respaldo por la vía operativa autorizada. Un documento superado pierde validez si se modifica la configuración o se aplican opciones adicionales al desplegar.
