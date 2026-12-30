# Insumos, reposición y honorarios por proyecto

## Puesta en marcha

1. El titular elige el proyecto correcto. En **Registros → Inventario → Crear producto** crea un código distinto para cada modelo y elige la unidad real de consumo. Si se consumen guantes por par, registra pares y convierte las cajas a pares al darles entrada. No mezcles cajas y pares bajo el mismo código.
2. **Mínimo** es el saldo que dispara el aviso. Los productos nuevos del proyecto proponen 3. Los existentes mantienen su mínimo. Para anticipar la reposición de un producto con mínimo 0, abre **Editar producto** y escribe el nuevo valor.
3. Si ya había unidades pagadas antes de empezar a usar la aplicación, anota el saldo físico inicial en **Registrar movimiento → Entrada**, con fecha y motivo. Para una compra pagada y recibida ahora, usa el egreso general con entrada a inventario una sola vez. Nunca repitas la entrada manual.
4. En la ficha del producto, abre **Uso en atenciones**. Escribe el costo por unidad y pulsa **Habilitar en caja**. Una compra de 4 unidades por $50 equivale a $12,50 por unidad. Cuando cambie el costo, pulsa **Actualizar costo** antes del siguiente uso. La compra no cambia la tarifa por sí sola. Si coexisten lotes con costos distintos, usa códigos diferentes para escoger el lote correcto.
5. En **Análisis → Honorarios por profesional**, elige caja y mes, pulsa **Consultar** y revisa **Configurar acuerdo**. Define un porcentaje para cada rubro, por ejemplo 50 % para un procedimiento. El rubro para pagar a la profesional debe ser exclusivo.
6. Al registrar la atención cobrada con conexión, la auxiliar elige profesional, rubro y fecha. Escribe el importe cobrado, incluida cualquier promoción. En **Insumos usados** elige el código y la cantidad de cada material. La confirmación guarda juntos el cobro y la salida física. Un conflicto de existencias o de precio rechaza la operación completa. Ante una interrupción, consulta primero la libreta antes de repetir.
7. Si hay un pago real a un mensajero, regístralo como egreso en la cuenta que entregó el dinero. En la liquidación, **Vincular gasto del proyecto** permite descontarlo sin crear otro egreso. Una compra con entrada a inventario queda excluida de esos gastos vinculables.
8. El titular abre **Liquidar por fechas · anticipos y pagos → Revisar período**. El calendario muestra los días con cobros pendientes que tienen acuerdo. Tocar un día filtra la vista. **Liquidar solo este día** selecciona únicamente sus atenciones. La aprobación requiere confirmación aparte.
9. En **Revisar y ajustar** marca los insumos descontables. Excluir uno o cambiar el porcentaje requiere un motivo. Con consumos reales, las líneas de plantilla se ofrecen por separado para evitar duplicados. Para sustituir un descuento puntual, desmarca el original y usa **Añadir costo** con el concepto y valor acordados. Se conserva el costo histórico del inventario.
10. En **Costos comunes del período** añade cada total solo una vez. Se prorratea por las bases positivas de las atenciones marcadas, después de sus descuentos y antes de aplicar cada porcentaje. Cada reparto conserva los centavos. No se acepta un total común superior a las bases disponibles. Verifica el **Resumen de la selección** y **Ver insumos por modelo**. Los costos compartidos se recalculan si cambia la selección.
11. **Guardar borrador** permite retomar la revisión. **Aprobar liquidación** reconoce los honorarios pendientes. **Registrar pago o anticipo** registra la entrega real o permite vincular un pago ya registrado. Los documentos de honorarios en **Historial y descargas** son de los titulares. Los cortes de la auxiliar conservan los movimientos de caja.

## Ejemplo con una sola gaveta

| Operación | Efectivo tras la operación | Existencias | Efecto en honorarios |
|---|---:|---:|---|
| Apertura | $100,00 | 0 | Ninguno |
| Compra general pagada en efectivo | $50,00 | 4 | Ninguno |
| Atención de campaña por $35,00 en efectivo | $85,00 | 3 | Se propone una unidad de $12,50 |
| Envío pagado y vinculado | $77,50 | 3 | Se descuenta $7,50 |
| Aprobación al 50 % sobre $15,00 | $77,50 | 3 | Quedan $7,50 por pagar |
| Pago en efectivo de $7,50 a la profesional | $70,00 | 3 | Queda cubierto |

## Cuándo reponer

**Inicio → Stock bajo → Ver lista de reposición** o **Registros → Inventario → Lista de reposición**. El aviso de Inicio muestra hasta tres productos del proyecto con prioridad para los agotados. La lista completa está paginada. Reponer por encima del mínimo o archivar un artículo vacío retira el aviso. La aplicación actualiza los avisos al abrir o sincronizar el proyecto. No se programan consultas periódicas adicionales, mensajes externos ni notificaciones del sistema operativo.

La fecha estimada divide el saldo entre el consumo medio diario desde el primer movimiento, con una ventana máxima de 30 días naturales que incluye los días sin uso. Las salidas manuales y los usos en atenciones cuentan. Los ajustes, entradas y devoluciones de compras se excluyen del consumo. Se redondea al siguiente día completo. Hacen falta siete días de historial y salidas en al menos dos fechas. Para plazos de más de un año o datos insuficientes, la lista muestra que falta una fecha fiable. La estimación se basa en el ritmo histórico y no garantiza disponibilidad.

## Contratos y límites

| Función | Interfaz y alcance |
|---|---|
| Precio de uso | `PATCH inventory/{id}` con `revision` y `servicePrice` en unidades monetarias menores. Solo titular o administrador familiar del proyecto. Valor nulo retira el producto del selector. |
| Selector | `GET inventory?mode=service` con familia, caja, rubro y día. Verifica el permiso vigente para ambas cuentas. Devuelve hasta 25 modelos por página, sin precios. |
| Registro | `POST entries` con `supplies` opcional, hasta 12 modelos distintos por atención cobrada. Cada unidad se expresa en milésimas. El servidor toma los costos de versiones válidas. El lote usa la misma clave de idempotencia del cobro. |
| Liquidación | `fees?mode=settlements` recupera las salidas de la atención original incluso tras corregir el método de pago. Admite hasta 30 costos por servicio y 10 comunes por selección, dentro de los límites de tamaño de la API. La estimación mensual por rubro es independiente del cálculo detallado. |
| Reposición | `notifications` incluye el aviso para titulares y `inventory?state=low` aporta las fechas por página. El cálculo usa la zona del proyecto. |
| Migración local | `0072_service_supplies.sql` añade historial de precios, consumos e índices. Los movimientos existentes se conservan. Aplicar antes del Worker en el futuro despliegue conjunto, tras verificar respaldo y restauración. |

Las ventas anteriores a la primera tarifa no reciben costos inventados. Los registros tardíos usan la última versión del día efectivo o anterior, siempre que el artículo siga habilitado. Un consumo ya registrado mantiene su valor aunque se actualice el precio ese mismo día. Una devolución monetaria no implica el retorno físico de un material usado. Si corresponde devolverlo al almacén, registrar la entrada real con motivo. La selección automática de insumos corresponde al formulario web conectado de atención cobrada. Las atenciones gratuitas, Telegram y el formulario sin conexión no incorporan ese selector.
