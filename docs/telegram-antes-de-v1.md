# Telegram antes de la 1.0 · propuesta de producto

Revisión de la versión 738c55a. Este documento propone cambios. No activa permisos, servicios ni comandos. Ver [contrato actual](telegram.md) y [recuperación](telegram-resiliencia.md).

## Qué resolver primero

Una asistente con dos profesionales necesita elegir dónde cobrar, confirmar el reparto del pago y saber cuánto efectivo entregar. Un propietario necesita revisar cada caja sin contar una transferencia como billetes ni registrar dos veces una venta. La familia necesita anotar gastos cotidianos con pocas palabras.

| Hoy | Oportunidad | Límite |
|---|---|---|
| /start, /ayuda, /proyectos, QR y código de vinculación | Mostrar el siguiente paso si aún faltan permisos | No revelar si hay cuenta antes de vincular |
| /cuentas, /rubros, /gasto, confirmación y cancelación | Favoritos por espacio y frases cortas | Un favorito rellena un borrador, nunca confirma |
| /resumen y /pagos según acceso | Precuadre diario restringido y comparación por profesional para propietarios | No dar a caja el permiso de informes familiares |
| Atenciones y cobros por web | Registro individual guiado y pago mixto | Requiere ampliar diario, permisos y pruebas |
| Respuesta directa al webhook | Comprobante consultable y estado de la última operación | La respuesta directa no confirma recepción en Telegram |

## Conversación objetivo, todavía no disponible

1. La asistente pulsa **Cobrar**. Si tiene varias cajas, elige entre las asignadas. Se presenta proyecto y nombre completo de caja incluso si ya hay una favorita.
2. Selecciona **Profesional A → Consulta → 35,00 USD → Mixto**. Introduce 15 en efectivo y 20 por transferencia. La moneda procede del espacio. Un depósito o una tarjeta no incrementan el efectivo físico.
3. El bot muestra fecha local, caja, actividad, importe y desglose. Ofrece **Editar**, **Cancelar** y **Confirmar**. Si la suma difiere, muestra cuánto falta o sobra y bloquea la confirmación. Un cambio invalida los botones anteriores.
4. Devuelve folio, hora y estado. Si se corta la conexión, **Último registro** consulta el diario antes de reenviar. El folio solo se recupera si el usuario aún puede verlo. Dos consultas iguales consecutivas pueden ser legítimas. Distinguir por identificador de operación, no por coincidencia de importes.
5. **Mi turno** muestra atenciones, cobros, salidas y efectivo esperado por caja autorizada. Con apertura de 50, cobro de 35 como arriba y gasto en efectivo de 5, quedan 60 físicos y 20 por transferencia. Si falta el saldo inicial o hay apuntes sin sincronizar conocidos, marcar el cálculo parcial. Telegram no puede conocer los borradores offline de otro dispositivo. Conciliar antes de cerrar.
6. El propietario revisa corte, diferencias y honorarios en Finansas. El porcentaje se calcula con las reglas y costos existentes. No se replica en el chat. El cierre definitivo, correcciones y PDF/Excel permanecen en la aplicación autenticada en esta etapa.

No convertir “6 consultas por 180” en seis operaciones inventadas. El diario actual usa un indicador de atención por asiento. Registrar una por vez hasta definir lotes con detalle, anulaciones y reparto de pagos. Una venta de laboratorio no debe incrementar las consultas por defecto. Para profesional y caja compartida exigir asignación inequívoca o selección explícita. No deducir identidades analizando nombres.

## Entregas propuestas

### A · Reducir pasos sobre funciones existentes

- Configurar en BotFather descripción, foto, idioma y comandos públicos mínimos. Propuesta para /setcommands en español, sin barra inicial. Mantener la lista por defecto corta para no anunciar acciones sin permiso.

```text
start - Vincular o revisar los primeros pasos
ayuda - Ver opciones de mi acceso
proyectos - Consultar espacios autorizados
cancelar - Descartar un borrador
```

- Comprobar primero que /cancelar no equivale a desvincular ni revierte un asiento. Preparar también start, help, projects y cancel en inglés. Mantener los chats privados. Deshabilitar incorporación a grupos si no se usa. No rotar el token ni reemplazar el webhook al editar el menú.
- Ofrecer guía por estado en Mi Telegram para vínculo pendiente, alias sin permisos y espacio listo. Empezar con botones de texto del teclado normal. Reutilizar listas y validaciones de los comandos. Mostrar el alias elegido en cada paso.
- Admitir “taxi 4,50 efectivo” o “cuánto gasté este mes” con gramática limitada, alias editables y validación de moneda. Preguntar si hay dos rubros o dos cuentas posibles. Nunca improvisar importes. No enviar mensajes a modelos externos. Ayuda expresa si llegan voz, fotos o identificadores personales.
- Añadir consulta del último resultado y una vía de corrección por reverso auditado en la web. No borrar asientos. Probar español e inglés, doble envío, caducidad, pérdida de respuesta y revocación.

### B · Ingresos y precuadre

- Permisos independientes de cobro y consulta de turno, apagados de inicio. Límite efectivo = vínculo personal vigente ∩ permisos del propietario ∩ opciones activadas por el usuario ∩ caja y rubro asignados. La pantalla de autoservicio no puede ampliar concesiones. Un lector nunca escribe. El administrador de plataforma no hereda el libro.
- Revisar src/integrations/telegram-permissions.ts, telegram.ts, telegram-commands.ts y src/journal-routes.ts. Hoy el adaptador vinculado solo permite gastos. Crear una acción de ingreso tipada con controles en la escritura y en D1. Conservar validación específica del gasto. Reutilizar diario, fecha del espacio, centavos o precisión nativa, métodos y auditoría. Una sola transacción con varios pagos.
- Fecha anterior con motivo, fecha real de registro y aviso al propietario. Ante un cierre consolidado, conducir al flujo autorizado de ajuste. Un reintento después de medianoche no cambia la fecha original.
- Verificar con dos profesionales, seis y siete atenciones, una operación mixta y una anulación. Comparar contra web, corte, PDF y Excel por método y profesional. Probar revocación entre vista previa y confirmación, usuario de otra familia, cambio de caja, dos dispositivos y reintentos. Solo datos ficticios locales.

### C · Botones integrados, alertas y formularios

- scripts/telegram-pilot.py registra únicamente message. Los botones inline que emiten callback_query requieren admitir ese tipo y procesarlo por separado, responder answerCallbackQuery y conservar la cola. Usar referencia opaca corta (1 a 64 bytes), vinculada a chat, persona, borrador, revisión y vencimiento. Revalidar en servidor y rechazar menús antiguos. No incrustar importes ni secretos en botones.
- El secreto de webhook comprueba el origen entrante. Para envíos iniciados por Finansas hace falta un canal saliente con el token del bot protegido. Revisar custodia antes de habilitarlo. No copiar el token al cliente, Git, informes ni registros de URL. Ofrecer avisos voluntarios de cierre pendiente, descuadre o vencimiento sin importes en la notificación. Horario local, silencio nocturno, baja y deduplicación por evento. Controlar 429 y retry_after. Sin sondeo continuo.
- Evaluar Mini App para formularios complejos solo tras probar el recorrido web normal. Validar initData en servidor, vigencia y vínculo. No confiar en initDataUnsafe ni asumir que el navegador integrado comparte la sesión instalada. Mantener autenticación propia para acciones sensibles.
- Aplazar voz, OCR y análisis externo. Los chats con bots no son chats secretos. Nunca solicitar nombres de pacientes, diagnósticos, cédulas, tarjetas completas ni claves. Un filtro en el Worker no evita que Telegram haya recibido el mensaje.

## Operación y criterio de salida

Usar el webhook actual. El plan gratuito comparte 100 000 solicitudes de Workers, 5 millones de filas leídas y 100 000 escritas por día. El límite de CPU de Workers Free es 10 ms por invocación HTTP. Medir la ruta completa, incluidos reintentos, accesos D1 y confirmaciones. No contar un clic como una sola fila. Ejemplo de planificación, 100 cobros de seis mensajes entrantes serían 600 solicitudes antes de reintentos y tráfico web. Comparar con un flujo abreviado. Medir CPU, latencia, errores y consultas por operación sin almacenar texto libre.

Antes de etiquetar, probar el bot real con el titular en privado mediante /start, /ayuda, /proyectos y una consulta autorizada sin escrituras. Si no responde, comprobar vínculo, permisos del espacio y getWebhookInfo con salida reducida a estado, cola y fecha de error. No divulgar URL con token ni respuestas completas. Separar esa prueba de los ensayos de escritura locales. Si se anuncia cobro por Telegram en 1.0, completar B primero.

## Fuentes y decisiones

- [Telegram, comandos y ámbitos](https://core.telegram.org/bots/features#command-scopes), [teclado](https://core.telegram.org/bots/api#replykeyboardmarkup), [webhook](https://core.telegram.org/bots/api#setwebhook) y [callbacks](https://core.telegram.org/bots/api#callbackquery). El menú orienta. Los permisos se aplican en servidor.
- [FAQ de Telegram](https://core.telegram.org/bots/faq#how-can-i-make-requests-in-response-to-updates) y [experiencia en Stack Overflow](https://stackoverflow.com/questions/38074765/telegram-sends-duplicate-post-json-requests-to-webhook). Conservar idempotencia y consulta de resultado ante reintentos.
- [grammY, menús desactualizados](https://grammy.dev/plugins/menu#outdated-menus-and-fingerprints). Aplicar la comprobación de revisión sin incorporar otra biblioteca.
- [Actual Budget Telegram Bot](https://github.com/bbharathbala/actual-budget-telegram-bot) y [experiencia de n8n](https://community.n8n.io/t/323209). Contraste entre reglas de texto y extracción con un modelo. Priorizar reglas, confirmación y conservación del historial. Son ejemplos de diseño, sin auditoría de sus garantías.
- [Mini Apps](https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app), [privacidad](https://telegram.org/privacy), [Workers](https://developers.cloudflare.com/workers/platform/limits/) y [D1](https://developers.cloudflare.com/d1/platform/pricing/).
