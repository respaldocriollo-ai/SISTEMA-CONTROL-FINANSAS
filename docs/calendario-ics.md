# Recordar fechas con el calendario del dispositivo

1. Abre **Registros → Calendario** en el espacio correcto. Elige el mes que quieres llevar a otra aplicación.
2. Pulsa **Exportar mes (.ics)**. Por defecto se incluyen las obligaciones abiertas y las anotaciones pendientes de tipo vencimiento o recordatorio. Puedes desmarcar cualquiera y añadir las fechas de notas. El contador indica cuántos días se exportarán.
3. Si quieres, activa el aviso del día anterior. Comprueba al importar que tu aplicación admite alertas y tiene permiso para enviarlas.
4. Pulsa **Descargar calendario** e importa el archivo en un calendario privado. La descarga es local y voluntaria. Ni completa recordatorios ni registra pagos.

## Qué se comparte

Se genera un evento de día completo por fecha. Si coinciden tres obligaciones y un recordatorio, verás un solo evento con ambas cantidades. El archivo omite importes, nombres, proveedores, identificadores internos y el texto de las notas. Incluso así, quien reciba el calendario podrá conocer las fechas, los tipos y la cantidad de asuntos pendientes. Revisa con quién compartes el calendario de destino.

Se exportan las fechas del mes consultado, no la lista breve de los primeros diez pendientes. El titular, los administradores y los lectores con acceso al calendario pueden descargarlo. El perfil de caja queda fuera. Si no hay coincidencias, no se crea un archivo vacío.

## Actualización y compatibilidad

La importación crea una copia estática. Si cambian los vencimientos o marcas un recordatorio como atendido, el calendario externo no se actualiza. Exportar de nuevo genera identificadores aleatorios distintos. Elimina la copia anterior antes de importar otra para evitar duplicados. Los avisos opcionales usan una alarma de pantalla 15 horas antes del comienzo del día. El calendario receptor decide si los conserva y cómo aplica su zona horaria.

Pruebas locales con `node --test tests/calendar-export.test.ts tests/agenda*.test.ts` y `node scripts/check-calendar-export.mjs`. Cubren bisiestos, privacidad, roles y descargas de Chromium. Las notificaciones de aplicaciones externas requieren comprobación en cada dispositivo.
