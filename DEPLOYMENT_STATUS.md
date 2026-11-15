# Firebase de Chaski Rider — despliegue completado

## 06 de noviembre de 2026 — cliente ausenteActualización posterior: habilitada Vertex AI y publicado riderAssistant con gemini-3.8-flash; actualizados customerAbsence y supportDesk para conservar la conversación y permitir intervención humana. Límite global del asistente: 50 consultas por día de Lima, máximo dos invocaciones del modelo por consulta; identidad temporal del servidor, sin claves en Android. Emergencias no esperan a Gemini. Conversación, derivación humana y resolución no exitosa con importe conservado probadas desde Samsung contra los servicios publicados. Evidencia y límites en [CLIENTE_AUSENTE.md](docs/android/CLIENTE_AUSENTE.md#conversación-con-gemini--06112026).Publicada solo `customerAbsence` en us-central1 (Node 22, segunda generación, máximo dos instancias) y reglas Firestore con lectura privada del protocolo. Ruleset Firestore: `84a72ba0-390e-45fb-971c-a17b72bc4232`, comprobado idéntico al archivo local. Storage y funciones anteriores permanecieron sin despliegue. Asistente determinista, sin consumo de Gemini: verifica llegada y tiempos del servidor, completa el pedido con entrega no exitosa, conserva cotización y cierra ticket en transacción idempotente. Prueba real desde Samsung aprobada, incluidos Room, reintento de sincronización e historial. Detalles y límites en [CLIENTE_AUSENTE.md](docs/android/CLIENTE_AUSENTE.md).## 02 de noviembre de 2026 — cotizaciones y liquidaciones de HU14

Publicadas únicamente reglas de Firestore con Firebase CLI: `earningsQuote` opcional, validada e inmutable en pedidos; `riders/{uid}/settlements/{periodId}` solo legible por el propietario, sin escritura desde Android. Se conservó la protección del PIN y los bloques de soporte, chat y tracking. Antes de modificar se verificó que la publicación previa coincidía con la copia base de PIN. Tres pruebas nuevas de reglas y cuatro de PIN aprobadas sobre el archivo actual. No se desplegaron funciones, Hosting ni Storage; no se crearon pagos administrativos ni transferencias. Contrato manual y límites en [docs/android/HU14_GANANCIAS_LIQUIDACIONES.md](docs/android/HU14_GANANCIAS_LIQUIDACIONES.md).

## 02 de noviembre de 2026 — cierre de Storage público y PIN de entrega

Storage protegido y verificado con coincidencia exacta local/publicada: `80f5c9cf-4e7c-4fad-b53e-17ed441a6bfe`. Eliminado acceso público general conservando documentos/perfil y acceso de evidencia por propietario. Tres pruebas locales aprobadas.

Firestore reconciliado y publicado: `91e7a09a-62b2-48ab-b4dc-8373bef0f254`. Marca `paidByCustomer` inmutable tras creación, entrega pagada condicionada a validación privada. Nueva callable `deliveryPin` publicada, sin actualizar funciones existentes ni Hosting. Cuatro pruebas aisladas y una prueba real Android aprobaron preparación idempotente, secreto privado, PIN incorrecto/correcto y entrega sin foto. PINs simulados disponibles solo en consola administrativa: `deliveryPins/{uid}_{orderId}`. No representan pagos reales; Chaski Food deberá ser la autoridad de pago futura.

## 28 de octubre de 2026 — HU16 acciones pendientes

Añadido únicamente el bloque inmutable `riders/{uid}/deliveryRecords/{orderId}/actions/{actionId}` sobre las reglas vigentes. Dos pruebas de reglas aprobaron aislamiento, inmutabilidad, ID determinista y transacción pedido/evento. Coincidencia exacta confirmada con `projects/chaski-rider/rulesets/78d4118d-be6e-4933-97df-ecc478e6c9d4`. Sin despliegue de funciones, Hosting o Storage.

## 28 de octubre de 2026 — HU12/HU13

Se publicaron únicamente reglas de soporte e incidencias sobre el ruleset vigente, verificando coincidencia exacta con `projects/chaski-rider/rulesets/95d50a1a-26f4-4aef-ab2a-86a089c822ba`. Nueva callable `supportDesk`, Hosting `https://chaski-rider-soporte.web.app`, índice `supportTickets.createdAt DESC` y claim `supportOperator` para `chaskirider@gmail.com`. No se desplegaron funciones existentes ni Storage. Validación: 80 pruebas JVM, 12 de servidor/reglas, ocho en celular y conversación/cierre en web local. El intercambio desde la sesión Google de la web publicada aún no se verificó. Detalles y límites: `support-web/README.md`.

## 27 de octubre de 2026 — portal del establecimiento

Publicado `https://chaski-rider-establecimientos.web.app` en un sitio Hosting independiente. Se desplegó únicamente la nueva callable `merchantChat` del codebase `rider-registration`, sin actualizar funciones existentes ni reglas de Firestore/Storage. Se habilitó el claim `merchantChatOperator` para `chaskirider@gmail.com`, se añadieron los dominios del sitio a Auth y el índice de grupo `deliveryRecords.updatedAt DESC`, preservando la configuración existente. La web solo consulta resúmenes y mensajes MERCHANT, y responde antes del recojo. Tres pruebas unitarias, tres de integración, la interfaz local y el rechazo de una cuenta Rider en el servicio publicado pasaron. Hosting, índice y rechazo anónimo verificados. El inicio real con Google queda para comprobación manual. Detalles en `merchant-web/README.md`. La integración cliente Chaski Food y la web de soporte siguen pendientes.

## 27 de octubre de 2026 — chat del pedido

Se añadió únicamente el bloque de mensajes bajo `riders/{uid}/deliveryRecords/{orderId}/chats/{channel}/messages/{messageId}` a las reglas vigentes. Ruleset confirmado por coincidencia exacta: `projects/chaski-rider/rulesets/31a2d155-a792-45e8-91cb-477632d21a26`. Cuatro pruebas de reglas y una prueba de chat real en celular aprobaron aislamiento, envío, recuperación, recepción controlada y cierre por etapa. No se desplegaron funciones, web ni soporte. La cuenta del repartidor no puede suplantar al negocio/cliente; el acceso de la web operadora y la integración con el otro proyecto Firebase siguen pendientes.

## 27 de octubre de 2026 — tracking posterior al recojo

Se añadió solo el bloque de reglas de `riders/{uid}/deliveryRecords/{orderId}/tracking/{positionId}` a las reglas vigentes, preservando el registro de pedidos publicado y los demás permisos. Ruleset verificado por lectura exacta: `projects/chaski-rider/rulesets/48cb1527-23a7-4511-88ac-64f85da8495f`. Seis pruebas de reglas aprobaron la vista previa de producción. El celular confirmó envío solo tras recojo, continuidad con la app minimizada y eliminación al entregar. No se publicaron funciones, Storage ni soporte. El acceso desde Chaski Food sigue sin implementar.

## 27 de octubre de 2026 — registros de reparto

Se publicaron únicamente reglas para `riders/{uid}/deliveryRecords/{orderId}`. Se partió de las reglas vigentes y se añadió solo ese bloque, sin desplegar el archivo local completo ni sus otros cambios pendientes. Ruleset confirmado mediante lectura posterior: `projects/chaski-rider/rulesets/7fc04605-a1e3-41b9-a072-4f7d518e4bf5`; coincidencia exacta con la vista previa aislada. Tres pruebas de acceso y revisiones pasaron en emulador con esa vista previa. No se desplegaron funciones/Storage ni se crearon documentos de prueba en producción. Las reglas de soporte no se publicaron con este cambio. Los registros representan el avance de Rider, no pedidos reales autoritativos de Chaski Food.

Proyecto: chaski-rider.
Backend local: C:\Users\Angel\Desktop\Chaski_Rider_Backend.

Configurado y publicado:
- Facturación activa, después del pago realizado por el propietario.
- Firestore (default), región nam5, con reglas privadas publicadas.
- Storage: chaski-rider.firebasestorage.app, región US-CENTRAL1, con reglas privadas publicadas.
- Permiso de Storage Rules para consultar Firestore.
- riderRegistration: Node.js 22, segunda generación, us-central1. Despliegue confirmado.
- reviewRider: Node.js 22, segunda generación, us-central1. Despliegue confirmado.
- Authentication: Google y correo/contraseña habilitados.
- Limpieza de imágenes de despliegue de más de un día en gcf-artifacts.

El empaquetado con pnpm incluye los scripts permitidos en functions/pnpm-workspace.yaml
 y la dependencia directa @google-cloud/functions-framework.

No se ejecutaron pruebas ni se crearon usuarios/registros de prueba, por indicación del propietario.
La confirmación corresponde al despliegue; el flujo completo debe probarse desde la app.
No se procesaron pagos ni se cambió la cuenta de facturación mediante el agente.

Para probar manualmente: abrir la app, entrar con Google, completar datos y vehículo,
subir documentos y enviar el registro. Debe quedar pendiente de revisión.
La aprobación sigue restringida a cuentas administrativas con el custom claim riderReviewer.
No existe todavía un panel de pedidos implementado.

Para futuros despliegues: ejecutar deploy.ps1 desde esta carpeta.
Consola: https://console.firebase.google.com/project/chaski-rider/overview

Corrección 2026-09-27: Logcat y logs de Cloud Run mostraron rechazo HTTP 401
antes de ejecutar riderRegistration. Ambas funciones tenían una política IAM sin bindings.
Se agregó allUsers con roles/run.invoker únicamente en sus servicios de Cloud Run,
preservando la política existente, y se confirmó la configuración por lectura de IAM.
El código declara invoker: public para conservarlo en próximos despliegues.
La autenticación Firebase y el claim riderReviewer siguen exigidos dentro de los handlers;
las reglas de Firestore y Storage no se modificaron. No se ejecutaron pruebas.
# Actualización publicada — 2 de octubre de 2026

Firebase CLI confirmó el despliegue de `rider-registration:riderRegistration` en `us-central1` y de Storage Rules en `chaski-rider`.

- Edición del registro limitada a `INCOMPLETE` y `NEEDS_CORRECTION`; perfiles aprobados o en revisión no pueden modificar datos, vehículo, banco ni documentos directamente.
- Nueva acción `profilePhoto`: solo cuentas aprobadas y habilitadas pueden registrar una foto JPEG de hasta 5 MB en su ruta privada. La referencia queda inmutable después de registrarse.
- Storage permite crear la foto únicamente mientras no exista una registrada, sin actualizaciones ni borrados del cliente. Lectura limitada al propietario y al revisor.
- Disponibilidad exige foto de perfil. Vehículos permitidos: bicicleta y motocicleta. Bancos: BCP, INTERBANK, BBVA. CCI de 20 dígitos.
- No se modificó ni desplegó `reviewRider` en esta actualización.
- Reglas compiladas por Firebase y sintaxis JavaScript revisada. No se ejecutaron pruebas funcionales ni se crearon datos de prueba.

El historial del despliegue inicial se conserva debajo.

## Ofertas de demostración — 2 de octubre de 2026

- Firebase CLI confirmó la creación de `rider-registration:riderOfferDemo` en `us-central1`.
- URL: https://us-central1-chaski-rider.cloudfunctions.net/riderOfferDemo
- Solo se desplegó esta función en esta entrega; no se redesplegaron registro, revisión ni reglas.
- Firebase ID token verificado con revocación; acceso solo a perfiles aprobados, habilitados y con foto.
- Colección aislada `riderOfferDemos`; no se crearon registros ni se ejecutaron pruebas funcionales.
- Android compiló Kotlin y recursos. Contrato y limitaciones en `CONTRATO_PEDIDOS.md`.
- No se habilitó Routes API ni se configuró integración Food o tracking.
