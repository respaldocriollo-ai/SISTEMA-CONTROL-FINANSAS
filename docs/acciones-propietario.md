# Decisiones del propietario antes de cada etapa

Esta guía resume qué debe definir Jorge para avanzar y qué puede quedarse para después. Las decisiones de producto no requieren compartir credenciales. Las referencias internas describen las pruebas realizadas. La conexión externa y la aprobación tributaria requieren verificación aparte.

## Primer paso

Para dimensionar el uso basta una estimación por día de actividad alta. Indicar número de cajas simultáneas, operaciones por caja, cortes descargados y período habitual de los informes. Para las pruebas físicas, reservar un teléfono y una tableta y seguir la [guía de instalación](instalacion-acceso.md). Comprobar que se puede entrar desde el icono después de cerrar el navegador y que al bloquear el dispositivo deja de mostrar información privada.

## Indispensable según el objetivo

| Objetivo | Indispensable para iniciar | Puede esperar |
| --- | --- | --- |
| **Piloto familiar interno** | Elegir una familia piloto, los proyectos que entran, sus monedas nativas, quién administra y qué cajas/rubros puede usar cada asistente. Acordar cómo registrar operaciones tardías y quién revisa diferencias. Usar datos sintéticos primero y comprobar respaldo/restauración antes de datos reales. | Telegram, conexión con un facturador, papeles fiscales y aplicación nativa. Se pueden habilitar después sin cambiar el significado de los movimientos del diario. |
| **Integración externa** | Para cada proveedor, elegir el uso concreto (importar facturas, cobros u otra información), el titular al que pertenece, el mapa de establecimientos a proyectos y quién aprueba discrepancias. Confirmar documentación, plan, entorno de pruebas, autenticación, límites y política de reintentos del proveedor. Mantener la primera conexión de solo lectura/importación. | Automatizar contabilización, emitir facturas desde Finansas y conectar más de un proveedor. Activar Telegram solo tras decidir si cada persona puede consultar resúmenes, preparar gastos o confirmarlos. |
| **Revisión o declaración fiscal** | Para Ecuador, el contador debe confirmar por cada titular el RUC, régimen, obligaciones, período y documentos requeridos vigentes. Conciliar los datos fuente y revisar el papel de trabajo antes de preparar cualquier declaración. Para otro país, confirmar qué formulario manual necesita la persona. | Automatizar cálculos o presentación ante una autoridad, salvo que se valide por separado la norma, el proveedor y el flujo de autorización correspondientes. |
| **Producción** | Aprobar un alcance y una versión concretos. Elegir el Worker y el acceso público de Cloudflare. Verificar el plan/cuotas. Asignar responsable de cuentas y recuperación. Probar respaldo, restauración, permisos, revocación y reversión de versión con datos sintéticos. Definir retención, soporte y procedimiento para incidentes antes de invitar usuarios reales. | Dominio pagado, publicación en tiendas, modelos externos y analítica avanzada. El subdominio `workers.dev` puede servir para un piloto si la cuenta y el nombre están disponibles. Eso no sustituye una revisión de privacidad o de capacidad. |

## Decisiones que Jorge puede tomar sin enviar secretos

Jorge puede definir nombres y tipos de proyectos, monedas por proyecto, categorías iniciales, roles, cajas, métodos de pago, columnas de informes, períodos, idiomas y qué acciones se permitirán en Telegram. También puede escoger el proveedor que desea evaluar y pedir un recorrido de prueba con datos ficticios. No es necesario enviar una contraseña, código MFA o token para tomar esas decisiones.

No pegar en el chat ni guardar en Git las contraseñas, códigos de recuperación, semillas o códigos de un solo uso del autenticador, claves privadas, tokens de bot, claves de API, cookies de sesión, credenciales del SRI o enlaces de autorización activos. Si una integración se aprueba, Jorge configura sus secretos directamente en el panel o almacenamiento privado del proveedor indicado. No enviar datos reales de pacientes ni notas clínicas al sistema financiero o a Telegram.

El propietario sí puede decidir qué conexión se quiere. La cuenta de proveedor y sus secretos se configuran aparte. Antes de activar cualquier integración, confirmar con una cuenta de prueba qué información leerá, escribirá, retendrá y expondrá a cada rol.

## Estado y límites que deben guiar las decisiones

- La aplicación conserva la moneda nativa por proyecto y presenta totales separados por moneda. No se debe interpretar una suma entre monedas como un saldo convertido.
- El papel de trabajo ecuatoriano sirve para cotejo interno. No valida el RUC ante el SRI, no determina régimen u obligaciones, no calcula impuestos ni presenta declaraciones. Una exportación a Excel/PDF no la convierte en formulario oficial.
- El módulo de Telegram tiene motor y pruebas simuladas, pero las opciones de bot y comandos están apagadas por defecto. Una conexión real requiere token y secreto de webhook configurados en privado, permisos elegidos por usuario y prueba de recepción/revocación.
- La bandeja de documentos e integración de facturación no prueban que Contífico, Alegra u otro proveedor permita el acceso necesario en el plan contratado. Antes de elegir, revisar documentación y sandbox del proveedor. No conectar cuentas reales para resolver una duda de alcance.
- Las cuotas y características de Cloudflare pueden cambiar. Los ensayos locales/sintéticos no acreditan por sí solos el consumo del Worker en producción ni la cuota del plan activo.

## Referencias

### Guías oficiales

- Cloudflare, [límites de Workers](https://developers.cloudflare.com/workers/platform/limits/) y [límites de D1](https://developers.cloudflare.com/d1/platform/limits/). Revisarlos al estimar capacidad y antes de habilitar una carga nueva.
- Telegram, [Bot API](https://core.telegram.org/bots/api). Consultar métodos, webhook, entrega y seguridad antes de activar un bot real.
- SRI Ecuador, [IVA](https://www.sri.gob.ec/impuesto-al-valor-agregado-iva), [Impuesto a la Renta](https://www.sri.gob.ec/impuesto-renta), [facturación electrónica](https://www.sri.gob.ec/facturacion-electronica) y [anexos](https://www.sri.gob.ec/anexos). Confirmar vigencia y aplicación al titular con un contador. Una página general no determina por sí sola sus obligaciones.
- IETF, [RFC 6238: TOTP](https://www.rfc-editor.org/rfc/rfc6238), referencia técnica del autenticador.

### Guías del proyecto

- [Operación y despliegue de Cloudflare](operacion-cloudflare.md), [límites Cloudflare](cloudflare.md) y [preflight de publicación](preflight-release.md).
- [Integración de facturación](integracion-facturacion.md), [Telegram](telegram.md) y [resiliencia de Telegram](telegram-resiliencia.md).
- [Papel de trabajo Ecuador](papel-trabajo-ecuador.md), [alcance fiscal Ecuador](fiscal-ecuador.md), [validación anual](validacion-fiscal-anual.md) y [guion de revisión contable](revision-contable-ecuador.md).
- [Guía familiar, accesos y cortes](guia-familiar.md) y [mapa del proyecto](mapa.md).

Las guías locales reflejan la rama y los ensayos que describen. Antes de dar por terminada una etapa, revisar su estado y evidencia más reciente en [avance](avance.md) y [cierre del piloto](cierre-piloto.md).
