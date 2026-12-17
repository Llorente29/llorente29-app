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

## Añadidos de la coordinadora (OK del 17/12) y cómo quedan

1. **Cliente que llega después.** Se encola también cuando una conversación recibe cliente más tarde: sale de «Por clasificar»
   (`cliente_party_id` pasa de nulo a un valor) o se le pone ficha (`registro_id`). Es el disparador
   `conta_crm_canal_conversacion_tauto_cliente`. El cliente vive en la conversación, no en el mensaje.
2. **Sin retroactivo.** `conta_crm_analisis_ajuste.desde_at` toma el momento en que se aplica la migración. Nada anterior se
   encola: ni carga inicial ni re-análisis de lo viejo. Al recibir cliente después, además, solo entran los mensajes de los
   últimos 14 días.
3. **Texto no fiable.**
   - El correo va entre marcas, y el prompt dice que no se obedece.
   - Se quita del texto cualquier marca que intente cerrarlas antes de tiempo.
   - El JSON se valida estricto dos veces, en la edge (`_shared/crm/analisisMensaje.ts`) y en la base
     (`_conta_crm_tarea_auto_error`):
     - motivo y área, de una lista cerrada;
     - título de 120 caracteres como mucho y cita de 300;
     - fechas válidas y modelo AEAT con formato.
   - Lo que no valida queda en `conta_crm_mensaje_analisis.descartes`, con su error.
   - El esquema no tiene campo de responsable: asigna solo la base.
4. **Tope y reintentos.**
   - Como mucho 200 análisis por cuenta y día (Madrid), con `tope_dia`. Lo que pasa del tope espera en la cola.
   - Tres intentos por mensaje: al tercero queda en `error`, con el motivo escrito. El fallo de un grupo no para el lote.
5. **Lo ya resuelto.** A la IA le llegan las 12 últimas del hilo, entradas y salidas, también las posteriores. Si el
   despacho ya lo resolvió, no hay tarea.
6. **Modelo.** El mismo de `conta-crm-chat-resumen`: `claude-haiku-5-5`, que es el Haiku vigente. Se puede cambiar con
   `CRM_ANALISIS_MODELO`.
7. **Vista «Sin asignar».** Trae todas las tareas abiertas sin responsable, sin umbral ni límite propio (regla 7).
8. **Tanda.**
   - Añade: tablas nuevas, columnas nulas y funciones nuevas.
   - Cambia en caliente, y se declara en la cabecera: `conta_crm_tareas` (misma firma, con respaldo) y los dos
     disparadores AFTER nuevos.

## Revisión del #1278 (17/12)

- **Nombre de la migración.** Pasa a `20261217T1945`, porque la `1900` ya es de P4.
- **Si el encolado falla**, el mensaje entra igual. Los dos disparadores envuelven el encolado en
  `begin … exception when others`: registran el error y siguen, así que el sondeo de Gmail nunca se cae por esto. La
  prueba SQL tiene el caso 7, que rompe el encolado a propósito.
- **Orden de salida.**
  - El ajuste nace apagado: no encola nada.
  - Mientras esté apagado, el reloj solo manda a la edge `{accion:'activar'}`. Antes de la fusión la edge no existe y no
    pasa nada.
  - La fusión la despliega (`deploy-edge-functions`). Al primer aviso, la edge llama a `conta_crm_analisis_activar`, que
    enciende el análisis una sola vez, con `desde_at` = ese momento.
  - Si alguien la apaga a mano, el reloj no la vuelve a encender.
