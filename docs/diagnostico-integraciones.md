# Ensayo de configuración de Telegram y facturación

Antes de preparar un despliegue, comprueba una configuración **ficticia** en un equipo local con Node 24 y sin conexión. El comando valida la forma de los datos y la coherencia de los interruptores. No obtiene secretos de Cloudflare, del entorno, de archivos de configuración ni de la cuenta del usuario. Tampoco registra un bot, llama al proveedor, escribe en D1, activa módulos o concede permisos. La salida contiene exclusivamente mensajes fijos y nombres de campos conocidos.

Usa solo datos sintéticos. No redirijas archivos de secretos, no copies credenciales ni envíes nombres de titulares, RUC o enlaces privados. Usa exclusivamente la entrada estándar en tubería para las simulaciones propias. El programa no acepta parámetros con valores de configuración ni entrada interactiva.

## Pruebas de referencia

Desde la raíz del proyecto, genera un ejemplo completo en memoria, comprueba el estado predeterminado y simula una configuración incompleta.

```sh
node scripts/check-integration-config.ts --demo --expect all
printf '%s' '{}' | node scripts/check-integration-config.ts --stdin
printf '%s' '{"TELEGRAM_ENABLED":"true"}' | node scripts/check-integration-config.ts --stdin --expect commands
```

El último ejemplo termina con código 1 y señala el nombre del bot, el secreto del webhook y el interruptor de comandos pendientes. Ningún valor se muestra. La primera ejecución genera datos aleatorios que se descartan al terminar.

| Código | Interpretación |
| --- | --- |
| 0 | Formato coherente con el objetivo. Sin objetivo, también se admite que ambos canales estén apagados. |
| 1 | Configuración parcial, flags incoherentes, secretos compartidos o activación esperada ausente. |
| 2 | Entrada o argumento incorrectos. Verifica UTF-8, tamaño, claves y tipos. |

`--expect` admite `telegram` para vinculación, `commands` para vinculación y comandos, `invoices` para la bandeja de facturación o `all` para los tres. Se comprueban también los campos que se hayan preparado en otro canal aunque su interruptor esté apagado.

## Formato del ensayo

La entrada es un objeto JSON de hasta 16 KiB, con todos sus valores en texto y sin claves duplicadas. Las banderas aceptan las cadenas exactas `"true"` o `"false"`. Una bandera ausente equivale a apagada. La herramienta acepta únicamente las siguientes claves.

| Clave | Comprobación |
| --- | --- |
| TELEGRAM_ENABLED | Interruptor del vínculo. |
| TELEGRAM_COMMANDS_ENABLED | Requiere el vínculo habilitado si se solicitan comandos. |
| TELEGRAM_BOT_USERNAME | De 5 a 32 caracteres, comienza por letra latina, admite letras, dígitos y guion bajo y termina en bot. Sin arroba. |
| TELEGRAM_WEBHOOK_SECRET | De 32 a 256 letras latinas, dígitos, guiones o guiones bajos. El token de administración del bot queda fuera del ensayo. |
| INVOICE_CONNECTOR_ENABLED | Interruptor de la bandeja previa. |
| INVOICE_CONNECTOR_SECRET | 64 caracteres hexadecimales. Independiente del secreto de Telegram. |
| INVOICE_CONNECTOR_SCOPE | JSON codificado como cadena de hasta 4096 caracteres con exactamente nueve campos de texto. |

Ejemplo para preparar la bandeja con el interruptor apagado. La cadena de alcance se valida contra los formatos de los identificadores, el punto de venta y el catálogo de monedas del sistema.

```sh
node --input-type=module <<'JS'
import {diagnose} from './scripts/check-integration-config.ts';
import {randomBytes} from "node:crypto";
const scope = {
  connectionId:"demo", familyId:"demo", bookId:"demo", legalEntityId:"demo",
  assignmentId:"demo", issuerTaxId:"DEMO", establishment:"001", pointOfSale:"001", currency:"USD"
};
const result=diagnose(JSON.stringify({
  INVOICE_CONNECTOR_ENABLED:"false",
  INVOICE_CONNECTOR_SECRET:randomBytes(32).toString("hex"),
  INVOICE_CONNECTOR_SCOPE:JSON.stringify(scope)
}));
console.log(result.lines.join('\n'));
process.exitCode=result.exit;
JS
```

Esta variante usa la función local del mismo comprobador para que los datos simulados permanezcan en memoria y solo se impriman los mensajes.

## Qué queda por verificar

Un formato válido no acredita titularidad, aleatoriedad de los secretos, alcance activo en D1, firma de entregas reales, permisos del usuario, recepción del mensaje, consumo de CPU o conexión con un proveedor. Los adaptadores vuelven a comprobar la configuración en ejecución. En particular, una entrega firmada va a la bandeja previa y requiere revisión. Para detalles operativos consulta [Telegram](telegram.md) y [facturación](conector-facturacion-v1.md).

La regresión `node --test tests/integration-config-cli.test.ts` compara el resultado con las rutas reales invocadas en memoria, sin red ni base de datos. También comprueba que argumentos inválidos, campos desconocidos, JSON incorrecto y datos demasiado grandes no aparezcan en los mensajes del programa. Actualiza las pruebas y el comprobador junto con los contratos de los adaptadores cuando cambien.

## Ensayo de autenticación de webhooks

En modo `--demo` el programa verifica ambos receptores reales en memoria, con claves aleatorias exclusivas del ensayo. El comprobador falla con código 1 si la autenticación no se comporta como se espera. En modo `--stdin` se mantiene solo la validación de formato.

- Telegram recibe un objeto vacío con el encabezado correcto y debe acusar recibo sin iniciar una vinculación. Al cambiar un carácter del secreto debe responder 403.
- Para facturación, Node firma el texto exacto en UTF-8 precedido por la marca de tiempo y el identificador de entrega, separados por puntos. El receptor WebCrypto valida la firma y debe rechazar la lista vacía con 400. Un espacio adicional, un identificador diferente o una marca de tiempo firmada seis minutos atrasada o adelantada deben dar 401.
- El ensayo falla si intenta consultar la base de datos. No envía mensajes, no procesa facturas y no valida la conectividad externa.
