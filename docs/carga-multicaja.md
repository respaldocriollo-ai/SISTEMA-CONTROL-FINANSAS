# Ensayo de una jornada con varias cajas

Ejecutar desde el repositorio en Linux con las dependencias locales instaladas.

```sh
FINANSAS_LOAD_BOXES=8 FINANSAS_LOAD_VISITS=48 npm run smoke:cash-race
```

El modo ampliado admite de 2 a 12 cajas y de 1 a 96 atenciones por caja. Crea en Wrangler local una base temporal y una sesión propia para cada asistente. Cada una registra secuencialmente mientras las demás trabajan en paralelo. Rota efectivo, transferencia, depósito, crédito, débito y otro. Cada séptima operación a partir de la primera usa efectivo y transferencia con una segunda petición simultánea idéntica. Se reintenta el cierre y se relee el corte. Se comprueban permisos cruzados antes y después, identificadores, importes por método y diferencia cero. Tras el escenario también corre la prueba original de concurrencia. El modo predeterminado conserva esa prueba original.

## 27 de diciembre de 2026

| Cajas | Operaciones por caja | Altas únicas | Reintentos | p95 de alta en ms |
|---:|---:|---:|---:|---:|
| 2 | 8 | 16 | 4 | 71 |
| 4 | 24 | 96 | 16 | 194 |
| 8 | 48 | 384 | 56 | 300 |
| 12 | 96 | 1152 | 168 | 351 |

Resultados de una ejecución por escenario, con otros procesos activos. En el mayor, doce cierres únicos, veinticuatro lecturas cruzadas denegadas y 280 ms de p95 para el informe. Tiempo HTTP de extremo a extremo en la máquina de prueba. No equivale a CPU del Worker ni mide cuotas remotas. No usar como promesa de latencia ni como tamaño contratado. Comparar también el [consumo por caja](escenarios-capacidad.md).
