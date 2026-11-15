# Cliente ausente — protocolo acordado el 06/11/2026

## Reglas aprobadas

- Acceso a problemas del pedido mediante Ayuda en la esquina superior derecha.
- Solo después de registrar llegada al destino, el primer intento de llamada inicia los diez minutos de espera.
- El segundo intento se permite tres minutos después del primero. No se exige respuesta ni duración mínima.
- Al minuto ocho, aviso con acceso al chat de WhatsApp y botón Entendido. Abrir WhatsApp no demuestra contacto.
- Tras diez minutos y dos intentos se habilita Hablar con soporte.
- El asistente no llama al cliente. Revisa los requisitos y solicita la resolución mediante una operación validada del servidor.
- Resolución: pedido completado con entrega NO EXITOSA por cliente ausente; libera al repartidor, cierra el ticket y conserva la ganancia ofrecida, sin penalización. No incrementa entregas exitosas. No equivale a una cancelación ordinaria ni a un pedido pendiente. Esta precisión del cliente sustituye el uso anterior de «cancelación automática» para este caso.
- Deben distinguirse finalización operativa y resultado de entrega: este pedido está completado, aunque el producto no se haya entregado al cliente. Historial: «Completado · Entrega no exitosa», motivo «Cliente ausente». Cuenta entre pedidos completados y ganancias, separado de entregas exitosas y cancelaciones. La fecha de finalización no debe presentarse como fecha de entrega física.
- La autorización para disponer del producto solo se comunica después de confirmar la resolución.

## Implementación por etapas

Detección: `CallAttemptDetector` y `DevicePhoneCalls` en Android. Observan telefonía celular y permiten iniciar una llamada explícita con permisos CALL_PHONE y READ_PHONE_STATE. Un cambio IDLE a OFFHOOK después de armar el detector cuenta una vez; llamadas entrantes, llamadas preexistentes y lanzamientos fallidos no cuentan.

Integración Android: Ayuda aparece arriba a la derecha del pedido activo; Chat se desplaza debajo. Desde el problema de cliente ausente tras el recojo se abre `CustomerContactDialog`, con `CustomerContactViewModel`, UiState y coroutines. La llegada consulta GPS reciente mediante LocationRepository y exige cercanía de 100 m. Room `customer_contact.db` conserva llegada, primer intento, segundo intento y confirmación del aviso, con clave compuesta uid/orderId. La segunda llamada se bloquea tres minutos y Hablar con soporte exige dos intentos y diez minutos. El recordatorio aparece entre los minutos ocho y diez; al confirmar Entendido no se repite. WhatsApp abre wa.me; no verifica comunicación. El teléfono es un campo opcional del destino; solo en debug, si falta, puede introducirse uno para pruebas. No se agregaron números personales al catálogo.

La espera usa elapsedRealtime durante el mismo encendido, junto con BOOT_COUNT. Tras reiniciar el dispositivo se reconstruye con la fecha persistida: esto sirve como continuidad local, no como comprobación antifraude ni autoridad para pagos. El servidor valida el protocolo con sus propias fechas. Cerrar el diálogo no reinicia los intentos; cambiar cuenta o pedido no permite reutilizarlos. El número usado en el primer intento se conserva en Room para poder realizar el segundo al reabrir el diálogo; no se envía al laboratorio de IA.

El estado de telefonía no certifica el destino, respuesta del cliente ni causa de finalización. Solo observa actividad de llamada asociada temporalmente al intento iniciado. En Android moderno usa TelephonyCallback; en versiones anteriores, PhoneStateListener. La suscripción observada es la predeterminada: deben validarse equipos con varias SIM antes de habilitar ese flujo en ellos. No lee el historial de llamadas ni graba audio.

## Resolución conectada — 06/11/2026

La callable `customerAbsence` está publicada en us-central1. `arrive`, `call` y `resolve` requieren Firebase Auth y cuenta aprobada/habilitada. Consultan exclusivamente el pedido del usuario, ya sincronizado y en ON_THE_WAY. La llegada se comprueba contra el destino y los tiempos se registran en el servidor. No se admiten duraciones suministradas por el cliente. La observación telefónica sigue siendo evidencia reportada por el dispositivo, no una certificación del operador ni de la identidad del destinatario.

El protocolo vive en `riders/{uid}/deliveryRecords/{orderId}/customerContact/protocol`, legible por su propietario y sin escritura de clientes. El primer intento y el segundo son idempotentes; el segundo exige tres minutos y la resolución exige dos intentos y diez minutos desde el primero. No se aceptan protocolos antiguos que solo existían localmente: se requiere registrar nuevamente la llegada.

Resolver es una transacción: cambia el estado a COMPLETED_UNSUCCESSFUL, registra completedAt y completionReason=CUSTOMER_UNREACHABLE, conserva earningsQuote, elimina tracking, añade una acción de auditoría y crea un ticket cerrado con mensaje de resolución. No escribe deliveredAt ni simula validación de PIN. Una repetición devuelve la misma resolución y no duplica tickets. No se hace ninguna transferencia ni se marca una liquidación como pagada.

`LocalDemoOfferRepository.resolveCustomerAbsence` solo finaliza tras recibir confirmación del servidor. Room persiste el resultado; `OfferSnapshot.isCompleted` permite cerrar el flujo sin confundirlo con isDelivered. El worker respeta el resultado terminal del servidor y no lo sobrescribe con acciones antiguas ni vuelve a preparar su PIN. RESET libera el pedido activo conservando el historial.

Ganancias incluye la cotización aceptada y la propina; ActivitySummary separa entregas exitosas, no exitosas y cancelaciones. Los tiempos promedio de entregas exitosas excluyen este caso. Historial y ticket muestran el resultado explícito.

El cierre usa reglas deterministas, con respuesta aprobada y modo RULE_BASED_ASSISTANT/modelUsed=false. Gemini no decide por sí solo el resultado ni modifica la cotización. La conversación nueva se describe abajo; el laboratorio Python de HU18 sigue independiente.

La prueba instrumental de telefonía no llama por defecto: requiere el argumento explícito `testCallNumber`, proporcionado fuera del código versionado. No usar números personales en fixtures ni en el catálogo de pedidos.

## Evidencia de la primera etapa

El 06/11/2026 se compilaron debug y el APK instrumental, y pasó la suite JVM con los dos nuevos casos de detección. En el Samsung SM-A235M conectado (Android 14), la prueba instrumental `PhoneCallDeviceTest` inició una llamada al destino autorizado mediante argumento externo; se cortó desde ADB. Resultado: un único intento observado y retorno a IDLE, `OK (1 test)`. No se verificó respuesta humana, identidad del destino mediante el callback ni duración de conversación. No se modificaron pedidos ni pagos. Posteriormente se añadieron la solicitud contextual de permisos y el flujo UI.

Las dos pruebas `CustomerContactDeviceTest` pasaron en ese celular: cierre/reapertura real de Room y aislamiento por cuenta/pedido; modal del minuto ocho, persistencia de Entendido y habilitación de soporte a los diez minutos con dos intentos. Los límites temporales se probaron con reloj inyectado en el test; producción mantiene los diez minutos. El laboratorio IA conserva sus 35 pruebas aprobadas con el protocolo actualizado.

La regresión de pedidos, soporte y contacto pasó con diez pruebas instrumentales. La suite Android JVM pasó con 110 pruebas. Una primera regresión detectó inicialización prematura del módulo de contacto en OrdersRoute; se corrigió la carga al abrir el problema y se repitió con éxito, sin eliminar aserciones.

## Evidencia de la resolución conectada

- 111 pruebas JVM y 14 pruebas de regresión en el celular aprobadas: pedidos, soporte, contacto y ganancias. Además pasó la nueva prueba visual de Ganancias: cero entregas exitosas, una no exitosa, un pedido completado, importe y detalle conservados. Lint: cero errores y 107 avisos existentes.
- 47 pruebas de integración del backend aprobadas en Auth/Firestore/Storage/Functions locales. Después se repitieron las tres del nuevo protocolo con éxito al añadir la acción de auditoría.
- `CustomerAbsenceFirebaseDeviceTest` aprobada en el Samsung contra la función publicada: pedido técnico pagado, confirmación remota y local de COMPLETED_UNSUCCESSFUL, deliveredAt nulo, importe y propina conservados, un ticket cerrado con un mensaje, reapertura de Room y RESET que permite continuar. Se repitió añadiendo un reintento real de OrderSyncWorker: confirma la cola sin cambiar el estado ni incrementar la revisión remota. Sus filas técnicas en la base principal se eliminan por uid/orderId al terminar; la historia remota técnica permanece auditable.
- La prueba real preparó de forma administrativa el tiempo del primer intento únicamente en el pedido marcado «Prueba técnica cliente ausente», mientras la instrumentación esperaba. No se esperaron diez minutos reales ni se modificaron pedidos personales. Los límites temporales y la carrera entre solicitudes se verificaron con reloj controlado en integración. El flujo de llamadas físicas se verificó por separado en PhoneCallDeviceTest; no se volvió a llamar a un tercero durante esta prueba de cierre.
- El primer intento inmediatamente después de publicar recibió un 401 de infraestructura; la repetición funcionó sin modificar IAM. La política de invocación ya era pública para el transporte y Firebase Auth sigue obligatorio en el handler.
- Solo se desplegaron la nueva función y reglas Firestore (lectura privada del protocolo). No se desplegaron las demás funciones, webs, Storage ni modelos de IA.
- El laboratorio Python pasó 36 pruebas al incorporar el nuevo estado terminal a su contrato de contexto.

La prueba con Firebase real es opcional y requiere `-e testAbsenceFixture true`; sin ese argumento se omite para no crear pedidos técnicos ni esperar una preparación manual durante la regresión normal. La preparación administrativa solo puede ajustar `firstCallAt` del protocolo del UUID que la prueba publica en `absence-device-report.json` con fase WAITING_FIXTURE y negocio «Prueba técnica cliente ausente». No introducir un reloj acelerado o un bypass temporal en la función publicada.

## Conversación con Gemini — 06/11/2026

Se habilitó aiplatform.googleapis.com con autorización explícita del cliente. El modelo verificado es `gemini-3.8-flash`, mediante Vertex AI en la ubicación global. La comprobación previa de `gemini-2.5-flash` devolvió 404 en este proyecto y no se usa. El backend obtiene una credencial temporal desde la identidad de ejecución de Cloud Functions; no se generaron claves ni se incorporaron credenciales a Android.

Flujo: Ayuda del pedido → Consultar al asistente Chaski, o Hablar con soporte después del contador → AssistantDialog → AssistantViewModel → FirebaseAssistantRepository → callable riderAssistant → contexto y cuota del servidor → assistant-engine → Vertex AI. Firestore conserva la conversación y notifica a la UI; Room conserva el borrador mediante ChatDraftStore con clave assistant:uid:orderId. No se creó una segunda base de borradores ni una consola web adicional.

Las consultas y respuestas usan el ticket `absence_{orderId}` del pedido. Mientras conversa permanece OPEN. Si se confirma cliente ausente, customerAbsence cierra ese mismo ticket y añade la resolución, conservando los mensajes previos. Si el caso se deriva a un asesor, needsHuman=true impide seguir con el bot o finalizar automáticamente; el canal humano existente continúa en Mis tickets. Una respuesta del operador también toma el control y descarta respuestas tardías de Gemini.

El modelo tiene solo dos herramientas: consultar_protocolo (contexto de servidor sin parámetros elegidos por el modelo) y solicitar_asesor_humano. No tiene acceso a rutas arbitrarias, llamadas, PIN, pagos ni cambios de cuenta. El contexto externo contiene estado, intentos, segundos de espera y elegibilidad, sin nombres, direcciones, coordenadas o teléfono. El texto libre sí se envía al proveedor; la UI indica no compartir secretos. Las reglas aprobadas están en functions/support-knowledge.json, incluidas las limitaciones de casos aún no implementados.

Para finalizar, la UI exige que el repartidor confirme que el cliente sigue ausente y el servidor vuelve a validar el protocolo. Ni el texto del modelo ni un botón habilitado localmente sustituyen esa comprobación.

Cuota: 50 consultas diarias para todo el proyecto, día de Lima, reservadas en transacción en assistantUsage/{fecha}, privado para clientes. Una consulta puede usar hasta dos llamadas al modelo, con máximo 512 tokens de salida por llamada e historial de hasta doce mensajes acotados. Los fallos consumen la reserva; un reintento con el mismo identificador y respuesta ya persistida no vuelve a consumir. El envío a humanos no consulta al modelo. El límite diario y las fallas de proveedor devuelven ayuda explícitamente identificada, sin bloquear la comprobación determinista del pedido. Este límite no es un tope de factura de Google Cloud.

Consultas que indiquen accidente, peligro o emergencia reciben orientación inmediata y un caso urgente sin esperar a Gemini. No adjuntan ubicación sin consentimiento ni prometen respuesta inmediata. No se sustituyen los servicios de emergencia.

Los mensajes generados guardan mode=GEMINI y contadores de invocaciones/tokens informados por el proveedor. Los modos de derivación, límite o indisponibilidad se distinguen. Esas medidas sirven para seguimiento técnico, no para certificar el cobro de una factura ni el saldo de créditos. El cliente confirmó disponer de créditos y autorizó el consumo; saldo, vencimiento y cobertura exactos no se pudieron comprobar por CLI.

### Verificación de Gemini conectado

- Android: 114 pruebas JVM aprobadas y 15 pruebas instrumentales de regresión aprobadas, con Lint sin errores (107 avisos).
- Node: 21 pruebas unitarias, incluidas herramientas permitidas, parámetros rechazados, límite de turnos, respuestas incompletas y conservación de la firma del modelo entre llamadas de herramientas.
- Regresión completa del servidor: 55 pruebas de integración aprobadas en Auth/Firestore/Storage/Functions locales, sin fallos ni omisiones.
- Integración específica: idempotencia, persistencia, cierre de la misma conversación, derivación humana durable, cuota diaria sin consumo adicional, proveedor no disponible, autenticación/identidad, cotización ausente, respuestas tardías tras intervención humana y emergencia sin esperar al proveedor.
- `GeminiDeviceTest`, con `-e testGeminiLive true`, aprobada contra Vertex desde la UI del Samsung: consulta y respuesta mode=GEMINI, conversación persistida, reintento del mismo mensaje sin duplicación, derivación humana en el mismo ticket y pedido sin cambios. La primera invocación inmediatamente tras crear la función recibió 401 de infraestructura; se repitió una vez operativo el endpoint, sin modificar IAM, y pasó.
- `CustomerAbsenceFirebaseDeviceTest`, con `-e testAbsenceFixture true -e testAbsenceGemini true`, aprobada con Gemini real: contexto elegible, respuesta generada, confirmación y cierre del mismo ticket con tres mensajes (consulta, respuesta y resolución), pago conservado, Room restaurado, reintento del worker sin sobrescribir el resultado y liberación del pedido. Los tiempos se prepararon solo en el UUID técnico como en la prueba determinista anterior; no se esperaron diez minutos físicos ni se hicieron nuevas llamadas a terceros.
- Las pruebas reales son opcionales porque consumen recursos y requieren sesión aprobada y preparación de fixtures. No se ejecutan contra pedidos personales. Los pedidos y tickets técnicos remotos se conservan como auditoría; los registros locales técnicos que se insertan en la base principal se limpian por uid/orderId.
- Se publicaron riderAssistant, la adaptación de customerAbsence al ticket existente y la toma de control humana de supportDesk. No se desplegaron webs, Storage, reglas nuevas, modelos de demanda/duración ni servicios de pagos.
