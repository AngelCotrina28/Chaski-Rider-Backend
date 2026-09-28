# Firebase de Chaski Rider — despliegue completado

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
