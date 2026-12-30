# Telegram · uso privado por demanda

[Propuesta de mejoras antes de la 1.0](telegram-antes-de-v1.md) · alcance, configuración y pruebas pendientes.

El módulo `src/integrations/telegram.ts` interpreta mensajes de un chat privado ya vinculado. Produce texto o una propuesta de trabajo. El motor está aislado de la red. El adaptador HTTP, la persistencia en D1 y Mi Telegram se prueban con mensajes sintéticos. La conexión está habilitada en el piloto. La prueba local comprueba la respuesta del webhook. Solo la recepción en un chat real confirma la entrega de Telegram.

## Cambiar de usuario en el mismo teléfono

El chat privado está asociado a un único usuario de Finansas a la vez. Cambiar de sesión en el navegador no cambia el vínculo. Si el mismo usuario de Finansas ya tiene varios espacios, basta con seleccionar cada espacio y configurar sus permisos.

1. Si usaste otro usuario tuyo, entra con ese usuario y abre **Menú → Ayuda y acceso → Mi Telegram**. Pulsa **Desvincular Telegram**. Los movimientos ya guardados permanecen. Se descartan los borradores del chat.
2. Cierra la sesión, entra con el usuario de destino y vuelve a **Mi Telegram**. Pulsa **Actualizar estado**. Cancela una solicitud anterior si sigue pendiente. Elige **Vincular Telegram** y abre el chat desde el enlace recién generado.
3. Pulsa **Iniciar** en Telegram y confirma los ocho dígitos únicamente en Finansas antes de cinco minutos. Guarda los permisos de cada espacio y prueba con **Hola**.
4. Si el chat está ocupado, el bot avisa en privado sin identificar al otro perfil ni aprobar la solicitud. Si no reconoces el intento, ignóralo. Los permisos y el vínculo existente se conservan.

## Menú de conversación

Envía **Hola** o **Menú** para ver los botones de tu perfil. Si Telegram oculta el teclado, usa el icono de teclado del bot junto al campo de escritura. **Ayuda** ofrece ejemplos. Si no aparece una tarea, revisa los permisos del espacio. Los comandos de referencia siguen disponibles como atajos.

- «Estoy haciendo una venta» abre un ingreso. «Atendí a alguien» permite registrar un cobro que también suma una atención. «Pagué la luz» abre un gasto. Revisa el espacio, la caja, el rubro y el método. El importe puede introducirse antes o después del método. Solo el botón **Confirmar** del borrador o su comando exacto autorizan el asiento. Comprueba el diario si dudas del resultado.
- «¿Cuánto vendimos la semana pasada?» consulta ingresos, gastos y resultado en el calendario local del espacio. Si hay varios espacios, elige uno y después el período. También puedes tocar **Ver resumen**. Hay seis opciones de período, incluido ayer. La semana comienza el lunes.
- Si el bot no entiende la solicitud, muestra las opciones habilitadas. La interpretación local admite variantes comunes y tiene límites. No aprende ni conserva un historial de frases para entrenamiento. Evita incluir datos personales, claves o información clínica.

El clasificador de `telegram-intent.ts` solo propone navegación o consultas. `telegram-keyboard.ts` asocia el teclado contextual a la selección vigente en el estado temporal del vínculo. La entrega original se conserva como huella para reintentos de una operación pendiente. Se vuelven a validar permisos, caja y borrador antes de escribir. Después de una publicación, envía un mensaje nuevo. Los mensajes descartados anteriormente no se recuperan.

## Entender los importes sin memorizar comandos

1. En **Mi Telegram** habilita el resumen del espacio y la operación que necesitas consultar. Los titulares y administradores con ambos permisos pueden ver su desglose. Un lector conserva su resumen. La asistente con permiso de turno solo accede a sus registros de caja.
2. Escribe **Hola → Ver resumen**, elige espacio y período y pulsa **Ver desglose**. También puedes escribir «ver desglose». Si tienes ambos permisos, ese botón muestra ingresos y **Desglosar gastos** abre los egresos. Puedes continuar con «¿y ayer?» mientras siga vigente el contexto. Vuelve al menú si cambias de espacio o pasan cinco minutos.
3. **Ingresos de hoy** distingue los movimientos con fecha de hoy de los registrados hoy con otra fecha. Para otra fecha puedes escribir «Ingresos registrados el 20/12/2025 en Tienda Norte». **Registrados hoy** filtra por cuándo se ingresaron al sistema. Por ejemplo, si hoy se anotan dos ventas de días anteriores, verás ambas con sus fechas reales. Los resultados de hoy no las vuelven a sumar. Una pregunta con una cifra solicita el detalle, sin filtrar automáticamente por ese importe.
4. Prueba «¿qué se vendió hoy en Tienda Norte?», «¿en qué gastamos más este mes?» o «desglose de gastos de la semana pasada». El ranking agrupa por nombre de rubro. Se incluyen todas las cuentas del espacio. Importes netos de reversos, sin duplicar cobros mixtos. Cada página muestra hasta ocho líneas con totales completos. Si hay más de mil filas candidatas consulta un período menor en la aplicación.
5. Pulsa **📊 Gráficas** en el bot y elige ingresos o gastos del mes, semana o día. El chat muestra importes por rubro y barras de participación si el total es positivo y no hay rubros negativos. Para explorar las gráficas interactivas, selecciona el espacio en Finansas y pulsa **Menú → Gráficas**. Usa las fechas del informe por rubro, inicialmente 30 días. Cierra la vista para cambiar el intervalo.

## Para quien atiende la caja

- **Guía de caja** ofrece pasos para abrir, recibir un turno, entregar efectivo, cerrar y atender casos especiales. Pregunta «¿qué hago si no tengo suelto?», «¿cómo registro una cortesía?» o «¿cómo corrijo el método de pago?».
- **Mi turno** permite elegir caja para consultar tus cobros, gastos y atenciones de hoy. **Mi recepción de hoy** muestra hasta doce eventos propios del día, incluidos apertura, fondo, entrega y cierre. Respeta el acceso vigente y omite notas, destinatarios y movimientos ajenos. El importe previsto de entrega no acredita recepción.
- Escribe «Conté 325 y dejo 40» para calcular la entrega de 285. Las cantidades requieren una sola moneda entre los espacios disponibles. Este cálculo no mueve dinero. Para comprobar el estado compartido y confirmar aperturas, entregas o cierres, entra en **Registros → Recepción**. Evita duplicar el fondo inicial como ingreso.

## Pruebas reproducibles

`npm run test:telegram-questions` comprueba un millón de combinaciones sintéticas de consultas, una muestra de 1.003 recorridos por el motor de conversación y 2.000 variantes de orientación a personal de caja. No equivale a un millón de mensajes reales ni mide la precisión ante preguntas libres. `npm run smoke:telegram` prueba el webhook y los permisos en D1 local. No se envían mensajes a usuarios ni se necesita IA externa.

## Configuración por permisos

Disponible en el piloto desde 0d10d51 con las migraciones 0058 y 0059. Sin Mini App, IA, voz, fotos ni avisos programados. El bot responde a mensajes privados. No hay un proceso que revise saldos ni cronómetros en el Worker. Los teclados envían texto y el webhook existente admite message. No se requiere volver a registrar el bot en BotFather.

1. En **Mi Telegram**, confirmar el vínculo personal y seleccionar el espacio. Las nuevas casillas están apagadas de inicio. Activar por separado ingresos y atenciones, y/o consulta del turno propio. Guardar. Las personas con rol lector no pueden activarlas. Las cajas y los rubros de una asistente dependen de su concesión vigente. Una casilla nunca asigna una caja.
2. Enviar **Hola**. Elegir actividad, espacio, caja y rubro por nombre. Al llegar al importe, escribir por ejemplo `35 efectivo`. Para un cobro mixto, escribir `35 efectivo 15 transferencia 20`. El primer número es el total. Distinguir crédito y débito. No se admite tarjeta sin tipo, importes no positivos, sumas incorrectas ni métodos repetidos.
3. Revisar fecha, importe, método, caja y actividad. Usar la selección del teclado para cambiar el importe o tocar **Cancelar**. Confirmar únicamente el borrador deseado. Caduca en cinco minutos como máximo. Tras el registro se ofrece repetir la selección, sin el importe anterior. La confirmación anterior no crea un segundo asiento.
4. Usar `/turno` para revisar los movimientos propios de hoy en una caja. Un cobro mixto cuenta una sola vez. La consulta excluye anulados, otras personas, otros permisos de caja, traslados, financiación y apertura. Presenta el último movimiento vigente de esa caja y la variación en efectivo. Si faltan pagos clasificados, se advierte. El corte oficial, ajustes, jornadas anteriores, honorarios, PDF y Excel siguen en la web. Conciliar allí el saldo inicial y los pendientes offline. Si hay más de 1000 entradas propias elegibles del día en el espacio, consultar la web.
5. Para propietarios y administradores, gastos y resúmenes juntos permiten el desglose global por caja con `/pagos`. Un resumen negativo muestra una advertencia al consultar. No se hace seguimiento en segundo plano.

## Estado en la rama de trabajo

- 0035 guarda retos y vínculos. Desde Mi Telegram, abrir el chat privado del bot y escribir en la web el código de ocho dígitos recibido en el chat. Cada solicitud caduca en cinco minutos, se bloquea a los cinco intentos y se limita la frecuencia. El código no sustituye al autenticador.
- 0036 guarda permisos individuales por espacio. Solo se activan mediante selección explícita. El alias del espacio queda reservado al guardarlo. Los alias técnicos de caja y rubro usan identificadores estables. Retirar acceso de caja anula los permisos correspondientes. El perfil de caja carece de resúmenes y el lector carece de gastos.
- 0037 guarda el estado de conversación y la propuesta en curso con control de revisión. El reintento de la misma confirmación recupera un resultado perdido mediante la clave del diario. Los cambios de alcance invalidan la propuesta. Se limita a 500 filas de contexto por vínculo y se rechazan contextos mayores, sin truncarlos.
- Las opciones TELEGRAM_ENABLED y TELEGRAM_COMMANDS_ENABLED están desactivadas por defecto. La primera requiere identidad del bot y secreto de webhook en configuración privada. La segunda permite procesar comandos financieros. No activar en el piloto sin comprobar derechos, entrega, tratamiento de datos y CPU. No imprimir enlaces ni códigos en registros. Las respuestas se devuelven en el cuerpo del webhook, sin petición externa desde el Worker. Esto no permite confirmar recepción efectiva en Telegram.
- En pruebas se simulan solicitudes privadas, respuestas repetidas, interrupción después del asiento, revocación durante la escritura, permisos y cambio de sesión. Los estados vencidos dejan de ser válidos al caducar y se eliminan en lotes de hasta ocho al entrar nuevas operaciones. Sin tráfico, los datos conservados necesitan una tarea de limpieza periódica. Quedan la verificación real del proveedor y la medición de capacidad. No se publican las migraciones por esta anotación.

## Uso previsto

Cada espacio, cuenta y rubro tiene un alias corto, estable, en minúsculas y sin espacios. Los nombres visibles pueden contener espacios y acentos. El usuario escoge los alias que su perfil tiene habilitados. El idioma de las respuestas viene del vínculo. Ambos vocabularios se aceptan con cualquier idioma.

| Objetivo | Español | Inglés |
|---|---|---|
| Ayuda | `/ayuda` | `/help` |
| Listar espacios | `/proyectos` | `/projects` |
| Consultar cuentas | `/cuentas tienda` | `/accounts tienda` |
| Consultar rubros de gasto | `/rubros tienda` | `/categories tienda` |
| Preparar gasto | `/gasto tienda caja papel 12,34 transferencia Compra de hojas` | `/expense tienda caja papel 12.34 transfer Paper purchase` |
| Confirmar con una sola caja | `/confirmar 100` | `/confirm 100` |
| Confirmar como asistente con varias cajas | `/confirmar 100 c2` | `/confirm 100 c2` |
| Una atención | `/atencion tienda c1 i3 35 efectivo 15 transferencia 20` | `/visit tienda c1 i3 35 cash 15 transfer 20` |
| Solo un ingreso | `/ingreso tienda c1 i3 20 crédito` | `/income tienda c1 i3 20 credit_card` |
| Actividad propia de hoy | `/turno tienda c1` | `/shift tienda c1` |
| Descartar borrador | `/cancelar` | `/cancel` |
| Resumen rápido | `/resumen tienda hoy` | `/summary tienda today` |
| Caja por método, hoy | `/pagos tienda caja hoy` | `/payments tienda caja today` |
| Caja por método, fecha local | `/pagos tienda caja 2026-01-31` | `/payments tienda caja 2026-01-31` |
| Semana en curso | `/resumen tienda semana` | `/summary tienda week` |
| Mes en curso | `/resumen tienda mes` | `/summary tienda month` |
| Intervalo inclusivo | `/resumen tienda 2026-01-01 2026-01-31` | `/summary tienda 2026-01-01 2026-01-31` |

Las listas admiten un número de página al final y muestran 12 opciones por página. El alias del espacio es único dentro del vínculo. El de cada cuenta o rubro lo es dentro de su tipo y espacio. Evitar reutilizarlos tras un cambio de permisos. Los comandos ambiguos se rechazan.

### Desglose diario por caja

Los propietarios y administradores pueden consultar una caja si habilitan tanto el registro de gastos como la consulta de resúmenes en ese mismo espacio. La primera opción da acceso a los alias de las cuentas y la segunda permite leer cifras. Usa `/cuentas tienda` para obtener el alias que sustituye a `caja`. Si solo quieres habilitar resúmenes globales, deja desmarcado el registro de gastos. Los roles lector y cajero quedan fuera de este desglose.

La consulta admite un solo día hasta hoy según la zona horaria del proyecto. Muestra entradas, salidas y flujo neto en moneda nativa y separa los métodos, incluidas tarjetas de crédito y de débito. Si una venta se cobra con 7 USD por transferencia y 3 USD en efectivo en una caja y otros 10 USD en otra, la primera muestra solo 7 y 3. Incluye financiación con movimiento real de caja y reversos en su fecha efectiva. Excluye traslados internos. El resultado mide flujo de dinero y puede diferir de la utilidad o del saldo de cierre. El comando conserva cualquier borrador vigente y no registra movimientos.

La respuesta omite notas, titulares, nombres visibles, referencias e identificadores internos. Se muestran los alias, por lo que conviene elegirlos sin datos personales. La consulta verifica el acceso antes y después de leer. Si el día supera 1 000 operaciones entre los asientos del proyecto y los eventos financieros de la caja, remite a la web y nunca muestra cifras parciales.

### Una asistente con varias cajas

Cada caja puede identificar una actividad o un profesional mediante su nombre visible. El titular asigna al asistente solo las cajas y rubros permitidos en ese proyecto. La persona consulta sus alias con `/cuentas tienda` y `/rubros tienda`. Los alias de ejemplo deben sustituirse por los que aparecen en el chat.

1. Escribe `/gasto tienda c2 r3 9,50 débito` para preparar una **salida** de 9,50 USD de la caja c2, si el proyecto usa dólares.
2. Comprueba el nombre y alias del proyecto, de la caja y del rubro. Revisa fecha, importe, moneda y método en sus respectivas líneas. El dinero aún no se ha registrado.
3. Si tienes permiso de asistente para varias cajas activas, copia la confirmación completa, por ejemplo `/confirmar 100 c2`. El número identifica el borrador y el alias identifica la caja. Si falta el alias o corresponde a otra caja no se contabiliza el gasto. Puedes revisar la vista previa y confirmar correctamente mientras siga vigente, o escribir `/cancelar`.
4. Si la caja elegida es incorrecta, cancela y vuelve a preparar el gasto. No se redirige un borrador cambiando el alias en la confirmación. Si el nombre, el alias, la autorización o el alcance dejan de coincidir, vuelve a empezar.

Las atenciones, los cobros y los pagos mixtos se registran en la web. Evita dividir un cobro en dos gastos. El chat detecta desgloses frecuentes como `efectivo 5 transferencia 4,50` y los rechaza sin generar un borrador. La asistente sigue sin permisos para consultar saldos, resúmenes o el informe financiero por método.

### Registro de gastos

El gasto requiere un método y admite una nota de una sola línea, hasta 500 caracteres. Los puntos y comas solo separan decimales. El importe debe ser positivo y respetar las cifras decimales de la moneda nativa del espacio. El límite coincide con el del diario, 10¹² unidades menores. Para pagos mixtos y fechas anteriores se usa la web.

| Método | Palabras aceptadas | Código del diario |
|---|---|---|
| Efectivo | efectivo, cash | cash |
| Transferencia | transferencia, transfer | transfer |
| Depósito | depósito, deposito, deposit | deposit |
| Tarjeta de crédito | crédito, credito, credit_card | credit_card |
| Tarjeta de débito | débito, debito, debit_card | debit_card |
| Otro | otro, other | other |

Usa únicamente notas operativas generales, por ejemplo «Papel de oficina». Evita nombres de pacientes, diagnósticos, identificaciones, claves, números de tarjeta y contactos. El bot rechaza algunos indicios frecuentes, como direcciones de correo, enlaces, números largos y ciertas palabras clínicas, sin repetir ni guardar la nota rechazada en la aplicación. No puede reconocer todos los datos privados. Un mensaje ya enviado a Telegram puede permanecer en ese servicio. Si tienes dudas, omite la nota.

La vista previa incluye espacio, cuenta, rubro, fecha, moneda, importe, método y nota. El número corresponde al evento de origen y sirve para seleccionar el borrador. El ejemplo usa 100. La autorización proviene de la sesión vinculada y de los permisos vigentes. Hay un borrador por vínculo. Otro comando de gasto sustituye el anterior, incluso si está mal escrito. La confirmación de un número anterior no acepta el nuevo.

La vigencia máxima de cada evento o propuesta es de cinco minutos desde el mensaje de origen, limitada también por la caducidad del vínculo. Cruzar medianoche en la zona horaria del espacio invalida el gasto. La semana comienza el lunes y el mes comienza el día 1. Ambos resúmenes terminan hoy. Los intervalos explícitos admiten como máximo 366 días, sin fechas futuras.

## Reglas de integración y verificación pendiente

1. Desde el perfil autenticado, iniciar una vinculación con código de un solo uso y vigencia corta. Exigir aceptación explícita del usuario, persistir una identidad de vínculo nueva y permitir revocarla. Telegram no recupera acceso ni reemplaza al autenticador.
2. En el webhook, comprobar en el servidor el secreto de Telegram antes de procesar el cuerpo. Aplicar límites de tamaño y frecuencia. Derivar `webhookVerified` exclusivamente de esa validación. No registrar texto, contraseñas, códigos, tokens ni payloads. El motor solo admite texto privado directo sin edición ni reenvío, con el mismo identificador en chat y remitente.
3. Recuperar desde almacenamiento fiable el vínculo, estado y alcance actual. Usar milisegundos UTC para `now`, `linkedAt`, `expiresAt` y `revokedAt`. El campo nativo `message.date` de Telegram está en segundos. Usar un identificador único e irrepetible por vínculo. Subir `scopeVersion` en cada cambio de acceso, concesiones, asignación de alias o permisos. Una revocación invalida los trabajos pendientes.
4. Construir `TelegramBook[]` desde los permisos efectivos del usuario. Cada libro debe incluir solo las cuentas y rubros autorizados de ese mismo libro. Validar que los permisos de caja procedan de la misma concesión activa. El contexto, los permisos y el estado previo nunca se toman del mensaje. Los roles de propietario y administrador requieren permiso explícito de gasto o informe. El lector solo consulta resúmenes habilitados. El cajero solo registra dentro de su concesión, sin acceso a saldos o informes.
5. Procesar cada evento de un vínculo en orden con `telegramStep(contexto, estadoAnterior, actualización)`. Su salida incluye `state`, `code` y, cuando corresponda, `reply` o `action`. Persistir el estado y su propuesta en la misma transacción con control de concurrencia. Ante conflicto, releer y recalcular. El texto de respuesta se trata como texto plano, sin Markdown ni HTML y sin previsualizaciones de enlaces.
6. Antes de ejecutar o entregar una propuesta, recargar el alcance y llamar a `telegramActionAllowed`. Al registrar el gasto, volver a comprobar en la propia operación el vínculo vigente, el alcance y los permisos del diario. Así se cubre una revocación concurrente. La transacción del diario comprueba el vínculo y la revisión antes de insertar.
7. Para `expense`, reutilizar el caso de uso del diario con el cuerpo propuesto y su clave de idempotencia. El actor y el libro proceden del alcance verificado. Solo comunicar éxito al recibir un asiento confirmado o un reintento idéntico ya aplicado. No crear una sesión web artificial para el bot.
8. Para `summary`, consultar el resumen autorizado de un solo espacio. Adjuntar al resultado del diario `familyId`, `bookId` e `idempotencyKey` de la consulta ejecutada. Pasarlo a `telegramSummaryReply` con el contexto recién consultado y la propuesta. Si devuelve `undefined`, descartar la respuesta. El texto solo incluye espacio, fechas, ingresos, gastos y resultado conciliado. El detalle, los archivos PDF y Excel quedan en la web autenticada.

## Duplicados, reintentos y pruebas

El motor mantiene hasta 128 identificadores recientes por vínculo durante la vigencia del mensaje y el último número de mensaje privado aceptado. Descarta duplicados y mensajes atrasados. Si se alcanza la capacidad, devuelve `busy` sin desplazar recibos vigentes. La futura entrada debe limitar frecuencia y reintentar de forma acotada antes de la caducidad.

Una propuesta se identifica por vínculo, evento original y operación. Repetir la confirmación con otro identificador de actualización conserva la clave del gasto original. Si la transacción local de recepción falló, procesar otra vez con el último estado persistido. Si ya se guardó, reintentar únicamente la propuesta pendiente con la misma clave y permisos vigentes. Tras un fallo de transporte con resultado incierto, conciliar la clave antes de generar otro gasto. El envío de mensajes y la escritura contable requieren controles de reintento separados.

Ejecutar `node --test tests/telegram.test.ts` y `npm run check`. Las pruebas son sintéticas. Cubren fechas locales, cambio de día, intervalos, catálogo monetario, roles, cierres de acceso, alias ambiguos, confirmación, pagos, duplicados y respuestas cruzadas. La prueba local no acredita el funcionamiento de una sesión real de Telegram, la entrega al usuario ni el consumo de CPU del piloto.

### Prueba del diario
scripts/check-telegram-journal.ts actúa como adaptador de prueba exclusivamente en 127.0.0.1 con la sesión de smoke-auth. Comprueba que el borrador no cambie el saldo, que una revocación invalide la propuesta y que dos envíos del mismo gasto confirmado aumenten el total una sola vez. No simula la entrega a la red externa ni autoriza usar una cookie de un usuario como mecanismo del bot real.


### Recorrido HTTP en Wrangler local

Con las dependencias instaladas, ejecutar desde el repositorio `node scripts/smoke-telegram-local.mjs`. No requiere iniciar sesión en Wrangler ni configurar Telegram. La prueba crea una carpeta temporal, copia el código y las migraciones, inicia una D1 local vacía y prepara un propietario sintético con una sesión desechable. El proceso de Wrangler recibe un entorno separado y escucha solo en 127.0.0.1. Al terminar elimina la copia temporal.

El cliente simula a Telegram mediante solicitudes HTTP al webhook local, sin abrir el enlace t.me ni usar un token del proveedor. La entrada de prueba deshabilita las llamadas salientes de fetch del Worker. El flujo comprueba el secreto, la vinculación y el código privado, los permisos explícitos, la separación de proyectos, la selección de cuenta y rubro, y el resumen del diario antes y después de confirmar un gasto. Comprueba el desglose diario de una transferencia sin mostrar la nota. Reenvía la misma confirmación y comprueba que el gasto se registró una vez. Finalmente prueba otro chat, deshabilita permisos durante un borrador y revoca el vínculo completo con otro gasto pendiente.

Telegram expresa la fecha del mensaje en segundos. Por seguridad, se descartan comandos cuya fecha sea anterior a la vinculación registrada en milisegundos. Para la primera consulta, esperar al segundo siguiente a la confirmación. Si un comando no recibe respuesta, verificar el diario antes de repetir un gasto.

## Activación única por entorno

Usar un bot dedicado al piloto. En @BotFather ejecutar /newbot. Solo hace falta compartir el nombre público. Mantener el token en un gestor de secretos. El Worker responde en el propio webhook y no necesita el token de BotFather en Git. Crear un secreto aleatorio independiente de 32 bytes codificado en hexadecimal y guardarlo como TELEGRAM_WEBHOOK_SECRET en los secretos del Worker. Configurar TELEGRAM_BOT_USERNAME sin @ y TELEGRAM_ENABLED=true. Mantener TELEGRAM_COMMANDS_ENABLED=false hasta probar la vinculación. Conservar las variables en los despliegues posteriores. No mezclar las credenciales de producción y piloto.

Desde una terminal privada ejecutar `python3 scripts/telegram-pilot.py NombreBot`. El programa pide ambos secretos sin eco. Comprueba getMe, rechaza otro destino, prueba el rechazo sin secreto y la aceptación de un evento vacío autenticado. Registra solo mensajes, conserva eventos pendientes y consulta getWebhookInfo. Un fallo después de setWebhook requiere verificar el destino antes de repetir. Probar sin red mediante `python3 tests/test_telegram_pilot.py`.

Cada persona abre Mi Telegram desde su sesión, pulsa Vincular Telegram y abre el chat en el mismo teléfono o escanea el QR desde otro dispositivo. El QR contiene el mismo enlace temporal privado. No compartirlo ni guardarlo en capturas. Pulsar Iniciar en Telegram y transcribir los ocho dígitos en la web. Verificar la desvinculación. Activar comandos y permisos del espacio solo tras comprobar la recepción. En el piloto probar Hola y una consulta autorizada. Reservar los movimientos ficticios y la prueba de retirada de permisos para la base local aislada.

## Frases breves y privacidad

Se admiten patrones concretos, sin inferir datos ausentes. `Gasté 5 en Taxi con efectivo` requiere un único espacio con gastos, una única caja y rubro inequívoco. `Atención Consultas en Caja Norte por 35 efectivo` necesita que Consultas y Caja Norte coincidan con el nombre o alias de un rubro y caja autorizados. `Ingreso Laboratorio en Caja Norte por 10 transferencia` no suma una atención. `¿Cuánto gastamos este mes?` consulta el resumen completo si hay un solo espacio con acceso a informes. No usar el chat para nombres de pacientes, diagnósticos ni documentos. Las frases se procesan dentro del Worker. Telegram recibe lo que envíes al bot.

## Publicación y verificación personal

El respaldo, la restauración y el despliegue quedaron registrados en [avance](avance.md). Los permisos nuevos empiezan desactivados y los rubros de ingreso recibieron alias sin cambiar los existentes. En una reversión dejar las columnas aditivas y desactivar permisos nuevos antes de volver al código antiguo. Evitar formularios antiguos para editar los nuevos permisos. Confirmar en chat privado con una consulta, sin movimientos ficticios remotos.

## Volver a vincular tras recuperar la cuenta

En la pantalla de los nuevos códigos de respaldo, guárdalos y elige **Volver a vincular Telegram**. La aplicación retira los códigos de la pantalla, comprueba la sesión y abre Mi Telegram. Si el bot está habilitado y no existe un vínculo o una solicitud pendiente, se genera un QR nuevo junto al botón para abrir el chat directamente. Confirma los ocho dígitos en la web y revisa los permisos de cada espacio. Para posponerlo, elige **Ir a mis espacios**. El retiro del vínculo financiero no cierra Telegram en el equipo perdido. Cierra esa sesión desde Ajustes → Dispositivos en Telegram antes de volver a conectar.
