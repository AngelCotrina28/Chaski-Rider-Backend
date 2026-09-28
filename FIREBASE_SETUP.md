# Chaski Rider: acceso y registro

## Arquitectura
- UI Compose: pantallas sin lecturas ni escrituras directas a Firebase.
- AuthViewModel: estado, validación previa, carga, errores y coordinación de acciones.
- AuthRepository: contrato de la capa de datos.
- AuthRepositoryImpl: Authentication, Firestore, Storage y funciones callable.
- GoogleSignInClient: puente de Credential Manager que necesita el contexto de la Activity para mostrar el selector.
- RegistrationValidation: reglas puras compartidas por ViewModel y tests.
- Functions: unicidad atómica, validación autoritativa y transiciones administrativas.

Se conservan los nombres de campos *Url y los estados en MAYÚSCULAS del modelo anterior para compatibilidad.
Los nuevos campos *Url contienen rutas privadas de Storage, no enlaces de descarga.
Los documentos antiguos con URLs públicas deben volver a adjuntarse; la app no los convierte ni los elimina automáticamente.

## Configuración manual del proyecto Firebase real
1. Habilitar Google y Correo/contraseña en Authentication. No habilitar Phone Authentication.
2. Confirmar SHA-1/SHA-256 de debug y, al publicar, del certificado que firma la distribución.
3. Descargar google-services.json actualizado en app/. El cliente web se obtiene del recurso generado default_web_client_id.
4. Crear Firestore y el bucket predeterminado de Storage si todavía no existen.
5. Preparar el plan Blaze requerido para desplegar Cloud Functions y el uso actual de Storage. Revisar sus costos en la consola.
6. Instalar las dependencias en functions con pnpm install (o npm install) usando Node 22.
7. Iniciar sesión en Firebase CLI y seleccionar explícitamente el proyecto correcto.
8. Revisar las reglas existentes ANTES de desplegar: los archivos incluidos solo habilitan riders y documentos; deniegan colecciones no implementadas.
9. Desde la raíz, desplegar:
   firebase deploy --project ID_REAL --only functions:rider-registration,firestore:rules,storage
10. Autorizar la integración de Storage Rules con Firestore cuando Firebase lo solicite.

Estado actual: consulta DEPLOYMENT_STATUS.md. Firestore, Storage y ambas funciones ya están publicados. La facturación se activó tras el pago del propietario.
Sin las funciones desplegadas, el formulario no podrá guardar: mostrará un error y no fingirá éxito.
Las funciones están en us-central1, igual que el cliente Android. Si cambias la región, modifica ambos.

## Revisión
reviewRider acepta uid, status (APPROVED o NEEDS_CORRECTION) y reason para correcciones.
Solo admite cuentas con custom claim riderReviewer: true. Se asigna desde Admin SDK en un entorno de confianza.
El cliente nunca puede escribir status, isEnabled ni reservas de DNI/celular.
La revisión solo acepta registros PENDING_REVIEW. Los reenvíos de un registro pendiente son idempotentes.
No hay panel de pedidos implementado en este repositorio: la pantalla de cuenta aprobada lo indica y no simula pedidos.

## Datos y archivos
El teléfono es un contacto sin verificación, con +51 por defecto en el formulario actual para Perú.
La unicidad reserva DNI y teléfono en una transacción; cambios liberan las reservas antiguas propias.
También se comprueban perfiles anteriores que aún no tienen reservas.
No se expone una búsqueda pública de DNI/teléfonos.
Los archivos se guardan con UUID inmutable, se valida MIME, límite de 10 MB y firma de contenido.
Storage no permite reemplazar objetos existentes. El botón Reemplazar crea otro objeto y actualiza la referencia.
Los objetos anteriores o subidas no vinculadas no se borran automáticamente; hace falta una política de retención
administrativa antes de producción.
Las operaciones de guardado no marcan Subido hasta confirmar Storage y el vínculo en el perfil.
Datos personales se guardan con Continuar; vehículo con Continuar; datos bancarios con Guardar datos bancarios
o Finalizar registro. Los campos en edición sobreviven a rotación mediante rememberSaveable.
El cierre forzado antes de guardar puede perder los cambios que todavía no se enviaron.

## Pendientes de producto
- Proporcionar textos/URLs reales de términos y política de privacidad. No se inventaron documentos legales:
  el consentimiento existente debe enlazarse a esos textos antes de publicar.
- Configurar contraseña está disponible en Mi cuenta y en el estado de revisión.
  Exige sesión reciente si Firebase lo solicita; no fusiona cuentas distintas.
- No hay SMS, acceso por teléfono, notificaciones push ni autenticación Apple.
- Confirmar Google real en un dispositivo con una cuenta elegida por el propietario.
- Definir retención de documentos y limpieza de archivos reemplazados.
- Agregar el módulo operativo de pedidos y sus permisos cuando corresponda.

## Pruebas locales
Android:
  .\\gradlew.bat :app:testDebugUnitTest
  .\\gradlew.bat :app:connectedDebugAndroidTest
Se puede limitar al emulador con ANDROID_SERIAL=emulator-5554.

Backend:
  node --test functions/test/validation.test.js

Integración aislada (sin credenciales reales, desde raíz):
  firebase emulators:exec --project demo-chaski-rider --only auth,firestore,storage,functions "node --test functions/integration/registration.test.js"
Las pruebas cubren reservas simultáneas, duplicados, liberación de reservas, autoaprobación denegada,
lectura de perfiles ajenos, archivos privados e inmutables, requisitos de motocicleta y reintentos.

Referencias:
https://firebase.google.com/docs/auth/android/google-signin
https://firebase.google.com/docs/auth/android/account-linking
https://firebase.google.com/docs/functions/callable
https://firebase.google.com/docs/firestore/manage-data/transactions


