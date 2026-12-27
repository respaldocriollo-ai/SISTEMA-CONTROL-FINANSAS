# Invitaciones del equipo y guía de Finansas

## Dar acceso a una colaboradora

1. El titular selecciona su hogar y, en Gestión → Invitar, elige Administración de toda la familia para la otra persona responsable. Este permiso es amplio y se reserva para personas de confianza.
2. Desde su propia sesión, cualquiera de los dos selecciona el proyecto, abre Gestión → Invitar y usa **Caja de este proyecto**. Para separar profesionales se prepara una caja por profesional en Cuentas y rubros.
3. Marca las cajas y los rubros de ingreso o egreso autorizados. Hace falta una caja y un rubro como mínimo. Se permiten hasta 20 selecciones. Comparte el enlace de cinco días hábiles en privado con una sola persona.
4. La invitada configura su propio usuario, contraseña y autenticador y guarda sus códigos de recuperación. Para volver a entrar utiliza el acceso estable. Recibe una autorización de caja dentro del proyecto familiar, sin membresía de lectura del hogar.
5. En Accesos de caja, los responsables familiares pueden cambiar el alcance o retirarlo conservando el historial. Para alguien que ya tiene usuario, usa la gestión de accesos en lugar de crearle otra identidad.

La administración general de la plataforma no interviene. Si se retira la autorización del emisor antes de aceptar, el sistema comprueba de nuevo el permiso al activar. La autorización de caja y la membresía familiar son independientes. Dar acceso de caja a alguien que ya era miembro no elimina sus permisos anteriores.

## Ayuda en el trabajo diario

Pulsa el personaje para ver instrucciones sobre la tarea activa. Desde Recorridos disponibles puedes abrir una tarea y avanzar, volver o salir. La guía de caja explica registro, atenciones, cierre y cortes según la disponibilidad del espacio. También orienta sobre instalación y dispositivos personales. Las guías de gestión familiar quedan fuera de este perfil.

En Elegir personaje hay ocho opciones. Mover permite elegir una de cuatro esquinas. Si ocultas el personaje, abre Ayuda → Mostrar mi guía. Estas preferencias se guardan en el navegador y se comparten entre usuarios del mismo perfil de navegador. No contienen datos contables. Los permisos y la tarea se vuelven a calcular al cambiar de espacio.

La ayuda usa reglas locales y textos revisables en español e inglés. No transmite formularios a modelos externos ni registra movimientos por el usuario. Un aviso orienta sobre campos inválidos. La API vuelve a validar los permisos y los datos aunque la ayuda esté oculta.

## Financiamiento, vencimientos y revisión mensual

- **Contrato y simulación.** El contrato guarda las condiciones del préstamo o tarjeta. La simulación permite probar importes sin registrarlos. Abrir una de estas dos secciones y pulsar el personaje muestra el recorrido correspondiente.
- **Movimientos.** Cuando el espacio tiene esta función activa, abre el contrato y pulsa Movimientos. Desde allí la guía explica el historial y la diferencia entre capital, intereses y comisiones. Con permiso para registrar operaciones en un contrato activo también explica cómo aplicar un abono a una cuota. Un pago confirmado ya afecta a las cuentas. No lo registres de nuevo en el diario.
- **Por cobrar y pagar.** Comprueba el saldo de cada vencimiento. Si quedan 110 y abonas 95, quedan 15. Si la cuota distingue capital, intereses y comisiones, también debes respetar lo pendiente en cada concepto. Un reverso con motivo restablece el importe del vencimiento original.
- **Calendario.** El rombo señala vencimientos abiertos, el punto indica movimientos y el lápiz cuenta anotaciones. Selecciona una fecha para consultar lo pendiente y lo registrado. Marcar una tarea como atendida no paga la cuota.
- **Ecuador.** La guía de revisión mensual solo aparece si gestionas un espacio con la sección disponible y al menos un titular de Ecuador. Selecciona titular y mes. Verifica el RUC de 13 dígitos y compara diario y comprobantes por separado para no duplicar ventas. Descarga el Excel y revisa cada moneda con tu contador. El archivo no valida el RUC ante el SRI, no calcula impuestos ni presenta declaraciones.

El acceso de caja no incluye estos recorridos. Las preguntas se muestran en español o inglés sin copiar identificadores, importes del usuario ni información tributaria a las preferencias.

## Mapa para mantenimiento

| Pieza | Responsabilidad | Prueba |
| --- | --- | --- |
| public/app.js y public/cashier-access.js | Selección de alcance, enlaces y gestión del equipo | scripts/check-team.mjs |
| src/identity/invitations.ts, src/cashiers.ts y migración 0031 | Autorizar, comprobar al aceptar y revocar | scripts/smoke-auth.ts y tests/cashier-invitations.test.ts |
| public/help.js | Temas por perfil, destinos y recorrido paso a paso | scripts/smoke-agenda.mjs |
| public/companion.js, companion.css y portraits.js | Contexto, preguntas, selección y visibilidad | scripts/check-companion.mjs y scripts/check-team.mjs |
| public/navigation.js y styles.css | Porcelana y tres temas oscuros, navegación adaptable | scripts/check-navigation.mjs |

## Revisión visual del navegador

Las capturas proceden de una cuenta local sintética. Las dos vistas de escritorio muestran los mismos movimientos y la misma versión con temas diferentes. Las dimensiones de teléfono y tablet corresponden a ventanas de Chromium.

### Escritorio con Porcelana

![Vista clara con menú lateral](capturas/porcelain.png)

[Comparar con Bosque](capturas/forest.png)

### Tablet horizontal

![Vista de tablet con navegación inferior](capturas/tablet.png)

### Teléfono, selección de personajes y guía contextual

| Inicio | Elegir personaje | Registrar un movimiento |
|---|---|---|
| ![Inicio](capturas/mobile.png) | ![Ocho personajes](capturas/characters.png) | ![Ayuda de caja](capturas/guide.png) |

Para repetir las capturas, iniciar un Worker privado con datos exclusivamente sintéticos en localhost y ejecutar `FINANSAS_SMOKE_PORT=18973 node scripts/screens-local.mjs` indicando el puerto local utilizado. Los archivos quedan bajo `.wrangler/screens`. Revisarlos antes de incluirlos en Git.

## Primeros pasos y búsqueda

Al aceptar la invitación, guarda la dirección estable de Finansas. En la bienvenida de instalación puedes pulsar **Ver mis primeros pasos** para abrir Ayuda. También está disponible desde el menú. Los temas se ordenan según tu función. En caja empieza por las operaciones autorizadas del turno. Si gestionas el proyecto, empieza por preparar cuentas y rubros. Abre un tema y pulsa **Iniciar recorrido** para seguirlo en pantalla. Puedes salir con Escape sin enviar formularios.

En **Buscar en la ayuda** escribe, por ejemplo, «corte profesional» o «incidencias CSV». El buscador revisa títulos y pasos sin distinguir mayúsculas ni tildes. Al cerrar Ayuda o cambiar de espacio se limpia la búsqueda. La mascota ofrece preguntas para la sección activa. Si la ocultaste, puedes volver a mostrarla desde Ayuda.

## Accesos rápidos de Inicio

El titular y los administradores pueden elegir hasta tres módulos debajo de los totales. Pulsa **Personalizar**, elige el orden y guarda. Para recuperar la selección inicial pulsa **Usar sugeridos** y luego **Guardar**. La preferencia se comparte entre sesiones del navegador y solo abre módulos disponibles en el espacio activo. Si el navegador bloquea el almacenamiento, los cambios duran hasta recargar la página.

### Atenciones y cortes con varias cajas

Si tienes permisos de caja para varios profesionales, elige la caja al abrir el conteo y al consultar cortes. Comprueba el nombre completo bajo el selector antes de continuar. Un corte abierto desde un cierre guardado conserva la caja de ese cierre.

Con el teclado puedes enfocar la tabla y usar las flechas para recorrer las columnas. Al finalizar la revisión, el foco regresa a la jornada o al filtro si la fecha ya no aparece. Revisar una jornada no modifica las fechas que se exportan.

Reserva Descargar PDF y Descargar Excel para uso interno. Compartir reporte de actividades prepara otra copia con caja, fechas, conteos e importes por método de pago, sin cuadre ni referencias internas. Si tu navegador no ofrece el envío, se descarga esa copia. Comprueba el destinatario y las fechas antes de enviarla.
