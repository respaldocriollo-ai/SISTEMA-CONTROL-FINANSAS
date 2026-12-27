# Validación sintética del papel fiscal interno de Ecuador

El validador y sus pruebas comprueban la conciliación interna del papel mensual por titular con datos inventados. Todo se ejecuta en SQLite en memoria. El identificador `0000000000001` se usa solo para pasar la comprobación de forma de 13 dígitos; no corresponde a una consulta de RUC ni afirma que sea un RUC válido.

**El resultado no tiene validez oficial.** No se consulta el SRI, no se verifica identidad o régimen, no se determinan obligaciones ni tasas, no se calcula impuesto y no se genera ni presenta una declaración. La revisión mantiene separados el diario y los documentos importados; sus resultados no se suman entre sí.

## Ejecución

```sh
node scripts/validate-fiscal-ecuador.mjs
node --test tests/fiscal-validation.test.ts
```

El primer comando imprime JSON con los resultados y las anomalías detectadas. El segundo ejecuta aserciones independientes contra el mismo escenario sintético.

## Escenario reproducible

Se asignan tres proyectos a un titular sintético: dos en USD y uno en MXN. Las entradas del diario para febrero de 2024 son USD 28.000 de ingresos y USD 5.000 de gastos entre los dos proyectos USD, y MXN 40.000 de ingresos y MXN 10.000 de gastos en el proyecto MXN. El validador calcula esos valores directamente desde un manifiesto de hechos con `BigInt`, por proyecto, y los compara con la respuesta del endpoint.

Los eventos documentales del proyecto USD incluyen una factura emitida en enero, un cobro y reembolso en febrero, una factura de febrero con crédito y cobro, y otra factura de febrero anulada. El cálculo independiente por fecha espera USD 25.000 emitidos, USD 13.000 en notas de crédito, USD 5.000 anulados según saldo residual, USD 7.000 de neto documental, USD 11.000 cobrados y USD 1.000 reembolsados. El neto del diario USD 23.000 permanece separado del neto documental USD 7.000. No se convierten los MXN.

Los cobros y devoluciones documentales se concilian además por método y moneda. El caso sintético espera USD 2.000 en efectivo y USD 9.000 por transferencia cobrados; el reembolso USD 1.000 queda registrado como efectivo. Estos importes provienen de las líneas de cada evento. Un evento antiguo sin líneas conserva el total como `unclassified`; si hay líneas pero no suman el importe del evento, el endpoint rechaza el papel con 409.

## Bases e impuestos que declaran los documentos

El papel muestra, por proyecto y moneda, los importes de base e impuesto que vienen en los eventos importados: emitidos, notas de crédito, anulaciones y neto documental. No aplica una tarifa, no reconstruye bases faltantes y no afirma que el comprobante sea correcto para el SRI. Las anulaciones descuentan la base y el impuesto residuales después de créditos anteriores, siguiendo la misma secuencia de versiones que se usa para el valor documental. Las cifras se mantienen separadas del diario.

Los eventos nuevos deben incluir base e impuesto y ambos deben sumar el total del documento. Si un documento histórico no contiene ninguno de los dos campos, el papel conserva el resto del informe y muestra esos datos como no disponibles; no los reemplaza con cero. Si solo falta uno o la suma no coincide, se detiene la revisión con `FISCAL_DOCUMENT_CHANGED`. La validación sintética contrasta también los importes de base e impuesto con un reductor independiente por fecha y moneda. El PDF y Excel mensual muestran la misma sección con la aclaración de que son valores copiados de documentos y no un cálculo tributario.

En este escenario de febrero, para USD se esperan 21.000 de base emitida y 4.000 de impuesto emitido; 11.500 de base y 1.500 de impuesto en créditos; 4.000 de base y 1.000 de impuesto anulados. El saldo documental queda en 5.500 de base y 1.500 de impuesto (valores en unidades menores). El diario permanece en USD 23.000 de resultado y no se suma al neto documental.

## Comprobaciones y anomalías

- Compara cada proyecto y total por moneda con un reductor en JavaScript independiente de la consulta SQL y de `checkFiscal`.
- Comprueba que un total alterado se rechaza y que importar comprobantes no crea asientos en el diario.
- Rechaza una factura cuyo RUC emisor sintético difiere del titular, sin devolver el identificador en el mensaje de error.
- Rechaza un identificador registrado que no tenga 13 dígitos y no produce cifras para ese titular.
- Bloquea el informe cuando se cambia la asignación de un proyecto después de importar documentos bajo el titular anterior.
- Verifica las advertencias internas y la ausencia de conversión entre monedas.
- Comprueba que el desglose de cobros y devoluciones por método suma exactamente a los agregados documentales por moneda.
- Reconcilia bases e impuestos declarados contra el total de cada evento y contra sus créditos/anulaciones, por fecha y moneda.

Los estados 422 y 409 demuestran las barreras internas del sistema para estos casos sintéticos. No prueban la interpretación de una normativa tributaria, la validez documental, la exactitud de una presentación ni la aceptación del SRI.
