# Papel mensual para revisión contable en Ecuador

Desde el titular de la familia se consulta un mes calendario. La identificación corresponde a la pareja familia y titular. El sistema nunca busca otras familias por RUC aunque coincidan los trece dígitos. Solo pueden leer propietarios y administradores con membresía vigente. El titular debe tener país EC y un identificador de trece dígitos. El formato no acredita inscripción, régimen ni obligaciones ante el SRI.

## Lectura

`GET /api/v1/families/{family}/legal-entities/{entity}/fiscal-workpaper?month=2024-02`

Se devuelve `month`, `holder`, `reviewRequired: true`, `warnings`, `projects` y `totals`. Cada proyecto muestra el nombre y la moneda actual y si está archivado. El total de cada moneda indica cuántos proyectos incluye. No se convierten monedas. Los campos terminados en Minor son cadenas de enteros en la unidad mínima de la moneda. Los conteos son números.

| Campo | Interpretación mensual |
| --- | --- |
| incomeMinor, expenseMinor | Resultados por fecha efectiva, con signo. Una reversión reduce el rubro original en su propia fecha. |
| netMinor | Ingreso menos gasto. No representa efectivo disponible, utilidad fiscal ni base imponible. |
| invoiceCount, issuedMinor | Cantidad y monto total de emisiones del mes en la bandeja. |
| creditedMinor, voidedMinor | Notas de crédito y remanente al anular, descontando créditos previos. |
| documentNetMinor | Emisiones menos créditos y anulaciones. Puede ser negativo al corregir meses anteriores. |
| collectedMinor, refundedMinor | Cobros y devoluciones documentales por fecha de evento. |

La consulta toma una instantánea SQL. Suma la categoría una sola vez aunque se hayan usado varios medios de pago. Incluye los rubros de resultados de financiación, por ejemplo intereses y comisiones. Excluye transferencias y principal de préstamos. Los proyectos archivados siguen aportando su histórico. El hogar queda fuera.

La bandeja se presenta en paralelo para cotejo humano. Una venta registrada en el diario y recibida también por la bandeja afecta el resultado solo por el diario. No se infiere conciliación ni se crean asientos. Un comprobante emitido en enero por 115,00 USD con crédito de 57,50 y posterior anulación en febrero muestra 115,00 en enero y −115,00 en febrero. Si se devuelve un cobro en marzo, solo cambia la devolución documental de marzo.

## Límites y revisión

- El informe es dinámico. Una operación ingresada tarde puede cambiar un mes anterior. No hay cierre fiscal, presentación, cálculo de impuestos, validación de deducibilidad ni conexión al SRI.
- Advertencias permanentes de revisión interna, RUC sin verificación y bandeja independiente. También se avisa si hay monedas distintas de USD, archivos de proyectos o titular, o si faltan proyectos.
- Solo se aceptan consultas de un mes. Límites por titular de 100 proyectos, 20 000 líneas de resultados del mes y 5 000 eventos de bandeja de toda la historia. Se requiere historia previa para calcular correctamente anulaciones. El exceso devuelve 422 FISCAL_CAPACITY sin totales parciales.
- Una discrepancia de moneda, emisor o asignación histórica de la bandeja devuelve 409 FISCAL_SCOPE_CHANGED. Revisar las asignaciones antes de usar datos para la contabilidad.
- Verificación local con `node --test tests/fiscal-workpaper.test.ts`. Las pruebas ejercitan permisos, firmas contables, año bisiesto, separación de fuentes y monedas, límites e índices por fecha.


## Uso en pantalla

En Administrar espacio, abrir Titulares jurídicos y registrar el titular ecuatoriano. Asociar los proyectos al titular antes de cargar movimientos. En Ecuador · Revisión mensual por RUC, seleccionar el titular y el mes. Preparar revisión muestra el resultado por moneda, el diario y los documentos en tablas separadas. Descargar Excel genera tres hojas, Diario, Revisión y Documentos. El RUC se guarda como texto para preservar los ceros. Para revisar otro mes, cambiar el período y volver a consultar. La descarga anterior se desactiva.
