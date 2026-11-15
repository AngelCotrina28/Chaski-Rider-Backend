# Prueba manual de soporte

Actualización 28/10/2026: soporte e incidencias ya tienen reglas publicadas y verificadas. Existe además la web separada `https://chaski-rider-soporte.web.app`, habilitada para `chaskirider@gmail.com`. El flujo vigente y la validación están en `support-web/README.md`. Las instrucciones de publicación pendiente que siguen son históricas; no reemplazar las reglas completas locales sobre producción.

Esta entrega implementa únicamente el acceso que necesita Android a sus tickets. No crea una consola ni cambia el proceso manual de aprobación de repartidores.

## Publicación pendiente

El bloque nuevo está en `firestore.rules`, dentro de `match /riders/{uid}`, como `match /supportTickets/{ticketId}`. Incluye los validadores y el acceso a `messages`.

Antes de probar con el proyecto real, integrar ese bloque en las reglas desplegadas y publicarlo. Este repositorio tiene otros cambios anteriores pendientes en las reglas: revisar antes de reemplazar el archivo desplegado completo. Las pruebas del emulador no publican reglas ni escriben datos reales.

Las reglas permiten a un usuario autenticado crear y leer sus propios tickets, y crear mensajes `RIDER` solo en tickets abiertos. Impiden leer tickets ajenos, cambiar el estado desde Android, borrar o modificar el historial, y escribir como `SUPPORT`. La consola de Firebase usa los permisos IAM del administrador, fuera de las credenciales del repartidor.

## Crear y responder

1. En Android, abrir Ayuda y soporte, seleccionar un tema y crear un ticket con conexión.
2. En Firestore, abrir `riders/{UID}/supportTickets/{ticketId}`. El documento contiene:
   - `topic` y `category`: códigos del tema y su categoría.
   - `body`: descripción inicial del repartidor.
   - `status`: `OPEN` o `CLOSED`.
   - `createdAt`: timestamp del servidor.
   - `order`: contexto del pedido, o `null` si no corresponde.
3. Dentro de ese documento, crear la subcolección `messages`. Añadir un documento con ID automático y estos campos:

| Campo | Tipo | Valor de ejemplo |
| --- | --- | --- |
| `sender` | string | `SUPPORT` |
| `body` | string | `Recibimos tu consulta. Confirma los datos del destino.` |
| `createdAt` | timestamp | Fecha y hora actual |

La fecha debe ser un **timestamp**, no texto. `sender` debe escribirse exactamente `SUPPORT`; la app usa ese campo para presentar al remitente. No se debe modificar la descripción inicial para responder.

4. Mantener el ticket abierto para que el repartidor pueda añadir información. Para finalizar la atención, cambiar el `status` del documento principal a `CLOSED`; la conversación queda visible y la app impide nuevas respuestas.

Cerrar un ticket no equivale a cancelar o entregar el pedido y no modifica el registro del repartidor. Los pedidos son una simulación local; el contexto sirve para la consulta y no es una asignación operativa validada por el servidor. No hay acciones administrativas automáticas sobre esos pedidos en esta entrega.

## Pruebas aisladas

`functions/integration/support.test.js` requiere el emulador de Firestore con el proyecto `demo-chaski-rider`. Cubre aislamiento, permisos, validación de campos, respuestas manuales, cierre y reintentos sin duplicados. No ejecutar contra un proyecto real.
