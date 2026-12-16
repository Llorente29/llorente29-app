# Traspaso — CRM de Sumied (estado a 16/12/2026)

Autosuficiente: léelo entero antes de empezar. Repo `Llorente29/llorente29-app`, Supabase compartido. Manda `CLAUDE.md` del repo (reglas T1–T13, C1–C7; detalle en `docs/reglas_completas.md`). Usuario: **Julio** (tutéale siempre, español, respuestas cortas con la decisión arriba).

## Qué es
CRM propio **dentro de Sumied** (producto multi-despacho; QBO, la gestoría de Julio, es solo un cliente más). Sustituirá a Bitrix24 de QBO. **Nada a medida de QBO: todo configurable por despacho** (sectores: asesoría/gestoría, viajes, inmobiliaria…). Listón: **ser líderes**, mejor que Bitrix, al estilo Attio/Pipedrive/HubSpot ("o somos los mejores o no vale"). Nunca rebajar el listón.
Código: `src/modules/conta/crm/`; tablas `conta_crm_*`. Piel/diseño: `src/modules/conta/crm/piel/` (claro/oscuro, cómodo/compacto; nada de iconos sin nombre; todo deshacible; botones confirman en pantalla con contenido; una pantalla que se abre a propósito nunca esconde filas).

## Reglas de Julio
- Tutear; corto. Hilos pequeños (un paso = un PR), cerrar al acabar.
- Método por módulo: **maqueta + lista de comprobación frente a los líderes → OK de Julio → PR pequeño → captura comparada con la maqueta**. Capturas solo al final.
- **Mapa del CRM** (aprobado 12/12, léelo al empezar cada paso): https://claude.ai/artifact/KaG12AeBHpuwB4jAfrTJPC
- **Bitrix24 de QBO: SOLO LECTURA** . Ningún usuario de Bitrix recibe correos/avisos de lo que hacemos. **PROHIBIDO desconectar el WhatsApp de QBO el número de WhatsApp de la gestoría** (ni tocarlo). Sumied→Bitrix: nada por ahora.
- Nada a clientes sin OK de Julio. Fusionar solo con «fusiona N».
- Real de una tanda: lo lanza la sesión cuando el ensayo está en verde; Julio acepta en el entorno «produccion» de GitHub.
- Modelos: Opus (alto) para diseño/decisiones/migraciones con riesgo; Sonnet (medio) para construir lo decidido. Revisión en Opus antes de fusionar si toca datos de clientes, cobros o migraciones con riesgo.
- Datos reales de clientes: nunca al repo. Inventados.
- No tocar `App.tsx`/`AppContext.tsx`, facturación/emisión, cobros GoCardless, `party` sin coordinar (es de la otra cuenta).

## Qué está HECHO y en producción
- **Motor (encargos 1–4):** núcleo de objetos/registros/actividad con permisos RLS (#1098), automatizaciones con trabajador pg_cron (#1101), informes (#1119, /conta/crm/informes), bandeja de WhatsApp+correo (#1121), tareas completas (#1125, #1127: lista/tablero/calendario, subtareas, chat común), **copia total de Bitrix→Sumied siempre al día, un sentido, solo lectura** (#1122, #1131, #1137 chats WhatsApp de Bitrix), menú del CRM (#1141; entrada visible solo si la persona lo enciende: `?crm=encendido`).
- **WhatsApp (CW7/CW8):** alta guiada Embedded Signup (#1133/#1134), número inteligente con colas, firma por agente y reglas (#1138). Estado de Meta: app Sumied = Tech Provider; la verificación de empresa (la sociedad titular) se reenvió el 14/12 y está en revisión; **espera a Julio: tarjeta de Meta y revisión del catálogo**. Número de prueba: el de Julio.
- **Módulo 2 (Equipo) CERRADO:** Personas #1157, Departamentos #1158, Roles y permisos #1161, Colas y reparto #1172, Horarios y ausencias #1175, Chat interno (#1178 fase 1, #1182 fase 2 hilos/guardados/programados/encuestas, #1185 fase 3 resumen IA con Haiku + push móvil).
- **Módulo 3 (Fichas) CERRADO salvo el rediseño:** identidad única party↔ficha externa (#1181), lista de clientes `/conta/crm/clientes` (#1186), ficha 360 solo lectura (#1190), escribir desde la ficha + alta de lo nuevo de Bitrix (#1192), relaciones y bandeja de duplicados (#1198), campos por sector + importar XLSX/CSV (#1199), cliente suspendido (#1189).
- **Ficha de gestoría F1 = #1202 FUSIONADO** (esqueleto: 6 secciones, 6 cifras, índice fijo, columna derecha; `ficha/secciones/registro.ts`).

## EN CURSO / parado
- **F2 = PR #1207 «CRM28»** (rama `claude/project-thread-zbxp4e`), **PARADO en punto seguro**: Datos en 7 secciones + «Otros datos», origen por fila, editar en el sitio, «Añadir campo» exige sección. Migración `20261217T1100_crm28` (solo añade: `conta_crm_atributo.seccion`, `conta_crm_cliente_seccion_defecto`, `conta_crm_dato_ver_apunte`, funciones `conta_crm_ficha_campos/_datos`). Falta: relanzar la e2e (solo campos/ficha), **repetir el ensayo de producción con el último commit**, real, capturas en `/mnt/project-files/crm_maquetas/modulo3/ficha_gestoria_pr2/` comparadas con la maqueta v3, y resolver el aviso de fusión. Primero `git fetch` y mira el estado real del PR.

## Plan pendiente (orden aprobado por Julio)
Diseño de la ficha CERRADO. Doc con la tabla de líderes y el contrato de PR: https://claude.ai/artifact/XDo9tgbYBgkKeFQFYnhYsL . Maqueta: `/mnt/project-files/crm_maquetas/modulo3/ficha_gestoria_v3/ficha_gestoria_v3.html` (+ capturas 1–6). Un PR por sesión, Sonnet, siguiendo el doc al pie de la letra:
**F2** (en curso) → **F3** mapa de campos de Bitrix con `conta_crm_cliente_responsable` (lo cambiado en Sumied manda) → **F4** Laboral (trabajadores solo con nombre hoy) → **F4b** importar plantillas de Cegid Laboral (`conta_cliente_trabajador`; pedir antes a Julio un fichero de ejemplo) → **F5** obligaciones/trámites → **F5b** trámites trimestrales 303/111/115/349 que se abren solos (apagado de serie por despacho) → **F6** avisos → **F8** Renta y Certificados en la ficha → **F9** personalizar / «ver como» → **F7** historial de Bitrix (lo hace el hilo de la copia) → **F10** IA.
Después (según Mapa): **Embudos y prospectos** (siguiente módulo grande), campañas, informes de ventas, app móvil (Capacitor), videollamadas (estudio: LiveKit Cloud; antes pasar a Julio el coste), clave de Anthropic propia por despacho, **Subvenciones** (fase 0 aprobada), **Certificados y notificaciones** (módulo de Despacho con bandeja), impagados/recobro dentro del CRM como vista por etapas sobre `conta_recibos_cobros` (sin duplicar lógica; es zona de la otra cuenta: coordinar).
Cuando Renta esté terminada (salvo febrero): **manual de uso muy profesional**.

## Decisiones técnicas que te ahorran errores
- RLS con `account_id = any((select current_user_account_ids())::uuid[])` (no `belongs_to_account`; 3–4 s → 31 ms con 50.000 fichas). `id in (select f())`, no `id = any(array)`.
- `plan_cache_mode=force_custom_plan` en funciones plpgsql pesadas.
- `party_id` sin clave ajena (party es de otra cuenta). Registros copiados de Bitrix: `externo_crm/externo_id`, solo lectura salvo origen `copia_bitrix`; crudo en `conta_crm_bitrix_crudo`.
- Cuenta de la gestoría = pruebas reales; la plantilla `Folvy Interno` ((id fijo de plantilla)) comparte nombres: **toda consulta por nombre filtra antes por `account_id`**.
- Función existente cambiada: `_respaldar_funcion` antes del create y `_restaurar_funcion` en la vuelta atrás; cabecera `-- cambia: public.fn · prueba: ruta` (una línea por función). Parámetro nuevo = DROP+CREATE. Separar «añade» y «cambia» en dos ficheros. Migración ya aplicada no se edita.
- Nombres de tabla/columna entre comillas (`.from`, `.rpc`) se comprueban contra `pg_class/pg_proc`; `tsc` no los ve.
- Ramas `claude/*` no lanzan «Aplicar SQL en staging»: a mano, modo «aplicar» (el modo «real» es del R9 viejo).
- Función nueva → declararla en `supabase/config.toml` en el mismo PR.
- Novedades del PR: `## Novedades` con líneas «- **Apartado:** texto» (≤220 caracteres); `## Funciones a desplegar a mano` y `## Producto` (Sumied/Folvy/Común). Prueba de textos prohíbe la palabra «papel» en lo visible.
- e2e: tras 2 rojas seguidas, parar y avisar (T6). Lee la pantalla del fallo («── Falló: … ──») antes de arreglar. El proxy impide bajar capturas del artefacto de la e2e.
- La prueba unitaria `tests/conta/capturas.test.ts` está roja en `main` por falta de `fix2` en el reparto: ajena, no la arregles sin pedirlo.

## Archivos útiles (carpeta del proyecto `/mnt/project-files/`)
`crm_maquetas/` (identidad, módulos 1–3), `crm_motor/` (encargos, diseño de tareas, icono Meta), `arranque_proyecto_crm_y_renta_11-12.md` (arranque completo), `certificados/`. Si la cuenta B no los ve, pídeselos a Julio.

## Riesgos abiertos de la otra cuenta que te afectan
Cliente con retención 15 % en Cegid y sin ella en Sumied (una parte de los clientes); nombre de trabajador impreso en factura; cobro suelto desde la ficha. Los resuelve la cuenta A.


> Versión sin datos internos para el repo público: teléfonos, portales y cifras de clientes se pasan por privado.
