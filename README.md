# Backend de Chaski Rider

Esta carpeta es la fuente de los cambios de Firebase/Cloud. El proyecto Android está en ../Chaski_Rider.
Proyecto remoto: chaski-rider. Región de funciones: us-central1. Runtime: Node 22.

- functions/index.js: registro y revisión administrativa.
- functions/validation.js: validaciones del servidor.
- functions/customer-absence-core.js: protocolo de cliente ausente, resolución no exitosa con pago y ticket cerrado; conectado a Android mediante customerAbsence.
- functions/support-assistant-core.js y gemini-provider.js: conversación del pedido mediante Gemini en Vertex AI, cuota diaria, persistencia y derivación humana.
- firestore.rules: acceso privado a perfiles y reservas.
- storage.rules: documentos privados e inmutables.
- deploy.ps1: despliegue explícito a chaski-rider; no cambia el proyecto de Google Cloud activo.
- FIREBASE_SETUP.md: requisitos y detalles de arquitectura.

No guardar contraseñas ni claves de cuentas de servicio aquí. Utilizar firebase login.

## Documentación y archivos trasladados

- [Índice de documentación y contexto](docs/README.md): historias, arquitectura, revisiones y modelo de Firestore.
- [Archivo de la copia antigua incluida en Android](archive/android-import/README.md): conservada para consulta, separada de `functions/` y de la configuración activa de despliegue.

La raíz de Android conserva únicamente su README. Su `app/google-services.json` sigue en Android porque lo necesita el cliente; las configuraciones de servidor se mantienen aquí.

## Laboratorio de IA independiente

`ai/README.md` explica los prototipos locales de HU17, HU18 y HU19 modificada (pago por distancia). Modelos de demanda y duración entrenados con datos sintéticos; asistente con conector Gemini desactivado. No está integrado con Android/Firebase ni desplegado en Cloud. Desde esta carpeta: `./ai/run.ps1 -Action Demo`.
Las pruebas con un proveedor real consumen recursos y solo se ejecutan con autorización explícita. La integración Android de soporte utiliza el backend Firebase, no la API Python local.
