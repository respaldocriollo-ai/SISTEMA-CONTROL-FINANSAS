# Validación anual sintética por dos titulares

Este escenario extiende la comprobación interna a los doce meses de 2024 con dos identificaciones sintéticas que solo cumplen la forma de trece dígitos. No se consulta el SRI ni se atribuye validez oficial a los identificadores o documentos.

**Esto no es una validación oficial.** No confirma que un RUC exista, que un titular tenga un régimen u obligación, que una tasa sea aplicable, que un cálculo sea correcto para presentar ni que una declaración se haya enviado. No se hace ninguna llamada al SRI ni se crea una declaración.

## Ejecución

```sh
node scripts/validate-fiscal-year-ecuador.mjs
node --test tests/fiscal-year-validation.test.ts
```

Todo se ejecuta con SQLite en memoria. El validador consulta los doce papeles mensuales de cada titular, calcula los resultados anuales de forma independiente con `BigInt`, compara los resultados agrupados y genera en memoria el PDF y Excel anuales existentes para cada RUC.

## Cobertura sintética

- Titular A tiene un proyecto en USD y otro en MXN. Titular B tiene un proyecto en USD. Cada titular recibe su informe anual por separado.
- Cada proyecto tiene movimientos de diario mensuales e importaciones de facturas con cobros que dividen sus importes entre efectivo y transferencia, además de una nota de crédito. En diciembre incluye una anulación y una devolución con su propio desglose en efectivo y transferencia.
- Febrero usa fechas de 2024 y contiene operaciones el 29 de febrero. Se verifica que esa fecha y todos los meses llegan al informe anual.
- Cada cobro y devolución se valida por separado: la suma de efectivo y transferencia coincide con su importe documental. El exportador anual opcional agrega ambos tipos por método y moneda. El diario permanece en sus columnas separadas.
- El neto del diario y el neto de documentos permanecen separados. MXN no se convierte a USD.
- Los PDF y Excel generados incluyen el período anual y solo el RUC/proyectos de su titular. También se buscan los valores de sus totales calculados independientemente.
- Una importación para el libro del titular B que lleva el RUC sintético del titular A se rechaza.

## Totales esperados para 2024

Importes enteros en el sistema de registro: USD y MXN se muestran en unidades menores en el JSON del validador, por ejemplo `127800` equivale a 1.278,00 USD. Los valores no se convierten ni se suman entre monedas.

| Titular sintético | Moneda | Proyectos | Facturas emitidas | Ingresos diario | Gastos diario | Neto diario | Emitido | Créditos | Residuo anulado | Neto documental | Cobros | Devoluciones |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A | USD | 1 | 12 | 127.800 | 31.950 | 95.850 | 127.800 | 13.560 | 9.960 | 104.280 | 48.780 | 412 |
| A | MXN | 1 | 12 | 307.800 | 61.950 | 245.850 | 367.800 | 61.560 | 25.960 | 280.280 | 120.780 | 1.012 |
| B | USD | 1 | 12 | 151.800 | 49.950 | 101.850 | 255.600 | 24.780 | 20.280 | 210.540 | 86.340 | 736 |

El desglose anual sintético por método (efectivo / transferencia) es: titular A USD, cobros 121,92 / 365,88 y devoluciones 1,03 / 3,09; titular A MXN, cobros 301,92 / 905,88 y devoluciones 2,53 / 7,59; titular B USD, cobros 215,82 / 647,58 y devoluciones 1,84 / 5,52. El Excel y PDF de este validador activan la opción de desglose. Las cifras se comprueban contra los eventos y los agregados generados, sin convertir monedas.

La tabla resume salidas independientes del fixture. No es una plantilla de declaración ni una interpretación tributaria. Los montos contables y documentales pueden diferir por fecha y origen; este validador comprueba que el sistema los mantiene separados y agrega cada fuente por su titular y moneda.
