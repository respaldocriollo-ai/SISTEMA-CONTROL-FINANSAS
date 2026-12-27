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

## Repetición alternada con un solo Worker

```sh
node scripts/rehearse-multi-cash.mjs
```

El programa fija el SHA de HEAD al comenzar y extrae el código en un directorio temporal con Git. Necesita las dependencias instaladas, Node 24 y tar. Concatena los archivos SQL en su orden original solo en la copia de ensayo para preparar más rápido una base vacía. No prueba una actualización de esquema sobre datos existentes. Ejecuta sin modificar `scripts/cash-cut-concurrency-local.mjs` y `scripts/multi-cash-load.mjs` de esa versión. Usa una instancia a la vez en bucle local. Alterna cuatro veces las parejas de valores 8 y 48, 12 y 96 para `FINANSAS_LOAD_BOXES` y `FINANSAS_LOAD_VISITS`. Cada tanda inicializa una D1 y sesiones nuevas. No conserva bases, cargas de mensajes, cookies ni informes en el repositorio. La salida estándar contiene el identificador de versión, la huella del esquema y métricas agregadas.

El ensayo original coteja cada cierre e informe con seis sumas esperadas por método. El programa de repetición verifica además el volumen de muestras por ruta, identificadores únicos, reintentos, cierres y rechazos de lectura cruzada. La proyección independiente del importe en centavos es `cajas × visitas × (1000 + 50 × (cajas − 1) + (visitas − 1) / 2)`. No incluye la apertura de caja. Los nueve registros de la prueba de control adicional de cada tanda suman 18 USD y se comprueban aparte.

El p95 de cada tanda se toma en la posición ⌈0,95 × n⌉ de los tiempos ordenados y se redondea a milisegundos. Se presenta la mediana de los cuatro p95 de cada escenario, el intervalo observado y la desviación estándar poblacional de esos cuatro valores. No constituye el p95 de todas las solicitudes juntas. En informes y lecturas del cierre hay solo ocho o doce muestras por tanda, por lo que su p95 es el máximo observado. Se miden respuestas HTTP locales de extremo a extremo sin incluir migración ni arranque. Las tandas repiten una jornada, sin historial acumulado entre ellas.

### Serie completa sobre e4fc0d8

Se ejecutó con Node 24.22.3 sobre `e4fc0d8c5b95cea85db1728b152456248734dfc0`. La huella SHA-256 del SQL concatenado fue `f52a9796deb5ecf91aeeb070f2a98f12c25cae9e04ec4fdc9747eec3ee900f76`. Se excluyeron dos series incompletas. Una se interrumpió al desconectarse el entorno y otra terminó antes de la cuarta medición con un fallo del proceso cuya causa no se pudo determinar. Se aisló el estado temporal fuera del directorio que observa el Worker y se añadió diagnóstico sin datos de peticiones. La serie siguiente completó las ocho tandas consecutivas sin reintentar tandas fallidas.

| Escenario | Altas únicas | Reintentos de alta | Cierres únicos | Lecturas ajenas rechazadas | Total sintético USD |
|---|---:|---:|---:|---:|---:|
| 4 × 8 cajas × 48 atenciones | 1 536 | 224 | 32 | 64 | 21 096,96 |
| 4 × 12 cajas × 96 atenciones | 4 608 | 672 | 48 | 96 | 73 612,80 |
| Total | 6 144 | 896 | 80 | 160 | 94 709,76 |

Se enviaron dos peticiones de cierre por caja. Los 80 cierres dieron diferencia cero y los reintentos devolvieron el mismo identificador. Las comprobaciones del escenario multicaja abarcaron 7 520 solicitudes HTTP, sin sumar las de control adicionales ni las consultas de salud.

| Cajas | Operación | p95 en las tandas 1, 2, 3, 4 (ms) | Mediana (ms) | Mínimo–máximo (ms) | Desviación (ms) |
|---:|---|---|---:|---:|---:|
| 8 | Alta | 245, 262, 248, 225 | 246,5 | 225–262 | 13,2 |
| 8 | Reintento de alta | 319, 476, 460, 455 | 457,5 | 319–476 | 63,1 |
| 8 | Cierre | 226, 317, 283, 176 | 254,5 | 176–317 | 53,9 |
| 8 | Lectura de cierre | 204, 298, 180, 128 | 192 | 128–298 | 61,6 |
| 8 | Informe | 172, 179, 240, 116 | 175,5 | 116–240 | 43,9 |
| 8 | Acceso denegado | 176, 247, 176, 131 | 176 | 131–247 | 41,5 |
| 12 | Alta | 263, 256, 335, 206 | 259,5 | 206–335 | 46 |
| 12 | Reintento de alta | 440, 323, 580, 299 | 381,5 | 299–580 | 111,5 |
| 12 | Cierre | 225, 192, 260, 209 | 217 | 192–260 | 25,1 |
| 12 | Lectura de cierre | 187, 156, 199, 188 | 187,5 | 156–199 | 16 |
| 12 | Informe | 163, 129, 195, 169 | 166 | 129–195 | 23,5 |
| 12 | Acceso denegado | 266, 233, 473, 329 | 297,5 | 233–473 | 92 |

En la serie de doce cajas, la mayor variación correspondió a los reintentos simultáneos de alta. Son la segunda petición de una pareja de solicitudes idénticas lanzadas a la vez. No se sabe cuál se confirmó primero. El coste de volver a pedir un recibo ya confirmado requiere una medición separada. Cuatro muestras por configuración no permiten concluir que una carga mayor reduzca la latencia.
