# Seguimiento interno de declaraciones de Ecuador

El titular o administrador de la familia registra el estado que ha comprobado por otros medios. Cada fila identifica un titular, una obligación seleccionada en el perfil fiscal y un período. No se consulta al SRI ni se envían formularios, se ejecutan pagos o se contabilizan importes. La verificación y la presentación siguen a cargo del contribuyente y su asesor.

## Registrar un estado

1. Comprueba titular, RUC, perfil activo y obligaciones seleccionadas. Confirma en la documentación pertinente si corresponde un período anual, semestral o mensual. El sistema no lo deduce. Se aceptan períodos históricos incluso anteriores a la activación del perfil.
2. Selecciona el período y el estado comprobado. La fecha corresponde a ese estado, desde el inicio del período hasta hoy en Ecuador continental, sin retroceder respecto de la última revisión. El sistema guarda aparte el instante real en que se registró.
3. Usa solo un código interno de referencia, por ejemplo `REV-A23`. Mantén las pruebas originales bajo custodia separada. No incluyas nombres, identificadores personales, claves, cuentas ni números reales de trámites. Se rechazan enlaces, archivos, texto libre y referencias con diez dígitos consecutivos. El formato por sí solo no garantiza la ausencia de datos personales.
4. Confirma la revisión. Un registro nuevo admite pendiente, preparada o presentada. Tras una presentación, usa rectificación solo cuando se haya presentado una declaración sustitutiva. Cada cambio conserva el estado anterior con su actor, revisión, fecha, referencia, importe y versión de perfil.
5. Si hay un pago real, regístralo una sola vez en el diario por el procedimiento correspondiente. Marcar pagada aquí documenta que el total está cubierto. Esta acción no crea un segundo gasto ni comprueba un movimiento bancario.

| Estado | Siguiente estado admitido |
|---|---|
| Pendiente | Preparada o presentada |
| Preparada | Pendiente o presentada |
| Presentada | Pagada o rectificación |
| Pagada | Rectificación |
| Rectificación | Nueva rectificación o pagada |

En presentación y rectificación se registra el **total declarado en USD** incluso cuando es cero. El pago exige el mismo importe positivo que la última presentación o rectificación. En rectificación y pago la referencia debe ser distinta de la inmediatamente anterior. El seguimiento no suma importes de revisiones, no admite pagos parciales y no determina diferencias a pagar o devolver. El ATS es informativo y no admite importes ni el estado pagada.

La inactivación del perfil o la retirada de una obligación impide usar ese seguimiento. El historial se conserva y vuelve a estar disponible al revisar y habilitar el mismo titular y obligación. Si cambian país o RUC, la historia previa se mantiene separada aunque se restituya después la identificación anterior. Renombrar o restaurar el titular exige revisar el perfil, pero conserva la continuidad si la identidad fiscal no cambió.

## Contrato HTTP

Ruta `/api/v1/families/{family}/legal-entities/{holder}/fiscal-filings`. La sesión debe ser de propietario o administrador activo.

- `GET ?year=2025` devuelve la última revisión por obligación y período, con hasta 60 filas. Los formatos de período son `2025`, `2025-S1`, `2025-S2` y `2025-01` hasta `2025-12`. La existencia de varias periodicidades no significa que deban presentarse todas. El informe no las suma.
- `GET ?year=2025&obligation=vat&period=2025-01` devuelve `filings` con las 20 últimas revisiones en orden descendente. Para obtener revisiones anteriores usar el valor de `nextBefore` como `before` hasta que sea null. La fecha civil es `date` y el momento de registro `recordedAt` en milisegundos Unix.
- `POST` requiere origen propio, sesión, JSON e `Idempotency-Key` nueva para cada intención. Usa la versión del titular y revisión del perfil del GET, y la revisión del último estado, o cero al crear. Reintentar el mismo cuerpo con la misma clave devuelve el recibo, sin repetir la transición. Ante 409 volver a consultar. El perfil o la revisión podrían haber cambiado.
- Ejemplo ilustrativo. Sustituir los identificadores de versión por los vigentes.

```json
{
  "holderVersion": "version-del-titular",
  "profileRevision": 1,
  "obligation": "vat",
  "period": "2025-01",
  "revision": 0,
  "state": "submitted",
  "date": "2025-02-15",
  "reference": "REV-A23",
  "amountMinor": "1450",
  "reviewed": true
}
```

Las obligaciones admitidas son `vat`, `income`, `withholding` y `ats`. Los estados son `pending`, `prepared`, `submitted`, `paid` y `correction`. La referencia admite de 3 a 40 letras ASCII, dígitos, guiones o guiones bajos. El importe viaja como texto en centavos de USD, de 0 a 1000000000000. En pendiente o preparada ambos campos pueden ser null. Para ATS el importe siempre es null.

La migración 0046 añade solo vistas, índices, historial de inserción y protecciones de escritura. Ejecutar `node --test tests/fiscal*.test.ts` con Node 24 para verificar transiciones, historial, permisos, aislamiento, reintentos, conflictos de versión y vigencia de la identidad.

## Uso y exportación

Selecciona el titular en la revisión mensual. Abre Declaraciones y pagos y elige el año. Una nueva declaración requiere una obligación activa y su período. También puedes actualizar una ya existente. Los importes de este registro fiscal ecuatoriano se expresan en USD. Los asientos del proyecto mantienen su moneda nativa. Para el ATS se omite el importe y el estado de pago.

El Excel del año contiene una fila por combinación de obligación y período. Incluye sólo la revisión vigente, su referencia y momento de registro en UTC. El botón de historial permite revisar las anteriores. Los datos registrados aquí no prueban por sí mismos que se haya pagado al SRI.

## Revisión de gestión por período

Desde el mismo titular, abre la revisión por período, elige un mes de referencia y selecciona mensual, semestral o anual. Por ejemplo, marzo de 2024 y primer semestre cubren de enero a junio de 2024. Cada consulta mensual tiene su propia instantánea. Si hay actividad concurrente, vuelve a preparar el período tras el cierre. No se mezclan monedas. No se suman las ventas del diario y los documentos de la bandeja. Se interrumpe la exportación si falla un mes, cambia el titular o difiere el conjunto de proyectos.

## Pruebas

- Prueba privada con Wrangler local mediante `node scripts/smoke-filings-pilot.mjs --local`. El modo `--pilot <SHA completo>` usa un titular ficticio independiente y deja su perfil de prueba activo con IVA y sin proyectos. Guardar el marcador filings-holder-v1.json junto al fixture privado.
- En el navegador se simula un error 503 del tercer mes. Deben desaparecer todas las tablas parciales y quedar oculta la descarga hasta completar la nueva consulta.
