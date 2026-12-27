# Extracto de caja o banco

Consulta de solo lectura para propietario, administrador y lector de una familia. Una concesión de caja por sí sola no da acceso. Permite revisar cuentas de tesorería activas o archivadas de un espacio activo. Cada consulta cubre una cuenta y una moneda.

## Recorrido

1. Seleccionar la cuenta y el intervalo del extracto bancario o arqueo. Ambos días están incluidos.
2. Comparar la apertura con el saldo inicial informado por el banco o en el arqueo.
3. Revisar ingresos y salidas por fecha efectiva. Los movimientos del mismo día se ordenan por instante de registro y, para desempatar, por origen, identificador y ordinal.
4. Revisar el cierre y las diferencias. El informe no ajusta los asientos ni guarda una nueva conciliación.

La apertura suma todos los movimientos registrados anteriores al primer día. Si falta un saldo histórico inicial, la apertura puede diferir de la bancaria incluso cuando el movimiento neto coincide. El cierre equivale a apertura más entradas menos salidas. No se estima dinero previo a los registros.

El extracto muestra cada parte de un pago mixto imputada a esa cuenta, aunque corresponda al mismo asiento. Identifica el rubro del diario, la cuenta opuesta de los traslados o el contrato financiero. Muestra solo la parte de tesorería de un evento financiero. Una cuota por 111,00 que incluye 100,00 de capital, 10,00 de intereses y 1,00 de comisión aparece como una sola salida de 111,00. Un reverso es una nueva línea en su fecha efectiva y conserva la referencia al original. Los nombres reflejan el catálogo actual.

## Diferencias

Se toma la última conciliación guardada para la misma cuenta y **exactamente el mismo intervalo**. En su ausencia se devuelve null y siguen disponibles los movimientos. La comparación es de saldos, sin cotejo individual automático con un banco.

- openingDifferenceMinor y closingDifferenceMinor restan el saldo del diario al saldo externo.
- varianceMinor equivale a la diferencia final menos la inicial. Puede valer cero aunque ambos saldos estén desplazados.
- originalVarianceMinor mantiene la diferencia neta documentada cuando se registró la conciliación.
- laterMovements cuenta líneas del periodo grabadas después de la conciliación. Las incorporaciones anteriores al periodo modifican la apertura y el cierre por igual, sin incrementar este contador.

## Interfaz técnica

`GET /api/v1/books/{bookId}/accounts/{accountId}/statement?familyId=home&from=2024-02-01&to=2024-02-29`

La respuesta contiene bookId, bookName, accountId, accountName, archived, currency, from, to, openingMinor, inflowMinor, outflowMinor, netMinor, closingMinor, lines y reconciliation. Los importes son cadenas enteras en unidades menores. Las entradas y salidas son magnitudes positivas. Los movimientos y saldos conservan su signo. Las filas incluyen sourceKind, sourceId, ordinal, effectiveDate, createdAt en milisegundos UTC, method, operation, reversalOf, description, signedMinor y balanceMinor. La clave de fila dentro del extracto es la terna sourceKind, sourceId y ordinal. Se omiten las notas privadas.

Para evitar archivos incompletos se exige una sola instantánea SQL, hasta 366 días, 500 líneas en el periodo y 20 000 líneas de la cuenta hasta el final del intervalo. Al exceder el volumen se responde 422 STATEMENT_CAPACITY. Acortar el periodo solo ayuda si baja el número de filas solicitadas o se adelanta la fecha final. Una inconsistencia monetaria devuelve 409 STATEMENT_MISMATCH. Las ramas de la consulta replican la lógica de cash_lines_v2 usando índices específicos por cuenta. La prueba local no mide el presupuesto de CPU del Worker remoto.

Verificación con `node --test tests/account-statement.test.ts`.

## Consulta y descarga

En Análisis → Estado de cuenta se incluyen también las cuentas archivadas. Elige cuenta e intervalo, consulta y revisa el saldo de cada fila. Un pago dividido aparece por sus componentes, cada uno en la cuenta que corresponda. Las referencias de una misma operación pueden repetirse entre cuentas. El archivo incluye el identificador del movimiento, la fecha, el método, los importes y el saldo acumulado. Cambiar el intervalo o la cuenta retira el resultado anterior y sus descargas. La hoja de resumen y el PDF indican si existe una conciliación de ese período exacto. Compara las diferencias inicial y final incluso cuando la variación neta sea cero.
