# Análisis visual

Desde **Análisis → Informe por rubro**, elige fechas y pulsa **Generar informe → Ver gráficos**. La ventana muestra una vista a la vez. Puedes cambiar de vista, desplegar un rubro con el teclado o cerrar con Escape. Si el informe está vacío no aparece el botón. [Ver animación con datos ficticios](capturas/analisis.gif).

| Pregunta | Vista | Interpretación |
|---|---|---|
| ¿Qué parte del total representa cada rubro? | [Egresos o ingresos](capturas/category-charts.png) | Cada anillo representa un solo total. Sólo se usa con dos a seis rubros positivos y sin saldos negativos. El porcentaje se redondea a un decimal. |
| ¿Qué rubros pesan más? | Barras ordenadas | El mayor importe absoluto fija la escala. Si hay negativos, el cero se centra y se omiten porcentajes. El detalle conserva los reversos. |
| ¿En qué días se hicieron muchas compras pequeñas? | [Frecuencia](capturas/spending-pattern.png) | Un punto por día de compra. El eje horizontal cuenta compras y el vertical representa su importe medio redondeado a la unidad mínima. Se descartan compras anuladas, reversos y devoluciones. Un pago mixto cuenta una vez. No mide gasto neto ni causalidad. |
| ¿Cómo se acumularon los ingresos y egresos? | [Calendario financiero](capturas/calendar-trend.png) | Líneas escalonadas sobre la misma escala. Escoge el día con el control deslizante. Se conservan ajustes negativos y días sin actividad. La serie actual termina en la fecha local del espacio. |

Los puntos de dispersión se omiten si hay menos de tres días de compras o si la frecuencia no varía. El selector permite revisar días coincidentes. El detalle por rubro reúne movimientos del mismo tipo y nombre, sin notas privadas. No agrega monedas ni proyectos. La página del diario puede ser parcial, por eso las gráficas sólo utilizan el informe validado o el calendario autorizado. Los gráficos no generan nuevas consultas al servidor ni cambian los archivos exportados.

Las animaciones responden a la apertura o al cambio de vista. Con movimiento reducido se presentan las cifras directamente. [Ejemplo móvil](capturas/category-mobile.png). Ejecutar `node scripts/check-financial-visuals.mjs` para verificar Chromium con datos sintéticos y `npm run smoke:calendar` para el calendario.
