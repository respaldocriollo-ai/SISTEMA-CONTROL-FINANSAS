# Importar comprobantes desde un proveedor

El archivo CSV lleva los movimientos de un proveedor a la bandeja de revisión. Cada fila representa una acción sobre una factura. La importación conserva la moneda del proyecto y por sí sola no registra ingresos, egresos ni declaraciones.

## Preparación

1. En el proyecto correcto, comprueba el titular y el número de identificación del emisor. Descarga la plantilla CSV de la bandeja.
2. Abre el CSV usando la opción de importar texto de la hoja de cálculo. Define las columnas como **texto** para conservar los ceros iniciales de los códigos, las fechas y los identificadores largos.
3. Conserva el encabezado y reemplaza **todas** las filas ficticias por las del proveedor. Guarda en UTF-8 con coma o punto y coma. El archivo admite comillas dobles alrededor de cada campo. Las etiquetas técnicas son iguales en español e inglés.
4. Introduce el establecimiento y el punto de emisión por separado en pantalla. Deben coincidir exactamente con el archivo, incluidos los ceros. Elige el CSV y solicita la revisión.
5. Comprueba importes, historial y duplicados antes de confirmar. Si hay un error, corrige el archivo y revisa de nuevo. El número de fila incluye el encabezado como fila 1.

## Formato v1

```csv
eventId,invoiceId,version,kind,date,currency,issuerTaxId,establishment,pointOfSale,number,dueDate,baseMinor,taxMinor,amountMinor,fiscalKey,paymentId,creditId,refundId,cash,transfer,deposit,credit_card,debit_card,card,other
```

Cada movimiento tiene un `eventId` único. Mantén el mismo `invoiceId` para todas las acciones sobre una factura. Usa `version` entera desde 1, en orden consecutivo. La fecha `date` corresponde a la acción, con formato AAAA-MM-DD y sin fechas futuras. En todo el archivo deben coincidir `currency`, `issuerTaxId`, `establishment` y `pointOfSale`. Usa los valores exactos de la pantalla. Los campos que no corresponden se dejan vacíos.

| kind | Acción | Campos adicionales |
| --- | --- | --- |
| issued | Emisión, versión 1 | number, dueDate, baseMinor, taxMinor, amountMinor. fiscalKey opcional |
| credit | Nota de crédito | creditId, baseMinor, taxMinor, amountMinor. fiscalKey opcional |
| paid | Cobro | paymentId, amountMinor y uno o más métodos |
| refunded | Devolución | refundId, paymentId original, amountMinor y uno o más métodos |
| voided | Anulación | Ninguno |

Los importes son enteros en la unidad mínima de la moneda. Para USD 60,00 escribe `6000`. Para JPY 60 escribe `60`. Para KWD 60,000 escribe `60000`. Límite de 1 000 000 000 000 unidades mínimas por importe. Solo la base y el impuesto admiten cero. Base más impuesto debe igualar el importe total. Escribe importes positivos también para notas de crédito y devoluciones.

En cobros y devoluciones reparte el total entre efectivo (`cash`), transferencia (`transfer`), depósito (`deposit`), tarjeta de crédito (`credit_card`), débito (`debit_card`), tarjeta sin tipo especificado (`card`) u otro (`other`). Acumula cada método en su columna. En un pago mixto de USD 60,00 con USD 10,00 en efectivo y USD 50,00 por transferencia, escribe `6000` en `amountMinor`, `1000` en `cash` y `5000` en `transfer`. Deja vacíos los cinco métodos restantes.

La plantilla contiene un ejemplo con cinco movimientos. Primero se emiten 11 500 unidades, se cobran 6 000 y se acredita una parte de la factura por 5 750. Tras devolver 250 y anular el documento, quedan 5 750 por devolver. La anulación conserva la deuda con el cliente hasta registrar la devolución real.

## Controles

- Entre 1 y 20 acciones por archivo y hasta 48 KiB en el CSV y en la solicitud convertida. Para dividir una carga, conserva las versiones y revisa los lotes en orden.
- El navegador convierte el archivo a eventos internos. Rechaza columnas cambiadas, fórmulas, filas vacías, importes decimales y símbolos monetarios. No incluyas nombres, notas, contraseñas, números de tarjeta ni datos clínicos.
- La vista previa envía los eventos al servidor para validar permisos, emisor, moneda, historial, versiones y saldos. El archivo CSV original no se adjunta. La confirmación requiere la revisión vigente. No modifiques los identificadores para reintentar un lote.

## Corregir varias filas sin exponer los valores

En **Revisar archivo**, un CSV con errores de formato muestra la primera incidencia local por cada fila afectada. La fila 1 corresponde al encabezado. Si el encabezado no es válido, corrígelo primero para poder interpretar las columnas. Si existe una incidencia, se detiene el lote completo antes de enviar datos a la vista previa. Al corregir una fila pueden aparecer nuevos errores de esa misma fila.

**Descargar incidencias CSV** guarda únicamente el número de fila, el nombre técnico de la columna cuando se conoce, un código de error y la sugerencia en el idioma de la interfaz. El informe omite valores, identificadores de documentos, contribuyentes y el nombre del archivo de origen. Al cambiar el archivo, el establecimiento, el punto de emisión o el proyecto se retira el informe anterior. Las validaciones posteriores del servidor sobre saldos, duplicados históricos y permisos siguen siendo independientes de este control local.
