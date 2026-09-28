# Backend de Chaski Rider

Esta carpeta es la fuente de los cambios de Firebase/Cloud. El proyecto Android está en ../Chaski_Rider.
Proyecto remoto: chaski-rider. Región de funciones: us-central1. Runtime: Node 22.

- functions/index.js: registro y revisión administrativa.
- functions/validation.js: validaciones del servidor.
- firestore.rules: acceso privado a perfiles y reservas.
- storage.rules: documentos privados e inmutables.
- deploy.ps1: despliegue explícito a chaski-rider; no cambia el proyecto de Google Cloud activo.
- FIREBASE_SETUP.md: requisitos y detalles de arquitectura.

No guardar contraseñas ni claves de cuentas de servicio aquí. Utilizar firebase login.
No se ejecutan pruebas durante esta configuración por indicación del propietario.
