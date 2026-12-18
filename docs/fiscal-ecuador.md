# Núcleo general y extensión fiscal Ecuador

## Separación por titular

Familia o espacio de gestión → titulares legales → establecimientos/proyectos, con el hogar como libro personal fuera de la contabilidad comercial por defecto. Una familia puede gestionar varios RUC. Dos actividades bajo el mismo RUC pueden desglosarse por establecimiento o proyecto y reunirse en los reportes del titular. Si los RUC son distintos, mantener diarios, cierres, documentos, secuencias, configuración fiscal, credenciales y permisos separados. Compartir una vista gerencial no mezcla declaraciones. Una operación entre titulares se conserva en cada libro con su soporte, aunque se elimine de un consolidado gerencial.

## Núcleo disponible en cualquier país

Partida doble, catálogo de cuentas, diario, mayor, balance de comprobación, estados de gestión, inventario, cuentas por cobrar y pagar, documentos comerciales internos, métodos de pago y cierre de caja, importación histórica validada y matrices XLSX. Los usuarios de Perú u otro país pueden usar estos datos para completar sus obligaciones manualmente. No anunciar una factura interna como comprobante tributario autorizado. País fiscal, idioma y moneda son configuraciones independientes.

## Ecuador como extensión por titular

Activación explícita por titular. Registrar RUC, régimen, actividades, establecimientos, obligación de llevar contabilidad y obligaciones vigentes, con verificación del usuario o contador. No asumir que todos los inscritos tienen las mismas obligaciones. Versionar reglas, formularios, tasas y formatos por vigencia. Inactivar la extensión detiene nuevas operaciones fiscales integradas y conserva documentos, evidencias y consultas históricas autorizadas.

1. **Preparación:** conciliar ventas, compras, notas de crédito, retenciones, cobros y pagos. Generar borradores de IVA, renta o anexos aplicables (por ejemplo ATS cuando corresponda), con mapeo por casilla o campo, periodo, fuente y evidencia por importe. Exportar papeles de trabajo XLSX. Ofrecer archivo oficial solo si existe un esquema vigente soportado y se valida. Registrar presentación manual, comprobante, pago y saldo pendiente como estados distintos. Los honorarios del contador se registran aparte del pago de impuestos.
2. **Comprobantes electrónicos:** usar esquemas y ficha técnica vigentes, secuencias por emisor/establecimiento/punto, firma electrónica, recepción y autorización, XML y RIDE. Mantener estados y respuestas; reintentar sin duplicar comprobantes. Validar en ambiente de pruebas y gestionar expiración del certificado. Separar la firma y el envío del asiento financiero si el presupuesto de CPU lo requiere.
3. **Presentación:** el borrador, el XML de factura autorizado y la declaración presentada son artefactos distintos. El piloto propone descargar y revisar, presentar en SRI en Línea y registrar evidencia. Automatizar presentación solo si se confirma un canal oficial aplicable, alcance y autorización. Exigir aprobación del responsable antes de enviar. No automatizar navegación con credenciales como sustituto de un canal oficial.

## Fuentes y condición de aceptación

Verificar en el SRI: Ley de Régimen Tributario Interno y su reglamento vigentes, guías de [IVA](https://www.sri.gob.ec/impuesto-al-valor-agregado-iva) y [Renta](https://www.sri.gob.ec/impuesto-renta), [anexos](https://www.sri.gob.ec/anexos), [facturación electrónica](https://www.sri.gob.ec/facturacion-electronica), sus fichas técnicas, esquemas y resoluciones aplicables. Los intentos de consulta desde el entorno devolvieron 403 del proxy; no se verificaron formularios, versiones ni obligaciones de una persona específica. Contífico sirve como referencia funcional, no normativa.

Antes de declarar compatible una obligación: registrar fuente oficial y vigencia, validar datos sintéticos con un contador, conciliar impuestos y cuentas hasta los documentos fuente, probar dos RUC y dos proyectos bajo el mismo RUC, probar activación e inactivación y comprobar formato de exportación o autorización en el canal oficial correspondiente. Medir costos y rendimiento en Cloudflare antes de habilitar emisión.
