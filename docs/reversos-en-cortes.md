# Cómo leer los reversos en un corte de caja

Un reverso anula el importe de un cobro y conserva el movimiento original. **Cuenta la atención una sola vez.** Para calcular el dinero neto, suma los importes con su signo, incluidos los originales marcados como «Reversado». Si eliminas el original al sumar y también restas el reverso, descontarás el mismo pago dos veces.

## Un cobro en diciembre y su anulación en febrero

El 31 de diciembre se cobró una atención de 30 USD en dos partes. El 29 de febrero se revirtió el cobro completo. Estos son los importes del detalle de pagos de la misma caja.

| Fecha o período | Atenciones con pago detallado | Reversos | Efectivo | Transferencia | Neto |
| --- | ---: | ---: | ---: | ---: | ---: |
| 31 dic 2023 | 1 | 0 | +10 USD | +20 USD | +30 USD |
| 29 feb 2024 | 0 | 1 | −10 USD | −20 USD | −30 USD |
| Ambos días | 1 | 1 | 0 USD | 0 USD | 0 USD |

Al consultar febrero por separado es correcto ver un importe negativo sin el cobro de diciembre. Para identificar el original, amplía el período y consulta las referencias del informe interno. En el PDF para compartir, «Atención 1» y «Reverso de atención 1» son números independientes que vuelven a empezar cada día. La coincidencia de números no establece una relación entre operaciones.

El **conteo manual** indica cuántas atenciones registró la persona a cargo de la caja. Anular un cobro no cambia ese conteo. Si el dato era incorrecto, corrígelo en **Atenciones por caja** con el motivo. Un día sin conteo es distinto de un día con cero atenciones. El total puede indicar que hay días pendientes.

## Qué archivo elegir

| Acción | Qué incluye | Uso recomendado |
| --- | --- | --- |
| **Compartir reporte de actividades** | PDF con nombre de caja, fechas, conteos, importe, estado y métodos de pago. Omite cuadre, financiación, notas y referencias internas. | Entregar al profesional. Revisa el destinatario, el nombre de la caja y las fechas. Si no se puede compartir desde el navegador, se descarga la copia. |
| **Descargar PDF** | Cierres, referencias internas, detalle de atenciones y reversos, y financiación cuando corresponda. | Revisar diferencias dentro del equipo autorizado. |
| **Descargar Excel** | Hojas de detalle diario, resumen y operaciones de atenciones y financiación. Incluye columnas de métodos y referencias. | Conciliar por fecha y método. Filtra por tipo de operación si solo quieres revisar atenciones. |

En un pago mixto, suma las partes **o** usa el importe neto de la fila. Sumar ambos duplica el importe. El depósito, la transferencia, el efectivo, el crédito, el débito y otros métodos se distinguen por separado. «Tarjeta sin especificar» conserva importes históricos de cierres cuando se desconoce el tipo de tarjeta. No los atribuyas a crédito ni débito sin respaldo.

## Si las cifras no coinciden

1. Comprueba el proyecto, la caja, el intervalo y los días elegidos para exportar. Revisar una jornada o filtrar descuadres solo cambia la vista. Para exportar una fecha específica, vuelve a todas las fechas, elige **Días que marque** y verifica cuántos días incluiste.
2. Distingue los importes del cierre guardado de los pagos detallados. Un movimiento posterior al cierre puede cambiar el detalle. Los cierres pueden incluir otras operaciones de caja.
3. Si el sistema indica que los pagos y sus reversos no coinciden, vuelve a consultar el corte completo. Una anulación realizada mientras se cargaban distintas fechas puede dejar al original como vigente en un tramo y al reverso ya registrado en otro. Se detiene la exportación si se detecta esa contradicción, un reverso duplicado o un desglose incompatible. Se acepta que el original quede fuera del período.
4. Si persiste el aviso, registra la caja, las fechas y la hora de la consulta para revisión interna. Evita crear un segundo reverso o reenviar archivos anteriores como si estuvieran actualizados.

## Verificación local reproducible

Desde la raíz del repositorio, con Node 24 y las dependencias instaladas, ejecuta la prueba de PDF y Excel de varios meses.

```sh
node --test --test-concurrency=1 tests/cash-cut-refunds.test.ts
```

Se esperan tres pruebas aprobadas. El ejemplo automatizado usa tres pagos mixtos del 31 de diciembre de 2023 y tres reversos del 29 de febrero de 2024. Comprueba los dos idiomas, importes por método, numeración, privacidad del PDF compartido, selección del día de reverso en Excel y rechazo de tramos incompatibles. Los datos son sintéticos y los archivos se generan en memoria.

Para revisar también el resto de cortes, las descargas de Chromium y la lectura con herramientas independientes, ejecuta en serie los siguientes comandos. Las dos últimas pruebas requieren Chromium, `pdftotext` y Python con `openpyxl`. Utilizan otro ejemplo con días no consecutivos de marzo.

```sh
node --test --test-concurrency=1 tests/cash-cut*.test.ts
node scripts/smoke-cash-cut-ui-chromium.mjs
bash scripts/validate-cash-cut-exports.sh
```
