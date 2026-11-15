# Soporte contextual (HU12/HU13)

Portal: https://chaski-rider-soporte.web.app . Entrar con Google: `chaskirider@gmail.com`. Permiso independiente `supportOperator: true`, comprobado por `supportDesk` en servidor. El chat de establecimientos conserva su propio permiso y sitio.

## Flujo

Android registra las incidencias con categoría, descripción, fecha y estado del pedido. Antes del recojo, cancelar requiere motivo y confirmación, libera el pedido y conserva su historial. Después del recojo no permite cancelar directamente: mantiene el pedido y dirige a soporte. Room conserva el evento; WorkManager lo sincroniza con un ID estable en `riders/{uid}/deliveryRecords/{orderId}/incidents/{incidentId}`. La cancelación y su evento se publican en la misma transacción.

El ticket está en `riders/{uid}/supportTickets/{ticketId}`. Su contexto incluye pedido, estado en el momento de abrir el caso, `problemId` y categoría original. Respuestas en `messages`, con `sender: RIDER` o `SUPPORT`, descripción y timestamp. Cerrar el caso no cambia el pedido. La app bloquea respuestas nuevas cuando el caso está cerrado.

Seguridad y emergencia ofrece orientación, confirmación para consultar y adjuntar ubicación y revisión de la descripción antes de enviar el caso urgente. Si no consigue una posición reciente, permite describir dónde está el repartidor sin inventar coordenadas. La ubicación es una captura puntual y muestra su fecha; no es seguimiento continuo. Este canal no llama a emergencias ni garantiza atención inmediata.

La web muestra los 50 casos más recientes con filtros abiertos, urgentes, cerrados y todos. Carga los últimos 100 mensajes; informa el límite. Consulta conversaciones cada cinco segundos y casos cada treinta mientras está visible. Texto mediante `textContent`; borradores de respuesta en sessionStorage aislados por operador/caso y borrados al salir. No accede a perfiles, datos bancarios, chats del cliente o tracking. La ubicación visible es solo la adjunta por el repartidor al caso.

## Despliegue del 28/10/2026

Se añadió únicamente soporte e incidencias a las reglas publicadas, preservando registro, pedidos, tracking y chat. Ruleset verificado: `95d50a1a-26f4-4aef-ab2a-86a089c822ba`. La función nueva `supportDesk`, el sitio separado y el índice de grupo `supportTickets.createdAt DESC` están publicados. Las funciones existentes y Storage no se actualizaron.

Pasaron 80 pruebas JVM, 12 pruebas del servidor/reglas, y ocho pruebas en celular (cuatro de pedidos/Room, dos de soporte UI/Room, una de sincronización real con incidencia y pérdida de red, y una de ticket real con respuesta/cierre controlados desde Firebase). La web local permitió responder y cerrar un caso. Producción verificó Hosting, configuración, índice, claim y rechazo anónimo.

El inicio con Google y envío desde la web publicada requieren aún comprobación de la sesión del operador. La prueba real Android utilizó una respuesta técnica controlada en Firestore; la web se probó por separado contra emuladores. La opción local de pruebas exige localhost y `?emulator=1`, se conecta exclusivamente al proyecto demo y no permite acceso en producción.

No se implementaron notificaciones push de respuestas ni resolución administrativa del pedido. Los casos se actualizan al consultar la app; cerrar un caso nunca entrega/cancela automáticamente. HU11, proceso económico e integración con Chaski Food quedan fuera de esta entrega.
