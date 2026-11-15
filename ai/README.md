# IA de Chaski Rider — laboratorio independiente

Este módulo Python prepara HU17, HU18 y la HU19 modificada por el cliente y sigue como laboratorio independiente. **La conversación operativa de HU18 se implementa separadamente en `functions/support-assistant*` y Android mediante Vertex AI; no utiliza esta API Python.** Ver [protocolo y conversación](../docs/android/CLIENTE_AUSENTE.md).

## Estado real

| Historia | Entrega | Límite |
|---|---|---|
| HU17 Demanda | Modelo entrenado y API local con recomendaciones por zona y hora | Historial completamente sintético. No demuestra demanda real de Lima. |
| HU18 Asistente | Conector Gemini, conocimiento aprobado, contexto permitido, respuestas acotadas y soporte alternativo | Sin clave, el modo local usa búsqueda de artículos y declara que no usa IA. El proveedor real todavía no se probó. |
| HU19 Pago | Modelo entrenado de duración + cálculo de tarifa aprobado | El modelo NO cambia el pago: todavía no hay bonos aprobados. Esta historia no queda completa como pago determinado por IA. |

Decisión del cliente del 28/10/2026: **S/1 por kilómetro sumando repartidor → local y local → cliente, más la propina íntegra.** No se añadieron cargo fijo, mínimo, pago por minuto ni bonos. Se calcula en céntimos y redondea al céntimo más cercano, con mitades hacia arriba. Configuración: `config/tariff.json`. Cualquier otra política requiere acordarla e implementarla, no solo editar números.

## Probar sin conocimientos de IA

En PowerShell, desde `Chaski_Rider_Backend`:

```powershell
./ai/run.ps1 -Action Demo
```

La demostración consulta los modelos que ya están en esta computadora y guarda `artifacts/demo-results.json`. No necesita clave de Google ni consume Gemini. Si activaste explícitamente Gemini mediante las variables documentadas más abajo, el comando Demo sí puede consultar ese proveedor.

Ejemplo económico: 1.3 km hacia el local + 4.2 km al cliente = 5.5 km. Pago Chaski S/5.50, propina S/2.50, total **S/8.00**. La estimación de tiempo aparece aparte y no modifica ese importe.

Para abrir el servicio local:

```powershell
./ai/run.ps1 -Action Serve
```

Abrir `http://127.0.0.1:8088/docs` y usar los JSON de `examples/` en cada operación. Detener con Ctrl+C. Solo escucha en esta computadora; no tiene autenticación de producción y no debe exponerse a internet.

| Operación POST | Qué devuelve |
|---|---|
| `/v1/demand/recommendations` | Zonas y periodos con mayor número esperado de pedidos, o abstención |
| `/v1/duration/predict` | Tiempo total estimado desde aceptación hasta entrega, incluyendo atención/espera simulada |
| `/v1/pay/estimate` | Distancia pagable, tarifa, propina y total en céntimos; duración opcional separada |
| `/v1/assistant/answer` | Artículo de ayuda aprobado y contexto acotado; nunca ejecuta acciones |
| `/v1/assistant/turn` | Orientación y resultados de herramientas locales de consulta; resolución operativa deshabilitada |

### Base de herramientas de soporte — 06/11/2026

`chaski_ai/support_agent.py` añade una orquestación acotada sobre el selector de artículos existente. `consult_order_context` devuelve únicamente el contexto local recibido, marcado como no verificado; no consulta Firebase. `consult_incident_protocol` informa del protocolo aprobado el 06/11/2026: diez minutos desde el primer intento tras registrar llegada, dos intentos separados al menos tres minutos y recordatorio de WhatsApp al minuto ocho. Se marca como aprobado pero no operativo: no verifica llamadas ni autoriza cancelaciones o disposición del producto. La seguridad tiene prioridad y un pedido finalizado no se reabre.

Probar `/v1/assistant/turn` en el servicio local con `examples/assistant-turn.json`. Sin proveedor habilitado se identifica como ayuda tradicional; las pruebas del proveedor usan dobles, sin consumo externo. Todavía no es un agente conversacional completo: no tiene memoria persistente, autenticación, herramientas elegidas mediante function calling ni acceso operativo a pedidos. La secuencia de consultas es código determinista, y Gemini sigue limitado a seleccionar artículos.

Próximos pasos: obtener contexto desde un servidor autenticado en vez del solicitante; incorporar llamadas a herramientas con parámetros validados; registrar sesiones y derivaciones; implementar resoluciones administrativas idempotentes y auditables; conectar Android. La resolución deberá actualizar el pedido y llegar a Room: cerrar un ticket o generar una frase no basta. Cliente ausente se resuelve como pedido completado con entrega no exitosa, conserva la ganancia ofrecida y se diferencia de entregas exitosas y cancelaciones ordinarias. No se permiten suspensiones con pedido activo.

El laboratorio Python continúa sin despliegue: su conector de API key no es la identidad usada por el servicio operativo. Separadamente, el backend Firebase usa customerAbsence para resolución determinista y riderAssistant para conversación con Gemini por Vertex AI. No confundir estos servicios con los endpoints locales de este laboratorio. El modelo real verificado para la integración es gemini-3.8-flash; se mantienen límites de consumo y las reglas del servidor.

HU17 exige fecha con zona horaria, hora completa y periodo posterior al historial, dentro de los 14 días siguientes. El historial reproducible termina el 10/11/2026; el ejemplo de demanda usa el 11/11/2026. No es un pronóstico que se actualice solo cada día. Las zonas son categorías de demostración, no polígonos reales de demanda.

HU19 recibe distancias VIALES de ambos trayectos, no distancia en línea recta ni distancia efectivamente conducida para aumentar el pago. Aquí solo se prueban distancias simuladas. `route_source` identifica la procedencia declarada; aún no verifica un proveedor real. Al integrar se deberán obtener y validar las rutas en el servidor. Definir también si se elige la ruta más corta o la de menor tiempo y el perfil de bicicleta/motocicleta.

## Entrenar y comprobar

```powershell
./ai/run.ps1 -Action Prepare
./ai/run.ps1 -Action Test
```

Prepare genera datos sintéticos con semilla 42 y entrena dos `HistGradientBoostingRegressor` de scikit-learn. No descarga datos de repartidores ni usa colecciones Firebase.

- Demanda: 84 días × 24 horas × 8 zonas = 16 128 observaciones; incluye periodos con cero pedidos.
- Duración: 5 460 ejemplos de trayectos de bicicleta y motocicleta. Entrada: distancia, tiempo del motor de rutas, hora, día, lluvia y vehículo. El tiempo real observado solo es la etiqueta de entrenamiento; no entra en la predicción.
- Evaluación: primeros 70 días para aprender, últimos 14 para evaluar sin mezclar fechas. Después se reajusta el artefacto con los 84 días. Las métricas publicadas son las de la evaluación previa, no las del reajuste.
- Referencias: media histórica por zona/día/hora para demanda; tiempo de rutas + 6 minutos para duración. El reporte conserva ambos errores aunque el modelo no mejore la referencia.
- El error MAE es el promedio de las diferencias absolutas entre predicción y resultado. No es un porcentaje de exactitud ni garantía de llegada.

Artefactos en `artifacts/`: `demand.joblib`, `duration.joblib`, sus manifiestos y `evaluation.json`. Solo cargar artefactos locales propios: joblib no es un formato seguro para archivos enviados por desconocidos. El servicio comprueba versión de scikit-learn y SHA-256 para detectar cambios accidentales; esto no constituye una firma criptográfica contra un atacante.

Los binarios, el entorno virtual y los CSV generados se excluyen de Git. Los scripts, datos de procedencia y reportes permiten regenerarlos; al clonar, ejecutar Prepare antes de Test o Demo.

## Instalar en otra computadora

Requiere Python 3.12. Desde esta carpeta:

```powershell
python -m venv .venv
./.venv/Scripts/python.exe -m pip install -r requirements.txt
./run.ps1 -Action Prepare
./run.ps1 -Action Test
```

`requirements.lock.txt` fija las versiones del entorno probado. Dependencias principales: scikit-learn/NumPy/joblib, FastAPI/Uvicorn, Pydantic, google-genai, pytest/httpx y tzdata. El entorno de esta entrega está aislado en `ai/.venv`.

## Asistente y Gemini: qué falta

El conocimiento está en `knowledge/articles.json`, basado en las reglas acordadas y el código actual. El LLM solo selecciona un artículo autorizado; el servidor devuelve el texto aprobado. Así no puede producir importes, confirmar depósitos ni ejecutar cancelaciones/entregas. La orientación de seguridad no espera una llamada a IA. Fallos del proveedor regresan al modo de ayuda tradicional, identificado como tal.

Para preparar acceso real, el propietario puede consultar [Google AI Studio](https://aistudio.google.com/apikey). Antes de activar, revisar disponibilidad, condiciones y cuotas/costos de su cuenta. No enviar claves por chat, no ponerlas en Android ni en archivos versionados. No hace falta una clave para probar los otros dos modelos.

El conector exige las tres variables de entorno siguientes, ausentes por defecto:

- `CHASKI_AI_ENABLE_EXTERNAL=true`: autorización técnica explícita para consultar al proveedor.
- `GEMINI_API_KEY`: clave privada del propietario.
- `GEMINI_MODEL`: identificador de modelo Gemini disponible para esa cuenta. No se eligió ni contrató uno automáticamente.

Estas variables se cargan desde el entorno; no se lee un `.env` automáticamente. Si se habilita el conector, se enviará al proveedor la pregunta y el contexto validado: estado del pedido y categoría de incidencia. No acepta nombre del cliente, cuenta bancaria, direcciones ni coordenadas en el contexto. No añadir datos personales al texto libre.

Las pruebas del conector utilizan dobles de prueba, no peticiones reales a Gemini. Validar su disponibilidad y calidad con una cuenta habilitada es un pendiente explícito.

## Pendientes de negocio e integración

1. Aprobar condiciones y límites de bonos por lluvia, horario y equilibrio pedidos/repartidores. Calificación no modifica actualmente ni la tarifa ni la estimación de duración. La propina nunca reduce el pago de Chaski.
2. Obtener historial real de pedidos GENERADOS de Chaski Food. Los pedidos aceptados por un solo Rider no representan toda la demanda.
3. Registrar distancias viales y tiempos reales de aceptación/llegada/recojo/entrega, procedencia de lluvia y variables conocidas al cotizar. Los cambios de GPS simulados no son tiempos reales.
4. Medir precisión en datos reales y por zona/vehículo/condiciones; revisar sesgos y casos fuera de rango antes de uso operativo.
5. Elegir proveedor de rutas, fuente de clima y fuente de conteo de pedidos/repartidores, con fecha de observación. No inventar lluvia ni demanda cuando no estén disponibles.
6. Al integrar, autenticar con Firebase y obtener contexto/tarifas desde el servidor. Añadir límites de consumo, almacenamiento privado de claves, observabilidad y control de costos antes de publicar en Cloud Run u otro servicio.
7. Guardar la cotización y su versión al aceptar el pedido para que condiciones posteriores no reduzcan el monto ofrecido. Este laboratorio no crea cotizaciones persistidas ni liquidaciones.

El Excel original no fue modificado. HU19 en ese archivo todavía describe fotos de evidencia; el cambio a pago es una decisión del cliente documentada aquí.

## Referencias

- [HistGradientBoostingRegressor](https://scikit-learn.org/stable/modules/generated/sklearn.ensemble.HistGradientBoostingRegressor.html)
- [Respuestas estructuradas de Gemini](https://ai.google.dev/gemini-api/docs/structured-output)
- [FastAPI](https://fastapi.tiangolo.com/tutorial/body-nested-models/)
