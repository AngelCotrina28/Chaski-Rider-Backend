# Documentación de Chaski Rider

La documentación se centraliza en este repositorio para mantener Android centrado en la app. Se conserva el contexto previo; trasladar un documento no convierte sus instrucciones históricas en requisitos nuevos ni certifica su vigencia.

## Estado y reglas actuales

- [Auditoría y actualizaciones posteriores](android/AUDITORIA_SPRINTS_2026-11-02.md).
- [Entrega con PIN, sin fotos](android/HU11_PIN_ENTREGA.md).
- [Ganancias persistentes y liquidaciones manuales](android/HU14_GANANCIAS_LIQUIDACIONES.md).
- [Dashboard diario y semanal (HU15)](android/AUDITORIA_SPRINTS_2026-11-02.md#actualización-posterior-dashboard-diario-y-semanal-hu15).
- [Sincronización offline](android/HU16_SINCRONIZACION.md).
- [Protocolo de cliente ausente y etapas de implementación](android/CLIENTE_AUSENTE.md).
- [Despliegues del servidor](../DEPLOYMENT_STATUS.md).

## Arquitectura y contexto conservado

- [Arquitectura Android](android/ARQUITECTURA.md).
- [Revisión de MVVM](android/REVISION_MVVM.md).
- [Análisis inicial y decisiones acumuladas](android/ANALISIS_PROYECTO.md).
- [Registro persistente](android/REGISTRO_PERSISTENCIA.md) y [revisión del registro](android/REGISTRO_REVISION.md).
- [Simulación de pedidos](android/SIMULACION_PEDIDOS.md), [tracking](android/HU09_TRACKING.md), [chat](android/HU10_CHAT.md) y [soporte](android/AYUDA_SOPORTE.md).

Los análisis contienen diagnósticos históricos: leer sus actualizaciones y la auditoría actual antes de tomar decisiones. Las rutas `app/src/...` descritas en esos documentos pertenecen al repositorio Android, ubicado en `../Chaski_Rider/` desde la raíz del backend. Las menciones a la antigua carpeta Android `backend/` son históricas; la implementación mantenida está en `functions/`.

## Modelo de datos y material de pruebas

- Los diagramas antiguos se retiraron por decisión del cliente el 06/11/2026. Se elaborará un nuevo modelo cuando se consoliden las colecciones.
- [Inventario histórico](firestore/firestore-inventory.json), conservado como contexto; no representa el esquema completo actual.
- `firestore/`: scripts históricos de generación. No regenerar los diagramas sin revisar el modelo vigente. `inspect-firestore-model.cjs`, en la raíz del backend, guarda su inventario aquí.
- `android/captures/`: capturas locales conservadas, excluidas de Git.
- [Inventario del traslado](../archive/android-import/moved-files.json): origen, destino y huellas de los archivos conservados.

La documentación no forma parte del APK. La guía de vehículos ajena a Chaski y la copia antigua del servidor se conservaron en `archive/android-import/`.
