# Contrato de revisión del registro

Cambios locales del 12 de octubre de 2026; pendientes de despliegue. La explicación completa de Android está en `docs/android/REGISTRO_REVISION.md`.

El callable `reviewRider` solo permite cuentas autenticadas con el claim `riderReviewer=true`. El cliente no puede escribir el estado directamente. La cuenta revisada debe estar habilitada y su solicitud pendiente.

```json
{
  "uid": "UID_DEL_REPARTIDOR",
  "status": "NEEDS_CORRECTION",
  "submissionVersion": 1,
  "reason": "Reemplaza la foto borrosa del DNI.",
  "documentObservations": {
    "dniFront": "El número no es legible."
  }
}
```

- APPROVED: confirma el registro y aprueba todos los documentos requeridos.
- NEEDS_CORRECTION: requiere motivo; permite editar y reenviar. Las observaciones documentales requieren un motivo por archivo. Los archivos no observados quedan pendientes de aprobación.
- REJECTED: requiere motivo; cierra la solicitud e impide editar, subir documentos, reenviar o conectarse. Las reservas de DNI y celular se conservan.

`submissionVersion` es obligatorio en una decisión. Debe coincidir con la versión leída del perfil; para un registro antiguo sin campo se envía 0. Cada nuevo submit aceptado incrementa la versión. Un reintento mientras el registro está pendiente es idempotente. Las decisiones antiguas o las decisiones sobre registros ya resueltos se rechazan.

Los tipos de documento permitidos son dniFront, dniBack y bankStatement, más driverLicense y soat para motocicleta. Cada `documentReviews[tipo]` contiene status PENDING, APPROVED u OBSERVED y reason. Una ruta repetida no elimina OBSERVED; hay que subir y registrar un archivo nuevo antes de volver a enviar. Las rutas siguen siendo privadas e inmutables.

La decisión y `riders/{uid}/registrationReviews/{submissionVersion}` se guardan en la misma transacción con reviewedAt y reviewedBy. El historial es de lectura para revisores; nadie lo modifica mediante SDK cliente.

## Validación local

- `node --test functions/test/*.test.js`: 14 pruebas correctas.
- `node functions/node_modules/firebase-tools/lib/bin/firebase.js emulators:exec --project demo-chaski-rider --only auth,firestore,storage,functions "node --test functions/integration/registration.test.js"`: 7 pruebas correctas.
- Los tests cubren unicidad de identidad, protección de perfiles, documentos privados e inmutables, formato de archivos, corrección y reenvío, versiones antiguas, auditoría y rechazo definitivo.
- Se ejecutaron contra un proyecto demo con Auth, Firestore, Storage y Functions locales. Runtime local Node 24; la configuración de despliegue continúa en Node 22.
- Se corrigieron datos antiguos de test (banco no admitido y CCI vacío) y la discrepancia de bucket entre el test de Storage y Functions. Storage ahora exige explícitamente `resource == null` para impedir sobrescrituras también en el emulador.
- No se ejecutó deploy ni se revisaron cuentas reales.

Antes de publicar se debe distribuir Android con soporte de REJECTED y actualizar las herramientas administrativas para enviar submissionVersion. Componentes de esta entrega: riderRegistration, reviewRider, firestore.rules y storage.rules. Los flujos operativos de suspensión, bloqueo permanente y baja quedan para la siguiente entrega.
