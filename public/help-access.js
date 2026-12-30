// The help renderer supplies a fresh dictionary for each workspace.
export function extendAccess(words, {role, es, rights}) {
  const manager = role === "owner" || role === "administrator";
  const local = manager || (role === "cashier" && rights?.cash && (rights.income || rights.expense));
  const put = (key, spanish, english) => { words[key] = es ? spanish : english; };

  put("trusted", ["Proteger mis dispositivos y recuperar el acceso", [
    "Al ingresar en un equipo personal, marca Confiar en este dispositivo y dale un nombre reconocible. Repite la verificación en cada navegador que uses.",
    "La confianza dura hasta seis meses. Si pierdes un equipo, abre tu lista de dispositivos desde otro y bloquea el que falta.",
    "Si perdiste el autenticador, elige Recuperar acceso al ingresar. Usa un código de respaldo, registra el nuevo QR en el autenticador y guarda los nuevos códigos fuera del teléfono.",
    "Sin respaldo, pide un enlace de reemplazo a quien administra tu acceso. Necesitarás tu contraseña actual. Nunca compartas tus códigos."
  ]], ["Protect my devices and recover access", [
    "When signing in on a personal device, select Trust this device and give it a recognizable name. Verify each browser you use separately.",
    "Trust lasts up to six months. If you lose a device, open your device list from another one and block the missing device.",
    "If you lose your authenticator, choose Recover access at sign-in. Use a backup code, scan the new QR code with your authenticator and keep your new codes somewhere other than your phone.",
    "Without a backup code, ask the person managing your access for a replacement link. You will need your current password. Never share your codes."
  ]]);

  put("install", ["Guardar Finansas en mi pantalla", [
    "Abre la página de ingreso en el navegador del equipo. Si llegaste desde un chat, copia el enlace de ingreso. La invitación es de un solo uso.",
    "Pulsa Instalar aplicación si aparece. En Android busca Añadir a pantalla de inicio en el menú de Chrome. En iPhone o iPad usa Compartir en Safari y elige Añadir a pantalla de inicio.",
    "En una computadora usa el icono de instalación de Chrome o Edge. Si no aparece, guarda la página de ingreso en Favoritos.",
    ...(local ? ["Para trabajar sin internet, abre la aplicación instalada y prepara la caja con conexión en cada equipo."] : [])
  ]], ["Add Finansas to my screen", [
    "Open the sign-in page in your device browser. If you arrived from a chat, copy the sign-in link. Invitations are single-use.",
    "Select Install app if available. On Android, look for Add to Home screen in Chrome’s menu. On iPhone or iPad, use Share in Safari and choose Add to Home Screen.",
    "On a computer, use the install icon in Chrome or Edge. If unavailable, bookmark the sign-in page.",
    ...(local ? ["To work offline, open the installed app and prepare the register online on each device."] : [])
  ]]);

  if (manager) put("recover", ["Ayudar a otra persona a recuperar el acceso", [
    "Verifica su identidad por un medio conocido. Revisa sus dispositivos y bloquea el equipo perdido.",
    "Selecciona el usuario correcto y genera el enlace de reemplazo. Entrégalo en privado. Caduca en 24 horas.",
    "La persona debe introducir su contraseña actual y vincular su nuevo autenticador. Nunca le pidas que te envíe la contraseña ni el QR."
  ]], ["Help someone recover access", [
    "Verify their identity through a known channel. Check their devices and block the lost one.",
    "Select the correct user and generate a replacement link. Deliver it privately. It expires in 24 hours.",
    "They must enter their current password and set up their new authenticator. Never ask them to send you the password or QR code."
  ]]);

  if (manager || role === "reader" || role === "cashier") put("telegram", ["Conectar mi chat privado de Telegram", [
    "Si vinculaste Telegram con otro usuario tuyo, entra en ese perfil y pulsa Ayuda y acceso → Mi Telegram → Desvincular Telegram. Cierra sesión y entra con el usuario que quieres usar.",
    "En Mi Telegram pulsa Vincular Telegram. Escanea el QR o abre el enlace y pulsa Iniciar en el chat privado.",
    "En cinco minutos, escribe en Finansas los ocho dígitos que envió el bot y pulsa Confirmar vínculo. Si venció la solicitud, actualiza el estado y genera otra.",
    "Asigna un alias a cada espacio y activa solo los permisos necesarios. Guarda los permisos. Envía Hola para abrir los botones o toca Ayuda para ver ejemplos. Si ocultaste el teclado, toca el icono del teclado del bot junto al espacio para escribir.",
    ...(role==="reader"?[]:["Escribe «Guía de caja» para abrir o cerrar, revisar cambio, corregir cobros o aprender a registrar una cortesía. Confirma aperturas, entregas y cierres en Recepción. «Conté 325 y dejo 40» calcula cuánto entregar sin mover dinero.",
      "Si habilitaste tu turno, toca Mi recepción de hoy para ver tus propios conteos, fondos y entregas. Mi turno resume tus cobros por caja. Para el cajón compartido entra en Registros → Recepción."]),
    ...(manager?["En un espacio con resúmenes y registro de ingresos activos, pide un resumen y toca Ver desglose o escribe «ver desglose». Verás los ingresos de ese período por fecha, rubro e importe. Pulsa Ver más ingresos para continuar. Si también habilitaste gastos, prueba Desglosar gastos o «¿En qué gastamos más este mes?».",
      "Pulsa 📊 Gráficas para comparar rubros en el chat. Para buscar otra fecha escribe «Ingresos registrados el 20/12/2025». Ingresos de hoy separa lo que corresponde al día de lo que se anotó hoy con otra fecha. Registrados hoy muestra todo lo anotado hoy. No sumes ambas vistas. Para revisar las notas, abre el diario de Finansas."]:[]),
    ...(role==="cashier" ? [] : ["Para ver tus gastos activa Consultar resúmenes. Envía «Resumen de gastos», elige el espacio si tienes varios y toca el período. Prueba también «¿Cuánto gasté la semana pasada?»."]),
    ...(role === "reader" ? ["Habilita los reportes del espacio para consultar su resumen."] :
      ["Según tus permisos, elige Registrar compra o gasto, Registrar venta o ingreso, o Registrar atención. Solo la atención cuenta una visita. Mi turno muestra tus registros de hoy por caja si lo tienes habilitado.",
       "Toca el espacio, la caja, el rubro y el método de pago. Escribe el importe. Si el cobro es mixto, toca Pago mixto y sigue el ejemplo.",
       "Revisa la vista previa. Toca Confirmar para guardar, Cambiar importe o método para corregir o Cancelar para descartar. El borrador dura cinco minutos."]),
    "Nunca envíes datos personales o clínicos ni claves al bot. Si pierdes el teléfono, desvincula Telegram y protege tu cuenta antes de volver a conectarla."
  ]], ["Connect my private Telegram chat", [
    "If your Telegram is linked to another account of yours, sign in to that account and select Help and access → My Telegram → Unlink Telegram. Sign out and switch to the account you want to use.",
    "In My Telegram, select Link Telegram. Scan the QR code or open the link and press Start in the private chat.",
    "Within five minutes, enter the eight digits sent by the bot in Finansas and confirm the link. If it expires, refresh the status and start again.",
    "Assign an alias to each workspace and enable only the permissions you need. Save permissions. Send Hello for buttons or tap Help for examples. If the buttons are hidden, tap the bot keyboard icon by the message box.",
    ...(role==="reader"?[]:["Send Drawer guide for opening, closing, change owed and free visits. Confirm physical operations in Reception. Type “Counted 325 leave 40” for a handover calculation only.",
      "With shift access, My drawer today lists your own counts and handovers. My shift summarizes your entries per account. See Records → Reception for shared cash."]),
    ...(manager?["With summaries and income enabled, request a summary, then tap or type View breakdown to see income dates, categories and amounts for the same period. Tap More income to continue. With expenses enabled try Expense breakdown or “Expenses by category this month”.",
      "Choose 📊 Charts to compare categories in chat. Try “Income recorded 2025-12-20” for a date. Today's income separates income dated today from entries added today for other dates. Recorded today includes both. Do not add the two views. Check notes in the Finansas journal."]:[]),
    ...(role==="cashier" ? [] : ["To review expenses, turn on View summaries. Send “Expense summary”, choose a workspace if you have several, then tap a period. You can also ask “How much did I spend last week?”"]),
    ...(role === "reader" ? ["Enable reports for the workspace to view its summary."] :
      ["Depending on permissions, choose Record purchase or expense, Record sale or income, or Record visit. Only Record visit counts a visit. My shift shows your own entries today by account when enabled.",
       "Tap a workspace, cash account, category and payment method. Enter the amount. For split income tap Split payment and follow the example.",
       "Check the preview. Tap Confirm to save, Change amount or method to correct or Cancel to discard. Drafts expire after five minutes."]),
    "Never send personal or medical data or passwords to the bot. If you lose your phone, unlink Telegram and secure your account before linking again."
  ]]);

  if (words.telegram && (manager || role==="cashier")) {
    const steps=words.telegram[1];
    steps.push(...(es ? [
      "Para ver tu turno, activa Consultar mis movimientos del día por caja. Pulsa Mi turno y elige la caja. El cierre definitivo y las fechas anteriores se gestionan en la aplicación.",
      "Para un cobro mixto de 35, escribe 35 efectivo 15 transferencia 20. Si repites una atención en la misma caja y rubro, toca Otra atención aquí y escribe el nuevo importe y método.",
      ...(manager?["Para revisar el equipo por método, activa Registrar gastos y Consultar resúmenes. Toca Ver métodos de pago y elige espacio, caja y Hoy. Para el mes, elige Ver resumen y Este mes."]:[])
    ] : [
      "To review your own shift, enable shift queries, tap My shift and select the account. Use the app for the final close and earlier dates.",
      "For a split collection of 35, enter 35 cash 15 transfer 20. For another visit with the same account and category, tap Another visit here and enter the new amount and method.",
      ...(manager?["For team totals by method, enable expenses and summaries. Tap View payment methods and choose workspace, account and Today. For monthly totals choose View summary and This month."]:[])
    ]));
  }
  if (!local) return;
  put("offline", ["Preparar la caja sin conexión", [
    "Con internet y tu sesión abierta, entra en Funcionamiento sin conexión. El espacio necesita una caja y al menos un rubro de ingreso o egreso autorizado.",
    "Crea y repite una clave local de al menos diez caracteres, distinta de tu contraseña. Elige el plazo sin red y pulsa Preparar este dispositivo.",
    "Guarda la clave aunque actives el desbloqueo del equipo. Al perder conexión, abre la caja local, desbloquéala y selecciona espacio, caja y fecha.",
    "En proyectos, marca Contar como atención o elige Sin cobro y el motivo. En Insumos usados selecciona modelo y cantidad. La copia cifrada refleja el último catálogo y resta los pendientes de este equipo. Los códigos RP- requieren conexión.",
    "Guarda cada actividad una sola vez. Si divides un pago, indica el total y la segunda parte. Bloquea la caja al salir."
  ]], ["Prepare the offline register", [
    "While online and signed in, open Offline mode. The workspace needs a register and at least one permitted income or expense category.",
    "Create and repeat a local key of at least ten characters, different from your password. Choose the offline access period and press Prepare device.",
    "Keep your key even if you enable device unlock. When the connection drops, open the local register, unlock it and select the workspace, register and date.",
    "For projects check Count as visit or choose No charge and a reason. In Supplies used select model and quantity. The encrypted copy reflects the last catalog minus local pending uses. RP- codes require a connection.",
    "Save each activity once. For split payments, enter the total and the second share. Lock the register when you leave."
  ]]);

  put("sync", ["Enviar pendientes y verificar el cierre", [
    "Al volver internet, mantén abierta y desbloqueada la caja local del equipo donde registraste los pagos. Si la sesión venció, ingresa con el mismo usuario y vuelve a abrir la caja.",
    "El envío se reintenta automáticamente. Pulsa Sincronizar para reintentarlo manualmente. Si quedan pendientes, revisa permisos y rubros sin volver a registrar los pagos.",
    "Si cambió el inventario, pulsa Revisar insumos. Verifica modelo y cantidad antes de confirmar. Si faltan unidades, avisa al titular. Conserva el pendiente y evita repetir el cobro.",
    "Comprueba que no queden pendientes y revisa los últimos registros en línea. Haz el cierre definitivo con conexión. El conteo local solo sirve para la descarga."
  ]], ["Sync pending entries and check the closing balance", [
    "When back online, keep the local register open and unlocked on the device where you recorded the payments. If the session expired, sign in as the same user and reopen the register.",
    "Sync retries automatically. Select Sync to retry manually. If entries remain pending, check permissions and categories without entering payments again.",
    "If inventory changed, tap Review supplies. Verify model and quantity before confirming. Ask a manager about shortages. Keep the pending entry and avoid charging again.",
    "Check that no entries remain pending and review recent online entries. Complete the final close online. The local count only appears in the download."
  ]]);
}

export const accessQuestions = [
  {key:"trusted",
    es:["¿Puedo usar el mismo autenticador en varios equipos?", "Sí. Usa el código del teléfono para verificar cada navegador y asigna un nombre distinto a cada equipo de confianza. Bloquear uno permite conservar los demás."],
    en:["Can I use one authenticator for several devices?", "Yes. Use the phone code to verify each browser and name each trusted device separately. Blocking one lets you keep the others."]},
  {key:"install",
    es:["¿Qué guardo si ya usé la invitación?", "Guarda la página de ingreso de Finansas. Puedes volver desde el icono o desde Favoritos aunque la invitación haya caducado."],
    en:["What should I save after accepting an invitation?", "Save the Finansas sign-in page. You can return from the icon or bookmarks even after the invitation expires."]},
  {key:"recover", roles:["owner","administrator"],
    es:["¿Puedo pedirle el código a la persona que perdió su teléfono?", "Nunca. Verifica su identidad, bloquea el equipo perdido y comparte el enlace de reemplazo en privado. La persona completa el proceso en su navegador."],
    en:["Should I ask someone who lost their phone for a code?", "Never. Verify their identity, block the lost device and share the replacement link privately. They complete the process in their own browser."]},
  {key:"telegram",roles:["owner","administrator","reader","cashier"],
    es:["¿Cómo cambio del administrador a mi usuario familiar?", "En Mi Telegram del administrador pulsa Desvincular Telegram. Entra con tu usuario familiar, pulsa Actualizar estado y cancela cualquier solicitud anterior. Pulsa Vincular Telegram y confirma el nuevo código en Finansas. Vuelve a elegir y guardar los permisos por espacio."],
    en:["How do I switch from the administrator to my family account?", "In the administrator’s My Telegram panel, select Unlink Telegram. Sign in to your family account, refresh the status and cancel any previous request. Select Link Telegram and confirm the new code in Finansas. Choose and save permissions for each workspace again."]},
  {key:"telegram",roles:["owner","administrator","cashier"],
    es:["¿Mi turno sustituye al cierre de la caja?", "Mi turno muestra tu actividad del día en una caja. No suma a tus compañeros. Un pago mixto cuenta una sola vez. Cierra desde Finansas."],
    en:["Does my shift replace the register close?", "My shift shows your own activity today at one register. It excludes coworkers. A split payment counts once. Close in Finansas."]},
  {key:"telegram", roles:["owner","administrator","reader","cashier"],
    es:["¿Por qué el bot está vinculado pero no aparecen mis opciones?", "En Mi Telegram revisa el alias y los permisos de cada espacio. Guarda la selección y envía Hola en tu chat privado. Si ocultaste los botones, pulsa el teclado del bot. El bot respeta los permisos de tu usuario."],
    en:["Why is the bot linked but my options are missing?", "In My Telegram, check each workspace alias and its permissions. Save your selection and send Hello in your private chat. If you hid the buttons, tap the bot keyboard. The bot respects your account permissions."]},
  {key:"offline", roles:["owner","administrator","cashier"],
    es:["¿El icono instalado basta para registrar sin internet?", "Prepara la caja con internet en cada dispositivo y navegador que utilizarás. Conserva tu clave local. Borrar los datos del navegador elimina los registros sin enviar."],
    en:["Is installing the icon enough to record entries offline?", "Prepare the register online in each device and browser you will use. Keep your local key. Clearing browser data removes unsent entries."]},
  {key:"sync", roles:["owner","administrator","cashier"],
    es:["¿Por qué mi tablet no muestra un cobro registrado en el teléfono?", "Abre la caja local del teléfono con conexión y pulsa Sincronizar. Confirma que ya no haya pendientes antes de actualizar la tablet. Evita registrar el mismo cobro dos veces."],
    en:["Why is a payment recorded on my phone missing from my tablet?", "Open the phone’s local register online and select Sync. Check that nothing is pending before refreshing the tablet. Avoid entering the same payment twice."]}
];
