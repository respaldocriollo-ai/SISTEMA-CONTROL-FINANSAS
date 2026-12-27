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
