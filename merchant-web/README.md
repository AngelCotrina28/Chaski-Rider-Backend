# Portal del establecimiento

Publicado en https://chaski-rider-establecimientos.web.app . Entrar con Google usando `chaskirider@gmail.com`.

Esta única cuenta representa a los negocios simulados. El servidor exige el claim `merchantChatOperator: true`; ser usuario de Rider no concede acceso. No introducir contraseñas en archivos ni compartirlas para probar.

## Uso

1. Aceptar un pedido en Android y abrir su chat del establecimiento.
2. Enviar un mensaje desde el repartidor.
3. En la web, entrar con la cuenta habilitada, seleccionar el pedido y responder.
4. Verificar la respuesta en Android. La web consulta mensajes cada cinco segundos y pedidos cada treinta segundos mientras está visible.
5. Tras recoger el pedido, el historial permanece disponible y el servidor impide nuevas respuestas del negocio.

La lista muestra los treinta registros actualizados más recientemente. El chat carga los cien mensajes más recientes. La web no crea pedidos, cambia etapas ni accede al chat del cliente, soporte, ubicación o datos bancarios. La integración con Chaski Food sigue pendiente.

## Implementación

- `public/app.js`: interfaz, Google Auth, borradores de sesión y llamadas al servidor.
- `../functions/merchant-chat.js`: callable desplegada `merchantChat`, región `us-central1`.
- `../functions/merchant-chat-core.js`: autorización, resumen de pedidos, lectura y envío idempotente.
- Mensajes: `riders/{riderId}/deliveryRecords/{orderId}/chats/MERCHANT/messages/{messageId}`.
- Se permiten respuestas nuevas en `ACCEPTED` y `AT_MERCHANT` únicamente.
- Hosting tiene un sitio propio y el índice de grupo `deliveryRecords.updatedAt DESC` está habilitado.

## Validación del 27 de octubre de 2026

Pasaron tres pruebas unitarias y tres de integración del servidor. En el navegador local con Firebase Emulator se verificaron entrada, respuesta y lectura tras el recojo. En el celular se comprobó que una cuenta Rider sin el permiso operador recibe rechazo del servicio real. La publicación, configuración, índice y rechazo anónimo también se verificaron en producción.

El inicio real con Google y el intercambio completo web publicada/Android quedan para la comprobación manual del propietario; la ventana de Google no pudo completarse en el navegador automatizado. La entrada alternativa del emulador solo se activa en localhost con `?emulator=1` y no habilita acceso en producción.
