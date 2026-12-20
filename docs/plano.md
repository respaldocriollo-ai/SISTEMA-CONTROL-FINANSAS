# Plano de implementación para revisión

El plano complementa producto, arquitectura, mapa y validación Cloudflare. Las propuestas quedan abiertas a revisión. La implementación piloto está en marcha; cada contrato y cambio de alcance queda registrado en el tablero.

## Alcance por entrega

- **Prueba técnica:** instalación local, identidad TOTP, dos familias ficticias, proyecto y cuenta, registro con notas, reintento sin duplicados, resumen y prueba remota de aislamiento. Un usuario sintético estable de pruebas, con datos y credenciales separados.
- **Piloto familiar:** alta por invitación, dispositivos confiables durante seis meses, proyectos con nombres libres, catálogo editable, empleados de caja, cuentas, ingresos, egresos, transferencias, reversos, diario y resumen por fechas. Diseño adaptable. Moneda nativa sin conversión; el ámbito de selección está pendiente según D13.
- **Producto previsto:** conciliación y cierres, préstamos, tarjetas, inversiones, presupuestos, calendario, consolidado, informes PDF/XLSX, monitor de riesgo, Telegram, PWA instalable con icono propio, ayuda guiada y publicación en Cloudflare.
- **Producto ampliado:** inventario, cuentas por cobrar/pagar, importaciones, extensión fiscal de Ecuador y conectores de facturación. Quedan por definir el orden de entrega, requisitos fiscales aplicables, proveedor y adjuntos. Android en tienda es una ampliación futura. El control interno puede funcionar sin emitir documentos fiscales.

## Backend y reglas de negocio

| Módulo | Datos y decisiones | Garantía verificable |
|---|---|---|
| Identidad | Usuario, invitación, desafío, secreto TOTP cifrado, sesión y confianza revocable | Una invitación se consume una vez; el ingreso normal usa ruta estable; recuperación mediante TOTP o código de respaldo; una revocación invalida el acceso siguiente |
| Autorización | Membresía de familia, permiso de libro y concesión de caja por cuenta/rubro | Denegar por defecto. Caja registra y recibe confirmación sin consultar saldos, historiales ajenos ni otros proyectos |
| Catálogos | Libro, cuenta, moneda, categoría, proveedor | Identificador estable; renombrar preserva referencias; archivar impide nuevos usos y conserva el historial |
| Diario | Movimiento, partidas, autor, notas, clave de reintento | Partidas, auditoría y deduplicación en la misma transacción; correcciones por reverso; moneda nativa validada |
| Reportes | Rango local por proyecto, filtros y moneda nativa vigente; ámbito del selector pendiente de D13 | Abrir el detalle desde un total; resumen familiar agrupado por moneda; nunca convertir ni sumar importes de códigos diferentes |
| Obligaciones y monitor | Vencimientos, capital, interés, reglas, umbrales, evidencia | Separar deuda, gasto y caja; explicar cada alerta y reconocer datos insuficientes |

El Worker recibe, valida y autentica. El caso de uso comprueba rol, alcance y estado del periodo antes de ejecutar la regla. D1 impone referencias por libro y restricciones únicas para reintentos. Las mutaciones sensibles deben comprobar permisos dentro de la operación de escritura para evitar que una revocación concurrente deje pasar un registro. La UI y Telegram llaman a los mismos casos de uso.

Ejemplos de aceptación: un gasto de USD 25 reduce caja y aumenta gasto por USD 25; un préstamo de USD 1.000 aumenta caja y pasivo sin crear ingreso; pagar capital de USD 100 más USD 10 de interés reduce caja por USD 110 y reconoce solo USD 10 de gasto. Si el libro A envía USD 50 al B, el resumen de ambos conserva el total de efectivo y no crea ingreso ni gasto. El contrato actual agrupa filas por moneda nativa y no publica un total combinado; el ejemplo de USD y JPY en una familia solo aplica si la decisión D13 fija la moneda por proyecto. Si se fija por familia, el sistema deberá impedir códigos distintos dentro de esa familia.

## Frontend y recorridos

| Ruta propuesta | Acción principal | Estados que se revisan |
|---|---|---|
| /entrar, /invitacion, /seguridad | Entrar, verificar TOTP, aceptar y ofrecer instalación, revocar dispositivo | Invitación caducada o consumida, desafío vencido, recuperación, vuelve al inicio estable |
| /inicio | Seleccionar hogar, proyecto o consolidado y abrir detalle | Carga, sin movimientos, datos incompletos, error y alcance revocado |
| /libros/:id/diario | Registrar, filtrar y corregir con motivo | Validación, envío, interrupción y reintento sin volver a cobrar |
| /libros/:id/caja | Elegir cuenta y rubro permitido, capturar con nota | Solo opciones autorizadas y confirmación; sin saldos ni navegación a reportes |
| /libros/:id/configuracion | Renombrar, gestionar rubros e invitar | Cambios de catálogo, archivos históricos, confirmación de revocación |
| /reportes, /monitor, /ayuda | Configurar fechas, descargar, explicar alertas y guiar | Total y detalle coinciden; PDF refleja filtros; alerta muestra su cálculo |

En PC y tablet horizontal habrá panel plegable; en móvil, panel lateral bajo demanda con cierre y devolución de foco. Revisar zoom al 200 %, teclado, alto contraste, reducción de movimiento y errores asociados al campo. Guardar preferencias de interfaz sin cachear información financiera en el service worker. Probar los flujos con formatos regionales y revisar la legibilidad de cada traducción.

## Contratos API preliminares

Recursos versionados bajo /api/v1. Referencias opacas. Fechas efectivas YYYY-MM-DD y timestamps UTC; intervalos de consulta cerrados en la fecha final según la zona del libro. Serializar importes menores como cadenas enteras y tasas como cadenas decimales; validar rango antes de persistir. Las listas usan cursor opaco y tamaño máximo. Las escrituras web con cookie incluyen protección CSRF. El mapa funcional detalla las rutas restantes.

| Operación | Entrada mínima | Resultado y errores |
|---|---|---|
| POST /books/:id/entries | Idempotency-Key, tipo, cuenta, categoría, fecha, importe menor, moneda y nota opcional | 201 con recibo autorizado; reintento idéntico repite respuesta; misma clave con otro contenido devuelve 409. Clave acotada a actor, libro y operación |
| POST /entries/:id/reverse | Idempotency-Key, motivo, fecha efectiva | Nuevo asiento enlazado; 409 si ya está revertido o el periodo está cerrado |
| GET /reports/summary | familia, desde y hasta | Ingresos, egresos y neto agrupados por moneda nativa; no incluye tasa, estimación ni suma entre monedas; si la familia no está autorizada, no devuelve datos |
| PUT/DELETE /books/:id/cashiers/:userId | cuentas y rubros en alta | Concesión o revocación auditada, sin membresía familiar |
| POST /auth/recovery | desafío, TOTP o código de respaldo y contraseña nueva en la etapa final | Respuesta genérica cuando proceda, límite de intentos, consumo atómico y revocación de sesiones |
| POST /integrations/telegram/webhook | secreto de webhook y evento Telegram | Identidad vinculada y confirmación, deduplicación por evento y autorización vigente |

Formato común de error: code, message, requestId y errores de campo permitidos. Revisar 400/422 para entradas inválidas, 401 para sesión ausente, respuesta uniforme de acceso denegado sin revelar recursos privados, 409 para conflictos y 429 para límites. Definir esquemas y ejemplos OpenAPI antes de implementar el primer cliente.

## Ruta y puntos de control

| Orden | Hitos existentes | Criterio para avanzar |
|---|---|---|
| Revisar plano | 02 | Decisiones del piloto registradas, requisitos de cuenta y cuotas comprobables y contratos del primer recorrido revisados |
| Preparar base | 03–05 | Worker y D1 aislados, compilación reproducible, diagnósticos, cuenta sintética y restauración ensayada |
| Validar recorrido | 06–10 | Identidad, roles, escritura y resumen comprobados en staging real con reintentos y presupuesto medido |
| Completar producto | 11–18 | Cada bloque amplía contratos, pruebas y guía; cálculos conciliados con ejemplos y canales verificados |
| Pilotar y publicar | 19–20 | Ensayo de migración y reversión, accesibilidad, SHA comprobado y autorización de publicación |

Al cerrar cada hito, registrar evidencia, commit, resultado y siguiente hito en el tablero. Una regresión de seguridad, pérdida de datos o fallo del flujo activo bloquea el siguiente bloque. Los requisitos nuevos entran en revisión de alcance y se actualizan plano, contratos y criterios de aceptación antes de incorporarlos.

## Vacíos que revisaremos

Ver las decisiones vigentes y los pendientes en el [mapa general](estructura.md).
