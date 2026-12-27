# Perfil fiscal revisado de Ecuador

Una persona propietaria o administradora de la familia puede habilitar el perfil individual de un titular ecuatoriano activo. Sus proyectos comparten esa selección. Otro titular de la misma familia empieza con su propio perfil inactivo. El identificador debe tener 13 dígitos. Este control de formato no acredita que el RUC exista ni que esté vigente.

## Cómo usarlo

1. Elige el titular y contrasta el RUC con la documentación actual. Consulta el [portal oficial del SRI](https://www.sri.gob.ec/) y, si tienes dudas, a tu contador.
2. Indica el régimen, la actividad y la fecha de vigencia reales. Selecciona únicamente las obligaciones confirmadas. Puedes dejar la lista vacía y revisarla después. La selección vacía no acredita exención.
3. Guarda una referencia pública del SRI y el motivo de la revisión. Evita datos personales, credenciales, números de comprobantes y enlaces privados. Confirma que revisaste la información antes de guardar.
4. Revisa el perfil al cambiar el régimen o la actividad. Para inactivarlo, introduce la fecha, el motivo y la confirmación. El perfil deja de aparecer activo y se conserva el historial. Ni activar ni inactivar modifica importes o documentos.
5. Un cambio de los datos del titular, incluso del nombre, o archivarlo y restaurarlo exige revisar de nuevo. Nunca se reactivan automáticamente obligaciones anteriores.

El sistema registra información declarada. No deduce tasas, periodicidades, vencimientos ni obligación de llevar contabilidad. No consulta al SRI, calcula tributos, prepara declaraciones ni las presenta. El papel de trabajo existente sigue disponible como informe interno independiente.

## Contrato

`GET /api/v1/families/{family}/legal-entities/{holder}/fiscal-profile` devuelve los identificadores y nombre del titular, RUC, versión opaca del titular (`holderVersion`), revisión numérica, estado y fecha. `profile` es null cuando está inactivo. Un perfil activo incluye régimen, actividad, obligaciones, fuente, fecha de vigencia y fecha de revisión `reviewedAt` en milisegundos Unix.

Para guardar, usa `POST` en la misma ruta con sesión, origen propio, `Content-Type: application/json` y una clave `Idempotency-Key` nueva por acción. Ejemplo de activación con valores ilustrativos que se deben sustituir por la revisión observada y los datos contrastados del titular.

```json
{
  "holderVersion": "version-obtenida-en-get",
  "revision": 0,
  "enabled": true,
  "effectiveDate": "2025-01-01",
  "regime": "Régimen declarado",
  "activity": "Actividad declarada",
  "obligations": ["vat", "income"],
  "sourceUrl": "https://www.sri.gob.ec/impuesto-al-valor-agregado-iva",
  "reason": "Revisión del titular",
  "reviewed": true
}
```

- `vat` representa IVA, `income` renta, `withholding` retenciones y `ats` Anexo Transaccional Simplificado. Se aceptan subconjuntos sin repetición. El servidor devuelve el orden canónico.
- La fecha civil admite desde 1900-01-01 hasta hoy en Ecuador continental. Puede coincidir con la última vigencia o ser posterior para esa versión del titular. Las fechas futuras requieren una revisión cuando llegue el día.
- Régimen entre 2 y 100 caracteres y actividad entre 2 y 160. Motivo entre 3 y 180. La referencia acepta hasta 300 caracteres en HTTPS con el host exacto www.sri.gob.ec, barra inicial y segmentos de letras ASCII, números, guion o guion bajo. Sin puerto, consultas, fragmentos ni secuencias codificadas. La aplicación no abre la dirección en el servidor ni garantiza que la ruta exista.
- Para inactivar envía `enabled: false` y omite `regime`, `activity`, `obligations` y `sourceUrl`. La revisión y confirmación siguen siendo obligatorias.
- Un 201 confirma la revisión. Al reintentar una solicitud idéntica usa la misma clave y vuelve a consultar el estado actual, que podría haber cambiado. Ante 409 FISCAL_PROFILE_CONFLICT recarga el titular y revisa las diferencias. Ante 409 IDEMPOTENCY_CONFLICT comprueba si reutilizaste la clave para datos distintos.
- Un 422 ECUADOR_ONLY o RUC_REQUIRED indica país o identificación incompatibles. Un 404 evita revelar titulares ajenos o archivados.

## Auditoría y verificación

La migración 0045 incorpora `fiscal_profile_events`. Cada cambio conserva titular y versión, actor, revisión, fecha efectiva, confirmación, momento, motivo y datos aplicables en un registro de solo inserción. La ruta devuelve únicamente la revisión actual, sin historial de motivos ni actores. El identificador de versión referencia el historial del titular y evita duplicar el RUC en cada revisión. No se emiten los datos del formulario en registros de diagnóstico.

Ejecuta `node --test tests/fiscal-profile.test.ts tests/fiscal-workpaper.test.ts` con Node 24. Los ensayos utilizan sesiones sintéticas y SQLite en memoria e incluyen concurrencia de solicitudes, reintentos, aislamiento entre titulares y familias, permisos, recuperación tras archivo, rechazo de fuentes externas, fechas e inmutabilidad. La medición de consumo en D1 requiere una prueba separada.
