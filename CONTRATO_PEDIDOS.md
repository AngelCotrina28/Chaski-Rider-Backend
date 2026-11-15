# Pedidos Chaski Food → Chaski Rider

Estado: propuesta para acordar con Chaski Food. No se presupone ningún endpoint existente de Food.
La primera entrega implementa una demostración aislada de HU07; HU05, HU08 y HU09 siguen pendientes.

## Reglas acordadas

- Oferta individual, 45 segundos según reloj del servidor. Aceptar o rechazar explícitamente.
- Hasta tres pedidos de la misma tienda, incluyendo adicionales después de aceptar el primero y antes del recojo.
- El tramo repartidor → tienda se cobra una vez. Entregas: orden que minimice la distancia de la ruta conjunta abierta (sin regreso a la tienda).
- S/1 por km para bicicleta y moto. Distancia cotizada, nunca distancia efectivamente recorrida.
- El servidor cotiza. Moneda PEN, importes enteros en céntimos. Cada concepto se redondea al céntimo más próximo; total = suma de conceptos visibles.
- Oferta adicional: mostrar diferencia y nuevo total. Rechazar/vencer conserva el lote y pago anteriores. El monto garantizado jamás disminuye; cualquier ajuste se muestra por separado.
- Llegada: botón «Llegué» a ≤100 m; allí empieza la espera. Pendiente HU08.
- Tracking: continúa con pantalla apagada/otra app; solo cliente autorizado de Food durante su pedido; termina al completar/cancelar. Pendiente HU09.

## Integración propuesta entre servidores

Food deberá publicar o entregar de forma autenticada un evento de pedido listo para asignación con:

```json
{
  "eventId": "identificador-idempotente",
  "orderId": "identificador-estable",
  "merchant": { "id": "tienda", "name": "Nombre", "latitude": -12.0, "longitude": -77.0, "address": "Dirección" },
  "delivery": { "latitude": -12.01, "longitude": -77.01, "approximateAddress": "Zona visible antes de aceptar" },
  "customerReference": "identificador-opaco-del-cliente",
  "readyAt": "fecha-UTC-opcional",
  "knownTipCents": 0,
  "currency": "PEN"
}
```

Pendiente acordar autenticación servidor-servidor, URLs, reintentos, anulaciones, disponibilidad del pedido y confirmación de asignación. Nunca aceptar precios, identidad de repartidor o coordenadas privilegiadas sin validarlos en el servidor. No enviar secretos de Food en la app.

Rider seleccionará un repartidor disponible, consultará un proveedor real de rutas compatible con su vehículo y persistirá una cotización inmutable con versión, fecha de vencimiento y recorrido. El móvil solo representa la cotización y solicita una decisión.

Al aceptar: transacción sobre oferta, lote y asignación; verificar identidad, aprobación, disponibilidad, vencimiento, misma tienda, cupo y recojo. Idempotencia persistente por `requestId`. Una respuesta perdida se resuelve consultando estado, sin asumir rechazo ni duplicar asignación. Conflicto HTTP 409; sesión inválida 401; sin autorización 403; indisponibilidad 503. La asignación Food↔Rider requiere confirmación/reconciliación entre servidores para evitar doble asignación.

FCM dirigido a los dispositivos del repartidor notificará solo un identificador opaco de oferta. Al abrir, el móvil vuelve a consultar el estado autenticado. No usar el topic general `riders` para ofertas individuales. Definir expiración/TTL acorde a la oferta y evitar reanunciar ofertas vencidas. El backend debe conservar el estado aunque FCM se demore o no llegue.

Para tracking, Food necesitará un endpoint autenticado que verifique que el cliente es dueño del pedido y que el estado admite seguimiento. No publicar ubicaciones en topics o colecciones públicas. Contrato de tracking, retención y frecuencia pendientes para HU09.

## Demostración implementada

`POST https://us-central1-chaski-rider.cloudfunctions.net/riderOfferDemo`

Header `Authorization: Bearer <Firebase ID token>`. Solo perfiles aprobados, habilitados y con foto. El UID procede del token; nunca del cuerpo.

```json
{ "action": "offer", "requestId": "UUID" }
```

Acciones: `state`, `offer`, `accept`, `reject`, `pickup`, `reset`. Aceptar/rechazar requieren `offerId`; mutaciones requieren `requestId`. La respuesta incluye `serverTime` (epoch ms), `revision`, `pickedUp`, `merchant`, `batch` y `offer` (nullable). Oferta: `id`, `revision`, `expiresAt`, `quote`. Cotización: paradas en orden, `approachMeters`, `deliveryMeters`, `durationSeconds`, `approachCents`, `deliveryCents`, `guaranteeCents`, `totalCents`, `additionalCents`, `currency`, `path`.

- Colección privada `riderOfferDemos/{uid}`. Reglas catchall impiden acceso directo. No afecta pedidos reales, perfil, disponibilidad ni pagos.
- Matriz de distancias **sintética**, posición inicial ficticia y líneas entre marcadores. Se comparan todas las permutaciones (hasta seis), sin vuelta al local. No es navegación vial real ni estimación Maps. No se habilitó Routes API.
- 45 segundos controlados dentro de la transacción. El móvil usa reloj monótono y descuenta el viaje de red conservadoramente; una petición lenta puede mostrar menos segundos. El servidor decide si acepta.
- Consulta de estado elimina oferta vencida sin perder el lote. No hay proceso de despacho real ni tareas programadas.
- Historial de idempotencia acotado a 50 peticiones y 30 decisiones por usuario; reset lo reinicia. No reutilizar este almacenamiento de demo para pagos/producción.
- `pickup` simula exclusivamente el bloqueo de nuevas ofertas; no valida llegada, geocerca ni entrega.
- Notificación local con sonido sujeto a permisos y configuración Android. La opción de 5 s funciona mientras el proceso vive; **no sustituye FCM y no garantiza aviso con el proceso finalizado**.
- Entrada visual únicamente en builds DEBUG. Esto no es una restricción de acceso al servidor: el endpoint admite a cualquier repartidor aprobado de este proyecto para su propia demo.

## Validación de esta entrega

Sin pruebas automáticas ni registros creados por el agente, conforme a la indicación del propietario. Compilación Kotlin/recursos y comprobación de sintaxis JavaScript. Validación visual y funcional manual pendiente en el dispositivo del usuario.
