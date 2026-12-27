# Legibilidad de Inicio y permisos de caja

Ensayo local con Chromium, la interfaz de 0053, datos sintéticos y nombres sin espacios de hasta 80 caracteres. Ejecutar `node scripts/check-visual-access.mjs`. El ensayo usa la navegación y el módulo de accesos reales, respuestas simuladas y un formulario de invitación de prueba. No modifica el piloto ni envía datos.

## Contraste

Relaciones de luminancia relativa calculadas a partir de estilos de Chromium. Las cifras anteriores y posteriores coinciden. Se conservaron los colores. Referencias WCAG AA de 4,5 para texto normal y 3 para contornos de controles. La medición del borde y el foco corresponde al botón de acceso rápido frente al fondo externo. El mínimo de texto se toma de los controles visibles y de los textos de Inicio, invitación, accesos de caja y dispositivos familiares en el caso ensayado.

| Tema | Texto mínimo | Borde de acceso rápido | Foco |
|---|---:|---:|---:|
| Porcelana | 5,85 | 3,44 | 5,91 |
| Bosque | 7,36 | 8,28 | 11,92 |
| Azul noche | 7,23 | 10,20 | 12,40 |
| Negro intenso | 12,39 | 20,38 | 15,17 |

En los cuatro temas el texto mínimo observado fue de 18 px y la altura mínima de los objetivos táctiles ensayados se mantuvo en 44 px. La casilla de invitación junto al nombre largo pasó de 0 a 24 px de ancho. Con movimiento reducido se comprobó que no se animan el formulario ni el acceso rápido.

## Reflujo y teclado

| Ancho en px | Exceso horizontal antes, letra normal | Después |
|---|---:|---:|
| 320 | 642 | 0 |
| 390 | 572 | 0 |
| 780 | 213 | 0 |
| 1024 | 0 | 0 |
| 1440 | 0 | 0 |

Con el historial de permisos desplegado en 320 px, el exceso horizontal bajó de 798 px a 0. El ensayo verifica los tres tamaños de letra en Inicio y accesos, y los tamaños normal y muy grande en el historial en español e inglés.

Al abrir o cancelar la confirmación de retirada, antes se perdía el foco en el documento. Ahora el foco empieza en Cancelar. Escape o Cancelar lo devuelven a Retirar acceso. Cancelar la edición vuelve a Editar permisos. Al abrir el historial con teclado, el foco pasa al encabezado y Tab alcanza el primer registro. Al volver a accesos se recupera el botón del historial.

Estas comprobaciones son específicas de Chromium y de las vistas y combinaciones descritas. No certifican conformidad de toda la aplicación ni sustituyen pruebas con lectores de pantalla y dispositivos reales.
