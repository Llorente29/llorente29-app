# Tareas automáticas desde correo, WhatsApp y llamadas — diseño (17/12/2026)

Decisión de Julio: «prefiero crearlas solas y quien la reciba, si es un error, que
la cierre o la reasigne».

## De dónde sale el análisis hoy

No hay ninguno. `conta-crm-correo-gmail` trae los correos y llama a
`conta_crm_canal_correo_apuntar`, que asocia el cliente por reglas SQL y no
entiende el contenido (`20261211T1705_cw5_crm_correo_clasificar.sql:175`). La
única IA del CRM es `conta-crm-chat-resumen`, que usa Haiku y resume chats
internos. La tarea «Contestar a …» (cw2) es un aviso de tiempo, no un análisis.

## Pieza nueva, la misma para los tres canales

1. **`conta_crm_mensaje_analisis`** (account_id, mensaje_id único, estado
   `pendiente|hecho|error|omitido`, resultado jsonb, modelo, intentos). Un
   trigger `AFTER INSERT` sobre `conta_crm_canal_mensaje` encola solo lo
   **entrante con `cliente_party_id`**. Si el canal es WhatsApp, agrupa por
   conversación con una ventana de 10 minutos. Las llamadas entrarán por la
   misma tabla cuando existan.
2. **Edge `conta-crm-mensaje-analizar`** (Haiku, cron cada 5 minutos, lotes de
   20). Lee los pendientes con la RPC `conta_crm_analisis_material`, que es
   `service_role` y siempre filtra por `account_id`. Devuelve un JSON validado:
   `{tareas:[{motivo: peticion|documento_falta|plazo|otro, area, titulo, detalle,
   cita, plazo:{modelo,cadencia,ejercicio,periodo}|null, fecha_cliente|null}]}`.
   Si no hay tarea, la lista va vacía. **No envía nada a nadie.**
3. **RPC `conta_crm_tarea_automatica(p_cuenta, p_mensaje, p_tarea jsonb)`**,
   `security definer`. Comprueba que el mensaje es de `p_cuenta`. Resuelve el
   responsable con `conta_crm_responsable_de(p_cuenta, party, area)`: primero el
   del área y, si no hay, el general. Si no hay nadie, la tarea queda con
   `responsable_id` nulo y sale en la vista nueva **«Sin asignar»** de tareas.

## Qué decide que algo es tarea

Solo tres motivos cuentan, y se le enseñan al modelo con ejemplos:

- el cliente **pide** algo;
- **falta un documento** que hay que pedirle;
- hay un **plazo** que cumplir.

No es tarea un agradecimiento, un acuse, un boletín, una respuesta nuestra ni
algo ya resuelto en el hilo. Las tareas abiertas del hilo se pasan como
contexto, para no repetirlas.

**Área:** la elige el modelo, entre las cinco de FD10. En la duda, `general`.

## Cómo no se duplica

Hay una clave idempotente, `auto_clave = hilo (o conversación) + motivo +
modelo/periodo`, con un índice único parcial
`(account_id, auto_clave) where archivado_at is null and hecha_at is null`.
Cuando ya existe una tarea abierta con esa clave, el mensaje nuevo **se añade
como origen a la existente** y no crea otra. Un mismo mensaje analizado dos veces
tampoco crea nada, porque `mensaje_id` es único en el análisis.

## Vencimiento

- Si hay modelo AEAT, se usa `conta_crm_plazo(...)`: la fecha de presentación
  menos 3 días hábiles.
- Si no, la fecha que dé el cliente.
- Si no hay ninguna, 2 días hábiles.
- Con el estado `por_confirmar`, la tarea lo dice.

## Qué ve quien la recibe

En la tarea y en su panel:

- la etiqueta **«Creada sola»**;
- la cita del mensaje y el enlace **«Ver mensaje»**, que abre la conversación de
  la Bandeja;
- los botones de un toque:
  - **«Cerrar: no era tarea»** cierra la tarea y guarda el descarte, que sirve de
    medida de calidad. Confirma con contenido: «Cerrada. No se volverá a crear
    para este hilo».
  - **«Reasignar»** lleva a una lista de personas y confirma con contenido:
    «Reasignada a Ana (Fiscal)».

## Columnas nuevas en `conta_crm_tarea`

`origen` (`manual|automatica`), `origen_mensaje_id`, `auto_clave`, `auto_motivo`,
`auto_descartada_at`.

Un descarte deja la clave como tumba, así que ese hilo y ese motivo no vuelven a
generar la tarea.
