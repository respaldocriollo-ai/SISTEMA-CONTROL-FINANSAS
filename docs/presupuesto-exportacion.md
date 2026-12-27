# Descargar el presupuesto del mes

1. Selecciona el hogar o proyecto y abre **Análisis → Presupuesto mensual**.
2. Elige el mes. Si otra persona registró movimientos, pulsa **Actualizar**. La descarga usa los datos que se acaban de consultar. Un límite escrito pero sin guardar no se incorpora.
3. Para enviar un resumen y un desglose por rubro, elige **Descargar PDF**. Para filtrar y revisar importes por categoría, usa **Descargar Excel**. Los archivos identifican el espacio, el mes y la moneda e incluyen los nombres de los rubros. Compártelos solo con personas autorizadas.

El titular, los administradores y los lectores pueden descargar los presupuestos que pueden ver. Caja no tiene acceso. Solo el titular y los administradores modifican límites. Los archivos se generan localmente sin nuevas consultas. Cambiar de mes o espacio retira los controles del informe anterior. Los archivos ya descargados permanecen en el dispositivo.

## Cómo leer el cálculo

El gasto neto incluye los reversos efectivos del mes. El remanente positivo y el exceso se suman por separado, exclusivamente para rubros con límite. Un remanente de USD 20 en transporte no oculta un exceso de USD 5 en educación. El límite total menos el gasto con límite equivale al remanente total menos los excesos.

Un rubro sin límite conserva su gasto, pero su límite, remanente y exceso quedan en blanco en Excel. Un gasto negativo refleja un crédito neto por reversos y puede dejar un remanente superior al límite. Los rubros archivados que conservan gasto o asignación aparecen identificados.

En Excel, la primera hoja admite filtros y la segunda resume el período. Los valores que superan la precisión numérica de Excel se conservan como texto decimal. Para nombres fuera de la tipografía integrada del PDF, el PDF identifica caracteres por su código Unicode y Excel conserva el nombre completo.

## Verificación local

- `node --test tests/budget-export.test.ts tests/agenda.test.ts` comprueba ambos formatos y el cálculo con la respuesta local de la API. Incluye todas las monedas del catálogo, reversos, límites de precisión y lotes de 500 categorías.
- `node scripts/check-budget-export.mjs` ejecuta Chromium con respuestas sintéticas, verifica las descargas en español e inglés, los permisos y el descarte de respuestas tardías.
