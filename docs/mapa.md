# Mapa funcional inicial

Permisos se comprueban en el servidor. El mapa distingue rutas ya implementadas de módulos planificados; contratos vigentes y evidencia local están en [contratos](contratos-locales.md) y [avance](avance.md).

| Pantalla / control | Acción y contrato | Datos y comprobación |
|---|---|---|
| Entrar / Verificar / Confiar | POST /auth/login, /auth/totp, /auth/devices | usuario, sesión, dispositivo; revocación y expiración |
| Invitar / Aceptar | POST /invitations, /invitations/accept | titular para permisos familiares, titular o administrador familiar para caja de proyecto, caducidad ocho días naturales; enlace de entrada estable tras alta |
| Seguridad / Restablecer / Revocar | POST /auth/recovery, DELETE /auth/devices/:id | TOTP como única prueba, uso único, revocación y auditoría |
| Selector / Crear / Renombrar / Archivar proyecto | GET /books, POST /books, PATCH /books/:id | nombre editable, ID estable, familia, moneda, estado y miembros |
| Titulares / Crear / Editar / Archivar / Reactivar | GET/POST/PATCH /families/:familyId/legal-entities; selector al crear o editar proyecto | código de país de dos letras e identificación por familia; todavía no contrasta códigos con ISO ni identifica RUC con SRI; historial inmutable, solo responsables; no asignar titulares archivados |
| Proyecto / Historial de titular | PATCH /books/:bookId?familyId=…; GET /books/:bookId/legal-entity-events?familyId=… | asociación de la misma familia, motivo y actor; no reasignar tras actividad contable |
| Rubros / Crear / Editar / Archivar / Reactivar | GET/POST /books/:id/accounts, PATCH /accounts/:accountId bajo el libro | nombre y tipo; preservar referencias históricas; responsables administran, caja ve solo lo concedido |
| Rubros / Elegir sugerencias para hogar o proyecto | GET/POST /books/:id/category-templates?familyId=…&locale=es o en | selección opcional, nombres traducidos, selección repetible sin duplicar ni sobrescribir; solo owner/administrator |
| Menú / Expandir / Replegar | estado local de navegación | ruta activa, grupos abiertos, teclado, foco y movimiento reducido |
| Monitor financiero / Comparar | GET /reports/summary con monitor=1 y consulta anterior bajo demanda | public/monitor.js y public/consolidation.js. Alertas por moneda y comparación sin conversión. |
| Informe por rubro / Gastos hormiga | GET /books/:id/report y cálculo local | public/expense-analysis.js. Máximo por compra, desglose por rubro, reversos y conciliación antes de exportar. |
| Dashboard / Cambiar fechas / Consolidar / Descargar CSV, Excel o PDF | GET /reports/summary | libros autorizados, fechas, métricas agrupadas por moneda nativa; exportaciones con las mismas filas; no convertir ni sumar códigos de moneda distintos; excluir transferencias internas |
| Informe / Elegir fechas / Ver detalle / Descargar | GET /books/:id/report; exportación local CSV, XLSX y PDF | totales por rubro y cada movimiento con nota, método de pago, registro UTC, reversos y lote/fila de importación; rango limitado a 1.000 rubros o movimientos; lectura para familia, denegado a caja |
| Importar historial / Plantilla / Previsualizar / Confirmar / Ver últimos lotes | POST /books/:id/imports/preview y /imports/:batchId/commit; GET /imports | CSV UTF-8 de hasta 32 KB y 100 filas; ingresos y egresos en la moneda del proyecto; resolución no ambigua de cuenta/rubro; vista previa vence a 15 minutos y admite máximo 10 pendientes por proyecto; confirmación atómica e idempotente; UI de últimos 25 lotes con estado, filas, fechas y nombres de quien preparó/confirmó; solo owner/administrator |
| Diario / Guardar / Revertir | POST /books/:id/entries, POST /books/:id/entries/:entryId/reverse | asiento original inmutable, reverso completo enlazado, razón, autor, idempotencia y resumen neto; `attendanceRecord` opcional solo para ingreso, con pagos explícitos en una sola caja profesional; reverso enlazado no cuenta como visita nueva |
| Transferencias / Guardar / Consultar | GET/POST /books/:id/transfers | dos cuentas de efectivo del mismo libro/moneda, fecha efectiva, nota, permiso de responsable, dos lados balanceados |
| Conciliación / Revisar / Guardar | GET/POST /books/:id/accounts/:accountId/reconciliations | saldo inicial/final del estado, movimiento del libro, diferencia y aviso de movimientos posteriores; snapshot inmutable |
| Caja / Guardar y consultar cierre individual | GET/POST /books/:id/cash-closure con `accountId` | efectivo esperado, contado y métodos netos; cierre inmutable por cuenta y fecha |
| Caja / Atenciones / Corregir conteo | GET/POST /books/:id/cash-activity | conteos por caja y fecha con revisión y acceso según la concesión |
| Caja / Reportes / PDF / Excel / Compartir | GET /books/:id/cash-cut-report | día, semana, mes o fechas libres; elegir días cerrados o marcados; conteo manual separado de ingresos individuales marcados; PDF con detalle por visita y métodos; Excel con hojas resumen, detalle diario y atenciones con importes numéricos por método; alcance limitado por caja y tramo |
| Presupuesto mensual / Guardar / Quitar límite | GET y POST budgets | public/budgets.js, src/budgets.ts. Revisión mensual por rubro, neto de reversos, sin modificar caja. |
| Calendario / Añadir nota / Atender | GET calendar, POST notes, PATCH notes/:id | public/agenda.js y src/agenda.ts. Notas y recordatorios no alteran caja. |
| Proveedores / Renombrar / Archivar | GET y POST suppliers, PATCH suppliers/:id | public/agenda.js, src/agenda.ts y src/journal-routes.ts. El gasto conserva la referencia y el nombre histórico. |
| Cuentas / Tarjeta / Préstamo / Inversión | GET /books/:id/accounts, POST /books/:id/obligations | tipo, importe, cuenta vinculada, vencimiento; reglas de partidas |
| Reportes / Descargar PDF | GET /reports/statement | fecha inclusiva, libros, totales, página; exportación coherente |
| Monitor / Ver cálculo | GET /reports/risks | regla, periodo, umbral, evidencia y suficiencia |
| Perfil / Vincular Telegram | POST /integrations/telegram/link, /integrations/telegram/webhook | vínculo, borrador, confirmación y deduplicación |
| Administración / Miembros / Permisos | PATCH /memberships/:id | actor, rol, estado, alcance y auditoría |
| Actualizar y ahorrar | scripts/release-assets.mjs, public/release.json, offline-package.js y connection.js | Lote público atómico y sondeo adaptativo. Ver check-release-update.mjs y adaptive.test.ts. |
| Administración / Consumo de Cloudflare | platform.js, GET /api/v1/platform/invitations/usage y src/usage.ts | Solo administración con sesión vigente. Los demás clientes reciben solo el nivel de ahorro por /sync. |
| Instalación y sincronización | install-register.js, offline-package.js, connection.js, journal.js, GET /api/v1/books/:id/sync | Preparación cifrada por equipo, aviso de desconexión y actualización del diario visible. Revisión por intervalo de hasta 31 días o diez recibos propios por permiso. Pruebas en tests/register-sync.test.ts y scripts/check-offline.mjs. |
| Configuración / Funcionamiento sin conexión | /offline, offline-store.js, offline.js, pwa-service-worker.js, GET /api/v1/offline y POST /books/:id/entries | Caja cifrada, plazo, WebAuthn PRF, conflictos, cuadre provisional y reintento. Ver docs/pwa-sesion-local.md |
| Ayuda / Instalar | manifest, botón `beforeinstallprompt` cuando el navegador lo ofrece y pasos para Safari/iOS, Android y Chrome/Edge | guía de proyecto, registro, reporte, alertas y glosario; instalación nativa comprobada en Chromium Linux; otras plataformas pendientes; sin caché financiera offline |
| Perfil / País, idioma y zona horaria (propuesto) | PATCH /profile/preferences | Preferencias del usuario independientes de la moneda del proyecto |
| Administrar espacio / Proyectos archivados / Reactivar | GET /books con `archived=true`, PATCH /books/:id con `archived:false` | Owner o administrator consulta la familia activa y confirma la reactivación. Conserva historial y accesos vigentes |
| Proyecto / Seleccionar moneda al crearlo | POST /books con catálogo ISO 4217 | El código elegido rige todos los registros del proyecto y queda fijo tras el alta |
| Proyecto / Dar o revocar acceso de caja | PUT/DELETE /books/:id/cashiers/:userId | concesión de proyecto, cuentas y rubros autorizados; sin acceso familiar |

Cada control se entrega con estado vacío, carga, éxito, error, permisos y prueba de recorrido. Mantener este mapa al cambiar contratos; agregar nombre exacto de campo, tipo, obligatoriedad, origen y consumidor al especificar cada endpoint. Respuesta de error común: code, message, requestId y errores de campos sin datos sensibles.

## Navegación y presentación
- public/navigation.js enlaza cada data-target con el id de destino visible, observa los permisos del espacio, gestiona el foco y conserva preferencias visuales finansas.ui.* sin datos financieros.
- public/journal.js muestra en #overview el período de 30 días y el neto recibido de summary. Se oculta para caja y mientras se cambia de libro.
- scripts/check-navigation.mjs se ejecuta en smoke-agenda. Comprueba Escape, foco, temas, idioma, movimiento reducido, anchos de 320 a 1440 y zoom del 200 %.

## Metas e inversiones
#savings → public/savings.js → src/plans.ts → account_plans (0028), saldos desde journal_postings. journal.js actualiza tras movimientos, transferencias, importaciones y conciliaciones. Pruebas en tests/agenda.test.ts y scripts/check-savings.mjs.

## Guía contextual
public/help.js filtra temas por rol y espacio. Iniciar recorrido coloca #guided-tour en el destino, sin enviar formularios. Anterior y Siguiente navegan. Finalizar, Salir y Escape devuelven el foco. Cambiar idioma o proyecto desmonta la guía. scripts/smoke-agenda.mjs comprueba el recorrido de registro y scripts/check-install.mjs prueba manifest, dimensiones reales, URL estable y eventos simulados de instalación y cancelación.

## Cuentas por cobrar y pagar
#obligations → public/obligations.js → src/obligations.ts → D1 0029. El diario conserva el movimiento. obligation_status y obligation_payments calculan saldo y vínculos. En tests/obligations.test.ts se cubren aislamiento, reversos y carreras. scripts/check-obligations.mjs verifica el flujo de caja parcial y correcciones.

### Capacidad de pago
#outlook → public/outlook.js → src/outlook.ts → pagos, transferencias, planes y obligaciones. Cambio de plan o de obligación, movimiento, transferencia e importación invalidan la vista. tests/outlook.test.ts y scripts/check-outlook.mjs cubren fechas, saldos y estados del panel.

### Accesos de caja
#cashier-access → public/cashier-access.js → src/cashiers.ts. GET y POST /api/v1/books/{book}/cashiers con familyId y DELETE sobre /{grantId}. Titular o administrador de la familia del proyecto. GET lista 25 concesiones por página con usuario, fecha, cuentas y rubros, sin saldos. Un nuevo alcance requiere revocar y volver a conceder. El selector, invitaciones y diario usan public/book-pages.js. scripts/check-team.mjs y scripts/smoke-auth.ts verifican permisos y revocación.

### Hogares independientes
#new-family → public/family.js → POST /api/v1/families en src/families.ts. Requiere titular activo, origen válido, Idempotency-Key UUID y sourceFamilyId, name, currency, timeZone. Una operación por lote crea familia, membresía del titular y libro de hogar sin heredar usuarios ni cuentas. Los proyectos se agrupan por familia en el selector. Al asistente solo se le muestra el proyecto.

### Simulador de financiación
#finance-preview → public/finance-preview.js → public/finance-model.js. Préstamo recibido, otorgado y tarjeta propia con capital, comisión e intereses en enteros exactos. Escenario efímero sin registro en el diario. Ver docs/diseno-deuda.md, tests/finance.test.ts y scripts/check-finance-preview.mjs.

### Inventario
#inventory → public/inventory.js → src/inventory.ts → D1 0030 inventory_items, inventory_history e inventory_movements. GET inventory, POST de producto, PATCH por revisión, GET y POST /{id}/movements. Titular y administrador gestionan, lector consulta y caja queda excluida. El saldo se expresa en milésimas enteras. Exportaciones CSV, PDF y XLSX desde la instantánea completa de hasta 1000 artículos. Pruebas en tests/inventory.test.ts, scripts/check-inventory.mjs y scripts/check-inventory-file.py.

### Diagnóstico temporal
#diagnostic-log y public/diagnostic-log.js observan las consultas de los módulos de la aplicación. Registran hasta 12 fallos de red, HTTP 429 o 5xx en memoria, fecha, operación permitida, método, estado, duración del navegador, UUID de solicitud y SHA válidos. No almacenan cuerpos, rutas completas, mensajes de excepción, cookies ni parámetros. Descargar diagnóstico genera JSON solo en el dispositivo. Borrar, salir o recargar descarta el historial. El tiempo del navegador incluye red y espera, para CPU usar scripts/pilot-capacity.py. El registro de excepciones del Worker usa src/diagnostics.ts.

### Personaje de ayuda

`#companion-toggle` abre `#companion-panel`. Cada cambio de espacio cancela el recorrido, borra el error anterior y recalcula temas. La lista parte de los roles de `public/help.js` y se filtra otra vez por visibilidad al abrir. El evento local `guide-error` de `public/journal.js` comunica un código, sin el importe ni otros datos del formulario. Ver [perfil de caja y guía](guia-familiar.md).

### Comprobación de saldos por período

En Análisis → Balance de comprobación, public/trial-balance.js solicita GET /api/v1/books/:bookId/trial-balance con familyId, from y to. src/trial-balance.ts filtra por membresía familiar activa en el mismo libro. Incluye lectores, excluye personal de caja. Los controles por intervalo y las descargas usan la misma instantánea. Al cambiar fechas o espacio se invalidan los resultados previos. El informe muestra las cuentas con actividad hasta el final seleccionado, incluidas las archivadas. Un importe inicial negativo indica saldo acreedor.

La fuente journal_postings reúne movimientos, líneas de pagos y transferencias. Apertura = débitos anteriores menos créditos anteriores. Cierre = apertura + debe − haber. El saldo deudor es la parte positiva y el acreedor, el valor absoluto de la negativa. Si faltan líneas, si debe y haber difieren o si el total de saldos no cuadra, se rechaza el informe. Los límites iniciales son 366 días, 500 cuentas con actividad y 50.000 apuntes históricos hasta la fecha final. Superarlos bloquea la entrega parcial. La igualdad contable no detecta errores de clasificación ni acredita una declaración tributaria.

### Telegram y facturación

Mi Telegram → public/telegram-profile.js → src/integrations/telegram-link.ts. El permiso por espacio se controla en telegram-permissions.ts. El motor telegram.ts y el adaptador telegram-commands.ts preparan una propuesta y solo confirman un egreso mediante el diario común. Ver [procedimiento de integración](telegram.md).

Registros → Bandeja de comprobantes → public/invoice-inbox.js → src/integrations/invoice-inbox.ts. Recepción manual JSON de eventos por emisor, establecimiento y punto de venta. Separada de saldos, impuestos declarados y movimientos. Ver [normalización](facturacion-entrada.md).

### Financiación, vencimientos y revisión documental

| Entrada | Implementación y API | Comprobación |
|---|---|---|
| Contratos → Movimientos | public/finance-events.js → src/finance-events.ts → GET/POST books/{book}/finance/contracts/{contract}/events | Activación explícita. Secuencia, reintentos, partidas y cupo en 0039. Aplicación a cuota y reverso en 0040 |
| Por cobrar y pagar | public/obligations.js → src/obligations.ts → GET obligations?contractId=… | Solo los saldos abiertos del contrato seleccionado para aplicar abonos. Se conserva la revisión previa |
| Calendario | public/agenda.js → src/agenda.ts → GET calendar?month=… | El rombo marca lo pendiente de pagar o cobrar. No altera el neto registrado |
| Administrar espacio → Ecuador | public/fiscal-workpaper.js → src/fiscal-workpaper.ts → GET families/{family}/legal-entities/{entity}/fiscal-workpaper?month=… | Titular o administración familiar. Solo EC, revisión por mes y moneda. Hojas de diario, revisión y documentos |
| Bandeja → Cartera | public/invoice-portfolio.js → src/integrations/invoice-portfolio.ts → GET books/{book}/invoice-portfolio | Estado al día de corte. Fecha, pagos, notas de crédito, devoluciones. Excel completo con límite de 500 documentos |
| Diagnóstico | public/diagnostic-log.js → descarga JSON local | Hasta 12 fallos de servicio, red o pantalla. Solo etiquetas fijas y línea para módulos locales reconocidos. No guardar texto libre ni rutas recibidas |

## Ampliaciones verificadas localmente el 27 de diciembre

| Panel | Interfaz y servicio | Comprobación |
|---|---|---|
| Dispositivos de la familia | device-delegation.js y management.js → device-delegations y device-management | Titular, administrador específico, código fresco, revisión y revocación. check-team.mjs |
| Avisos | journal.js → notifications | Diez registros combinados por tiempo de captura, con motivo y fecha efectiva. Solo administración y titular |
| Contratos y cuotas | finance-events.js → finance-events.ts y contract-statement.ts | Reintento, abono y reverso, extracto y descarga. check-finance-events.mjs |
| Calendario | agenda.js → agenda.ts | Resultado, movimientos de caja y vencimientos independientes. check-finance-cycle.mjs |
| Estado de cuenta | account-statement.js → account-statement.ts | Apertura, movimientos, diferencia frente a extracto y cierre. check-trial.mjs |
| Simulador | loan-schedule.js → loan-schedule-model.js | Sin escritura. Exportación y borrado al cambiar de espacio. check-loan-schedule.mjs |
| Consolidado | consolidation-finance.js → consolidation-finance.ts | Datos a fecha final, familia y moneda. No se suman cuotas al pasivo |
| Revisión por titular | fiscal-workpaper.js → papel de trabajo mensual | Solo Ecuador. Resultado interno separado de comprobantes. check-fiscal.mjs |

## Mapa operativo de facturación, fiscalidad y cierres

Los prefijos B y T representan `/api/v1/books/:book` con `familyId` y `/api/v1/families/:family/legal-entities/:holder`, respectivamente. Las credenciales de automatización no forman parte del navegador.

| Acción | Entrada y responsable | Contrato y persistencia | Prueba de referencia |
|---|---|---|---|
| Revisar un cobro | #invoice-matches, invoice-matches.js, gestor | GET B/invoice-matches, fecha efectiva y candidato, POST con revisión y vínculo o motivo de retiro, 0044 | invoice-matches.test.ts y check-fiscal.mjs |
| Exportar conciliación | #invoice-matches, match-export.js | GET B/invoice-matches con export=daily, hasta 500 eventos en la misma instantánea | match-export.test.ts |
| Importar CSV | #invoice-inbox, invoice-csv.js | Adaptación local a eventos v1, vista previa y confirmación explícita de la bandeja | invoice-csv.test.ts |
| Configurar Ecuador | #fiscal-profile, fiscal-profile.js | GET y POST T/fiscal-profile, titular vigente, fecha, régimen, obligaciones y revisión, 0045 | fiscal-profile.test.ts |
| Contrastar meses | #fiscal-period, fiscal-period.js | GET T/fiscal-workpaper por mes, sin conversiones, cancelar ante cambio de titular o proyectos | fiscal-period.test.ts |
| Declaración y pago | #fiscal-filings, fiscal-filings.js | GET por año e historial por obligación, POST T/fiscal-filings, 0046, importe en centavos USD, sin afectar diario | fiscal-filings.test.ts y filing-export.test.ts |
| Revisar entregas | #invoice-deliveries, invoice-deliveries.js | POST firmado /api/v1/integrations/invoices/v1, GET y POST B/invoice-deliveries, 0047. Inactivo sin configuración expresa | invoice-connector.test.ts y smoke-connector-local.mjs |
| Consultar turnos | #shift-history, shift-history.js, gestor | GET B/cash-closure con date y shifts=1 o shiftId, avisos por GET B/notifications, 0048 | cash-closure-audit.test.ts y check-team.mjs |
| Exportar recibo | #closure-files o #shift-history, closure-export.js | PDF y XLSX locales con lista permitida de datos del cierre. Sin notas, motivos ni nombres | closure-export.test.ts |
| Letra e idioma | #text-size y #locale, navigation.js | Preferencias del dispositivo, sin datos de la familia | check-navigation.mjs |

Los documentos fiscales son internos. Consultar [declaraciones](declaraciones-internas.md), [conector](conector-facturacion-v1.md) y [cierres](cierres-y-avisos.md) antes de cambiar estos contratos.

## Rutas de verificación del piloto 1a737a5

| Acción | Pantalla y lógica | Servicio o dependencia | Prueba |
|---|---|---|---|
| Elegir profesional y confirmar destino de pago mixto | public/journal.js | src/journal-routes.ts | scripts/check-multiple-cash.mjs |
| Filtrar faltantes y compartir actividades seleccionadas | public/cash-cut.js | src/cash-cut-report.ts, File y Web Share | scripts/smoke-cash-cut-ui-chromium.mjs |
| Consultar equipo bloqueado y sesión pendiente | public/device-list.js | src/identity/device-list.ts y device-management.ts | tests/device-status.test.ts |
| Verificar vencimiento del enlace | public/invitation-expiry.js | src/identity/invitations.ts y platform-invitations.ts | scripts/check-invitation-expiry.mjs |
| Simular margen y reserva en moneda del proyecto | public/outlook.js | GET outlook, cálculo local sin guardar | scripts/check-outlook.mjs |
| Recorrer calendario y exportar selección | public/agenda.js y calendar-export.js | GET calendar | scripts/check-calendar-keys.mjs y check-calendar-export.mjs |
| Descargar presupuesto por rubro | public/budgets.js y budget-export.js | datos del presupuesto mensual | scripts/check-budget-export.mjs y check-budget-mobile.mjs |
| Revisar y descargar estados fiscales | public/fiscal-filings.js | src/fiscal-filings.ts | scripts/check-fiscal.mjs |
| Revalidar papel de trabajo mensual o período | public/fiscal-workpaper.js y fiscal-period.js | src/fiscal-workpaper.ts | scripts/check-fiscal-download.ts y check-report-isolation.mjs |
| Revalidar cartera PDF o Excel | public/invoice-portfolio.js | src/integrations/invoice-portfolio.ts | scripts/check-portfolio-pdf.mjs y tests/report-isolation.test.ts |
| Estimar cuota restante en un escenario | scripts/estimate-capacity.py | docs/medicion-fbc7904.md con --latest | tests/test_estimate_capacity.py |

### Análisis visual

- `public/journal.js` entrega el informe validado a `public/category-charts.js`. La ventana usa `public/spending-pattern.js` para el promedio diario y la frecuencia. Al cambiar de informe se destruye el contenido anterior.
- `public/agenda.js` llama a `public/calendar-trend.js` con el mes y la fecha del espacio. Los estilos son category-charts.css, spending-pattern.css y trend.css.
- Pruebas en tests/financial-visuals.test.ts, scripts/check-financial-visuals.mjs y scripts/smoke-agenda.mjs. La recuperación personal se verifica en tests/recovery-personal-qr.test.ts.
