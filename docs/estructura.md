# Mapa general de Sistema Control Finansas

**Piloto en curso.** El [tablero](avance.md) es la fuente de avance. Ejecuta `npm run avance` para calcular el corte. La arquitectura sigue abierta a módulos, pero las interfaces de los cortes en curso deben respetar los contratos, permisos e invariantes registrados antes de ampliar el alcance.

```mermaid
flowchart TD
  PWA["PWA: móvil, tablet y PC"] --> API["API /api/v1 · Worker"]
  TG["Telegram: chat privado vinculado"] --> API
  FAC["Facturación externa: API, eventos o archivo"] --> RX["Bandeja: validar, deduplicar y conciliar"]
  RX --> DOM
  API --> DOM["Casos de uso: identidad, permisos, caja, diario y reportes"]
  DOM --> D1["D1: familias, titulares, proyectos, partidas y auditoría"]
  DOM --> EC["Fiscal Ecuador: extensión por RUC"]
  DOM --> EXP["Reportes y exportación PDF/XLSX"]
```

## Organización de datos

La familia administra su hogar y uno o más titulares legales. Cada titular puede tener varios proyectos o establecimientos. El proyecto tiene nombre y rubros editables. Un empleado recibe acceso de caja a proyectos, cuentas y rubros específicos. Los libros de distintos RUC se mantienen separados; la familia puede ver un consolidado de gestión si tiene permiso sobre todos los libros incluidos. La moneda del movimiento, la de la cuenta y la del reporte son explícitas. Español e inglés son los idiomas de lanzamiento; los mensajes y formatos admiten ampliación.

Los titulares no son negocios predefinidos: cada familia los crea con nombre, país e identificación propia. Owner y administrator pueden editar, archivar o reactivar; cada cambio queda en auditoría. No se puede asignar un titular archivado a un proyecto nuevo. Cuando hay movimientos, cierres o conciliaciones, se protegen la identidad fiscal y la asociación del proyecto para conservar la clasificación histórica.

## Módulos y conexiones previstos

El diagrama incluye alcance futuro. El simulador de financiación no registra cuotas reales. Las integraciones de Telegram, facturación y SRI no están activadas. Consulta el [mapa de funciones](mapa.md) para distinguir los controles disponibles.

| Módulo | Funciones y destino de los datos |
|---|---|
| Identidad | Invitación de ocho días naturales, ruta de ingreso estable, TOTP por QR, dispositivo confiable seis meses y códigos de respaldo de un uso. Sin correo ni preguntas personales para recuperar acceso. |
| Proyectos | Crear, editar, archivar, conceder permisos y elegir rubros opcionales de hogar o negocio. Los identificadores históricos permanecen estables. |
| Caja, diario y auditoría | Registrar actividades, ingresos, gastos, notas y pagos mixtos. El cierre compara efectivo contado con esperado; transferencia y tarjeta se concilian por separado. Una fecha efectiva anterior exige motivo y queda junto a fecha real, actor y evento para informar a responsables. Un periodo cerrado requiere ajuste autorizado y auditable. |
| Contabilidad general | Partida doble, conciliación, mayor y balances, inventario, documentos internos, cuentas por cobrar/pagar, préstamos, tarjetas, inversiones, presupuestos y calendario. |
| Informes | Filtros por libro, RUC, fechas y moneda. Dashboard, PDF y matrices XLSX. Importación histórica con vista previa, validación y deduplicación. Alertas explicables por reglas y cálculos trazables. |
| Ecuador | Activación por RUC; preparación y evidencia de presentación/pago, comprobantes electrónicos con validación oficial, y automatización de envío solo si existe canal oficial aplicable. Otros países conservan el núcleo y Excel. |
| Facturación externa | Conector por titular, eventos si están documentados, consulta incremental o archivo. Conciliar factura, cobro y cierre para evitar doble registro. |
| Telegram | Vinculación desde sesión web. Gasto rápido con confirmación y reportes breves según permisos. Los PDF siguen en web autenticada. |
| Experiencia | Menús plegables y animaciones breves que respetan movimiento reducido, contraste alto, tipografía legible, icono y PWA instalable, ayuda contextual. Android en tienda queda para ampliación futura. |
| Operación | Worker/D1 propios, staging y datos sintéticos aislados, diagnóstico con ID y SHA, medición de CPU y cuotas, restauración ensayada y despliegue autorizado. |

## Ruta y decisiones pendientes

1. **01–02.** Cerrar alcance y contratos del piloto, confirmar fuentes fiscales, cuotas y pruebas. El resto está planificado, aunque no todo tiene que estar en el primer piloto.
2. **03–05.** Preparar plataforma, datos de prueba, diagnóstico y restauración.
3. **06–10.** Validar identidad, permisos, caja y diario, reintentos y resumen en Cloudflare.
4. **11–18.** Completar obligaciones, gestión, informes, canales y experiencia. El tablero identifica subentregas de inventario, importación, fiscal Ecuador y conectores. La preparación fiscal depende de fuentes vigentes, y el conector depende del proveedor y su plan.
5. **19–20.** Ensayo de piloto, migración y reversión, verificación de cuotas y publicación autorizada.

Pendientes: qué RUC y obligaciones aplican al piloto, orden de preparación vs. emisión electrónica, proveedor de facturación, alcance exacto de consulta de recibos del empleado, reglas de aprobación para movimientos tardíos, dominio y volúmenes. Los importes y formatos fiscales, capacidad del plan Free y acceso a webhooks siguen sujetos a verificación. Consultar [avance](avance.md) y [plano](plano.md) para retomar el siguiente bloque.
