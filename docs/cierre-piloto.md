# Controles para la salida del piloto

Esta lista desglosa los cuatro hitos sin aceptar. No cambia el denominador de veinte ni sustituye la validación externa. Una casilla cerrada exige una evidencia reproducible. Los ensayos locales solo acreditan el alcance indicado.

## 02 · Decisiones y capacidad

- [x] Acordar moneda única por espacio y separar monedas al consolidar. Ver [estructura](estructura.md).
- [x] Separar la administración de la plataforma, la familia, el lector y la caja. Ver [alta independiente](invitaciones-plataforma.md).
- [x] Documentar contratos y diagnóstico básico. Ver [plano](plano.md) y [mapa](mapa.md).
- [x] Medir CPU y D1 en lectura, incluidas ráfagas de tres. Ver [mediciones originales](capacidad-0051.md) y [actualización del piloto](medicion-00d7758.md). Ver también la [medición de fbc7904](medicion-fbc7904.md).
- [ ] Confirmar cuántas cajas, operaciones y descargas diarias cubrirá el lanzamiento y la cuota restante de la cuenta compartida.
- [ ] Confirmar las obligaciones y titulares del primer uso real, la autorización de registros tardíos y el alcance del primer proveedor de facturación. Mantener los datos tributarios reales fuera de Git.

## 15 · Canales externos

- [x] Verificar confirmación, permisos, repetición y retirada con Telegram simulado. Ejecutar npm run smoke:telegram.
- [x] Verificar firma, vigencia y reintentos del conector simulado. Ejecutar npm run smoke:connector.
- [x] Probar en navegador la bandeja y la conciliación manual. Ejecutar npm run smoke:finance.
- [ ] Validar con un bot autorizado de pruebas la vinculación, el envío y la recuperación tras una interrupción.
- [ ] Probar en el entorno del proveedor elegido sus eventos reales, anulaciones, reintentos y conciliación de cobros.

## 19 · Preparación operativa

- [x] Comprobar restauración de D1 y equivalencia de filas antes y después de migrar. Ver [operación](operacion-cloudflare.md).
- [x] Ensayar en navegador el Worker anterior con el nuevo esquema, hasta 0053.
- [x] Verificar emisión y cancelación de enlace en el piloto y concurrencia de asientos y cierres en D1 local.
- [x] Contrastar importes en PDF, Excel y CSV para 179 monedas con lectores independientes.
- [ ] Contrastar escrituras financieras y concurrencia representativa con las cuotas compartidas y un volumen objetivo confirmado.
- [ ] Obtener revisión fiscal de Ecuador con casos válidos para el titular y período reales. El informe interno no constituye una declaración.
- [ ] Probar instalación y retorno físico en teléfono y tableta. Conservar el navegador como vía de acceso.

## 20 · Publicación

- [ ] Elegir el destino definitivo gratuito y el responsable real de la plataforma. Nunca asignar el administrador a la cuenta sintética.
- [ ] Configurar datos y secretos de producción separados de la prueba, con respaldo inicial verificado.
- [ ] Verificar alta, recuperación, acceso al volver, permisos, informes y versión en el destino definitivo.
