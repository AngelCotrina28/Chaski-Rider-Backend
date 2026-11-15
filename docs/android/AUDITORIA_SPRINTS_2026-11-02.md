# Auditoría de sprints 4, 5 y 6 — 02/11/2026

## Decisiones de producto — 06/11/2026

Actualización de implementación: el protocolo de cliente ausente ya cuenta con resolución automática basada en reglas, publicada y probada desde Android. Registra pedido completado con entrega no exitosa, conserva pago y cierra el ticket. Esto resuelve ese caso específico del hallazgo histórico de pedidos sin salida; no resuelve todas las incidencias ni conecta Gemini. Evidencia y límites en [CLIENTE_AUSENTE.md](CLIENTE_AUSENTE.md). La precisión posterior de «completado, no exitoso» sustituye la descripción inicial de cancelación del primer punto siguiente.

Actualización posterior de HU18: Gemini 3.8 Flash ya se conecta desde Android mediante Vertex AI y riderAssistant. Conversación persistida, cuota, herramientas acotadas y derivación humana probadas; la resolución de pedidos sigue siendo una operación validada del servidor. La conversación y el cierre de cliente ausente se verificaron contra Firebase desde el celular, con fixtures técnicos. Esto sustituye la observación histórica de HU18 sin proveedor real; demanda y pago inteligente continúan como laboratorio independiente.

Estas decisiones actualizan el alcance de los hallazgos históricos siguientes; no implican que sus implementaciones estén terminadas.

- El asistente de IA deberá poder solicitar una resolución de incidencias equivalente a la de un asesor humano. En un pedido recogido que resulte imposible entregar, podrá corresponder una cancelación autorizada que libere al repartidor. Aún deben definirse las condiciones, intentos de contacto, tiempos de espera y destino del producto. Los ejemplos de diez minutos y dos llamadas no son reglas aprobadas. La autorización debe ejecutarse mediante una acción de negocio validada en el servidor, con trazabilidad; una respuesta de texto o el cierre de un ticket no cancelan por sí solos el pedido. Se conserva la regla económica vigente de cancelaciones S/0 mientras no se acuerde un cambio.
- No se puede suspender una cuenta mientras tenga un pedido activo: es una restricción del negocio, no un flujo de suspensión durante la entrega que deba diseñarse. El estado y el motivo de una restricción deben aparecer en Perfil; intentar conectarse con una cuenta restringida debe mostrar un modal que remita a ese apartado e impedir recibir pedidos. La prohibición de suspender con pedido activo debe respetarse también al ejecutar la operación administrativa.
- Chaski Food proporcionará el contrato de su API para pedidos, chat de cliente y recepción del tracking. Se espera ese contrato antes de concretar la integración. El tracking para el cliente comienza después del recojo.
- Firma, AAB y publicación quedan fuera del alcance actual del entorno de desarrollo controlado.
- Se retiran las dos imágenes del diagrama antiguo de Firestore. Se conserva el inventario histórico y sus scripts como contexto; el diagrama nuevo se pospone hasta consolidar las colecciones. No se modifican ni borran colecciones por esta decisión.

La preparación de IA puede avanzar en paralelo a estas definiciones. No automatizar la resolución de incidencias con umbrales inventados.

## Revisión integral de desarrollo y QA — 03/11/2026

**Dictamen actual:** la base Android y el flujo de pedidos simulados superan la regresión ejecutada. Quedan flujos de producto e integraciones pendientes; las pruebas aprobadas no equivalen a un cierre de todo el backlog ni a una certificación de producción. Esta sección actualiza las observaciones históricas que siguen más abajo.

### Correcciones realizadas en Android

| Hallazgo | Corrección y evidencia |
| --- | --- |
| Una subida de documento podía terminar tras cambiar de cuenta y comenzar la asociación con el propietario actual | `RiderProfileRemoteDataSource.mutate` acepta el propietario esperado; documentos y foto lo suministran. La descarga de documentos comprueba de nuevo la cuenta antes de devolver el archivo. Las reglas existentes ya limitan la ruta por propietario; se añadió protección en el cliente. |
| Vincular contraseña podía actualizar la sesión local que estuviera activa al terminar, sin comprobar su propietario | `AuthRepositoryImpl.linkPassword` comprueba la cuenta Firebase y la sesión local antes de marcarla como vinculada. No se modificaron credenciales del usuario para probar esta rama. |
| El mapa conservaba zonas de la sesión anterior y podía aceptar una respuesta antigua | `HomeViewModel` limpia el estado al cambiar de cuenta, cancela la carga anterior y verifica el propietario antes de aplicar resultados. Dos pruebas nuevas cubren respuesta tardía y revocación del permiso GPS. |
| El borrador de nota de entrega en SavedStateHandle no estaba asociado a cuenta y pedido | `OrdersViewModel` vincula el borrador a `uid/orderId`, conserva la nota del mismo pedido y la limpia al cambiar de cuenta o pedido. Prueba de regresión nueva. El PIN continúa solo en memoria. |
| Perder el estado habilitado desde Ganancias podía dejar una pantalla vacía | La navegación incluye Ganancias en la redirección al estado de la cuenta cuando deja de cumplir las condiciones de trabajo. Esto responde al cambio recibido en la sesión; no añade escucha remota de cambios administrativos. |
| Las notificaciones entrantes no comprobaban en ejecución el permiso de Android 13+ | `ChaskiFirebaseMessagingService` verifica el permiso antes de mostrar la notificación. La anotación previa no era una comprobación en ejecución. El mensaje puede seguir apareciendo en la bandeja interna de la app. |
| Solicitar cambios de perfil acababa en un aviso de «próximamente» | El aviso explica el proceso y abre Ayuda. El repartidor debe describir su solicitud y enviarla mediante el soporte existente; no se presenta una modificación automática ni una solicitud inexistente como realizada. |
| Lint advertía que el acceso a Google no trataba NoCredentialException | Se añade un mensaje comprensible cuando no hay credencial disponible. No se cerró la sesión real del teléfono para provocar este caso. |
| El GPS se filtraba por antigüedad, pero no por precisión | `OrderLocationRules.usableFix` y `DeviceLocationRepository` requieren coordenadas válidas, precisión disponible y finita de hasta 100 m, y antigüedad de 0–30 s. Hay prueba de límites, valores inválidos y muestra futura. Se mantiene la geocerca medida de 100 m y se aclara el mensaje de permiso preciso. Esto filtra lecturas deficientes; no convierte el GPS en una medida exacta de posición física. |
| Se imprimían coordenadas precisas en logs de depuración | Se retiraron los mensajes de coordenadas del mapa y del repositorio GPS. |

No se añadieron nuevas tablas ni APIs para estas correcciones. Se preservaron los cambios locales anteriores de HU15/HU16. La documentación se mantiene fuera del repositorio Android.

### Prueba administrativa corregida, sin abrir permisos

La primera ejecución completa de integración detectó una expectativa desalineada: una prueba intentaba leer `riders/{uid}/registrationReviews/{version}` desde un cliente con claim de revisor. Las reglas actuales mantienen esa colección privada y el flujo del proyecto usa administración manual desde Firebase Console.

El cliente autorizó **ajustar solo la prueba**. Ahora comprueba el contenido del historial mediante Admin SDK en el emulador y verifica que ni un cliente revisor ni el repartidor puedan leerlo directamente o escribir revisiones. No se modificaron reglas ni funciones de producción. Por tanto, este caso no se clasifica como un bloqueo del registro del repartidor ni de Firebase Console.

### Pendientes prioritarios confirmados

1. **P1 — Resolver el pedido después de una incidencia grave tras el recojo.** Android impide la cancelación directa, como se acordó, y permite escalar a soporte. Sin embargo, `functions/support-desk-core.js` cierra el ticket sin resolver el pedido. No existe una resolución administrativa consumida por Room que libere un pedido que ya no puede entregarse. Cerrar el ticket no basta para finalizar ese flujo. Debe definirse y autorizarse la resolución del pedido, manteniendo trazabilidad y las reglas económicas acordadas.
2. **P1 — Estados operativos de la cuenta incompletos.** `RegistrationStatus` cubre el registro y `isEnabled` ofrece una deshabilitación genérica. No hay modelo completo que diferencie suspensión temporal con vencimiento, bloqueo permanente y baja solicitada/aprobada/rechazada. Se conservan las reglas de negocio ya acordadas; no se inventaron estados ni aprobaciones durante QA.
3. **P1 — Cambios administrativos durante una sesión abierta.** El perfil se consulta al iniciar y en operaciones/actualizaciones explícitas; no hay listener propio del perfil que notifique inmediatamente una deshabilitación. La simulación local puede conservar el último perfil aprobado hasta la siguiente consulta. El servidor de ofertas existente sí comprueba aprobación/habilitación, pero Android utiliza actualmente el catálogo local. Hay que coordinar la actualización de sesión y la autoridad del backend antes de usar pedidos reales.
4. **P1 para producción — Integración Chaski Food pendiente.** Ofertas/asignación actuales son simuladas. Falta el puente autorizado entre proyectos para pedidos reales, chat con cliente y consumo del tracking por el cliente. Las pruebas actuales acreditan los contratos locales y del servidor Rider, no un recorrido completo entre las dos apps.
5. **P2 — Condición de pedidos no pagados.** Existe `paidByCustomer`, pero no se ha definido completamente si un pedido no pagado representa cobro contra entrega, qué importe debe cobrarse al cliente ni su confirmación. La tarifa del repartidor no es el precio del pedido. Esta definición se consultará al desarrollar ese flujo.
6. **P2 — Modelos de IA sin integración real.** El laboratorio tiene 25 pruebas aprobadas y modelos con datos sintéticos; Android no los consume. Gemini sigue sin validación con proveedor habilitado. Los pesos/bonos de HU19 aún no están aprobados; se conserva la regla S/1/km y propina. El Excel original sigue titulando HU19 como análisis de evidencia, mientras el cliente la cambió a estimación del pago.
7. **P2 — Notificaciones e historial.** `NotificationsStore` es memoria de proceso. No hay historial durable de la bandeja ni push de respuestas de soporte acreditado en esta revisión. La recepción de ofertas minimizada usa su propio servicio; falta una prueba prolongada con ahorro de batería y distintos fabricantes.
8. **P2 — Modelo visual de Firestore antiguo.** El inventario conservado está fechado el 12/10/2026 y no incluye `deliveryPins` ni `settlements`. Los diagramas no deben exponerse como el esquema completo actual hasta actualizarlos. Tampoco se deduce que una colección esté ausente solo por no tener documentos en una consulta.
9. **P2 — Preparación para publicación.** Compilan debug y release; el release es `app-release-unsigned.apk`. Faltan firma y validación de publicación, revisión de requisitos vigentes de Play y pruebas representativas de versiones/dispositivos. No se cambiaron dependencias masivamente para eliminar avisos de Lint.

### Cobertura frente al backlog

| Historias | Estado que acredita esta revisión |
| --- | --- |
| HU01 | MVVM, UiState, ViewModel, Flow/coroutines y Room aplicados. El dominio conserva dependencias Android/Firebase en algunos contratos/modelos; no se declara arquitectura de dominio completamente independiente. |
| HU02–HU03 | Registro, corrección/rechazo, documentos y vinculación existentes revisados; transacciones y archivos privados probados en emuladores. Quedan las limitaciones operativas de cuenta indicadas arriba. |
| HU04–HU05 | Disponibilidad y estructura de notificaciones/zonas presentes; el catálogo local no equivale a un servicio real de demanda. Pendientes de notificaciones detallados arriba. |
| HU06–HU09 | Flujo simulado, identidad, geocercas, cotización, navegación externa y contrato de tracking conservados/probados. Distancias geográficas estimadas; no son rutas viales mínimas reales. |
| HU10 | Canales y borradores revisados; permisos y fases probados. Puente con cliente Food pendiente. Dictado real y login Google de las webs publicadas no se ejercitaron nuevamente en esta revisión. |
| HU11 | PIN solo para pedidos pagados, sin foto obligatoria, con prueba real de PIN erróneo/correcto y protección del secreto. |
| HU12–HU13 | Incidencia, cancelación previa al recojo, tickets y respuestas/cierre probados. Sigue abierto el cierre operativo del pedido tras una incidencia grave posterior al recojo. |
| HU14–HU16 | Persistencia por cuenta, cotización aceptada, cancelación S/0, liquidaciones manuales, dashboard y cola diferida acreditados por las pruebas descritas. No se promete restauración completa tras borrar datos o reinstalar. |
| HU17–HU19 | Laboratorio preparado y probado; integración y validación real pendientes. HU19 requiere actualizar su definición académica. |
| HU20 | Estabilización técnica avanzada; publicación todavía pendiente. |

### Evidencia final de ejecución

| Comprobación | Resultado |
| --- | --- |
| Android JVM | 102 aprobadas, sin fallos ni omisiones |
| Celular Samsung conectado | 17 aprobadas, sin omisiones, en la ronda final desbloqueada |
| Servidor: pruebas unitarias | 17 aprobadas |
| Integración local Auth/Firestore/Storage/Functions | 44 aprobadas, sin omisiones, tras ajustar la prueba autorizada |
| Laboratorio IA, ejecución mediante `ai/run.ps1 -Action Test` | 25 aprobadas; un aviso de deprecación del cliente de pruebas |
| Lint debug | Sin errores bloqueantes; 107 avisos, principalmente recursos sin uso y dependencias/herramientas |
| Compilación | Debug y release correctos; release sin firma de publicación |
| Webs de establecimiento/soporte | Sintaxis JS correcta y servicios/permisos cubiertos por integración; no se certifica de nuevo el intercambio desde sesión Google de Edge |

Una primera ronda del teléfono tuvo cuatro fallos de interfaz porque la pantalla se bloqueó: no había jerarquía Compose accesible. Se repitió desbloqueado y las 17 pruebas finales pasaron. No se eliminaron aserciones para obtener ese resultado.

Las pruebas del worker verificaron pérdida/restauración real de red y ausencia de eventos duplicados. El PIN se obtuvo solo para el pedido técnico aislado, sin imprimir el código; sus archivos temporales se retiraron. Los nuevos registros locales de pruebas de sincronización/PIN se limpian por su propio uid/orderId, sin limpiar el historial personal.

Se consultaron las reglas publicadas y coincidieron exactamente con las copias locales: Firestore `aeb2616e-233f-4713-8b3d-3445e5d55456`; Storage `80f5c9cf-4e7c-4fad-b53e-17ed441a6bfe`. No se desplegaron cambios ni se modificaron reglas de acceso. Las pruebas de integración se ejecutaron en emuladores Firebase, no contra las colecciones personales.

Límites de la verificación: no se probaron todas las combinaciones de dispositivo/Android, dictado de voz real, llegada física a todos los negocios del catálogo, correos reales de recuperación, ni un pedido real de Chaski Food. Tampoco se certifica una prueba de detención forzada del proceso con un pedido personal: se verificaron caché de perfil, reapertura de Room y recuperación de la cola.

**Siguiente prioridad recomendada:** completar la resolución de pedidos desde soporte después del recojo y el modelo operativo de cuentas. Hacerlo antes de añadir nuevas funciones de IA o declarar el backlog completo.

## Actualización posterior: funcionamiento offline y sincronización (HU16)

Revisados los criterios de PLANIFICACION, filas 103–109, para los pedidos simulados actuales. Se conserva el pedido/cola de Room por usuario; se recupera el perfil propio desde caché cuando falta red; se muestra el pendiente y su reintento; se propagan las confirmaciones del worker entre instancias de Room; y un pedido con error ya no bloquea los demás. El PIN pagado mantiene validación online con espera limitada y mensaje de recojo pendiente de sincronización.

Validación: 98 pruebas JVM y 14 en el celular aprobadas, sin omisiones. Incluyen pérdida real de Wi-Fi/datos y recuperación, ausencia de eventos duplicados, confirmación local, aislamiento de errores, perfil cacheado, migraciones y regresión de pedidos/ganancias. Alcance, trazabilidad y límites en [HU16_SINCRONIZACION.md](HU16_SINCRONIZACION.md). No se realizó una detención forzada del proceso con un pedido personal; se verificaron por separado el perfil sin red y la reapertura de Room. No se desplegaron servicios ni se modificó Jira.

## Actualización posterior: dashboard diario y semanal (HU15)

Implementado dentro de **Mis ganancias → Ingresos**, reutilizando los filtros Hoy / Esta semana y los periodos de calendario de Lima. Se conserva también mes y rango de fechas de HU14.

- Ganancias Chaski y propinas completas, sin sumar cancelaciones ni importes antiguos desconocidos.
- Entregas completadas y pedidos cancelados del periodo, clasificados por su fecha de entrega/cancelación; no por la fecha de aceptación.
- Promedio desde aceptación hasta entrega, exclusivamente para entregas con ambas fechas válidas. Se muestra cuántas entregas tienen tiempo disponible cuando faltan datos. Sin actividad se muestra cero; con entregas sin tiempos se muestra «No disponible».
- Gráfico con los mismos importes del resumen y fechas vacías en cero. Hasta 31 días se agrupa por día; rangos más largos se agrupan por mes. Se muestran hasta siete barras por tramo desplazable para mantener las etiquetas legibles, sin descartar el resto del periodo.
- Actualización por Flow de Room; el cambio de periodo actualiza cifras y gráfico juntos. Al volver a la pantalla se recalcula el periodo, incluso si cambió el día con la app en segundo plano.

Trazabilidad: `OrderRecord.acceptedAt` ya persistía en Room. `EarningsPolicy.record` lo conserva en el modelo de lectura; `ActivitySummary.from` calcula las métricas; `ActivityChart.points` agrupa por fecha; `EarningsViewModel` filtra; `EarningsUiState` expone el resumen; `ActivitySummaryCard` y `EarningsChartCard` lo presentan. No se añadió otra tabla, migración, API ni fuente duplicada. El mapeo de Room se ejecuta fuera del hilo principal.

Validación de HU15: seis pruebas JVM nuevas de métricas y periodos, más la regresión unitaria existente. La comprobación de dispositivo utiliza Room aislado y el repositorio real; no escribe pedidos ni pagos en Firebase. La prueba existente de reapertura de Room verifica también la duración conservada. Resultado: 96 pruebas JVM aprobadas y cuatro pruebas de dispositivo aprobadas (sin omisiones), incluida la actualización desde el repositorio real al cambiar Room y alternar Hoy / Esta semana. APK instalada en el celular conectado.

Esto cubre los criterios de HU15 del backlog revisado (PLANIFICACION, filas 97–102) para el flujo local de pedidos actual. No añade analítica de Chaski Food ni recuperación de historial completo tras reinstalar. La revisión integral de HU16 se documenta arriba. No se modificaron estados de Jira ni se desplegaron servicios.

## Actualización posterior: ganancias y liquidaciones (HU14)

Se sustituyeron los datos precargados/en memoria por historial de Room por usuario; se guarda la cotización aceptada, S/1 por km entre ambos trayectos y propina íntegra. Cancelaciones generan S/0. Hay periodos de calendario de Lima, rango de fechas y confirmaciones semanales manuales de Firebase, sin permisos de escritura de pagos desde Android. Los pedidos antiguos sin importe se identifican y excluyen de totales, sin inventarlos. Detalle, validaciones y límites en `HU14_GANANCIAS_LIQUIDACIONES.md`. La actualización de HU15 figura arriba. No se modificaron los estados de Jira. Las secciones de diagnóstico siguientes documentan el estado anterior a las correcciones.

## Corrección posterior: seguridad y entrega con PIN

La sección de hallazgos inferior conserva el diagnóstico anterior a corregir. Storage público quedó cerrado y verificado; las reglas locales se reconciliaron. La nueva regla del cliente sustituye el requisito de foto: solo pedidos pagados requieren PIN de cuatro dígitos generado y validado por servidor; ninguno exige foto. Se restauró geocerca, se eliminó la escritura directa/URL ficticia y se recuperaron las pruebas. Detalles y pruebas: `HU11_PIN_ENTREGA.md`. La actualización de HU14 se detalla arriba; HU15 se actualizó después, como se documenta arriba.

Código Android revisado: `main`, commit `b1226ad`. Jira se interpreta exclusivamente desde la captura del usuario: HU11/HU14 en Listo; HU15/HU16 en curso. No se consultó ni modificó Jira. Excel: `ChaskiRiders-backlogpropuesta (2).xlsx`, PLANIFICACION filas 71–131 y hoja REQUISITOS. Se respetan las decisiones de alcance: pedidos simulados, bicicleta/moto, navegación externa, HU19 cambiada a pago, S/1 por km en ambos trayectos y propina íntegra.

Esta entrega es una auditoría. No cambia lógica Android, reglas publicadas, datos remotos ni estados de Jira. Las pruebas de reglas se hicieron con una copia de producción en un emulador local, sin acceder a fotos de usuarios. El backend tiene trabajo local sin publicar en Git; no equivale al último commit remoto de ese repositorio.

## Dictamen

| Historia | Evidencia actual | Dictamen |
|---|---|---|
| HU11 Entrega | Cámara/previsualización, nota, campos en Room/worker | No debe considerarse cerrada: se puede entregar lejos del cliente, falta PIN/condiciones, la evidencia puede quedar solo en el teléfono y se reutiliza entre pedidos. |
| HU12 Incidencias | Código de categorías, cancelación previa al recojo y registro persistente conservado | Avance previo conservado; requiere regresión con el nuevo cierre. No ejecutada hoy porque las pruebas Android no compilan. |
| HU13 Soporte | Tickets, contexto, borradores, web y emergencia conservados | Implementación previa conservada. Intercambio Google de web publicada y notificaciones push siguen sin certificación nueva. |
| HU14 Ganancias | Pantalla, filtros, detalle y liquidaciones de muestra | Prototipo visual, incompleto funcionalmente: datos en memoria, sin aislamiento por usuario, propina incorrecta y pagos ficticios presentados como confirmados. |
| HU15 Dashboard | Gráfico de hasta seis pedidos dentro de Ganancias | Parcial; no constituye aún un dashboard diario/semanal con métricas operativas persistidas. |
| HU16 Offline | Room v3, acciones con ID estable, WorkManager y migraciones conservados | Base implementada, pero la nueva subida de evidencia y escritura directa rompen la coherencia del cierre. No hay regresión vigente aprobada. |
| HU17 Demanda | Modelo local entrenado con datos sintéticos | Prototipo independiente; no conectado a Android ni datos reales. |
| HU18 Asistente | Guías y conector Gemini desactivado | Preparado parcialmente; modo sin clave no usa IA, proveedor real no probado. |
| HU19 Pago inteligente | Modelo sintético de tiempo y fórmula S/1 por km | Prototipo independiente. IA no modifica dinero, bonos pendientes. Excel original aún describe análisis de fotos. |
| HU20 Publicación | Empaquetado debug | No certifica release firmado, instalación por Play, ficha, privacidad ni publicación. No se consultó Play Console. |

## Hallazgos prioritarios

### P0 — Storage público en producción

La versión publicada contiene `match /{path=**} { allow read, write: if true; }`. Permite acceso sin autenticación al bucket, incluyendo rutas con reglas específicas: los permisos coincidentes se combinan con OR. Contradice el archivo local, que termina en denegación. Confirmado por lectura de reglas, sin probar accesos a documentos/fotos privados.

Ruleset observado: `67393175-78e1-4b2f-88ed-dac83e36ad3f`, release `firebase.storage/chaski-rider.firebasestorage.app`. Prioridad: preparar permisos mínimos para evidencia por propietario/pedido y cerrar la regla general, verificando regresión de documentos/perfil. No sustituir por el archivo local sin añadir la ruta legítima de evidencias.

### P1 — Entrega sin geocerca efectiva

`LocalDemoOfferRepository.kt:86`: DELIVER perdió `OrderLocationRules.requireNear` respecto a la versión anterior. El ViewModel exige una posición disponible, pero no cercanía en esa rama. `OrdersScreen.kt:522` habilita por `isNearCustomer || isDemo`, y ambas rutas de navegación usan `isDemo = true`. Con foto, el flujo actual puede finalizar lejos del destino. Restaurar comprobación de dominio y eliminar el bypass en la ruta de trabajo.

### P1 — Evidencia ficticia o local aceptada como respaldo

`LocalDemoOfferRepository.kt:176` devuelve la URI local cuando la subida falla. No hay una cola de archivos que vuelva a subir esa foto. `:94` introduce una URL fija de ejemplo si no hay resultado; el ViewModel además convierte un URI nulo en el texto `"null"` (`OrdersViewModel.kt:147`). La aplicación no distingue foto capturada, subida pendiente y evidencia confirmada. No existe contrato de PIN ni obligatoriedad por pedido.

`OrdersViewModel` guarda una única foto/nota sin asociarlas a orderId/uid y no las limpia en RESET o aceptación. Un segundo pedido puede reutilizar la foto anterior; SavedStateHandle tampoco es un archivo durable de evidencia para reinstalación/borrado de caché. Capturas en cacheDir pueden desaparecer.

### P1 — Cierre con dos escritores y ganancia antes de persistir

`LocalDemoOfferRepository.kt:92` registra ganancias antes de guardar el pedido en Room. Si guardar falla o se repite DELIVER, se puede duplicar la ganancia: esa rama no rechaza un pedido ya entregado y `recordCompletedOrder` tampoco deduplica.

La escritura directa `:113` no espera confirmación y omite incremento de revisión, campos de fases previas y retirada de tracking. Las reglas actuales la rechazan en un registro existente por `revision > old.revision`. WorkManager es otro escritor, con un resultado diferente. Debe existir una única vía coordinada, con transacción local y sincronización idempotente.

La subida/direct write vuelve a consultar el usuario Firebase en mitad de una operación, en vez de conservar estrictamente el propietario inicial. Un cambio de sesión durante la subida puede dirigir intentos de escritura hacia otra cuenta. Validar el mismo uid antes/después de operaciones asíncronas.

### P1 — HU14 no conserva ganancias ni separa cuentas

`LocalEarningsRepository.kt:14`: MutableStateFlow sin Room ni fuente remota. Al reiniciar el proceso desaparecen los pedidos añadidos y se regeneran cinco ejemplos con fechas relativas al momento de inicio. El repositorio singleton no recibe uid: cambios de usuario comparten el historial en esa ejecución. No puede ser fuente económica del dashboard.

`AppContainer.kt:76–77`: divide total en 85 % base y 15 % propina, sustituyendo la propina original. Dos truncamientos también pueden perder un céntimo. No coincide con el precio ofrecido ni la decisión del cliente. `LocalDemoOfferRepository.kt:188` sigue usando S/0.80 por km de aproximación, S/1.20 por km de entrega, base y garantía; además calcula distancias geográficas, no viales. La tarifa nueva del laboratorio IA aún no está integrada.

### P1 — Pruebas de regresión no compilan

La tarea `testDebugUnitTest assembleDebug assembleDebugAndroidTest --offline` falló en compilación de pruebas. `OrdersViewModelTest.kt:46` y `DemoOrdersDeviceTest.kt:168` pasan LocationRepository como tercer argumento, ahora ocupado por SavedStateHandle. Los dobles de OfferRepository en `OrderSearchEngineTest.kt:26` y `OrdersViewModelTest.kt:36` conservan la firma anterior sin evidencia/nota.

Esto no demuestra que todas las funciones de la app fallen, pero impide aceptar las 80 pruebas antiguas como evidencia del commit actual. La app principal sí llegó a empaquetarse; no se instaló ese APK sobre el celular durante esta auditoría.

### P2 — Fechas, liquidaciones y dashboard incoherentes

- Hoy filtra últimas 24 h, semana últimos siete días y mes devuelve todo (`LocalEarningsRepository.kt:35–37`). No son periodos de calendario ni un rango personalizado; también se aceptarían fechas futuras.
- Liquidaciones: dos registros fijos, importes no derivados de entregas, fechas de pago recalculadas en cada consulta. La UI muestra `Pagado a cuenta final 4321` sin tener esa información (`EarningsScreen.kt:288`) y no presenta paidAt.
- El total de pantalla sí suma los registros visibles, pero esa coherencia interna no valida su procedencia ni la propina.
- `EarningsChartCard.kt:37` toma seis pedidos por comercio; no agrupa por horas/días ni informa que omite el resto. Faltan cancelaciones y tiempo promedio. Los ejemplos preinsertados impiden comprobar el estado real de cero actividad de una cuenta nueva.
- EarningsViewModel lanza consultas sin manejo de errores/cancelación y el repositorio no expone un flujo de cambios. Una implementación remota futura podría dejar el indicador cargando o presentar una respuesta de un filtro anterior.

### P1 — Reglas locales diferentes de producción

Firestore publicado: `aa77ee7f-4556-48cd-b417-b6d88df74496`; sí incluye evidencePhotoUrl/deliveryNote. El archivo local sigue excluyéndolos mediante hasOnly. Un despliegue local completo volvería a rechazar esos campos.

Las reglas publicadas permiten una URI `content://...` como evidencia y no exigen PIN/foto según un contrato del pedido. Añadir nombres a hasOnly no valida que haya un objeto real en Storage. Mantener una definición versionada y probada, sin debilitar acceso para conseguir que una subida funcione.

## Criterios del Excel

| Filas | Estado |
|---|---|
| 71 GPS destino | Regresión: se consulta ubicación, se omite validación de cercanía en dominio y se permite bypass demo. |
| 72 y 75 PIN/foto condicionales | Falta contrato requiresPin/requiresPhoto y validación final fuera de la UI. |
| 73 cámara/previsualización | Presente; falta prueba vigente por fallo de compilación de tests. |
| 74 foto solo de su pedido | No garantizado: URI global del ViewModel, sin reset por pedido y sin confirmación de subida. |
| 76 cierre/hora/tracking/ganancia | Hora/estado y worker existen; doble escritor y ganancia volátil impiden cierre coherente. |
| 77 disponibilidad posterior | Flujo previo conservado; pendiente regresión de cierre completa. |
| 78–89 incidencias/soporte | Funciones previas conservadas; no se ejecutó su regresión Android hoy. |
| 90–92 ganancia/desglose/propina | UI presente; persistencia ausente y propina incorrecta. |
| 93–94 fechas/totales | Filtros temporales incorrectos; suma de visibles presente sobre datos no fiables. |
| 95–96 liquidaciones | Ejemplos fijos, sin correspondencia ni persistencia de pagos. |
| 97–102 dashboard | Gráfico parcial; faltan agrupación diaria/semanal, métricas y estado vacío basado en cuenta real. |
| 103–109 offline | Base Room/WorkManager presente. Evidencia fuera de la cola; regresión de pruebas pendiente. |
| 110–119 IA demanda/asistente | Laboratorio independiente; faltan integración y validación con datos/proveedor reales. |
| 120–124 HU19 original | Sustituida por decisión del cliente. Actualizar backlog académico/Jira para evitar evaluar fotos como IA pendiente. |
| 125–131 estabilización/Play | No verificadas; pruebas Android bloqueadas y debug no acredita publicación. |

## Orden de corrección e implementación

1. Seguridad: eliminar acceso público general de Storage, preparando primero reglas específicas y pruebas por usuario/pedido/tipo/tamaño. Reconciliar las reglas locales con las vigentes.
2. Recuperar compilación de pruebas actualizando firmas y usando parámetros nombrados. Añadir regresiones que fallen con entrega lejana, foto de otro pedido y doble confirmación. No debilitar aserciones anteriores para que pasen.
3. HU11: contrato de requisitos de entrega; geocerca en dominio; PIN si aplica; foto ligada a uid/orderId; persistencia durable y cola de subida idempotente; quitar URL ficticia y escritura directa.
4. HU14: persistir cotización aceptada y ganancia por uid/orderId en la transacción de cierre; conservar propina original y desglose. No recalcular pagos históricos con la tarifa vigente. Datos antiguos sin cotización: mostrar no disponible, no inventar importes.
5. Liquidaciones: definir con el cliente periodo y quién confirma un pago simulado. Android solo consulta; no inventa transferencias ni cuentas. Las liquidaciones deben referenciar entregas para no pagar dos veces.
6. HU15: derivar métricas exclusivamente de los mismos registros persistidos; calendario America/Lima, rangos consistentes, cancelaciones, duración definida y agrupaciones por hora/día. Recalcular al cambiar periodo y probar cuenta vacía.
7. HU16: probar desde aceptación hasta entrega con/sin red, cierre de proceso, cambio de cuenta y subida interrumpida; verificar que se confirmen acciones y archivos sin duplicados.
8. Integrar IA después de estabilizar su fuente de datos y política de bonos. Definir proveedor de rutas/clima y acceso Gemini antes de consumir servicios externos. HU20 al cerrar regresión, release y publicación.

## Verificación ejecutada

- Revisión estática de código actualizado y contraste con Excel/captura.
- Intento de compilación/JVM/instrumentación: fallaron las compilaciones de pruebas descritas. No se ejecutaron pruebas del celular del commit actual.
- Lectura de reglas VIGENTES Firestore y Storage mediante sesión CLI autorizada; no modificación de permisos ni acceso a datos de repartidores.
- Tres comprobaciones locales con copia de reglas publicadas: rechazo de escritura directa sin revisión; aceptación de entrega sin campos PIN/foto; aceptación de URI de dispositivo como evidencia. Las tres pasaron, confirmando esas conductas actuales, no una certificación de HU11.
- Laboratorio IA: 25 pruebas aprobadas, con aviso de deprecación del cliente de pruebas HTTP. Sin llamadas reales a Gemini.

No corresponde marcar el sprint como cerrado. La siguiente prioridad es seguridad y entrega; ganancias/dashboard deben construirse sobre registros fiables y aislados por usuario.
