# Sistema Control Finansas

## Acuerdo de producto inicial

Objetivo: saber cuánto entra, cuánto sale, cuánto se debe y cuánto queda disponible para ahorrar o invertir. Cada familia puede crear, nombrar, renombrar y archivar sus proyectos. Machala y Quito son ejemplos para el piloto, al igual que una heladería, una panadería o un gimnasio. Cada proyecto tiene cuentas, categorías, resultados y permisos propios. El ámbito de la moneda única (usuario, familia o proyecto) está pendiente de precisar; el contrato actual conserva un código nativo en cada proyecto. No se convierten ni suman importes de monedas distintas, y la consolidación muestra grupos separados por moneda.

La administración general habilita cuentas e invita, pero no lee por defecto movimientos de otras familias. Cada familia administra sus miembros; el acceso a proyectos se asigna por separado. Propuesta inicial: propietario, administrador, registrador y lector. Cada alta queda atribuida a una persona o vínculo de Telegram. Las invitaciones duran cinco días hábiles y son de un uso. Una vez aceptadas se abre la URL estable de inicio, donde se ofrece instalar la aplicación o guardar el acceso directo.

El registro rápido pide importe, cuenta, categoría, fecha y libro; admite proveedor, nota y etiquetas. El diario agrupa movimientos por fecha y enlaza con el calendario de vencimientos y recordatorios. Las notas independientes se distinguen de los importes contabilizados. Los responsables de cada libro pueden crear, renombrar, ordenar, archivar y reactivar rubros de ingresos y egresos. Se puede empezar con un catálogo vacío o seleccionar sugerencias y personalizarlas. Para el hogar: seguro de salud, educación de los chicos, programas educativos y deporte, además de vivienda, alimentación y transporte. Para proyectos: ventas, servicios, insumos, limpieza, gastos de personal y publicidad. El proveedor se registra como un dato aparte. Excluir expedientes, nombres de pacientes asociados a su atención y datos clínicos, también en notas, comprobantes y Telegram. La importación histórica inicial cubre ingresos y egresos CSV con vista previa, moneda del proyecto, validación de catálogo y procedencia auditable; inventario, cuentas por cobrar y pagar, importación bancaria/facturación y fiscalidad de Ecuador forman parte de hitos posteriores.

De las referencias se adoptan la captura rápida, navegación por fecha, categorías, billeteras, filtros y acceso a detalle desde los gráficos. Se propone una identidad original, tema oscuro de contraste alto, texto base de 18 px, controles táctiles de 44 px, señales con texto además de color, zoom al 200 %, teclado y foco visible. Temas personalizados mediante combinaciones verificadas, con objetivo WCAG 2.2 AA. Tablas y gráficos tendrán alternativa textual. Los datos de ejemplo deben verse claramente etiquetados.

El monitor comenzará con reglas reproducibles: gasto superior al ingreso, acumulación de gastos pequeños, concentración de ingresos, presupuesto excedido y obligaciones próximas comparadas con efectivo disponible. Mostrar los datos, umbral, periodo y cálculo de cada alerta. Sin historial suficiente, mostrarlo expresamente. No confundir saldo, flujo, resultado y capacidad de inversión. Una IA podría explicar resultados más adelante; no decidirá montos ni registrará movimientos.

## Decisiones para conversar antes de implementar cada módulo

Ver el [mapa general](estructura.md) para las decisiones vigentes y los pendientes del piloto.

## Navegación adaptable

En PC, barra lateral plegable con grupos desplegables. En tablet horizontal, panel plegable con el mismo orden. En móvil, menú lateral que se abre bajo demanda. Los grupos serán Inicio, Registros (diario, calendario y cuentas), Análisis (reportes y monitor) y Gestión (proyectos, rubros, miembros y ajustes). Ayuda queda accesible desde el menú, y el selector de hogar o proyecto permanece visible junto a la acción de registrar. La ruta activa abre su grupo y el estado de los grupos se recuerda por dispositivo.

Las transiciones de apertura y cierre serán breves y respetarán la preferencia del dispositivo de reducir movimiento. El menú funciona con teclado, muestra el foco y anuncia si un grupo está abierto. En móvil se cierra con Escape y devuelve el foco al control de apertura. Comprobar a 200 % de zoom que los controles y etiquetas siguen disponibles.

## Entregar un corte de caja a un profesional

1. Abre el proyecto y registra el total del día en **Atenciones por caja**. Elige la caja del profesional. Si el total real fue cero, escribe 0. Para ver el medio de pago de cada atención, registra un ingreso por atención, marca **Atención profesional** y captura sus métodos y valores. Los pagos mixtos se muestran por separado. No escribas nombres de pacientes ni datos clínicos. El conteo del día y las atenciones con pago detallado se muestran por separado para que puedas compararlos.
2. En **Cierre de caja**, elige esa misma caja y fecha. Registra el efectivo inicial y el contado. Guarda el cierre y elige **Generar reporte de este corte**.
3. Usa **Descargar PDF** o **Compartir PDF** si el dispositivo muestra esa opción. El archivo incluye el nombre de la caja, el conteo diario, los importes del cierre y el método de pago de cada ingreso marcado como atención.
4. Para control mensual o semanal, abre **Reportes de cortes por caja**. Puedes elegir el mes anterior, indicar mes y año o llenar dos fechas. En **Días a exportar**, puedes dejar el rango completo, filtrar por cierres guardados o marcar fechas concretas. Excel incluye hojas de resumen, detalle diario y atenciones individuales con valores por método.

Los importes del arqueo corresponden al cierre que se guardó. Si hubo movimientos posteriores, el informe lo indica. El conteo corresponde a la última revisión manual; si se actualizó después del cierre, también se indica. Las atenciones con pago detallado provienen de ingresos individuales marcados como atención. El reverso de un pago conserva la atención original y añade un ajuste negativo en la fecha del reverso. Si los dos conteos no coinciden, revisa si faltan ingresos detallados o si hubo atenciones sin cobro. **Sin registro** significa que no consta un conteo manual para ese día.
