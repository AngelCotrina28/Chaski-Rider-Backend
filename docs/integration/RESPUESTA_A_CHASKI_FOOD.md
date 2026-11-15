# Respuesta de Chaski Rider a la entrega de Chaski Food

Fecha: 08/11/2026  
Referencia: `ENTREGA_PRIVADA_CHASKI_RIDER.md`, contrato versión 1.  
Destinatarios: equipo de Chaski Food y su asistente de desarrollo.

Este documento recoge las decisiones actuales del responsable de Rider. Actualiza la propuesta anterior: aceptamos recepción por GET y recepción del código por JSON; no solicitamos un endpoint de validación del código en Food ni exigimos que Food implemente los procesos internos de deuda de Rider. El mecanismo de validación en Rider se acordará más adelante.

Las rutas nuevas de chat y los campos sugeridos aquí son propuestas para coordinar, no endpoints que afirmemos que ya existen. Este archivo no contiene credenciales y no implica que la integración ya se haya implementado.

## 1. Autenticación: aceptamos el acceso privado entre backends

Estamos de acuerdo con la arquitectura de su entrega:

```text
App Android Rider
    -> backend Rider, con la sesión del repartidor
    -> API privada Food, con identidad de servicio de Rider

App Food
    -> backend Food, con la sesión de su cliente
```

Android seguirá comunicándose con nuestro backend. No incorporaremos una clave JSON de cuenta de servicio ni un token OIDC fijo en el APK.

La cuenta dedicada propuesta para invocar Food es:

```text
chaski-food-client@chaski-rider.iam.gserviceaccount.com
```

**Es un nombre propuesto: todavía no se ha creado ni se ha autorizado.** Cuando exista, Rider comunicará el correo real para que Food le conceda el permiso de invocación sobre su API. No enviaremos claves privadas.

La cuenta se utilizará en el servicio puente que consuma Food. No supone cambiar indiscriminadamente la identidad de todas las funciones actuales de Rider.

### Aclaración para el responsable de Rider

Ese correo no es una cuenta de Gmail, no tiene bandeja de entrada y no hay que crearle una contraseña. Es el identificador de una cuenta de servicio de Google Cloud: representa al programa que llama a Food.

Food autoriza esa identidad concreta. Después, el programa obtiene automáticamente tokens temporales para realizar las llamadas. No hay que iniciar sesión con ese correo desde el celular ni copiar tokens manualmente.

El ejemplo de la guía `chaski-food-client@PROYECTO_RIDER.iam.gserviceaccount.com` lleva un marcador de posición. Nuestro proyecto es `chaski-rider`, de ahí el nombre propuesto de arriba.

## 2. Recepción por GET: aceptamos su propuesta

No necesitamos que Food empuje el pedido mediante un POST a Rider. Podemos consumir la API que entregaron:

```http
GET /integration/v1/orders?limit=20
```

La consulta se realizará desde nuestro backend, con la identidad autorizada. No desde cada celular contra Food.

Aceptamos como alcance de esta primera entrega que aparezcan pedidos:

- listos para recoger: `READY_FOR_PICKUP`;
- con el pago simulado confirmado según su versión actual;
- sin una asignación vigente.

Una lista vacía con HTTP 200 es una respuesta normal. Rider conservará el `orderId` original de Food y no creará un identificador diferente para representar el mismo pedido externo.

### Responsabilidades

- **Food:** publicar los pedidos disponibles y devolver el snapshot operativo completo.
- **Rider:** consultar, guardar, seleccionar candidatos, mostrar la oferta y procesar la decisión del repartidor.
- **Rider:** registrar su asignación y comunicarla mediante `ASSIGNMENT_ACCEPTED`.
- **Food:** persistir el evento y reflejarlo en el pedido y la pantalla del cliente.

Food no debe seleccionar repartidores. Su ACK confirma la recepción y aplicación del evento; no es una decisión de despacho.

Si dos solicitudes intentan asignar el mismo pedido, ambos backends deben preservar una única asignación vigente y resolver el conflicto explícitamente. Una respuesta perdida no autoriza crear otra asignación.

## 3. Datos del pedido: aceptamos el JSON completo

Food puede entregar todos los datos operativos en el snapshot desde el inicio. No solicitamos respuestas distintas para cada fase.

Los grupos de su entrega son adecuados para preparar un adaptador:

| Grupo | Datos que Rider necesita |
|---|---|
| Identidad | `schemaVersion`, `orderId`, estado actual. |
| Cliente | ID, nombre para mostrar, teléfono, dirección, referencia, instrucciones y coordenadas. |
| Local | ID, nombre, teléfono, dirección, instrucciones y coordenadas. |
| Productos | ID, nombre y cantidad. No exigimos precios individuales para el flujo de reparto. |
| Importes | Subtotal, envío, propina, total y moneda, expresados en enteros. |
| Pago | Modalidad, método y estado, distinguiendo simulación cuando corresponda. |
| Código | Código de entrega de cuatro dígitos como string, cuando corresponda. |
| Logística | Asignación vigente, versión, última secuencia y fase para reconciliación. |

Podemos adaptar `amounts.*Minor` a nuestros modelos internos. No es necesario cambiar esos nombres a `*Cents`: ambas convenciones representan céntimos cuando `currency = PEN`.

El backend Rider controlará qué repartidor puede acceder al pedido. No se distribuirán los datos completos de todos los clientes a todos los repartidores que estén conectados.

### Snapshot de reconciliación que necesitamos confirmar

Aceptamos:

```http
GET /integration/v1/orders/{orderId}
```

Necesitamos un ejemplo completo de su respuesta con información logística vigente. Como mínimo debe permitir conocer:

- asignación actual o ausencia de asignación;
- ID y versión de la asignación;
- repartidor asignado;
- última `eventSequence` aplicada;
- fase logística y resultado final, si existe;
- estado de pago vigente.

Si estos datos ya están dentro de `logistics` con otros nombres, envíennos un ejemplo exacto. Rider hará el mapeo correspondiente; no necesitamos que renombren campos sin motivo.

## 4. Código: Food lo entrega y Rider se encargará de validarlo

La decisión actual sustituye la propuesta anterior de validarlo en Food:

1. Food genera el código una sola vez para el pedido al que corresponda.
2. Food muestra el código al cliente.
3. Food lo incluye en el JSON privado que consulta el backend Rider.
4. En la interfaz del repartidor se muestra el campo de cuatro dígitos para introducir el código que le comunica el cliente.
5. Rider se encargará de la validación. La ubicación de esa comprobación y su mecanismo concreto se acordarán posteriormente.

**No estamos solicitando a Food un endpoint de validación automática en esta versión.** Tampoco damos por decidido todavía si la comparación se realizará en Android, en nuestro backend o mediante otra implementación dentro de Rider.

### Formato y semántica

```json
{
  "pickupCode": "0427"
}
```

- Podemos mapear el nombre `pickupCode` que ya usan, siempre que confirmen que es el código que el cliente comunica para la **entrega final**.
- No lo interpretaremos como código de recojo del establecimiento.
- No se generará un segundo código en Rider para el mismo propósito.
- Debe llegar como string de exactamente cuatro dígitos, para conservar ceros iniciales.
- No se mostrará el código esperado como pista al repartidor ni se incluirá en logs.
- Su presencia en el JSON no demuestra que ya se haya verificado.
- Una reasignación anterior al recojo conserva el mismo código del pedido.
- El repartidor anterior no debe poder completar el pedido después de perder su asignación, aunque haya conocido el código.

Los límites de intentos y el bloqueo también forman parte del mecanismo que Rider deberá concretar. No deben presentarse como una funcionalidad ya implementada por Food.

## 5. Modalidades de pago de Rider

La regla de negocio confirmada es la siguiente:

| Modalidad | Método | Quién recibe el dinero del cliente | ¿Exige código de entrega? |
|---|---|---|---|
| Pago anticipado | Tarjeta | Food o su proveedor de pagos, antes del reparto. | Sí, con el cobro confirmado. |
| Cobro contra entrega | Efectivo | El repartidor. | No. |
| Cobro contra entrega | Yape | El repartidor. | No. |
| Cobro contra entrega | Plin | El repartidor. | No. |

**Yape o Plin al repartidor son cobros contra entrega, aunque el medio sea digital. No equivalen a una tarjeta prepagada en Food.**

Después de recibir un pago contra entrega, ese pedido puede quedar con estado de pago `PAID`, pero sigue sin exigir código. La condición no puede depender exclusivamente de `payment.status` o del booleano `paidByCustomer`.

La regla para los pedidos reales será:

```text
requiereCodigo = pago anticipado
                 Y método tarjeta
                 Y cobro confirmado
```

### Datos que necesitamos que Food distinga

Propuesta para la evolución del esquema:

```json
{
  "payment": {
    "flow": "COLLECT_ON_DELIVERY",
    "method": "YAPE",
    "status": "PENDING"
  }
}
```

```json
{
  "payment": {
    "flow": "PREPAID",
    "method": "CARD",
    "status": "PAID"
  }
}
```

Los nombres exactos pueden adaptarse, pero la semántica debe ser inequívoca. Una tarjeta cuyo cobro no se confirmó no debe llegar como `PAID`.

### Alcance actual de Food: pago simulado

Su entrega usa:

```json
{
  "payment": {
    "flow": "PREPAID_SIMULATION",
    "method": "SIMULATED",
    "status": "PAID"
  }
}
```

Podemos comenzar las pruebas logísticas con esa modalidad. Necesitamos identificar expresamente qué escenario representa para probar el código; no la presentaremos como una transacción real con tarjeta ni usaremos `PAID` para inferir por sí solo el método.

La versión actual, que lista únicamente pedidos con pago simulado confirmado, no representa todavía todas las modalidades que Rider deberá manejar. Si contra entrega queda para una fase posterior, debe indicarse como alcance y no como funcionalidad ya resuelta.

## 6. Cobros y deuda: separación de responsabilidades

### Procesos internos de Rider

Cuando el cliente paga al repartidor, Rider deberá tratar internamente:

- confirmación de dinero recibido;
- método utilizado: efectivo, Yape o Plin;
- deuda del repartidor hacia la plataforma Rider por el dinero que corresponde remitir;
- separación de su propina y ganancia;
- regularización y conciliación mediante el proceso administrativo que Rider defina.

**No solicitamos que Food implemente ese libro de deuda ni que adapte su API a nuestra forma de liquidarlo.** La administración de esa deuda tampoco tiene por qué resolverse completamente dentro de la app Android: puede involucrar procesos de nuestro backend y administración.

### Información que sí afecta a la integración

Rider necesita que el pedido indique correctamente cuánto está pagado y cuánto debe cobrar al cliente, con la propina identificada. Si las modalidades futuras requieren distinguir importe pendiente, propina y total, acordaremos esos campos sin trasladarles nuestro sistema de deuda.

Para un pedido prepagado por tarjeta, el repartidor no cobra nuevamente al cliente. Para contra entrega, registrar una recepción de dinero no debe confundirse con finalizar exitosamente el reparto ni con crear un PIN.

No exigimos un endpoint financiero adicional a Food para arrancar la integración logística actual. Si más adelante necesitan reflejar un cobro contra entrega en su pantalla, acordaremos el evento mínimo de pago correspondiente; no enviaremos campos nuevos no admitidos por su versión actual.

### Deuda del cliente en Food

Si Food decide gestionar una deuda del cliente por una incidencia, ese proceso y su interfaz pertenecen a Food. **No condicionamos la integración logística de Rider a que lo implementen.**

Rider informará el resultado del pedido y su motivo. No solicitamos en esta entrega un módulo de deuda del cliente, ni afirmamos que Food lo tenga. Cualquier política comercial o proceso de recuperación que Food adopte queda bajo su responsabilidad.

## 7. Estados, liberación y tracking: aceptamos su base

Aceptamos el uso de:

```http
POST /integration/v1/rider-events
PUT /integration/v1/orders/{orderId}/tracking
```

También aceptamos las siguientes reglas de su contrato:

- `eventId` estable por hecho y conservado en reintentos.
- `eventSequence` consecutiva por pedido, incluso entre reasignaciones.
- `assignment.version` aumenta cuando cambia el repartidor.
- Nueva asignación con otro ID.
- `ASSIGNMENT_RELEASED` libera antes del recojo, sin cancelar la compra ni regenerar el código.
- Solo `ASSIGNMENT_ACCEPTED` lleva el objeto `rider`; los otros eventos envían `rider: null`.
- Campos no aplicables explícitamente en `null`, conforme a su esquema.
- Tracking posterior a `PICKED_UP`, con asignación vigente y secuencia propia.
- Una muestra antigua no reemplaza a una nueva.
- `COMPLETED_SUCCESSFULLY` y `COMPLETED_UNSUCCESSFULLY` tienen resultados distintos.

Nuestro backend traducirá sus estados a nuestros modelos internos. No exigimos que cambien los nombres de sus enums para copiar los nuestros.

### Cliente ausente y finalización no exitosa

Cuando corresponda al protocolo de soporte:

```json
{
  "eventType": "COMPLETED_UNSUCCESSFULLY",
  "status": "COMPLETED",
  "reason": "CUSTOMER_UNREACHABLE",
  "deliveryOutcome": "UNSUCCESSFUL"
}
```

Este fragmento se envía dentro de la envoltura completa que exige su API, con `schemaVersion`, `eventId`, `eventSequence`, `occurredAt`, `orderId`, `assignment` y `rider: null`.

El pedido queda **completado con entrega no exitosa**. No es una entrega exitosa ni una cancelación común y no se reasigna automáticamente después de que el repartidor ya recogió el producto.

En Rider se mantiene la paga de ruta y no se paga propina en este resultado. La regla nueva de propina requiere actualizar nuestro código actual; no exigimos que su endpoint acepte campos de nuestra contabilidad interna para comunicar el cierre logístico.

### Prueba conjunta: completar la secuencia de ejemplo

Su guía de prueba no enumera `ARRIVED_AT_MERCHANT` antes de `PICKED_UP`. En Rider registramos llegada antes de recoger. Necesitamos que confirmen si su API exige ese evento y nos compartan una secuencia ejecutable sin saltos.

Una secuencia propuesta, sin liberación, es:

```text
1 ASSIGNMENT_ACCEPTED
2 ARRIVED_AT_MERCHANT
3 PICKED_UP
4 ARRIVED_AT_CUSTOMER
5 COMPLETED_SUCCESSFULLY o COMPLETED_UNSUCCESSFULLY
```

Si hay liberación y nueva asignación, la secuencia continúa y también aumenta la versión de asignación, según sus reglas.

## 8. Chat: falta el contacto entre cliente y repartidor

Este punto sí necesita ampliarse: el cliente de Food debe poder contactar al repartidor asignado, y el repartidor debe poder responder.

Rider ya tiene componentes de chat, pero guardar mensajes en nuestro Firebase no hace que aparezcan automáticamente en Food. La entrega recibida todavía no especifica ese puente.

### Flujo necesario

```text
Cliente Food -> backend Food -> backend Rider -> repartidor
Repartidor -> backend Rider -> backend Food -> cliente Food
```

Cada backend verifica a su usuario. El cliente no recibe acceso general al Firebase Rider ni el repartidor al Firebase Food.

### Propuesta mínima de mensaje

```json
{
  "messageId": "MSG_1001_1",
  "orderId": "ORDER_ID_REAL",
  "assignmentId": "ASG_1001_1",
  "assignmentVersion": 1,
  "conversationId": "CHAT_1001_ASG1",
  "senderRole": "CUSTOMER",
  "senderId": "UID_CLIENTE",
  "body": "Estoy junto a la entrada principal",
  "sentAt": "2026-11-08T15:20:00.000Z"
}
```

Datos mínimos:

- pedido y asignación vigente;
- conversación identificada;
- mensaje con ID estable para no duplicarlo;
- remitente validado por el backend de origen;
- texto y fecha.

Como primera versión proponemos texto de 1 a 1000 caracteres, sin adjuntos. En sentido inverso se usa `senderRole: RIDER` y el ID del repartidor verificado.

### Transporte por acordar

Podemos publicar endpoints de recepción en cada backend, por ejemplo:

```text
Food -> POST RIDER_BASE_URL/integration/v1/chat-messages
Rider -> POST FOOD_BASE_URL/integration/v1/chat-messages
```

Son rutas propuestas. Si Food prefiere un mecanismo de consulta, debe entregar el contrato equivalente para recuperar mensajes y enviarlos sin duplicación.

El receptor guarda antes de confirmar. Sus clientes reciben los mensajes desde su propio backend mediante el mecanismo que ya utilicen.

Hay que cerrar escritura cuando termine el pedido y revocar al repartidor anterior cuando se libere su asignación. El chat con el cliente es distinto del chat con el establecimiento y del soporte humano o Gemini de Rider.

## 9. Información que enviaremos para habilitar el acceso

```text
Proyecto Google Cloud de Rider: chaski-rider
Tecnología: Cloud Functions de segunda generación, Node.js 22

Cuenta de servicio propuesta:
chaski-food-client@chaski-rider.iam.gserviceaccount.com

Estado de la cuenta: pendiente de creación
Nombre y URL del servicio puente: pendientes de despliegue
Responsable técnico y correo de contacto: por completar por el equipo
```

No se debe usar el correo propuesto como si ya estuviera creado. Se enviará confirmación después de crearlo. No se enviarán claves JSON, contraseñas o tokens.

## 10. Qué necesitamos que confirme Food

1. Que `pickupCode` corresponde al código de entrega comunicado por el cliente, no a un código de recojo del establecimiento.
2. Que Food lo entregará estable en el JSON y Rider se encargará de definir su validación, sin exigirles un endpoint de verificación.
3. Qué escenario representa exactamente `PREPAID_SIMULATION / SIMULATED / PAID` y cómo se distinguirán posteriormente tarjeta, efectivo, Yape y Plin.
4. Un ejemplo completo de reconciliación con asignación vigente y última secuencia aplicada.
5. Una secuencia logística de prueba completa, indicando si llegada al local es obligatoria antes de recoger.
6. Cómo incorporarán el intercambio de chat entre su cliente y el repartidor.

**Cobros y deuda internos de Rider, y una eventual deuda del cliente en Food, no son requisitos que impongamos a su API logística actual.**

## 11. Próximo paso de trabajo en Rider

Una vez coordinadas estas precisiones, prepararemos la identidad de servicio y el adaptador de nuestro backend para consultar su API. Primero se prueba acceso, lista vacía y reconciliación; después asignación, estados, tracking y finalización; el chat se conecta con el contrato acordado.

La simulación y los componentes útiles no se eliminan antes de tener una integración verificada. El código recibido de Food no debe mezclarse con la generación de un segundo código local. El mecanismo de validación en Rider y la adaptación de las modalidades de pago quedan como decisiones de implementación pendientes, sin presentarlas como funciones ya terminadas.
