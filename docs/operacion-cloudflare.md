# Operar el piloto de Finansas en Cloudflare

Esta es la vía que funcionó en diciembre de 2026 desde Codex Cloud. Usa Git para publicar el código y **Wrangler para desplegar el Worker**. Subir un commit a GitHub no despliega el piloto. Se ejecutan todos los comandos desde la raíz del repositorio.

## Destino autorizado

| Recurso | Valor |
|---|---|
| Worker | `sistema-control-finansas-piloto` |
| Base D1 | `sistema-control-finansas-piloto` |
| UUID de D1 | `01c75917-b1ef-4ea1-ab78-eca102a8a707` |
| URL | https://sistema-control-finansas-piloto.mundo-aventuras-saber.workers.dev |
| Cuenta | La que muestra el sufijo `mundo-aventuras-saber.workers.dev`; en la autorización original el ID empieza por `66bc03834442` |
| Configuración de despliegue | `wrangler.pilot.local.json`, ignorada por Git |
| Configuración de emulación | `wrangler.jsonc`; lleva una base de ejemplo y se usa para desarrollo local |

El sufijo workers.dev pertenece a toda la cuenta. El nombre anterior al sufijo distingue el Worker. No renombrar el sufijo ni recrear la base existente. Verificar el UUID y la cuenta antes de cualquier escritura remota. Si un entorno ve otra cuenta o un recurso con el mismo nombre pero distinto UUID, detener esa operación y comprobar el destino.

## 1. Confirmar o recuperar la sesión de Wrangler

Con Node 24 y dependencias congeladas, utilizar el Wrangler instalado en el repositorio. En Codex Cloud, usar la misma ruta de configuración escribible en todas las invocaciones. Así se evitan los errores de escritura en el directorio por defecto y se reutiliza la autorización mientras esté disponible.

```sh
npm ci
export XDG_CONFIG_HOME=/workspace/scratch/finansas-wrangler
mkdir -p "$XDG_CONFIG_HOME"
chmod 700 "$XDG_CONFIG_HOME"
./node_modules/.bin/wrangler whoami
```

Si `whoami` dice que no hay sesión, lanzar este comando **y dejarlo corriendo** mientras el usuario aprueba en el navegador:

```sh
./node_modules/.bin/wrangler login --device --browser=false \
  --scopes account:read user:read workers:write workers_scripts:write d1:write
```

1. La terminal muestra la URL de verificación y el código temporal. Pedir al usuario que abra [la verificación de dispositivos de Cloudflare](https://dash.cloudflare.com/oauth2/device/verify) en su **Chrome habitual**, introduzca el código vigente y apruebe el consentimiento de Wrangler. Puede autenticarse en Cloudflare dentro de su navegador sin compartir su contraseña.
2. Esperar que **esa misma terminal** diga `Successfully logged in.` Ejecutar `whoami` de nuevo y confirmar la cuenta. Ver el panel Workers & Pages o iniciar sesión allí no basta.
3. Si caduca el código, volver a ejecutar el comando para generar uno nuevo. Si el usuario no ve el escritorio remoto, darle la URL y el código vigente para su navegador habitual. El flujo de dispositivo funciona sin redirigir a `localhost`, a diferencia del OAuth con callback local.

Tratar las credenciales de Wrangler como secretos locales. No guardar tokens, contraseñas, códigos temporales, cookies ni archivos de autorización en Git. Si la sesión se pierde al cambiar de entorno, repetir el flujo. El modelo de IA elegido no concede acceso por sí mismo.

## 2. Preparar la versión y validar el destino

Con el checkout limpio y la versión a desplegar guardada en Git, confirmar el SHA. Si falta el archivo del piloto, obtener el ID completo de cuenta de `whoami` y verificar la base con `wrangler d1 list` o el panel. Pasar ambos IDs confirmados al generador. Este no publica ni sobrescribe un archivo existente.

```sh
sha="$(git rev-parse HEAD)"
node scripts/configure-pilot.mjs "$FINANSAS_ACCOUNT_ID" "$FINANSAS_PILOT_D1_ID" "$sha"
```

Si ya existe, revisar su cuenta, nombre del Worker, UUID de D1 y el binding `DB`. Actualizar solo `vars.APP_VERSION` al SHA que se va a publicar. Conservar `EMAIL_ENABLED=false`, `workers_dev=true` y el secreto remoto `TOTP_KEY`. No copiar `.dev.vars` ni sembrar credenciales de emulación en la nube. Utilizar siempre el argumento `--config wrangler.pilot.local.json` al operar el piloto. Si Wrangler ofrece crear un binding o recurso nuevo, detenerse y comprobar por qué no encuentra el existente.

```sh
config=wrangler.pilot.local.json
npm run check
npm test
npm run prebuild
./node_modules/.bin/wrangler deploy --dry-run --config "$config"
./node_modules/.bin/wrangler d1 migrations list DB --remote --config "$config"
```

Antes de aplicar la migración 0025, comprobar si hay asientos históricos en una moneda diferente de la de su proyecto:

```sh
./node_modules/.bin/wrangler d1 execute DB --remote --config "$config" --json \
  --command 'SELECT COUNT(*) AS mismatches FROM journal_entries j
    JOIN books b ON b.family_id = j.family_id AND b.id = j.book_id
    WHERE j.currency <> b.currency'
```

El resultado esperado es cero. Si aparecen diferencias, conciliar esos casos antes de publicar para conservar el significado de los importes históricos.

El dry-run verifica el paquete y los bindings declarados. Una migración pendiente requiere verificar compatibilidad y respaldo/recuperación antes de aplicarla al D1 de destino. Con autorización para el despliegue, aplicar las migraciones pendientes antes del Worker que depende de ellas:

```sh
./node_modules/.bin/wrangler d1 migrations apply DB --remote --config "$config"
./node_modules/.bin/wrangler deploy --config "$config"
```

Registrar URL, SHA, versión que devuelve Wrangler y migraciones aplicadas. Si hay que volver a una versión anterior, consultar primero los despliegues del piloto y confirmar que esa versión admite el esquema actual. Un rollback del Worker no revierte D1.

## 3. Verificar la versión publicada

Desde Codex Cloud, habilitar el proxy del entorno para Node si el acceso directo a workers.dev falla. La prueba es de solo lectura y también comprueba que los libros no son públicos.

```sh
NODE_USE_ENV_PROXY=1 node scripts/smoke-pilot.mjs \
  https://sistema-control-finansas-piloto.mundo-aventuras-saber.workers.dev "$sha"
```

Si la salud devuelve un SHA anterior inmediatamente tras el deploy, volver a comprobar tras la propagación; no dar por publicado el cambio hasta que coincida. Guardar el resultado en [el tablero](avance.md). Además, probar por separado el flujo autenticado y las métricas de CPU en el piloto antes de promover a producción. En las primeras versiones el error `PASSWORD_RUNTIME_UNSUPPORTED` corresponde al verificador de contraseña en el runtime remoto; no indica que la sesión de Wrangler haya expirado. Se comprobó previamente el aislamiento y la deduplicación con una sesión sintética cerrada al terminar. El ingreso normal y la recuperación ya pasaron en el piloto con el ejecutor PBKDF2 privado. La medición de CPU y capacidad sigue pendiente.

Si el panel ya indica 100 % pero el navegador ve una versión anterior, comprobar de nuevo la versión pública y el manifiesto antes de repetir un despliegue. El 30 de diciembre convivieron temporalmente respuestas de dos versiones. La prueba pública espera hasta dos minutos por el SHA y vuelve a pedir solo los archivos que faltan o difieren. Los fallos de salud de D1 y de autorización siguen interrumpiendo la prueba. Ejecutar la verificación de la PWA después de que coincidan los archivos.

## Smoke autenticado del corte por caja

`scripts/smoke-cash-cut.mjs` envía las consultas al origen fijo del Worker piloto; rechaza redirecciones. No crea ni modifica movimientos financieros. Acepta una sesión de cajera sintética o hace ingreso con usuario, contraseña y código TOTP temporales. El login temporal y el logout sí actualizan el estado de autenticación y consumen el paso TOTP usado; en ambos casos la sesión queda revocada al terminar. Si se proporciona `FINANSAS_TEST_DENIED_ACCOUNT`, comprueba que esa otra caja responda 404. La salida incluye estado, latencia, rango temporal, tamaño de respuesta, número de filas y si se revocó la sesión; no imprime nombres, importes, métodos, notas ni identificadores de movimientos. Comprueba que los pagos detallados concuerden y que el reporte omita textos libres.

La instancia actual dispone de una familia de pruebas y una caja restringida de control. El material de autenticación está en `/workspace/scratch/finansas-pilot-fixture/accounts.json`, fuera del repositorio y con permisos 600. En esta instancia, el lanzador privado `run-smoke.mjs` de ese directorio calcula el TOTP y ejecuta el smoke contra el proyecto sintético. Wrangler y la cuenta de la aplicación siguen siendo accesos separados.

Preparar la identidad, el proyecto y las cajas sintéticas mediante el flujo del piloto. Usar una cajera limitada a `FINANSAS_TEST_ACCOUNT`; para el control de alcance, `FINANSAS_TEST_DENIED_ACCOUNT` debe ser una segunda caja sin conceder. No usar una cuenta real ni ejecutar el smoke local contra Cloudflare. En Codex Cloud, registrar los IDs sintéticos y escribir las credenciales sin mostrarlas:

```sh
read -r -p "Usuario sintético: " FINANSAS_TEST_USERNAME
read -r -s -p "Contraseña sintética: " FINANSAS_TEST_PASSWORD
printf '\n'
read -r -s -p "Código TOTP actual: " FINANSAS_TEST_TOTP
printf '\n'
export FINANSAS_TEST_FAMILY='familia-sintetica'
export FINANSAS_TEST_BOOK='proyecto-sintetico'
export FINANSAS_TEST_ACCOUNT='caja-sintetica'
export FINANSAS_TEST_DENIED_ACCOUNT='otra-caja-sintetica'
export FINANSAS_TEST_DAYS='93'
export FINANSAS_TEST_REQUIRE_VISITS='1'
export FINANSAS_TEST_USERNAME FINANSAS_TEST_PASSWORD FINANSAS_TEST_TOTP
node scripts/smoke-cash-cut.mjs
unset FINANSAS_TEST_USERNAME FINANSAS_TEST_PASSWORD FINANSAS_TEST_TOTP
```

`FINANSAS_TEST_SESSION` puede usarse en vez de usuario/contraseña/TOTP cuando ya se dispone de una sesión sintética. `FINANSAS_TEST_DAYS` acepta `1`, `7`, `14`, `31`, `93` o `366`, o una lista como `1,31,93,366`; por defecto consulta los cuatro rangos en una ejecución. `FINANSAS_TEST_TO` por defecto es el día UTC anterior para evitar una fecha futura en cualquier zona horaria. Para resultados de telemetría separados, ejecutar una sola longitud por vez; el script anota el inicio y fin UTC de cada consulta, el conjunto de rangos y cuántas solicitudes hizo. La sesión se invalida al finalizar cada ejecución. Para verificar el detalle de pagos, usar `FINANSAS_TEST_REQUIRE_VISITS=1` y elegir un rango que contenga al menos una atención pagada sintética. Si el rango está vacío, la comprobación falla aunque el servidor responda HTTP 200.

Para verificar la distribución diaria, añade `FINANSAS_TEST_VISITS_PER_DAY=6` con `FINANSAS_TEST_DAYS=31` y fecha final `2025-12-19` en la caja de prueba. El lanzador privado `dense-smoke.mjs` selecciona esa fecha. Para el año que termina el 20 de diciembre de 2026 usa el lanzador original con valor 1. El valor 0 desactiva el conteo fijo. Se comprueban también identificadores repetidos.

Para una muestra repetida, fija un único rango con `FINANSAS_TEST_DAYS` y usa `FINANSAS_TEST_REPEAT` entre 2 y 10. El script separa el ingreso y el cierre de la ventana de consultas con cinco segundos a cada lado. Contrasta el número de solicitudes con la telemetría antes de atribuir la CPU y las lecturas al reporte.

La latencia que imprime el smoke incluye red, no equivale a CPU del Worker. Para revisar CPU, consultas y filas D1, usar `reportStartedAtUtc` y `reportFinishedAtUtc` del resultado —la ventana excluye ingreso, control opcional de otra caja y cierre de sesión— y consultar la telemetría:

```sh
XDG_CONFIG_HOME=/workspace/scratch/finansas-wrangler python scripts/pilot-capacity.py \
  --from '<reportStartedAtUtc>' --to '<reportFinishedAtUtc>'
```

La telemetría puede aparecer con retraso y sus agregados no identifican ruta. En esa ventana no debe haber otro tráfico de prueba; comparar consultas y filas D1 con `reportRequestCount`. Un HTTP 422 puede indicar que el límite de 5.000 filas se alcanzó; anotar ese resultado y no reducir el rango contra una caja real. **No ejecutar `scripts/smoke-auth.ts` contra Cloudflare remoto:** ese recorrido solo sirve para el Worker y D1 locales y realiza numerosas escrituras sintéticas.

## Leer métricas del piloto

Con la sesión de Wrangler activa, desde la raíz del repositorio ejecuta:

```sh
XDG_CONFIG_HOME=/workspace/scratch/finansas-wrangler python scripts/pilot-capacity.py --minutes 60
```

El comando usa el Worker y la D1 identificados en la configuración del piloto. Devuelve los percentiles y el máximo de CPU en microsegundos, separados por versión y tipo de invocación. También devuelve consultas y filas de D1 del mismo intervalo. La sesión OAuth se usa solo en la llamada a la API; el comando no imprime credenciales. Consulta períodos pequeños para las pruebas y usa el total agregado para seguir filas y solicitudes. El desglose muestra hasta 20 grupos de versión y tipo de evento, mientras que el total se consulta por separado. Cloudflare puede demorar en mostrar la telemetría reciente. Los agregados no contienen la ruta de la solicitud. Para aproximar una ruta usa un bloque de pruebas aislado y comprueba que la cantidad del bloque coincida con la telemetría.

Para una ventana de pruebas con inicio y fin conocidos, usa `--from 2026-12-18T18:27:00Z --to 2026-12-18T18:28:00Z`. El piloto registró 20 consultas de cortes mensuales en ese minuto. Los filtros de tiempo son UTC e incluyen el inicio y excluyen el fin.

### Evaluación de una muestra repetida

Guarda solo la salida JSON de la prueba repetida de cortes fuera del repositorio. Ejecuta `python scripts/pilot-capacity.py --smoke /ruta/al/resultado.json` con el mismo perfil de Wrangler. El comando aprovecha los cinco segundos de separación del ingreso y salida para ampliar los extremos de la muestra a segundos completos. Una respuesta `pending` indica falta de telemetría. `inconclusive` señala que la cuenta de solicitudes, el grupo de versión o la medición no permiten atribuir el consumo. `errors` identifica errores de ejecución. `over_budget` indica que se superaron 10.000 microsegundos y `within_sample_budget` que esa muestra quedó dentro del objetivo. Una muestra aislada no garantiza el cumplimiento del plan Free.

### Reproducir el año de la caja sintética

Ejecuta desde el repositorio con el perfil descrito arriba. El modo anual utiliza la misma función que la pantalla, combina 27 consultas para 366 días y genera PDF y Excel en memoria. Solo escribe métricas al archivo privado. Espera al siguiente paso de TOTP antes de volver a usar la misma cuenta.

```sh
d=/workspace/scratch/finansas-pilot-fixture
umask 077
NODE_USE_ENV_PROXY=1 FINANSAS_TEST_ANNUAL=1 FINANSAS_TEST_DAYS=366 FINANSAS_TEST_VISITS_PER_DAY=1 \
  node "$d/run-smoke.mjs" > "$d/annual-test-final.json"
python scripts/pilot-capacity.py --smoke "$d/annual-test-final.json"
```

La prueba pública compara con Git los archivos HTML, JS, CSS, PNG, WebP, JSON y webmanifest de primer nivel en public. Comprueba además el módulo de códigos QR contra la dependencia instalada con `npm ci`. El SHA publicado debe existir en el checkout local y el archivo `package-lock.json` debe coincidir con esa revisión. Si el resultado es inconcluso, volver a consultar cuando se complete la telemetría. No interpretar un recuento parcial como evidencia de capacidad.

### Comprobación local de agenda y presupuestos

`bash scripts/smoke-agenda-local.sh` prepara una D1 local nueva bajo .wrangler, reutiliza la identidad de prueba local y solo acepta un puerto en 127.0.0.1. Se probó con Chromium instalado, Node 24 y playwright-core 1.66.1. No usar una base de producción. Si se cambia el puerto, definir FINANSAS_SMOKE_PORT. CHROMIUM_PATH permite indicar otra ruta al ejecutable de Chromium.

```sh
export XDG_CONFIG_HOME=/workspace/scratch/finansas-wrangler
NODE_PATH=/workspace/scratch/finansas-browser/node_modules bash scripts/smoke-agenda-local.sh
```

Si se reconstruye la instancia, instalar playwright-core en un directorio de herramientas externo y apuntar NODE_PATH a su node_modules. Los paquetes del navegador no se despliegan al Worker. El recorrido cubre anotaciones, proveedor, vinculación de gasto, presupuesto, archivo, reporte desde el calendario y tres descargas. El proceso deja los registros de Wrangler dentro del estado aislado para diagnóstico.

### Verificación de archivos descargados
Para comprobar el contenido del PDF y Excel con lectores independientes, instala openpyxl en el entorno de pruebas y pdftotext (poppler-utils). Ejecuta FINANSAS_VERIFY_DOWNLOADS=1 bash scripts/smoke-agenda-local.sh con Chromium y playwright-core disponibles. Solo usa el libro sintético local. Comprueba pago mixto, moneda, egreso, neto, detalle y ausencia de fórmulas en los datos.

### Validar una ventana de lectura sin mezclar versiones

```sh
python scripts/pilot-capacity.py --smoke "$INFORME_ANUAL" --verify-read-version "$VERSION_WORKER"
python scripts/pilot-capacity.py --from "$INICIO_UTC" --to "$FIN_UTC" --expected-requests 10 --verify-read-version "$VERSION_WORKER"
```

Usar el UUID de la versión del Worker que muestra Wrangler. El SHA de Git identifica los archivos y se valida por separado. El modo estricto exige un único grupo de solicitudes fetch de la versión indicada, cantidad coincidente, cero errores, CPU máxima hasta 10 ms y p95 menor de 7 ms. D1 debe haber informado lecturas y cero consultas o filas escritas. El código 2 indica que la muestra aún no permite aprobar el criterio o excede los límites. Si falta telemetría, esperar su publicación y consultar de nuevo el mismo intervalo. No repetir escrituras para obtener métricas. La coincidencia de cantidades en una ventana aislada aporta evidencia agregada, no una traza individual.

### Cortes en varios plazos

Con la identidad de caja sintética y la configuración privada de la prueba de cortes, establecer `FINANSAS_TEST_UI_RANGES=1` y `FINANSAS_TEST_DAYS=1,7,14,31,93` para medir varios intervalos en una sesión. Se usa la misma división en tramos que la interfaz. Cada resultado debe incluir todas las fechas y archivos PDF y XLSX válidos. No combinar esta opción con repeticiones ni con el modo anual. Para el año usar `FINANSAS_TEST_ANNUAL=1` y `FINANSAS_TEST_DAYS=366`. Usar un intervalo TOTP nuevo por inicio de sesión. Los archivos de ejecución pertenecen al área privada fuera de Git.

### Importación y exportación local en 179 monedas

Usar Chromium, las dependencias de las pruebas del proyecto, openpyxl y pdftotext. Ejecutar desde la raíz en Bash. Los archivos son sintéticos y la base de Wrangler es local y temporal. La segunda orden contrasta los archivos descargados con los importes esperados.

```bash
directorio=$(mktemp -d)
FINANSAS_MATRIX_IMPORT=1 FINANSAS_CURRENCIES=179 FINANSAS_MATRIX_DIR="$directorio" bash scripts/smoke-agenda-local.sh &&
python scripts/check-currency-exports.py "$directorio" 179
```

## Ensayo de actualización local desde 0030

Ejecutar `python3 scripts/rehearse-upgrade.py` con Python y SQLite recientes. El ensayo crea únicamente datos sintéticos en memoria y copias temporales. Usa dos familias con los mismos identificadores de proyecto y monedas distintas, un año bisiesto completo, pagos mixtos, obligaciones e inventario. Comprueba integridad, referencias, lectura de vistas y huellas por tabla de los datos previos en cada migración. Restaura cada copia en otra conexión y contrasta esquema y datos. La prueba se detiene si aparece una migración que transforma datos previos. Una transformación intencional requiere definir la equivalencia que se comprobará antes de actualizar esa prueba.

El ensayo no reemplaza el respaldo del entorno de destino, su restauración verificada, la prueba de recuperación del Worker ni la autorización del propietario. El 27 de diciembre de 2026 se verificaron 40 tablas y 4 413 filas de la base sintética inicial en los pasos 0031–0041. Ninguna operación de esta prueba lee el piloto.

### Financiación y Telegram en el Worker de Finansas

El titular autorizó ampliar el piloto existente a todas las familias según su rol. No copiar datos de pruebas ni ejecutar semillas remotas. En el JSON privado del piloto mantener `FINANCE_EVENTS_ENABLED="true"`, omitir `FINANCE_EVENTS_FAMILY` y añadir `TELEGRAM_COMMANDS_ENABLED="true"`. En la entrada privada de `node scripts/check-release-config.mjs pilot` añadir a `approved` los campos `"financeScope":"all-authorized","telegramCommands":true`. La revisión del identificador D1 y del SHA sigue siendo obligatoria. Telegram depende de los tres secretos existentes TELEGRAM_ENABLED, TELEGRAM_BOT_USERNAME y TELEGRAM_WEBHOOK_SECRET. No duplicarlos en vars. El conector de facturas queda desactivado.

Solo propietarios y administradores familiares gestionan operaciones de financiación. Para frenar altas sin ocultar el historial, activar `FINANCE_EVENTS_READ_ONLY="true"` sin volver a limitar la visibilidad a la familia sintética. Para pausar comandos, quitar TELEGRAM_COMMANDS_ENABLED y su autorización, conservando la vinculación.

En Mi Telegram, vincular el chat personal, confirmar el código y configurar alias y permisos por espacio. En privado, /start ofrece navegación sin consultar datos. /ayuda y /proyectos requieren un vínculo. Probar /resumen ALIAS hoy solo si corresponde. Saludar con Hola abre las opciones del perfil. Pedir un resumen de gastos ofrece espacios y períodos autorizados. Caja puede registrar gastos, ingresos, atenciones y consultar el turno propio según permisos, sin acceso a informes generales. Referencias oficiales de Telegram sobre [enlaces](https://core.telegram.org/bots/features#deep-linking), [teclados](https://core.telegram.org/bots/api#replykeyboardmarkup) y [webhooks](https://core.telegram.org/bots/api#setwebhook).

Verificar el respaldo antes de aplicar el esquema. Los comandos siguientes asumen que se exportó SQL de una base del piloto en 0030 o posterior a una ruta privada fuera de Git. Verificar el resumen SHA-256 antes de restaurar. El script no aplica SQL en la nube. Ejecuta el respaldo de confianza en memoria y prueba todas las migraciones restantes. Si se pasa un segundo respaldo, compara esquema e identidad de filas originales columna por columna. Obtener esa copia justo después de migrar y antes de iniciar pruebas autenticadas.

```sh
python scripts/check-pilot-backup.py "$ANTES"
python scripts/check-pilot-backup.py "$ANTES" "$DESPUES"
```

El ensayo financiero utiliza una identidad preexistente verificada y un proyecto de prueba con marcador local. Registra solo en ese proyecto, se puede repetir y rechaza actividad ajena. Ejecutar un único ensayo por vez. Tras el acceso de titular usar el siguiente período del autenticador antes de volver a iniciar sesión.

```sh
node scripts/smoke-finance-pilot.mjs --local
NODE_USE_ENV_PROXY=1 node scripts/smoke-finance-pilot.mjs --pilot "$sha"
```

Para medir lecturas de la cuenta sintética separar los grupos por ruta y utilizar únicamente muestras con cierre de sesión confirmado. No ejecutar simultáneamente otros recorridos remotos. Las pruebas locales no afectan la telemetría. Esperar a que Cloudflare publique contadores de D1 y Workers antes de consultar. Si hay muestreo incompleto no declarar éxito. Reportar también las muestras lentas.

```sh
umask 077
NODE_USE_ENV_PROXY=1 node scripts/probe-pilot-reads.mjs "$sha" trial,statement,calendar,consolidated,alerts,contracts,summary,report 5 > "$MUESTRA"
python scripts/verify-pilot-probes.py --isolated "$MUESTRA" "$VERSION_WORKER" > "$CONTADORES"
```

`MUESTRA` y `CONTADORES` son rutas de archivos privados fuera del repositorio. Cada línea de contadores informa la ruta, número de solicitudes, tiempos en microsegundos y actividad D1. El estado verified_read_sample requiere que coincidan versión y número de solicitudes, sin errores ni escrituras, con filas leídas, p95 por debajo de 7 ms y máximo de 10 ms. La prueba de lectura de contratos en el proyecto base no sustituye al recorrido de un préstamo real en el proyecto sintético aislado.

### Comprobación aislada de cierres y fiscalidad

Con la cuenta sintética preparada y los marcadores privados de conciliación y declaraciones ya verificados, ejecutar `node scripts/probe-shifts-pilot.mjs --pilot <SHA completo>` y conservar la salida JSONL en un archivo privado. Acepta un tercer argumento con las etiquetas separadas por comas. Emplear `python3 scripts/verify-pilot-probes.py --isolated <archivo> <UUID de versión desplegada>` tras la ingestión. Confirmar todos los contadores, las consultas mínimas y cero escrituras. Una muestra incompleta permanece pendiente. Para simular sin tocar Cloudflare usar `node scripts/probe-shifts-pilot.mjs --local`.

Usar una sesión de prueba por cuenta a la vez. No iniciar una segunda sesión del mismo usuario en el mismo intervalo TOTP de 30 segundos. Si una segunda ejecución inmediata recibe 401, revisar primero la ventana y la identidad del ensayo. No insistir ni modificar el límite de intentos. El cierre de sesión no vuelve a habilitar un código ya usado.

### Ensayar el regreso al Worker anterior

Tras guardar las migraciones candidatas, ejecutar desde la raíz `bash scripts/rehearse-worker-rollback.sh SHA_ANTERIOR` con los 40 caracteres del commit confiable del Worker publicado. El script exige que sea antecesor de HEAD y que las dependencias coincidan. Usa el Worker y las pruebas de navegador de ese commit con la carpeta migrations de HEAD, un puerto local y una D1 temporal con datos sintéticos. No copia configuraciones privadas. El ensayo detecta incompatibilidades de rutas, SQL y permisos utilizados por la versión anterior. Se complementa con la comparación del respaldo y con pruebas específicas de las operaciones nuevas. No revierte el entorno remoto ni elimina columnas.

### Comprobación de autenticación aislada

Desde un checkout de pruebas con Node 24 y las dependencias instaladas, ejecutar `npm run smoke:auth-local`. El comando aplica las migraciones en un directorio temporal bajo .wrangler, prepara el usuario sintético local, levanta Wrangler en la interfaz de bucle local, comprueba MFA, permisos y operaciones del diario y detiene el servidor. El puerto predeterminado es 18995. Se puede ajustar con FINANSAS_SMOKE_PORT. Nunca apunta al piloto.

Ejecutar los recorridos que generan credenciales de prueba en copias distintas si se lanzan simultáneamente. El archivo de credenciales de cada copia es de uso local y no se sube a Git. Si Wrangler indica que su puerto interno está ocupado, repetir aislado tras finalizar el otro proceso de prueba. Evitar publicar el registro completo de Wrangler en el historial de integración.

### Validación reforzada de respaldos y configuración

El verificador de respaldos compara definiciones SQL de objetos, incluidas las de disparadores con el mismo nombre, y comprueba datos de tablas y columnas creadas por la migración. Las comprobaciones también se ejecutan con Python optimizado. Las diferencias de representación de SQL entre exportadores pueden requerir revisión manual. Ejecutar solo con exportaciones de confianza y en rutas privadas. Nunca subir el SQL a Git. Antes de cualquier lanzamiento consultar el [control de configuración](preflight-release.md).

### Recuperación ante interrupción de una migración

En una copia local desechable ejecutar `python3 -O tests/test_upgrade.py` y `python3 -O scripts/rehearse-upgrade.py`. El ensayo parte de 0030 con 4413 filas en 40 tablas, dos familias y doce meses bisiestos. Hasta 0053 probó 224 interrupciones después de sentencias completas de SQLite, comparó el esquema y los datos al revertir y verificó la restauración de la copia de cada versión. El ensayo usa transacciones explícitas solo en SQLite local. No enviar BEGIN ni COMMIT a D1. En remoto conservar respaldos privados y comprobar la versión aplicada antes de reintentar.

### Verificar la PWA publicada

Tras la comprobación pública ejecutar `node scripts/smoke-pwa-pilot.mjs "$sha"` con el SHA completo. Usa dos perfiles efímeros de Chromium y solo el origen fijo del piloto. Comprueba versión antes y después, registro del worker, desconexión simulada con respuesta 503, reintento, ausencia de datos en Cache Storage y rechazo anónimo 401. No sustituye instalar el icono en un dispositivo real.

Si Chromium en Codex Cloud no reconoce el certificado del proxy gestionado, preparar una sesión local aislada usando únicamente la CA del entorno ya configurada para Node. No desactivar la validación TLS. Comprobar primero que NODE_EXTRA_CA_CERTS apunta al certificado oficial configurado para esta sesión.

```sh
(
  set -e
  test "$NODE_EXTRA_CA_CERTS" = /usr/local/share/ca-certificates/environment-proxy-ca.crt
  HOME=$(mktemp -d)
  export HOME
  for path in "$HOME/.pki/nssdb" "$HOME/.local/share/pki/nssdb"; do
    mkdir -p "$path"
    certutil -N -d "sql:$path" --empty-password
    certutil -A -d "sql:$path" -n cloud -t 'C,,' -i "$NODE_EXTRA_CA_CERTS"
  done
  node scripts/smoke-pwa-pilot.mjs "$sha"
)
```

### Paquete y consumo adaptativo
Después de modificar public/ ejecutar `node scripts/prepare-assets.mjs` y `node scripts/release-assets.mjs`. Guardar public/release.json en Git. `npm run check` verifica la versión. Mantener alineada la lista de archivos públicos con offline-package.js y pwa-service-worker.js. Probar `node scripts/check-release-update.mjs` en Chromium. Si se detecta un defecto de lógica, seleccionar un Worker anterior compatible con el esquema. Nunca borrar IndexedDB para actualizar.

El administrador puede abrir «Consumo de Cloudflare». Para activar lectura automática, configurar exclusivamente en el Worker piloto un secreto CF_ANALYTICS con JSON de dos campos, account (ID de cuenta) y token (token dedicado de Analytics de solo lectura restringido a esa cuenta). Usar Wrangler secret put interactivo y la configuración local explícita. No reutilizar OAuth de despliegue. La vía manual existente es scripts/shared-usage.py con fecha UTC. Sin secreto o ante errores el panel informa que no tiene medición y continúa el ahorro normal.

Métricas agregadas desde 00:00 UTC con 15 minutos de retraso, caché de hasta 15 minutos por ubicación, sin cron ni escritura en D1. Se aplica el mayor porcentaje de Workers, solicitudes Durable Objects y filas D1 leídas y escritas. El sondeo de diario en segundo plano pasa a un mínimo de 5, 10, 15 o 60 minutos desde 60, 75, 85 o 95 %. Los envíos y consultas explícitas siguen disponibles. Las cifras son orientativas y no garantizan que no se excedan cuotas.

### Diagnóstico privado del monitor

En Administración de plataforma, abrir Consumo de Cloudflare y pulsar Consultar consumo. Solo una sesión de administración autorizada puede leer `GET /api/v1/platform/invitations/usage`. Cuando hay configuración pero falta la medición, la respuesta incluye `diagnostic.code` y `diagnostic.retryAfterSeconds`. El contador indica cuánto puede permanecer el fallo en memoria, no la hora de recuperación del proveedor. Tras ese plazo se puede volver a consultar. Sin configuración se conserva `configured: false`. En caso de éxito se devuelve la medición sin diagnóstico.

| Código | Qué revisar |
|---|---|
| CONFIG_JSON, ACCOUNT_FORMAT, TOKEN_FORMAT | Estructura y campos del secreto en el entorno del Worker. Un formato válido no prueba que las credenciales funcionen. |
| DAY_START | Esperar a que termine la ventana inicial de 15 minutos UTC. |
| AUTHENTICATION, ACCESS_DENIED | Autenticación rechazada o acceso denegado. Revisar vigencia, recursos autorizados, permisos y restricciones de red. |
| RATE_LIMIT, UPSTREAM, HTTP_ERROR | Límite de consultas, error del servicio o respuesta HTTP no satisfactoria. |
| TIMEOUT, NETWORK | Plazo agotado o conexión interrumpida. |
| GRAPHQL, ACCOUNT_SCOPE, RESPONSE_FORMAT | Error de GraphQL sin categoría reconocida, selección de cuenta no única o formato de respuesta inesperado. |
| NO_WORKERS_DATA, NO_DURABLE_DATA, NO_D1_DATA, INVALID_METRIC | Serie sin agregado o cifra inválida. No sustituir por cero. |
| INTERNAL | Fallo interno sin clasificar. |

Compartir únicamente el código. No copiar credenciales, cabeceras, capturas del secreto, respuestas externas ni trazas. El ahorro por actividad sigue funcionando. Las mediciones válidas en caché se aíslan por configuración y día UTC. El diagnóstico no se guarda en la caché compartida ni se entrega a usuarios de caja.
