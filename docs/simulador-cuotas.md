# Simulación mensual de préstamos

El módulo local `public/loan-schedule-model.js` calcula una proyección sin guardar ni enviar datos. No crea deuda, calendario, asientos ni pagos. Los importes se expresan en unidades menores de una moneda del catálogo. La tasa nominal anual se expresa en porcentaje, de 0 a 100 con hasta cuatro decimales. Admite un plazo de 1 a 600 meses y hasta 10¹² unidades menores por capital inicial y comisión mensual opcional.

La primera fecha cierra un mes completo. Se mantiene su día y se acorta únicamente en meses donde no exista. El 31 de enero da lugar al último día de febrero y al 31 de marzo. No se trasladan vencimientos por feriados ni se prorratean días.

La tasa mensual r equivale a la tasa nominal porcentual dividida por 1200. El interés se aplica al saldo de apertura. La comisión es fija, se suma a cada pago y no genera intereses. Los cálculos monetarios emplean enteros BigInt y redondeo al más cercano con mitades hacia arriba.

- Cuota fija. Para capital P y plazo n, la cuota antes de comisión es P × r × (1 + r)ⁿ / ((1 + r)ⁿ − 1). Con tasa cero corresponde a P / n. Se redondea la cuota y el interés de cada mes. El último pago cancela el capital restante y el interés mensual. La diferencia final puede aumentar en plazos largos.
- Capital constante. Se redondea el capital acumulado objetivo P × mes / n. La cuota de capital equivale a la diferencia con lo ya amortizado. Así se distribuyen las unidades indivisibles sin acumularlas en la última cuota.

Si un redondeo dejara un mes sin amortización o extinguiera anticipadamente el capital, se rechaza el escenario con INSUFFICIENT_PRECISION. La simulación no estima una tasa efectiva ni incluye seguros, impuestos o comisiones distintas de la mensual indicada.

Pruebas con `node --test tests/loan-schedule.test.ts`.
