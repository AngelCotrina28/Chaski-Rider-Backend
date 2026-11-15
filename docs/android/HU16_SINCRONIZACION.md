# HU16 — cola persistente por acción

## Revisión integral — 02/11/2026

La cola existente se conserva; se corrigieron las siguientes brechas:

- **Reabrir sin internet:** se recupera de la caché Firestore el perfil previamente consultado de la misma cuenta. Con conexión se intenta primero el servidor, durante un máximo de ocho segundos; solo errores de disponibilidad/tiempo permiten usar la caché. No se utiliza esta alternativa para errores de permisos o autenticación ni se crea una aprobación nueva.
- **Aviso de pendientes:** Pedidos muestra falta de conexión, cantidad de cambios pendientes, envío en curso o error que necesita atención. Con conexión y sin pendientes, el aviso desaparece.
- **Reintento manual:** sustituye la espera del trabajo anterior y programa otro con restricción de red. Los IDs estables protegen frente a un envío remoto completado antes de cancelar el intento previo. Se conservan los reintentos automáticos con backoff exponencial.
- **Confirmación visible:** Room habilita invalidación entre instancias, de modo que la pantalla recibe las confirmaciones que guarda el worker.
- **Errores aislados:** cada pedido conserva el orden de sus revisiones. Una acción inválida o rechazada sigue pendiente y no se saltan sus etapas siguientes; otros pedidos pueden continuar sincronizándose. Un rechazo nunca se marca como confirmado.
- **PIN:** la entrega pagada exige conexión y validación del servidor. Se distingue el recojo pendiente de sincronizar y se limita a quince segundos la espera de verificación. Las entregas no pagadas mantienen el cierre local permitido con GPS reciente y geocerca de 100 m. No se prepara PIN para registros cancelados o entregados.

No se añadió una tabla ni se cambió el esquema SQL v3. El estado activo, el historial y la cola conservan las migraciones existentes.

### Trazabilidad

- `data/orders/DeviceConnectivity.kt`: conectividad validada por Android.
- `data/orders/RoomOrderSyncRepository.kt`: combina pendientes de Room, WorkManager y conectividad por cuenta.
- `domain/orders/OrderSyncRepository.kt`: contrato y estado de sincronización.
- `data/orders/DemoOrderDatabase.kt`: recuento, lectura por pedido e invalidación entre instancias.
- `data/orders/OrderSyncWorker.kt`: procesamiento por pedido, transacción remota, confirmación y reintentos.
- `data/remote/RiderProfileRemoteDataSource.kt`: recuperación del perfil propio sin depender siempre del servidor.
- `ui/screens/orders/OrdersViewModel.kt`, `OrdersUiState.kt` y `OrderSyncNotice.kt`: estado reactivo y acciones de la pantalla.

### Validación y límites

**98 pruebas JVM y 14 de dispositivo aprobadas, sin omisiones.** Incluyen perfil propio con red Firestore desactivada, observadores entre dos instancias de Room, pedido inválido junto a otro válido, pérdida real de Wi-Fi/datos y restauración, migraciones, revisiones persistentes y regresión de pedidos/ganancias/dashboard.

La prueba real del worker comprobó tres revisiones/eventos remotos y volvió a ejecutarlo para verificar que no duplicaba eventos. Las nuevas pruebas limpian solamente sus propios registros locales para no sumarlos a las métricas del repartidor. Para probar errores se creó en Firebase un pedido técnico cancelado, con pago generado S/0; no se crearon transferencias ni liquidaciones.

APK compilada e instalada en el celular conectado. Wi-Fi y datos restaurados. No se desplegaron reglas, funciones ni webs.

La recuperación se comprobó mediante una lectura real del perfil sin red y reaperturas de Room; no se forzó la detención del proceso con un pedido personal en curso. No se promete recuperar una cola tras borrar datos o reinstalar. El primer inicio de sesión requiere conexión. Chats y soporte conservan sus borradores, pero esta cola no envía sus mensajes offline. No cambia la integración futura con Chaski Food.

Referencia técnica: [WorkManager — administrar trabajo](https://developer.android.com/develop/background-work/background-tasks/persistent/how-to/manage-work).

## Implementación inicial e historial

Room versión 3 conserva dos representaciones: `order_records` contiene el estado más reciente por pedido; `order_actions` conserva cada revisión pendiente y su contenido original. El estado local y su acción se guardan en la misma transacción.

Cada acción tiene `actionId = orderId_revision`, propietario, pedido, revisión, tipo y flag `pending`. Los tipos incluyen aceptación, llegada, inicio de espera, recojo, incidencia y finalización. Consultar repetidamente el estado sin cambios no crea nuevas revisiones. `waitStartedAt` permite conservar el inicio de espera aunque después se recoja el producto sin conexión.

WorkManager procesa acciones pendientes en orden de revisión por pedido. En una transacción Firebase actualiza el estado si su revisión es más reciente, publica incidencias faltantes y crea el evento inmutable en `riders/{uid}/deliveryRecords/{orderId}/actions/{actionId}`. Si el evento ya existe no lo vuelve a escribir. Una acción atrasada nunca reduce la revisión del pedido remoto.

Solo después de la confirmación remota, Room marca esa acción como sincronizada. El registro más reciente se confirma únicamente si su revisión coincide: confirmar una acción antigua no borra el pendiente de una acción nueva. Los eventos confirmados permanecen en el historial.

La migración 2→3 recupera el último registro pendiente que todavía existe y lo etiqueta `RESTORE_SNAPSHOT`. No inventa etapas antiguas que el esquema anterior no conservó. La migración 1→2→3 conserva el estado existente sin limpieza destructiva.

El worker exige la cuenta propietaria, mantiene restricción de red y reintentos exponenciales para fallos transitorios. Errores permanentes de permisos/datos detienen ese trabajo y conservan los pendientes; no se convierten en confirmaciones falsas. Al iniciar la app se programa nuevamente la sincronización del usuario autenticado.

Alcance offline: progreso permitido del pedido simulado, espera e incidencias. Los chats y tickets conservan borradores, pero este cambio no promete enviarlos automáticamente sin conexión. La integración de pedidos reales de Chaski Food sigue pendiente.

Reglas de la entrega inicial (histórico): `78d4118d-be6e-4933-97df-ecc478e6c9d4`. Se añadió solo el bloque de acciones al ruleset entonces vigente. Las publicaciones posteriores figuran en DEPLOYMENT_STATUS.md. El servidor exige propietario, ID determinista, revisión compatible con el pedido y evento inmutable.

Pruebas: compilación y pruebas JVM; reglas de aislamiento/inmutabilidad/duplicados; dispositivo con migración, conservación de todas las revisiones, confirmación antigua y recuperación de red mediante el worker real.
