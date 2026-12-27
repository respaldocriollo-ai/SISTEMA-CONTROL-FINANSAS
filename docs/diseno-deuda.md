# Hito 11 · Préstamos, tarjetas y conciliación de capital

**Estado al 27 de diciembre.** Implementado localmente bajo un interruptor. Los criterios de aceptación siguen incluyendo medición remota. La prueba de tres monedas se ejecuta con `FINANSAS_FINANCE_TEST=1 bash scripts/smoke-agenda-local.sh`. La opción de solo consulta permite mantener el histórico al retirar la captura. Ver [contratos](contratos-locales.md), [calendario](calendario-financiacion.md) y [consolidación](consolidado-financiacion.md). Las fases que siguen documentan el diseño original.

## Qué representa cada cifra

Una familia que recibe USD 1.000 prestados y paga USD 100 de capital más USD 10 de interés termina con USD 890 adicionales en caja, una deuda de USD 900 y un resultado de −USD 10. El ingreso por ventas permanece en cero. Esta es la prueba mínima de [plano.md](plano.md).

| Operación de ejemplo | Debe | Haber | Efecto en el resultado |
|---|---|---|---|
| Préstamo recibido 1.000 | Banco 1.000 | Préstamo por pagar 1.000 | 0 |
| Cuota pagada 110 | Préstamo por pagar 100 e intereses pagados 10 | Banco 110 | −10 |
| Préstamo concedido 500 | Préstamo por cobrar 500 | Banco 500 | 0 |
| Cobro de cuota 55 | Banco 55 | Préstamo por cobrar 50 e intereses ganados 5 | +5 |
| Compra de suministros a crédito 60 | Gasto de suministros 60 | Tarjeta por pagar 60 | −60 |
| Banco carga intereses de tarjeta 4 | Intereses de tarjeta 4 | Tarjeta por pagar 4 | −4 |
| Pago de ese estado de cuenta 64 | Tarjeta por pagar 64 | Banco 64 | 0 |
| Devolución aceptada de compra pendiente 12 | Tarjeta por pagar 12 | Gasto original 12 | +12 por reducción del gasto |

Los últimos dos ejemplos son escenarios alternativos en cuanto a la disponibilidad de saldo pendiente. Un reintegro que deje saldo a favor requiere registrar un activo o aplicar una regla específica del emisor. Aplazar esa modalidad y rechazarla explícitamente durante el piloto.

**Distinción esencial para la interfaz.** Si un cliente paga un servicio con tarjeta, el negocio registra un cobro mediante tarjeta. Si la familia compra a crédito con una tarjeta propia, contrae un pasivo. El primer caso conserva los métodos actuales de cobro. El segundo empieza en «Financiación → Compra con mi tarjeta» y exige seleccionar la tarjeta. Nunca inferir un préstamo ni una compra financiada a partir del texto de una nota o del método `credit_card` histórico.

## Base examinada y decisión técnica

- `src/domain/journal.ts` ya define `assertBalanced`, `recordLoan` y `reverseEntry`. Distingue activos y pasivos en memoria. No guarda contratos ni cuotas en D1.
- `migrations/0005_journal.sql` restringe `journal_entries.kind` a ingreso o gasto y exige caja y rubro. El catálogo SQL admite `liability`, pero no tiene una clase general de activo por cobrar. `src/catalog.ts` crea caja, ingreso o gasto. `migrations/0021_payment_methods.sql` crea líneas de pago por cada asiento ordinario y la vista `journal_postings` agrega transferencias. Una cuota completa guardada como gasto inflaría los resultados. Una compra a crédito guardada como salida de caja reduciría dos veces el disponible al pagar el extracto.
- `migrations/0029_obligations.sql` y `src/obligations.ts` mantienen previsiones de préstamo y tarjeta. Las facturas y otras obligaciones admiten vínculos con asientos ordinarios compatibles. La restricción de abonos a capital protege los saldos hasta incorporar una fuente contable adecuada.
- `src/outlook.ts` calcula caja mediante pagos y transferencias. `src/plans.ts` y `src/ledger-operations.ts` usan `journal_postings`. Cambiar una sola consulta produciría resultados distintos entre el monitor, la meta y la conciliación.

**Decisión propuesta.** Añadir un auxiliar de financiación con cuentas de naturaleza explícita y eventos inmutables. Mantener los movimientos existentes y exponer una proyección contable común por libro. Crear un contrato o un vencimiento por sí solo nunca mueve dinero. Registrar un desembolso, compra, cargo, cobro o pago genera una única operación contable. Un pago imputado a una cuota consume el vencimiento en la misma escritura.

## Esquema aditivo previsto

Cada clave de relación incluye `family_id` y `book_id`. La moneda se valida contra el libro en cada escritura. Las cantidades monetarias se almacenan en unidades menores enteras, se transportan como cadenas decimales y se calculan en TypeScript con `bigint`. Usar `src/currency.ts` para las monedas de cero, dos, tres o cuatro decimales. Mantener el tope actual de 10¹² unidades menores por importe y por total de operación. Verificar límites de las sumas SQL antes de ampliar el volumen admitido.

| Objeto nuevo | Responsabilidad y restricciones |
|---|---|
| `finance_contracts` | Naturaleza `borrowed`, `lent` o `card`, nombre, contraparte, moneda, inicio, límite y fechas de corte cuando correspondan, estado y revisión. Una subcuenta exclusiva del contrato se clasifica como pasivo para deuda propia o activo para capital prestado. No se publica en el selector de cajas. Solo guardar alias y, opcionalmente, cuatro últimos dígitos. |
| `finance_contract_history` | Revisión, actor, fecha y motivo de cada cambio. Después del primer asiento, naturaleza y moneda son inmutables. Archivar exige saldo contable cero y ausencia de vencimientos pendientes. |
| `finance_schedule` | Una versión por cuota o extracto. Capital previsto, interés, comisión, vencimiento, monto exigible y vínculo opcional único a `obligations.id`. Los intereses programados no forman parte del resultado hasta que ocurra el hecho económico. Una cuota ya liquidada conserva su versión. |
| `finance_events` | Contrato, secuencia, operación, fecha efectiva local, instante real, actor, motivo tardío, referencia externa, clave de idempotencia y huella del contenido. Componentes explícitos de capital, interés y comisión, cuentas de caja y rubros según operación, método y referencia a la cuota. Reverso enlazado al original, único e íntegro. |
| `finance_postings` | Líneas inmutables por evento y ordinal. Lado, importe positivo y una referencia exclusiva a cuenta ordinaria de `ledger_accounts` o subcuenta del contrato. Dos claves foráneas compuestas y una verificación de exclusión mutua. Prohibir asignar el principal a un rubro de ingreso o gasto. |
| `finance_allocations` | Aplicación de componentes a vencimientos sin crear otro asiento. Referencia al evento, cuota y versión. El reverso anula la imputación con trazabilidad. Una amortización anticipada extraordinaria exige destino explícito y revisión del calendario futuro. |
| `book_postings_v2` | Unión de `journal_postings` y líneas financieras, con espacio de nombres para cuenta y fuente, ID, fecha efectiva y registro. Al acotar por cuenta ordinaria usar ambas columnas de identidad para evitar colisiones con IDs de contratos. |
| `result_lines_v2` y `cash_lines_v2` | Dos lecturas del mismo hecho económico. La primera contiene rubros firmados, la segunda movimientos efectivos por caja y método. Conservar `source_kind`, `source_id` y ordinal. Agregar por separado antes de unir para que una cuota con dos rubros y un pago no se multiplique. |

La subcuenta financiera pertenece al contrato y utiliza el tipo contable correcto en `src/domain/journal.ts`. El adaptador distingue caja de activo por cobrar aunque ambos sean `asset`. Las cuentas de financiación quedan fuera de transferencias ordinarias, permisos de caja, metas de ahorro y cálculos de liquidez.

### Reglas de escritura

1. La API acepta datos de negocio. El servidor construye los apuntes mediante plantillas cerradas y `assertBalanced`. No admitir débitos o créditos arbitrarios enviados por el cliente. Validar la suma de los componentes, claves de ámbito, clase de cada cuenta y saldo pendiente.
2. Ejecutar una sola inserción condicional en `finance_events` con comprobación de rol, contrato activo, versión, moneda y cuota. Un disparador D1 genera líneas e imputaciones, comprueba suma del debe igual al haber, actualiza la revisión y aborta todo si cualquier condición falla. Comparar las plantillas SQL y TypeScript con los mismos vectores de prueba. No encadenar escrituras independientes desde el navegador.
3. Usar unicidad por familia, libro, actor y clave de idempotencia. Repetir la misma petición devuelve el comprobante inicial, aun después de cambiar la revisión. Reutilizar la clave con otros datos devuelve 409. Dos abonos simultáneos incompatibles no pueden consumir el mismo saldo.
4. Ordenar por fecha efectiva y secuencia. Para un registro retroactivo comprobar el saldo resultante en cada punto posterior, incluso dentro del mismo día. Rechazar capital negativo, amortizaciones por encima del saldo y consumo por encima del límite pactado. Para la primera versión, una modificación que obligue a rehacer un extracto conciliado exige una corrección documentada, conservando el original. Los registros tardíos válidos disparan una notificación.
5. Una cancelación de previsión no cancela deuda contabilizada. Corregir el asiento con apuntes opuestos y motivo obligatorio. No revertir dos veces ni revertir el desembolso si deja pagos sin respaldo. Una devolución parcial de tarjeta referencia la compra original y no puede exceder su importe pendiente de devolución.
6. Los intereses de préstamo se reconocen al pagar o cobrar en el alcance inicial de gestión interna. Los cargos de tarjeta se reconocen cuando se registran en el extracto. Al pagar dicho extracto, reducir exclusivamente el pasivo ya reconocido. El capital pendiente del préstamo excluye intereses futuros. El saldo de tarjeta debe distinguir compras, intereses y comisiones ya cargados.
7. Un pago a varias cuotas o con varios métodos requiere un desglose completo y atómico. Para el primer corte limitar cada operación de préstamo a una cuota y una caja con método efectivo, transferencia o depósito. Mostrar el límite antes de confirmar. Expandir después mediante líneas múltiples y validación del total. No dividir operaciones silenciosamente.

## Contratos de API y acceso

Añadir `src/finance.ts`, `src/domain/finance.ts` y las rutas en `src/worker.ts`. Registrar la plantilla `finance` en `src/diagnostics.ts` sin IDs, nombres, números, importes ni notas. Todos los recursos cuelgan de `/api/v1/books/:book/finance` y exigen `familyId`.

| Método y ruta previstos | Uso |
|---|---|
| `GET /contracts` y `GET /contracts/:id` | Lista paginada, saldo a fecha, capital y cargos separados, deuda exigible y disponible de crédito claramente diferenciado del efectivo. |
| `POST /contracts` y `PATCH /contracts/:id` | Crear o revisar condiciones con versión esperada. No crea un desembolso. |
| `GET /contracts/:id/schedule` y `POST /contracts/:id/schedule` | Consultar y registrar cuotas o extractos, vincular una previsión compatible y conservar revisiones. |
| `POST /contracts/:id/preview` | Devolver desglose de caja, resultado, deuda y alertas antes de confirmar. Revalidar todo en el guardado. |
| `GET /contracts/:id/events` y `POST /contracts/:id/events` | Historial por fecha y secuencia, desembolso, amortización, cargo, devolución y pago. Devuelve ID, revisión y apuntes del comprobante. |
| `POST /events/:id/reverse` | Reverso justificado con fecha efectiva y nueva clave de idempotencia. |
| `POST /contracts/:id/reconciliations` | Guardar corte, saldo según extracto, saldo contable calculado y diferencia. Nunca cuadrar automáticamente mediante un gasto ficticio. |

Propietario y administrador escriben. El lector familiar consulta. Los usuarios con solo permiso de caja quedan fuera del módulo. Comprobar sesión, pertenencia vigente, origen de escritura y libro activo. Rechazar fechas posteriores al día local del libro. Evitar exponer préstamos a otro proyecto mediante identificadores válidos de otra familia. Devolver 404 para ámbito ajeno, 409 para versiones o saldo en conflicto y 422 para operaciones incompatibles.

## Mapa de integración

| Archivos | Cambio y comprobación obligatoria |
|---|---|
| `src/journal-routes.ts`, `public/journal.js` | Resumen y reporte usan líneas de resultado. Mostrar capital separado en flujo financiero y un acceso al comprobante de financiación. El historial ordinario sigue aceptando únicamente sus propios tipos. Enlazar las notificaciones tardías por tipo de fuente. |
| `src/catalog.ts`, `src/books.ts`, `public/management.js` | Proteger cuentas usadas por contratos frente a archivo incompatible. Mantener las subcuentas del contrato fuera de cajas y permisos de personal. |
| `src/ledger-operations.ts`, `src/plans.ts` | Adoptar `book_postings_v2` filtrado por cuentas ordinarias. La conciliación calcula la variación del banco, conserva el corte y detecta asientos posteriores. La reserva refleja el saldo real. |
| `src/cash-closures.ts`, `src/cash-cut-report.ts`, `public/cash-cut.js` | El cierre de libro y caja suma cada movimiento financiero según su método. Solo efectivo afecta el arqueo físico. El turno de un empleado conserva su ámbito. Separar flujos de financiación de ventas y atenciones. Detectar correcciones posteriores al cierre sin modificar su fotografía. |
| `src/cash-activity.ts`, `src/cashiers.ts` | Ningún evento financiero cuenta como atención ni otorga acceso a contratos. Antes de admitir pagos privados en cajas con acceso de personal, probar que los cortes no exponen contrapartes ni detalles. Si no se garantiza, bloquear esas cajas para financiación y explicarlo. |
| `src/obligations.ts`, `public/obligations.js` | Una previsión vinculada se liquida desde su contrato. Impedir pago ordinario, cancelación independiente y asociación doble. Mostrar saldo remanente, procedencia y vínculo. |
| `src/outlook.ts`, `public/outlook.js` | Incluir flujos financieros en el saldo disponible sin sumar líneas de crédito. Priorizar el calendario de deuda para previsiones vinculadas, conservando las independientes. Restar solo vencido, hoy y lo exigible en el horizonte, sin descontar de nuevo todo el saldo. Mantener futuros cobros fuera de caja. |
| `src/agenda.ts`, `public/agenda.js` | Separar en calendario compromisos, resultado y flujo efectivo. Vincular vencimientos al contrato. No crear una segunda nota que duplique la alerta. |
| `src/budgets.ts`, `public/budgets.js`, `public/expense-analysis.js`, `public/monitor.js` | Usar resultados por rubro y fecha. Compra a crédito y gasto de interés se contabilizan una sola vez. La amortización de capital no consume presupuesto ni activa una alerta de gasto. |
| `src/consolidation.ts`, `public/consolidation.js`, `public/consolidation-export.js` | Consolidar por moneda. Separar rendimiento, deuda propia y capital prestado a terceros. Versionar nuevas capturas y conservar las antiguas. No compensar dos contratos entre proyectos salvo relación explícita comprobada. |
| `public/report-export.js`, `public/journal.js` | PDF, XLSX y CSV distinguen resultado, movimiento de fondos y saldo de deuda. Conservar identificador de origen, fecha, método y desglose. Una compra financiada no tiene método de salida de caja hasta su pago. |
| `src/historical-imports.ts`, `public/imports.js` | No interpretar una fila de ingreso o gasto como préstamo. Incorporar después un formato separado con simulación, referencia externa única, vista de duplicados y conciliación previa de saldos. |
| `public/index.html`, `public/navigation.js`, `public/help.js` y nuevos `public/finance.js` y `public/finance.css` | Menú «Financiación», textos ES/EN, selector de contrato, próxima cuota y desglose legible. Confirmación explícita de cuánto cambia caja, resultado y saldo. Acceso por teclado y pantallas estrechas. |

## Migración y despliegue por etapas

1. **Pruebas de referencia.** Fijar los ejemplos del plano, archivos exportados y cierres actuales en un libro aislado. Comparar en ambos sentidos los registros actuales con las nuevas proyecciones vacías. No asignar números de migración hasta conocer la última versión aplicada.
2. **Esquema aditivo.** Incorporar tablas, índices, vistas y disparadores sin reconstruir `ledger_accounts` ni modificar `journal_entries`. Indexar por familia, libro, contrato, fecha y secuencia, por cuenta y fecha, por vencimiento activo y por referencia original. Garantizar unicidad de idempotencia, reverso y vínculo con previsiones existentes.
3. **Lecturas primero.** Publicar lectores compatibles y mantener escrituras de financiación deshabilitadas mediante configuración del Worker. Validar sin datos nuevos que reportes, presupuesto, cierres, monitor, conciliación y exportación coinciden con la versión previa.
4. **Adopción explícita.** Mostrar las previsiones `loan` y `card` previas sin convertirlas. El propietario elige contrato y cuota tras comprobar contraparte, moneda, fecha, dirección y monto pendiente. Una previsión vinculada se cuenta una sola vez. Saldos previos sin desembolso histórico requieren una apertura contra patrimonio inicial documentado, sin crear efectivo ni resultado. Si falta esa función, pedir historial real o conservar solo la previsión.
5. **Piloto.** Seguir [operacion-cloudflare.md](operacion-cloudflare.md). Respaldo privado, restauración local del volcado, comprobación de integridad y claves foráneas antes y después del ensayo. Aplicar solo al Worker y D1 de Finansas con autorización. Registrar versiones, migraciones, pruebas autenticadas y métricas. Habilitar escrituras solo para la familia sintética antes de extenderlas.
6. **Recuperación.** Ante un descuadre, impedir escrituras financieras, conservar lecturas compatibles y comparar contratos, eventos, apuntes y reportes. Después del primer asiento real no volver a un lector que ignore esos apuntes ni restaurar una copia sobre operaciones recientes. Corregir con una migración progresiva o reversos auditados.

## Criterios para cerrar el hito

- `tests/journal.test.ts` y un nuevo `tests/finance.test.ts`. Verificar todas las filas de la tabla, suma del debe y haber por evento, pago de solo interés, amortización parcial, cuota final exacta, compra devuelta, reverso, duplicados, conflicto simultáneo y aislamiento. Probar una operación cuyo último apunte falle y confirmar ausencia de residuos en todas las tablas.
- `tests/obligations.test.ts`, `tests/outlook.test.ts`, `tests/agenda.test.ts` y `tests/consolidation.test.ts`. El préstamo de 1.000 y la cuota de 110 producen caja +890, pasivo +900, resultado −10 y presupuesto consumido 10. Una previsión vinculada de 110 desaparece al pagarla y vuelve al revertir. Una previsión independiente no se altera. Repetir con moneda de cero y tres decimales.
- `tests/cash-cut-report.test.ts`, `tests/attendance-report.test.ts`, `tests/report-export.test.ts` y `scripts/smoke-auth.ts`. Confirmar cierres por método, cuenta y turno, recuento de atenciones intacto, privacidad y cifras iguales en pantalla, PDF y Excel. Probar una compra de tarjeta hoy y su pago el mes siguiente. El gasto aparece únicamente el primer mes, la salida de banco únicamente el segundo.
- `scripts/smoke-pilot.mjs` y `scripts/pilot-capacity.py`. Pruebas públicas de denegación y versiones, pruebas privadas separadas de alta, abono, reverso y lectura. Con 5.000 movimientos y 1.000 cuotas verificar planes de consulta, ausencia de multiplicación de filas y paginación determinista. Medir CPU remota y lecturas D1 en ventanas aisladas. Mantener objetivo de p95 inferior a 7 ms y máximo dentro de 10 ms para el Worker gratuito. El tiempo de SQLite local no prueba ese límite.

## Decisiones de alcance

Se puede avanzar con cuotas y montos tomados del contrato o del extracto, interés y comisión explícitos, saldo por libro y conciliación manual. Para una tarjeta, registrar por separado saldo de corte y mínimo exigido. Si solo se conoce el mínimo, marcar que la financiación pendiente puede generar intereses. Si falta calendario, mostrar «vencimiento pendiente de confirmar» y no afirmar que hay capacidad suficiente.

Dejar configurables antes de calcular automáticamente intereses el sistema de amortización, la base de días, la fecha inicial de devengo, el redondeo contractual, la prelación de cobro y el tratamiento de anticipos. Los extractos reales son la referencia para conciliar. Los refinanciamientos, intereses moratorios, capitalización, saldos a favor y tratamiento tributario requieren reglas propias. Este módulo de gestión interna no acredita cumplimiento fiscal ni genera declaraciones al SRI.

## Primer paso de persistencia · 0032

El desglose opcional de un vencimiento se guarda en finance_schedule_details junto con su obligación mediante una operación D1 por lotes. El mismo identificador de solicitud y cuerpo devuelve el alta original. Cambiar el desglose exige una operación nueva. Para préstamos, capital + intereses + comisiones debe coincidir con la cuota. Para tarjeta, mínimo ≤ pago previsto ≤ saldo al corte. El monitor cuenta solo el pago previsto. El resto del estado de cuenta puede generar intereses. Una previsión sin desglose sigue siendo válida.

No se han generado asientos por estas previsiones. No mezclar la estimación con un pago ya ocurrido. En caso de error se cancela la previsión y se crea otra. Las cifras originales quedan en el historial.

## Plantillas del servidor

`src/domain/financing.ts` genera apuntes de doble partida sin persistirlos. Usa cuentas de contrato separadas de las ordinarias y exige que rubros y caja correspondan a la misma familia, libro y moneda. `tests/financing-entry.test.ts` verifica desembolso, capital e intereses, comisiones, devolución, compra, pago y compensación mediante reverso. Las pruebas usan USD, JPY, KWD y CLF. Estas plantillas requieren comprobar autorización, saldo disponible, historial y referencia original antes de usarlas para insertar asientos. La revisión de saldos no forma parte de la plantilla.

## Condiciones y vencimientos asociados · 0033 y 0034

En Contratos de financiación, el titular o quien administra la familia registra el capital o cupo pactado de una tarjeta propia, préstamo recibido u otorgado. Se puede indicar una terminación de cuatro dígitos. Evita guardar números de tarjeta completos. Los importes de los contratos no incrementan el patrimonio ni el efectivo. Una operación repetida con la misma clave se contrasta con la huella de la solicitud.

En Por cobrar y pagar, elegir Préstamo o Tarjeta. Buscar contratos compatibles filtra por dirección, tipo y espacio. La contraparte se completa desde el contrato. La fecha de vencimiento no puede preceder al inicio. El vínculo es opcional y los vencimientos anteriores no se transforman automáticamente. El enlace, el desglose opcional y el vencimiento se crean en la misma transacción. Un contrato con vencimientos vinculados sin cancelar no puede archivarse. Una cancelación exige motivo y se conserva la relación para auditoría.

La migración 0040 incorpora [imputación y reversión de cuotas](financiacion-vencimientos.md). Al pagar se separan capital, intereses y comisiones. Una cuota sin abono no se convierte automáticamente en un hecho contable.
