# Línea base del trabajo

Avance = hitos aceptados y registrados en Git / 20. Cada hito pesa lo mismo para seguimiento, no para estimar esfuerzo. Estados: pendiente, en curso, bloqueado, aceptado. Registrar evidencia y referencia Git por hito; cambios de alcance requieren revisión de la línea base y conservar su historial.

| ID | Entrega y evidencia de aceptación | Estado |
|---|---|---|
| 01 | Documentación inicial de producto, arquitectura, mapa y seguimiento | Aceptado al registrar esta entrega |
| 02 | Decisiones del piloto, límites verificados y contratos detallados | En curso |
| 03 | Base PWA, Worker, migraciones y comprobaciones CI locales | Aceptado (base local) |
| 04 | Diagnóstico, códigos de error, auditoría y presupuesto de CPU | En curso |
| 05 | Pruebas aisladas, cuenta estable y ensayo de copia/restauración | En curso |
| 06 | Invitaciones, acceso, TOTP, confianza y recuperación probados | Aceptado (piloto sintético) |
| 07 | Familias, proyectos con nombre editable y roles con pruebas de aislamiento de empleados entre proyectos y familias | En curso |
| 08 | Registro de ingresos, gastos y transferencias con conciliación, rubros editables y conversión de moneda | En curso |
| 09 | Diario, calendario, notas y proveedores desde la UI | En curso |
| 10 | Dashboard y consolidación conciliados con datos de prueba | En curso |
| 11 | Préstamos, tarjetas, inventario y cuentas por cobrar/pagar conciliados | Pendiente |
| 12 | Inversiones, presupuestos y metas con balances verificados | Pendiente |
| 13 | Reportes por fecha, PDF, XLSX e importación histórica reconciliados con formato local y moneda de reporte | En curso |
| 14 | Monitor con alertas explicables e historial insuficiente | Pendiente |
| 15 | Telegram e integración de facturación con permisos y reintentos probados | Pendiente |
| 16 | Icono original, manifest e instalación por plataforma | Pendiente |
| 17 | Temas, navegación plegable y verificación en móvil, tablet horizontal y PC | Pendiente |
| 18 | Ayuda contextual y recorridos guiados probados | Pendiente |
| 19 | Piloto sintético, validación fiscal Ecuador, cuota Free, migración y rollback | Pendiente |
| 20 | Publicación autorizada en Worker/dominio propios y verificación | Pendiente |

## Cola de incidencias

Sin incidencias de ejecución. La validación en línea de cuotas queda en el hito 02.

Registrar ID, detección (fecha, versión, módulo, ruta y requestId), pasos, esperado, observado, impacto, responsable, estado, corrección y evidencia. Una regresión de seguridad, integridad, pérdida de datos o fallo del flujo activo detiene el avance; resolver y verificar antes de abrir el siguiente hito. Capturar otros defectos y resolverlos dentro del hito o acordar explícitamente un aplazamiento acotado.

## Memoria de decisiones

- D01. Inicio: arquitectura primero, publicación al finalizar, Worker independiente, acceso desde PWA y compatibilidad futura Android.
- D02. Inicio: trazabilidad en Git, diagnóstico temprano, un usuario sintético estable y cola con bloqueo.
- D03. Propuestas pendientes: alcance fiscal, visibilidad por rol, recuperación, Telegram, dominio, volúmenes y adjuntos. Registrar resolución y consecuencias en cada cambio de este documento.

- D04. Confirmado: proyectos con nombre libre, rubros editables y sugerencias opcionales, navegación plegable y animaciones accesibles. Validar renombrado y archivo sobre datos históricos, aplicación repetida de sugerencias y navegación por teclado en los tres tamaños.

- D05. Confirmado: orientación internacional con monedas múltiples, países e idiomas independientes; empleados con captura acotada al proyecto; recuperación solo con TOTP. Pendientes: idiomas de lanzamiento, fiscalidad, titulares jurídicos, importación y permisos de Telegram. Probar precisión multidivisa, permisos y revocación, y protección contra reutilización de TOTP.

- D06. Revisadas las lecciones de Aventura Saber. Se incorpora una prueba vertical sintética remota antes de ampliar módulos, medición por ruta y verificación de SHA y esquema al publicar. Ver [plan de validación](cloudflare.md). Las cuotas del proyecto siguen pendientes.

- D07. Plano de backend, frontend, APIs, recorridos y dependencias listo para revisión. Hito 02 en curso; programación pendiente de la indicación del propietario. Ver [plano](plano.md).

- D08. Alcance confirmado: núcleo contable y Excel para cualquier país; módulo fiscal Ecuador por titular/RUC. La revisión de formularios y guías específicas queda pendiente de acceso a fuentes oficiales. Plan y criterios en [módulo fiscal](fiscal-ecuador.md).

- D09. Reservado el contrato de importación automática de facturación externa, con conectores por titular y conciliación antes de contabilizar. Ver [diseño de integración](integracion-facturacion.md).

- D10. Vigente: recuperación con autenticador o respaldos de un uso, sin correo; reemplaza la decisión anterior de solo TOTP. Español/inglés, Telegram con gasto rápido y resúmenes, y caja con fecha efectiva anterior, motivo y auditoría. Se conserva la línea base de 20 hitos y se explicitan las subentregas ampliadas.

- D11. Correo opcional para invitaciones y avisos, apagado por defecto; activar por ambiente tras verificar remitente y entrega. Ver [arquitectura](arquitectura.md).


## Registro de implementación

### Sesión 01 · límite de 20 minutos

- **03 aceptado, base local:** interfaz inicial ES/EN con manifest e iconos, Worker TypeScript, D1 inicial, comandos reproducibles y flujo de CI declarado. Confirmados el HTML, el manifest y la respuesta HTTP de diagnóstico en Wrangler local. La validación de instalación por plataforma sigue en 16.
- **04 en curso:** diagnóstico de salud sin caché, versión e ID de solicitud. Faltan auditoría persistida y medición remota de CPU.
- **Adelantos sin cerrar hitos:** contrato opcional de transporte de correo sin proveedor y reglas puras de partida doble, préstamo y reverso. La API aún no registra operaciones ni implementa autenticación.
- **Validación:** TypeScript, 5 pruebas, primera migración D1 y segunda ejecución sin pendientes, build dry-run. La ejecución inicial del build necesitó un directorio XDG escribible para Wrangler; se repitió con éxito. El workflow hospedado y el runtime remoto no se verificaron.
- **Siguiente bloque:** crear ambiente de pruebas aislado y definir identidad local con alta, TOTP, recuperación y sesión. Conectar casos de uso financieros a D1 después de la autorización y medir el corte remoto. El hito 02 conserva pendientes de cuenta y cuotas, y las reglas fiscales se verifican antes de su propio módulo.
- **Balance:** 2/20 hitos aceptados (10 %), 18 sin cerrar. El porcentaje mide entregas, no tiempo restante.
- **06 iniciado:** segunda migración para usuarios, membresías, TOTP, respaldos, sesiones y dispositivos. Regla de seis meses calendario validada al fin de mes, al vencer y al revocar. La autenticación todavía no está conectada a la API. Validación final: 6 pruebas, dos migraciones aplicadas localmente y build dry-run correcto.
- **Cronómetro:** 2 min 40 s hasta la validación y registro del segundo bloque, dentro del límite de 20 min.

## Registro de implementación · sesión 02

- **06 en curso:** Worker conectado a D1 para login con PBKDF2 y TOTP, sesión y confianza revocables, límite de intentos y recuperación por código de respaldo. La pantalla de acceso funciona con la cuenta sintética. Falta alta por invitación, provisión de TOTP y respaldos desde la aplicación, y medir el coste criptográfico remoto.
- **05 en curso:** cuenta sintética estable provisionada de manera repetible y exclusivamente en D1 local. Falta ensayo remoto de copia/restauración.
- **07 en curso:** lista de libros autorizados y creación de proyectos por propietario o administrador. El recorrido HTTP verificó lectura y creación en la familia propia y denegación en la ajena. Faltan altas de miembros, revocación de concesiones y catálogo editable.
- **06, ampliación:** enlace de invitación manual de 48 h para lectura o administración, alta con QR generado en el navegador, ocho códigos de respaldo al confirmar, y recuperación que sustituye contraseña y TOTP y revoca las sesiones, dispositivos y códigos anteriores. Verificado por HTTP. El navegador móvil verificó alta, QR, códigos, ingreso, idioma y cierre. Pendiente medir CPU remota y ofrecer la alternativa de usar TOTP en recuperación sin cambiar autenticador.
- **07, ampliación:** concesión de caja para una cuenta existente, limitada al proyecto y las cuentas autorizadas. La prueba verificó que no ve hogar, reportes ni rubros no concedidos y que la revocación surte efecto. Falta invitar directamente a una cuenta nueva como cajero.
- **08–10 en curso:** captura inicial de ingresos/egresos con partida doble representada en D1, diario y resumen por rango. El recorrido verificó fecha anterior con justificación, rechazo sin motivo, reintento idéntico y conflicto al cambiar el importe. En Chromium móvil se registró un gasto con coma decimal y se comprobó que apareció en el diario. Faltan reversos persistidos, transferencias, cierres de caja, divisas y consolidado.

### Corte al final de la sesión 02

- **06–07:** consola de dispositivos con revocación comprobada; pantalla de creación y cambio de nombre de proyectos y creación de cuentas/rubros. Archivo, renombrado y reactivación de rubros probados por HTTP. Alta directa de cajero externo y panel de concesiones siguen pendientes.
- **08–10:** intento doble simultáneo comprobado, con un solo asiento y un solo aviso a responsables por registro tardío. El diario presenta el aviso y respeta el aislamiento; permanece pendiente el cierre de caja con métodos de pago, el reverso persistido y el consolidado.
- **Evidencia final:** TypeScript, 6 pruebas unitarias, 10 migraciones locales, recorrido HTTP completo y build dry-run correctos. Chromium móvil verificó ingreso, creación de proyecto/cuenta, captura y diario, invitación con QR, respaldos e idioma. El flujo de CI incluye la prueba HTTP local; su ejecución hospedada queda por observar.
- **Bloqueo remoto:** Wrangler respondió que la sesión no está autenticada. No se crearon recursos ni se desplegó a Cloudflare. El piloto remoto requiere una conexión de cuenta autorizada y sus propios Worker, D1 y secretos.
- **Siguiente corte local:** completar alta de cajero sin membresía familiar y su panel, continuar pagos mixtos y cierre auditado. En remoto, medir CPU de autenticación y consulta antes de afirmar compatibilidad con Free.
- **Balance:** 2/20 aceptados (10 %), 8 en curso (02, 04, 05, 06, 07, 08, 09, 10) y 10 pendientes. Quedan 18 hitos sin cerrar.
- **Cronómetro:** 18 min 38 s hasta registrar la verificación del corte final, dentro de la ventana de 20 minutos.
- **Reproducción limpia (19 min 26 s):** verifiqué el recorrido desde el archivo del commit con instalación congelada, base nueva y cuenta sintética recién sembrada. El primer intento encontró ocupado el puerto habitual; se parametrizó el puerto y se repitió en uno independiente con éxito.

## Corrección de invitaciones y dispositivos

- **06–07 en curso:** las invitaciones nuevas pasan a cinco días hábiles. El propietario puede generar enlaces de reemplazo y bloquear dispositivos identificados de otro propietario, miembro o cajero autorizado de su familia. Se verifica la contraseña del destinatario antes de sustituir el autenticador. Bloquear corta las sesiones vinculadas. La autenticación y el rendimiento remotos siguen pendientes.
- **Validación:** siete pruebas unitarias, migración 0011, build dry-run y recorrido HTTP correctos. El recorrido comprueba bloqueo de caja con sesión abierta, reemplazo del cajero conservando sus permisos, reemplazo entre propietarios, rechazo de contraseña errónea y de reutilización. Sin cambio en hitos aceptados; queda la prueba remota.

## Corte remoto · piloto Cloudflare

- Cuenta confirmada con OAuth de Wrangler. Worker y D1 propios: `sistema-control-finansas-piloto`. URL: https://sistema-control-finansas-piloto.mundo-aventuras-saber.workers.dev. El sufijo workers.dev pertenece a la cuenta; se conservaron las aplicaciones y rutas existentes.
- D1 remoto: 11 migraciones aplicadas. Worker publicado con SHA `acac9139036559f7f58e3b25f6f9afc7216174c5` (verificar el SHA completo con el endpoint) y versión Cloudflare `da7c756d-02da-4ab8-a0eb-a50d6e22f732`. Sin datos reales; correo apagado.
- Pasaron HTML, manifest, SHA exacto y acceso anónimo denegado. Una sesión sintética breve creada solo para la prueba remota verificó el aislamiento entre familias y una sola escritura frente a dos solicitudes simultáneas; se cerró al terminar.
- **Bloqueo en 04/06/19:** el runtime remoto rechaza la derivación PBKDF2 actual, de 600 000 iteraciones. El diagnóstico devuelve HTTP 503 `PASSWORD_RUNTIME_UNSUPPORTED`. Falta rediseñar/verificar la autenticación compatible con Free y medir CPU del flujo real. Mantener el requisito criptográfico y no tratar la sesión de prueba como evidencia de login.

## Continuación del corte remoto

- **04/06:** el piloto remoto completó contraseña y TOTP con PBKDF2-SHA256 de 600.000 iteraciones y los mismos verificadores. La función nativa también falló en remoto; se mantuvo la derivación mediante una biblioteca fijada y probada, ejecutada dentro de un Durable Object SQLite privado. El corte remoto inicial verificó SHA, aislamiento y un solo gasto frente a dos envíos simultáneos. La medición de CPU/capacidad y el piloto con usuarios reales siguen pendientes.
- **07:** invitación directa de caja limitada a proyecto y cuentas/rubros permitidos. Se comprobó enrolamiento y acceso solo al proyecto, y rechazo de rubros de otra familia o libro.
- **08–10:** pagos mixtos, cierre de libro por responsables y cierre separado de las capturas de cada cajero. Se comprobó diferencia de efectivo, tarjeta separada, razón por fecha anterior, reintento, conflicto de cierre e inmutabilidad ante capturas posteriores. Aún faltan transferencias, conciliación externa, reversos persistidos y consolidado.

- **Corte remoto verificado:** versión `f6a159c9-234b-49a7-9472-67374b1d3e46`, SHA `5199cef`. Antes de aplicar las migraciones 0012–0015, se exportó el D1 del piloto y se comprobó su restauración en SQLite aislado con integridad y referencias correctas. Pruebas remotas: contraseña, TOTP, alta de cajero, acceso limitado, dos solicitudes simultáneas, cierre propio y renovación de credenciales sin correo con revocación de la sesión previa. Dos observaciones de respuesta de login fueron 3,1 y 4,0 s, tiempo de extremo a extremo y no CPU.
- **Corte de interfaz:** verificado en Chromium a 390 px: alta de proyecto y cuentas de prueba, gasto/ingreso mixto y cierre con diferencia negativa y tarjeta separada. Se corrigieron un aviso de guardado persistente y un desbordamiento horizontal.
- **Balance actual:** 3 de 20 hitos aceptados (15 %), 8 en curso y 9 pendientes. El siguiente corte es ampliar informes y completar divisas, conciliación individual y medición de CPU/capacidad en remoto.

- **Última versión verificada de este corte:** SHA `aa2c489`, versión Cloudflare `1d8d3059-e041-4e36-9a40-d472d4be943f`. Validación posterior al despliegue: HTML, manifest, SHA y denegación de libros a usuarios anónimos.

## Continuación · reversos, transferencias y conciliación

- **08 en curso:** migración local `0016_transfers_reversals_reconciliation.sql`. Los movimientos originales no se editan: el propietario o administrador puede registrar un reverso completo, con motivo y vínculo único; el resumen neto lo descuenta de la categoría original. Se añadió transferencia inmutable entre cuentas activas del mismo libro/moneda, con partida doble en `journal_postings` y sin impacto en ingreso/egreso.
- **Conciliación inicial:** compara por rango (máximo 366 días) el cambio del saldo bancario con los débitos/créditos netos de una cuenta. Guarda un snapshot inmutable con actor, fecha y nota, devuelve diferencia y avisa si hubo movimientos posteriores dentro del período. No importa todavía archivos del banco ni empareja sus renglones; ese límite queda visible en el contrato.
- **Permisos y repetición:** las tres operaciones se limitan en backend a owner/administrator. La prueba HTTP cubre denegación a caja, bloqueo de cuenta de otro libro, reintentos paralelos con una sola transferencia/reverso, conflicto al reutilizar una clave con otro contenido, diferencia cero y aviso de conciliación desactualizada.
- **Interfaz:** el diario incorpora formularios adaptables para transferencia y conciliación, estado de conciliación, lista histórica y reverso desde el asiento. Textos en español e inglés. Se mantienen ocultos a lectores y cajeros; el servidor aplica la misma regla aunque llamen la API directamente.
- **Evidencia local:** migración 0016 en D1 aislada, `npm run check`, 9 pruebas unitarias, `node --check public/journal.js`, build dry-run, recorrido HTTP y Chromium móvil (390 px) pasan. La restauración anterior a 0016 conserva 4 asientos sintéticos; SQLite confirmó `integrity_check=ok` y cero infracciones de claves foráneas antes y después del ensayo.
- **Evidencia remota (2026-12-18):** exportación previa preservada localmente en scratch privado y restaurada/verificada antes del cambio. La migración `0016_transfers_reversals_reconciliation.sql` se aplicó a la D1 `01c75917-b1ef-4ea1-ab78-eca102a8a707`; el listado remoto confirma que no quedan migraciones pendientes. Wrangler publicó el SHA `bc778c06ef37da2eb2e47c5970f9e5a9bf6ec2f1` en `sistema-control-finansas-piloto`, versión `c932d00a-6e5b-4ade-9c7a-909a23612608`. `smoke-pilot.mjs` confirmó HTML, manifest, SHA exacto y rechazo de acceso anónimo. Esto verifica el corte público, no autentica usuarios ni mide CPU.
- **Informe y catálogo — publicado:** commit `e5afb00f5c62cadcb09b2fe58eb43d0eef81507c`, Worker piloto versión `366e71c7-6d91-4a1a-9cfe-9bbf7fffbb8b`. No requirió migración. El smoke remoto confirmó HTML con informe y catálogo, manifest, SHA y `AUTH_REQUIRED` tanto para `/books` como para la nueva ruta de informe sin sesión. No ejecutó un informe autenticado remoto ni midió CPU.
- **Avance del tablero:** continúa 3/20 hitos aceptados (15 %); el hito 08 permanece en curso hasta completar divisas y los demás cortes contables. La conciliación individual/importación y la medición de capacidad siguen pendientes. No se realizaron cambios en el proyecto externo de historial ni se incorporaron sus imágenes.
- **13 iniciado:** informe con fechas inclusivas, moneda del libro, resumen y totales por rubro editado. Los reversos se descuentan en el período donde se registraron y permanecen en el rubro original; las transferencias internas quedan fuera de ingresos/gastos.
- **Exportación ampliada (local):** CSV con BOM y protección de fórmulas; XLSX nativo de una hoja con nombre de proyecto, resumen, categorías y cantidades, importes numéricos exactos a la unidad menor y formato monetario por moneda; PDF A4 paginado con proyecto, período, moneda, totales y detalle por rubro. Los tres se generan en el navegador desde el informe autorizado, sin subir ni guardar archivos en el Worker. El PDF aún no contiene cada movimiento ni adjuntos; la fuente WinAnsi cubre español/inglés, pero otros glifos pueden sustituirse.
- **Permisos y límites:** propietarios, administradores y lectores pueden consultar el informe; cajeros reciben 404 sin resumen ni rubros. Intervalo máximo de 366 días y límite explícito de 1.000 rubros activos en la respuesta. Siguen pendientes detalle de movimientos, importación y conversión entre monedas.
- **Validación local de exportación:** `npm run check`, 11 pruebas, smoke HTTP y Chromium con filtro de fecha descargaron CSV/XLSX/PDF en español; también se cambió a inglés y se generaron XLSX/PDF traducidos, todo sin errores de página ni desborde a 390 px. `unzip -t` y `openpyxl` abrieron el XLSX y verificaron su formato numérico y estilo; `pdfinfo` y `pdftotext` confirmaron un PDF A4 legible con acentos españoles. Incluye nombre de rubro con caracteres XML especiales. CPU y rendimiento remoto aún no medidos.
- **07 · catálogo editable:** desde Administrar espacio, owner/administrator ya pueden cambiar el nombre y archivar/reactivar cuentas y rubros. La lista incluye archivados sin borrarlos y conserva IDs históricos; el backend reserva la consulta archivada a responsables. Chromium verificó renombrado, archivo y reactivación; el smoke HTTP verificó acceso de caja denegado. El hito 07 sigue en curso por permisos de categorías y otras partes de gestión.
- **02/19 · cuotas Cloudflare:** consultadas las páginas oficiales el 18-12-2026. Workers Free publica 100.000 solicitudes/día y 10 ms CPU por solicitud HTTP; D1 publica 5 M filas leídas y 100 k escritas/día, 50 subconsultas por invocación, 500 MB por base, 5 GB por cuenta y 7 días de Time Travel; Durable Objects SQLite publica 100 k solicitudes/día, 30 s CPU por invocación DO y 1 GB por objeto. Ver [fuentes y consecuencias de diseño](cloudflare.md). Falta confirmar el plan activo con una lectura de cuenta y medir CPU/filas del piloto; estas cifras no prueban capacidad.
- **Investigación SRI (Ecuador):** las páginas oficiales consultadas confirman que IVA puede declararse mensual o semestral según el contribuyente y el régimen; no se puede inferir la obligación solo por giro. La ficha electrónica vigente publicada al corte es versión 2.34 (julio 2026), con XML, firma electrónica, ambiente de pruebas obligatorio y servicios SOAP de recepción/autorización asíncrona. La guía de Renta mantiene tablas hasta 2025 en su página al momento de consulta; no se codifican tasas ni obligaciones 2026 sin fuente actual por RUC. Preparar borradores es viable; producción requiere certificar, credencial/certificado del titular y autorización expresa. Ver [módulo Ecuador](fiscal-ecuador.md).
- **07 · titulares por familia (local):** migration `0017_legal_entities.sql`; crear, editar, archivar/reactivar titular con código de país de dos letras e identificación; asociar cada proyecto a un titular activo del mismo espacio; nombres de proyecto permanecen libres. El historial inmutable guarda actor, fecha, motivo y valores previos/nuevos. País e identificación quedan bloqueados tras movimientos, cierres o conciliaciones; la asociación del proyecto también queda bloqueada. Owner/administrator es el único rol con acceso a identificadores y auditoría. El formato país todavía no se verifica contra catálogo ISO ni el identificador contra el SRI.
- **Verificación del corte local:** `npm run check`, `npm test`, migration 0017 y seed en D1 aislada, smoke HTTP de autenticación/permisos/aislamiento y Chromium a 390/1024/1440 px con creación, asignación, edición, historial, archivo/reactivación e inglés pasan. El smoke confirmó que lector no accede a titulares ni a su auditoría y no recibe `legalEntityId` de proyectos. Se exportó la D1 remota antes del cambio; restauración SQLite en scratch y aplicación de la migration en ensayo acabaron con `integrity_check=ok` y cero infracciones de claves foráneas. Sigue sin validar RUC en SRI ni preparar declaraciones. El tablero permanece en 3/20 hitos aceptados (15 %) y 8 en curso.
- **Despliegue de titulares (2026-12-18):** la migración `0017_legal_entities.sql` se aplicó a D1 `01c75917-b1ef-4ea1-ab78-eca102a8a707` después del respaldo y ensayo de restauración. El Worker `sistema-control-finansas-piloto` publica el código `ca622e744bd3ca797d83ba3b6b218880c40b9eaa`, versión `d64d1723-6199-47c9-a11b-332069f86503`; la lista remota confirma cero migraciones pendientes. Tras la propagación, el smoke público validó SHA, HTML, manifest y `AUTH_REQUIRED` en libros e informes. Se amplió el smoke para incluir titulares y su historial. No se ejecutó flujo autenticado nuevo en remoto ni se midió CPU; el despliegue no equivale a validar RUC o declaraciones SRI.
- **Exportación XLSX/PDF (local):** `public/report-export.js` arma XLSX OOXML sin dependencias y PDF A4 en el navegador; nombres seguros con proyecto y rango. El smoke del piloto comprueba botones y descarga del módulo JavaScript sin sesión, pero la generación con datos autorizados se validó solo localmente.
- **Despliegue de exportación (2026-12-18):** commit `7e81d01bdcee895cf3058e183bc43e13a7ddd20a`, Worker `sistema-control-finansas-piloto`, versión `6db92cb6-cf59-4ff0-baf9-bcfa792cc248`. Sin cambios de D1. Luego de propagación, `smoke-pilot.mjs` verificó SHA, HTML con botones XLSX/PDF, módulo `report-export.js`, manifest, y `AUTH_REQUIRED` en libros, informes, titulares e historial. No se generó reporte autenticado en el piloto ni se midió CPU. El hito 13 sigue en curso por detalle, importación histórica y conversión multimoneda.
- **07 · sugerencias de rubros (local):** migration `0018_category_templates.sql` vincula una clave estable opcional a los rubros. Los responsables eligen plantillas para hogar o para proyectos genéricos; salud/seguro, educación y deporte están disponibles para hogares. No se fuerza el nombre ni el giro del proyecto. La UI permite marcar solo lo necesario, cambiar español/inglés, renombrar los rubros y archivar/restaurar desde el catálogo. Repetir no duplica ni sobrescribe, incluso si la cuenta manual tiene el nombre equivalente en el otro idioma; las plantillas archivadas siguen archivadas hasta una restauración explícita.
- **Permisos y validación local:** GET/POST de plantillas se restringe en servidor a owner/administrator. `npm run check`, 12 pruebas, smoke HTTP completo (incluye aplicar dos veces, coincidencias manuales español/inglés, libro hogar/proyecto, rubro archivado y denegación al lector) y Chromium a 390 px pasan. La prueba visual agregó un rubro de hogar, lo renombró, aplicó “Training” en inglés a un proyecto limpio y confirmó que `document.documentElement.scrollWidth` sigue en 390 px. Se validó migration 0018 y seed en D1 aislada; CPU no se midió.
- **Despliegue de sugerencias (2026-12-18):** commit `cfef43eb900797ef57c9b71a7033cf7404e3588b`; se aplicó `0018_category_templates.sql` al D1 autorizado `01c75917-b1ef-4ea1-ab78-eca102a8a707` tras exportar, restaurar el respaldo en SQLite y verificar integridad y claves foráneas; el ensayo de 0018 pasó y la lista remota quedó sin pendientes. Worker `sistema-control-finansas-piloto`, versión `2e00b9aa-0225-4e7c-a100-f196064ab9c2`. El smoke público confirmó SHA exacto, HTML con panel de sugerencias, manifest y `AUTH_REQUIRED` en libros, informes, titulares, historial y sugerencias. La consulta de esquema confirmó que ninguna plantilla fue aplicada automáticamente (`0` rubros de plantilla remotos). No se ejecutó alta autenticada en el piloto ni se midió CPU/capacidad; hito 07 sigue en curso.
- **13 · detalle de movimientos (local):** el informe por rango agrega cada movimiento con fecha efectiva y hora UTC de registro, tipo y rubro, importe firmado, métodos/importes de pago también firmados, nota, tardanza y reverso enlazado. Los importes firmados por tipo cuadran con los totales; un reverso resta del rubro original y de cada método de pago. Se incluyó tabla plegable y detalle en CSV, XLSX y PDF sin subir archivos. Respuesta limitada a 1.000 movimientos/rubros y fecha máxima de 366 días; exceder el límite devuelve un error explícito, no un informe truncado. `npm run check`, 12 pruebas, smoke HTTP (incluye pagos mixtos y conciliación de reversos) y Chromium a 390 px pasaron; el navegador descargó los tres formatos, openpyxl confirmó el XLSX y `pdfinfo`/`pdftotext` el PDF A4 y sus notas. Esta extensión aún no se ha desplegado; falta importación y conversión multimoneda. No se midió CPU.
