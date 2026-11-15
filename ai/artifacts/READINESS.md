# Estado comprobado — 28/10/2026

- Dos artefactos entrenados y cargados: `demand.joblib` y `duration.joblib`.
- Datos sintéticos con semilla 42; historial 03/08/2026–25/10/2026. Ningún registro de Firebase utilizado.
- Evaluación temporal: 70 días para entrenar y 14 para evaluar; reajuste final con 84 días documentado en los manifiestos.
- Demanda: MAE 1.2357 pedidos/hora frente a 1.2708 de la referencia histórica.
- Duración: MAE 2.0927 minutos frente a 4.0710 de la referencia de rutas + atención fija.
- Estas métricas solo describen el conjunto sintético. No certifican demanda, tiempos ni remuneración real.
- 25 pruebas automatizadas aprobadas; cubren contratos, tarifa, propina, abstención, rangos, integridad del artefacto y asistente acotado.
- HTTP local comprobado en los endpoints de demanda, pago y asistente. Respuestas guardadas en `http-smoke-results.json`.
- Ejemplo económico: 1300 m + 4200 m → pago Chaski 550 céntimos; propina 250 céntimos; total 800 céntimos. La IA no altera esta tarifa.
- Asistente en modo `KNOWLEDGE_FALLBACK`, sin consumo de Gemini. Se validó la configuración del SDK sin red y con dobles de prueba; falta una prueba con un proveedor real.
- Sin integración Android, autenticación operativa, publicación en Cloud, modificación de Firebase o pagos.

Pendientes: datos reales, fuente de rutas/clima, reglas de bonos, habilitación y evaluación de Gemini y futura integración autenticada. HU17 y el modelo temporal son prototipos sintéticos. HU18 tiene el conector preparado. HU19 no está cerrada como cálculo económico influido por IA.
