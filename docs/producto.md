# Sistema Control Finansas

## Acuerdo de producto inicial

Objetivo: saber cuánto entra, cuánto sale, cuánto se debe y cuánto queda disponible para ahorrar o invertir. Cada familia puede crear, nombrar, renombrar y archivar sus proyectos. Machala y Quito son ejemplos para el piloto, al igual que una heladería, una panadería o un gimnasio. Cada proyecto tiene cuentas, categorías, resultados y permisos propios. Un usuario puede participar en varias familias; cada familia tiene su propio perímetro. La consolidación es una vista explícita de libros autorizados, conservando la separación original.

La administración general habilita cuentas e invita, pero no lee por defecto movimientos de otras familias. Cada familia administra sus miembros; el acceso a proyectos se asigna por separado. Propuesta inicial: propietario, administrador, registrador y lector. Cada alta queda atribuida a una persona o vínculo de Telegram. Las invitaciones duran 48 horas y son de un uso. Una vez aceptadas se abre la URL estable de inicio, donde se ofrece instalar la aplicación o guardar el acceso directo.

El registro rápido pide importe, cuenta, categoría, fecha y libro; admite proveedor, nota y etiquetas. El diario agrupa movimientos por fecha y enlaza con el calendario de vencimientos y recordatorios. Las notas independientes se distinguen de los importes contabilizados. Los responsables de cada libro pueden crear, renombrar, ordenar, archivar y reactivar rubros de ingresos y egresos. Se puede empezar con un catálogo vacío o seleccionar sugerencias y personalizarlas. Para el hogar: seguro de salud, educación de los chicos, programas educativos y deporte, además de vivienda, alimentación y transporte. Para proyectos: ventas, servicios, insumos, limpieza, gastos de personal y publicidad. El proveedor se registra como un dato aparte. Excluir expedientes, nombres de pacientes asociados a su atención y datos clínicos, también en notas, comprobantes y Telegram. El alcance inicial es control interno, sujeto a definir si se requiere facturación o cumplimiento fiscal ecuatoriano.

De las referencias se adoptan la captura rápida, navegación por fecha, categorías, billeteras, filtros y acceso a detalle desde los gráficos. Se propone una identidad original, tema oscuro de contraste alto, texto base de 18 px, controles táctiles de 44 px, señales con texto además de color, zoom al 200 %, teclado y foco visible. Temas personalizados mediante combinaciones verificadas, con objetivo WCAG 2.2 AA. Tablas y gráficos tendrán alternativa textual. Los datos de ejemplo deben verse claramente etiquetados.

El monitor comenzará con reglas reproducibles: gasto superior al ingreso, acumulación de gastos pequeños, concentración de ingresos, presupuesto excedido y obligaciones próximas comparadas con efectivo disponible. Mostrar los datos, umbral, periodo y cálculo de cada alerta. Sin historial suficiente, mostrarlo expresamente. No confundir saldo, flujo, resultado y capacidad de inversión. Una IA podría explicar resultados más adelante; no decidirá montos ni registrará movimientos.

## Decisiones para conversar antes de implementar cada módulo

1. ¿Machala y Quito tendrán el mismo titular jurídico y cuentas separadas? Mi propuesta es un libro por proyecto y otro para el hogar, con consolidación solo para usuarios autorizados.
2. ¿Qué ve un hijo o un empleado? Propongo ofrecer captura con acceso a sus propios registros, y permisos separados para ver saldos, exportar y administrar.
3. ¿El piloto es control interno en USD por fecha efectiva de caja o requiere desde el inicio facturas por cobrar, inventario, impuestos o integración con el SRI? ¿Hay saldos o históricos que importar?
4. Si se pierde el autenticador, ¿aceptas códigos de recuperación de un solo uso y un procedimiento asistido con verificación? Si olvidas la contraseña, propongo código del autenticador más código de recuperación o enlace seguro al correo verificado.
5. ¿Qué permitimos por Telegram? Propongo registrar gastos con confirmación y consultar resúmenes acotados por chat privado. Para PDFs o detalles, la aplicación exigiría iniciar sesión.
6. ¿Qué dominio usarás y cuántas familias, miembros y movimientos diarios estimas para el piloto? ¿Necesitas adjuntos de comprobantes desde el inicio o basta con referencia y nota?
7. ¿Qué alertas te interesan primero y qué monto considerarías un gasto hormiga? Sugiero umbrales por libro en lugar de un importe único.

## Navegación adaptable

En PC, barra lateral plegable con grupos desplegables. En tablet horizontal, panel plegable con el mismo orden. En móvil, menú lateral que se abre bajo demanda. Los grupos serán Inicio, Registros (diario, calendario y cuentas), Análisis (reportes y monitor) y Gestión (proyectos, rubros, miembros y ajustes). Ayuda queda accesible desde el menú, y el selector de hogar o proyecto permanece visible junto a la acción de registrar. La ruta activa abre su grupo y el estado de los grupos se recuerda por dispositivo.

Las transiciones de apertura y cierre serán breves y respetarán la preferencia del dispositivo de reducir movimiento. El menú funciona con teclado, muestra el foco y anuncia si un grupo está abierto. En móvil se cierra con Escape y devuelve el foco al control de apertura. Comprobar a 200 % de zoom que los controles y etiquetas siguen disponibles.
