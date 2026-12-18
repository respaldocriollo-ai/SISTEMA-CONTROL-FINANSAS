# Validación de Cloudflare para Sistema Control Finansas

Referencia de diseño: informe aportado por el usuario «Lecciones de Aventura Saber para un proyecto nuevo en Cloudflare», con corte declarado del 13 de diciembre de 2026. Sus mediciones pertenecen a otro producto. Sus recursos, permisos y procedimientos de publicación no se trasladan a este proyecto.

## Primer recorrido remoto

Antes de ampliar módulos, levantar una candidata aislada con cuentas ficticias. Probar login y MFA, autorización, registro contable, recarga y repetición de la escritura con la misma clave, lectura del resumen y denegación desde otra familia. Confirmar que el reintento produce un solo asiento y que retirar acceso a un empleado invalida su próxima operación.

Registrar SHA, condiciones de prueba, número de muestras, CPU p50/p95/máxima, latencia por separado, errores de recursos, memoria si está disponible, consultas y filas D1 por ruta. Probar con volúmenes representativos y concurrencia de registro. El informe muestra por qué importa: una portada preconstruida mejoró en su prueba, mientras que otra ruta mejoró en mediana y empeoró en p95. Ninguno de esos números predice el consumo de Finansas.

Medir derivación de contraseña y verificación TOTP dentro del recorrido completo. Si no cabe, comparar una arquitectura delegada o un proveedor autorizado compatible con el contrato de identidad. Mantener el coste criptográfico, MFA, autorización y límites de intentos. Un Durable Object añade presupuesto, cola y latencia propios; adoptarlo solo después de probar su recorrido completo y concurrencia.

## Verificación y publicación

- Confirmar plan y cuotas vigentes de Workers, assets, D1 y cualquier recurso extra. El modelo standard, una consulta de API exitosa y el dry-run no acreditan plan, permiso de publicación ni rendimiento.
- Usar el paquete completo de la candidata y comprobar SHA, módulos, assets y bindings. Servir assets con hash inmutable y evitar que el HTML de entrada quede cacheado entre versiones.
- Con migraciones, probar primero respaldo y restauración en aislamiento. Aplicar cambios compatibles y comprobar que la versión anterior puede trabajar con el esquema nuevo. Una restauración antigua exige conciliar escrituras posteriores.
- Verificar candidata y versión activa tras propagación con SHA esperado, ruta pública y recorrido privado sintético. Guardar por separado resultados locales, staging remoto, piloto y producción.
- Correlacionar por ID de solicitud, ruta lógica, método, código de error seguro y versión. Definir acceso y retención antes de habilitar diagnósticos persistentes. Excluir cuerpos, consultas crudas, cookies y datos financieros identificables.

Las cifras de Free siguen pendientes de verificación directa para este proyecto. El informe aporta referencias históricas, no evidencia de que Finansas ya cumpla el presupuesto ni de que una cuenta concreta esté en Free.

## Preparación del piloto autorizado

Para ejecutar la conexión o publicación, seguir la [guía operativa de Wrangler](operacion-cloudflare.md).

Reservar el nombre `sistema-control-finansas-piloto` tanto para el Worker como para su D1. Usar un subdominio `workers.dev` de la cuenta, sin asociar zonas o rutas de otros proyectos. Verificar primero cuenta, disponibilidad del nombre y que el D1 seleccionado corresponde al piloto. Generar desde la raíz `node scripts/configure-pilot.mjs ACCOUNT_ID PILOT_D1_ID GIT_SHA`. La configuración resultante se guarda fuera de Git y fija nombre, binding y SHA. Si ya existe, inspeccionar el destino antes de reemplazarla.

Compilar recursos, simular el despliegue con esa configuración, listar y aplicar migraciones solo al D1 identificado del piloto. Crear la clave TOTP como secreto del Worker piloto, sin imprimirla. Sembrar exclusivamente datos sintéticos y verificar el SHA publicado, el HTML, el rechazo de acceso anónimo, el recorrido autenticado, la deduplicación y los permisos. La prueba local o un HTTP 200 no acreditan capacidad Free: medir CPU y consumo en el Worker remoto. No conectar datos reales ni activar correo para este piloto.

El piloto remoto de diciembre de 2026 confirma una incompatibilidad real de autenticación: el motor rechaza el coste configurado de PBKDF2. La alternativa debe conservar una derivación robusta y una frontera de confianza verificable, y medirse en el plan de destino. Una sesión sintética de cinco minutos permitió validar rutas de D1 separadamente y no abre una vía alternativa en la aplicación. En el corte posterior se resolvió el ingreso mediante un Durable Object SQLite privado y una implementación compatible de PBKDF2 con el mismo coste. El ingreso y la recuperación pasaron en el piloto sintético; la medición de CPU/capacidad sigue pendiente.
