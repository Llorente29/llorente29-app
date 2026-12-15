## SESIÓN 01/06/2026 — Portal del trabajador: acceso por enlace/QR + reskin home + inicio adaptativo + Drawer

Sesión de construcción real (no diseño). 4 commits, todos subidos a origin/main. Repo confirmado PRIVADO. Working tree limpio al cierre (sin nada a medias por primera vez en varias sesiones).

### PIEZA 1 — Acceso del trabajador por enlace/QR, SIN email (commit 17ec37c)
Objetivo de Julio (cumplido): el trabajador recibe su acceso por enlace/QR, sin depender de email, entra SIN teclear nada, y el encargado puede reenviarlo si lo pierde o cambia de móvil. Resuelve el bloqueo histórico "no sé entrar por no dejarlo bien al principio".
- `manage-employee/index.ts`: acción nueva `generate_access_link` (solo admin, CON verificación cross-tenant vía `location_id -> account_id`, igual patrón que grant_access). Llama a `admin.generateLink({type:'magiclink'})` SIN enviar correo y devuelve `hashed_token` (campo `tokenHash` en la respuesta). El token no se audita (es credencial).
- `employeeAuthService.generateAccessLink(employeeId)` (cliente).
- `AccesoTrabajadorPanel.tsx` (NUEVO, en components/personal): arma `${origin}/acceso?token_hash=...&type=magiclink`, lo pinta como QR (lib `qrcode`) + copiar enlace + reenviar. Enganchado en StaffPage en DOS sitios: tarjeta de éxito del alta + ficha del empleado.
- `AccesoClaimPage.tsx` (NUEVO, ruta pública `/acceso`): canjea con `verifyOtp({token_hash})` y navega a `/` (App.tsx enruta por rol).
- `App.tsx`: ruta pública `/acceso` (con permiso explícito de Julio).

### APRENDIZAJE CLAVE (acceso): magic link de servidor + PKCE
El cliente Supabase está en `flowType: 'pkce'`. Un magic link generado en SERVIDOR no tiene `code_verifier` en el navegador del trabajador → el canje estándar (detectSessionInUrl/exchange) FALLA y la app cae al login (pide email). SOLUCIÓN: la Edge Function devuelve el `token_hash` (no el action_link), y la pantalla `/acceso` lo canjea con `verifyOtp({token_hash, type})`, que NO depende de PKCE. BONUS: este método evita tener que tocar la allowlist de Redirect URLs de Auth.

### Decisiones de acceso (mercado + caso real)
- Modelo C1 sigue por debajo (usuario+contraseña, email sintético `@empleado.folvy.app`). El enlace es la vía CÓMODA de entrega; la contraseña sigue siendo credencial duradera; reenviar = regenerar token (`set_password` ya existía).
- Entrega MULTICANAL: QR para escanear + copiar-enlace para WhatsApp/SMS. EMAIL NO es canal (decisión de Julio: población de hostelería sin email o que no lo da).
- Mercado consultado (Factorial, 7shifts): el estándar es invitación por enlace donde el empleado fija contraseña. Se DESCARTÓ "que el trabajador cree usuario/contraseña" (rompe para hostelería: sin email, contraseñas olvidadas) y "que elija su usuario" (colisiones + el username está incrustado en el email sintético C1). El enlace mágico es MÁS simple que el estándar.
- PIN de kiosko intacto (vía rápida en dispositivo compartido del local; convive con el enlace al móvil personal).

### PIEZA 2a — Reskin del home del trabajador (commit 085a192)
`HomeEmpleado.tsx`: cabecera -> banda superior NAVY (`bg-accent`), saludo crema + nombre blanco Fraunces, campana y salir en círculos translúcidos. FUERA los gradientes (`from-emerald-*`, `from-accent`). Botones de módulo -> tarjetas planas (`bg-card` + borde) con icono en círculo de color (APPCC oliva, Mi Portal navy) + chevron. Sin tocar lógica/props/navegación.

### PIEZA 2b — Inicio adaptativo + fichar de primera clase (commit 3ea5b84)
El home "sigue el día del trabajador":
- `HomeEmpleado.tsx`: bloque de fichaje bajo la banda. SIN jornada -> botón terracota grande "Fichar entrada". CON jornada abierta -> tarjeta "Jornada en curso" + CRONÓMETRO VIVO (setInterval 60s + cleanup; `openSince` derivado de la entrada abierta más reciente via clockEntries) + "Entrada a las HH:MM" + "Fichar salida". Quitado el aviso redundante de la banda.
- `TrabajadorApp.tsx`: navegación home->fichar con estado `ficharOrigin: 'home'|'portal'`; el back del fichaje vuelve al origen correcto (preserva el flujo viejo portal->fichar->portal). `WorkerModule` ampliado a `'appcc'|'portal'|'fichar'`.
- Verificado en app: estado "sin fichar" se ve correcto (un solo bloque). El estado "fichado/cronómetro" NO se pudo ver en vivo por tres protecciones legítimas que se interpusieron (permiso GPS denegado, geofencing 200m fuera de zona, ventana de turno "faltan 44 min"). El render del cronómetro es código simple typecheck-verde; se verá el primer fichaje real. NO es deuda.

### DRAWER — ficha de proveedor en panel lateral (commit 42e8656)
`Drawer.tsx` (NUEVO, primer componente UI compartido): panel lateral derecho, overlay, cierre X/Esc/clic-fuera, scroll interno, bloqueo body scroll, full-screen en móvil, NO toca el Shell. `SuppliersPage.tsx` usa el Drawer para la ficha (patrón primary-detail, estándar de mercado: PatternFly/Linear/Notion/Stripe). Julio lo APROBÓ visualmente. Cierra una deuda que arrastraba varias sesiones.

### exitLabel "Volver a gestión" — NO era bug (deuda tachada)
Pamela es MANAGER (encargada dual). Escanea el QR -> entra a Gestión (correcto por rol) -> desde ahí accede como trabajador -> ve "Volver a gestión". Flujo correcto confirmado por Julio. La "deuda exitLabel" era falsa alarma. Idea futura NO comprometida: conmutador Gestión <-> Trabajador para encargados duales.

### Correcciones de suposiciones (verificadas contra código real)
- Geolocalización/GPS del fichaje YA EXISTÍA (`FichajeEmpleado.tsx`: radio 200m `RADIUS_M`, auto-selección de local más cercano, distingue entrada/salida via `nextClockType`, detecta jornada abierta). El diseño previo que la daba por "construcción nueva" estaba MAL.
- La MARCA del portal YA estaba aplicada (tokens reales); solo el home arrastraba gradientes.
- El manual `src/docs/trabajador/01-app-trabajador.md` (10/05) estaba DESACTUALIZADO; no es fuente fiable, el código manda.

### Git / repo
- `.gitignore` YA existía y bien hecho (cubre `*.xlsx`, `bills_*.json`, `catalogo_*.json`, `location_*.json`, `tspoon_*.csv`, `data/`, imports SQL). Verificado con `git check-ignore` + revisión de ficheros pesados: NINGÚN dato de cliente trackeado. El "bloqueante .gitignore + push" de notas viejas estaba YA resuelto.
- PUSH DESBLOQUEADO y hecho. Commits en origin/main: 17ec37c, 46adf56 (docs), 085a192, 3ea5b84, 42e8656. Local y remoto en sync.
- Dependencia nueva: `qrcode` + `@types/qrcode` (entró limpia). La vulnerabilidad high de `npm audit` es de `xlsx` (SheetJS), PREEXISTENTE, no de qrcode.

### Docs
- `docs/folvy_portal_trabajador_diseno.md`: reescrito contra código real (Pieza 1 cerrada; geolocalización ya existía; marca ya aplicada; mensajería = bandeja de avisos no chat; biometría NO por AEPD).
- `folvy_e8_pasos_inteligentes_diseno.md`: movido de raíz a `docs/`.

### DEUDA VIVA al cierre de esta sesión
- `.vite/` debería ir al `.gitignore` (caché regenerable que está trackeada).
- `xlsx` (SheetJS): vulnerabilidad high preexistente (Prototype Pollution + ReDoS), sin fix upstream. Migrar/aislar.
- Resto del portal del trabajador (no construido aún): navegación por bottom-tabs, bandeja de avisos (verificar lógica missed-punch antes), PWA instalable.
- ROTAR/REVOCAR service_role key y tokens pegados en chats (seguridad; sigue pendiente de antes).
- De antes, no tocado hoy: E8.4 (resaltado en vivo + vínculo), R1 (responsive del Shell), medidor coste IA por cuenta, code-splitting, AI provider abstraction.

DOCS NUEVOS/ACTUALIZADOS esta sesión: docs/folvy_portal_trabajador_diseno.md (actualizado), docs/folvy_e8_pasos_inteligentes_diseno.md (movido).

---

## SESIÓN 01/06/2026 (CIERRE) — Bottom-tab bar completa + seguridad cerrada

Continuación de la sesión del portal del trabajador. Cierre de dos cosas que quedaban abiertas.

### Bottom-tab bar del portal del trabajador — COMPLETA (Parte A + Parte B)
Navegación móvil por pestañas, modelo HIG/Material sin compromisos. 4 destinos: **Inicio · Fichar · Tareas · Más**.
- **Parte A (commit ff6ac68):** componente `src/components/trabajador/BottomTabBar.tsx` (NUEVO, barra inferior fija, max-w-md centrada, `safe-area-inset-bottom`, tab activo en navy, componente "tonto" que emite `onSelect`; prop `showTareas` para ocultar el tab). Montado en el home con `goToTab` + `pb-20`.
- **Parte B (commit 08c0354):** la barra PERSISTE en los destinos de primer nivel.
- **CONTRATO definitivo (regla única, sin casos especiales):** destino navegable = barra abajo + SIN flecha-atrás (Inicio, Tareas, Más); pantalla de foco = flecha-atrás + SIN barra (ejecutar checklist, subpáginas del portal, bolsa). Nunca conviven flecha y barra.
- **Implementación limpia:** la flecha de `PortalEmpleado` y `MisChecklistsPage` solo se renderiza si reciben `onBack` (ahora opcional). El orquestador monta los destinos raíz SIN `onBack` (-> sin flecha, con barra) y los profundos CON `onBack` (-> flecha, sin barra). El contrato es el propio prop, sin flags ad-hoc.
- **Fichar = tab de ACCIÓN** (no sección navegable): se abre a pantalla completa, con flecha para cancelar, sin barra; al terminar vuelve a Inicio (patrón cámara/compose de Instagram/WhatsApp). Por eso `FichajeEmpleado` NO se tocó.
- `showAppccTab`: `TrabajadorApp` consulta `appcc_schedules` activos (mismo criterio que HomeEmpleado) para ocultar el tab "Tareas" si el local no tiene APPCC. Sustituye el provisional `appccPendingCount >= 0` del home.
- Ficheros: `BottomTabBar.tsx` (nuevo), `TrabajadorApp.tsx`, `PortalEmpleado.tsx`, `MisChecklistsPage.tsx`. Verificado en app los 4 estados (Inicio/Tareas/Más con barra sin flecha; Fichar y subpáginas con flecha sin barra; pb-20 no tapa la lista larga del portal).
- APRENDIZAJE: `appccPendingCount` (ejecuciones del día) y `showAppcc` (¿local tiene APPCC?) son señales DISTINTAS. Para ocultar el tab hay que usar `appcc_schedules`, no el contador.

### Seguridad — service_role key ROTADA (deuda CERRADA)
Julio rotó la service_role key. Verificado que las Edge Functions siguen funcionando con la nueva (el enlace de acceso de trabajador se sigue generando -> `manage-employee` coge la clave nueva del entorno automáticamente). No hay más tokens vivos por revocar. La deuda recurrente "ROTAR/REVOCAR service_role y tokens pegados en chats" queda CERRADA el 01/06.

### .vite/ des-trackeado (commit d4d334f)
`.vite/` (caché de Vite, regenerable) estaba trackeado -> añadido al `.gitignore` + `git rm -r --cached .vite` (14 ficheros fuera, ~71k líneas de caché; siguen en disco). Higiene de repo.

### Estado git al cierre
Todos los commits de la jornada subidos a origin/main: 17ec37c (acceso QR), 46adf56 (docs), 085a192 (reskin home), 3ea5b84 (adaptativo), 42e8656 (Drawer), 45e2007 (contexto 01/06), d4d334f (.vite/), ff6ac68 (bottom-bar A), 08c0354 (bottom-bar B). Local y remoto en sync. Working tree limpio.

### DEUDA VIVA tras el cierre
- `xlsx` (SheetJS) vulnerabilidad high preexistente sin fix upstream. Migrar/aislar.
- Resto del portal: bandeja de avisos (verificar lógica missed-punch antes), PWA instalable.
- De antes, no tocado: E8.4 (resaltado en vivo + vínculo, pieza central editor escandallos), R1 (responsive del Shell, PRIORITARIO), medidor coste IA por cuenta (HIGH, prerequisito 2º cliente), code-splitting, AI provider abstraction, 34 platos needs_review.

NOTA DE MANTENIMIENTO DEL CONTEXTO: la copia de CONTEXTO_CLAUDE.md del proyecto (knowledge) puede ir por detrás del fichero real del repo. El fichero VERDADERO es `C:\dev\llorente29-app\CONTEXTO_CLAUDE.md` (versionado en git). Al regenerar, partir del repo, no de la copia del knowledge.
---

## SESIÓN 01/06/2026 (CIERRE 4) — R1 cerrado + SISTEMA DE DISEÑO de Folvy Kitchen

Dos partes: (A) se cerró R1 responsive de verdad; (B) sesión larga de diseño que fija el
lenguaje visual y de información de TODO el módulo Kitchen, con benchmark mundial.

### A — R1 RESPONSIVE: CERRADO Y EN PRODUCCIÓN
Quedaban dos defectos de contenido (el marco del Shell ya era responsive desde el 31/05):
- `KitchenItemsPage.tsx`: la tabla de Ingredientes a <768px metía scroll horizontal y ocultaba
  "Coste computado". Arreglo: `useIsMobile()` → en móvil **tarjetas apiladas** (patrón clonado de
  `KitchenProfitabilityPage` R1.4), escritorio idéntico.
- `RecipeEditorPage.tsx` (9 ediciones puntuales ancladas): nombre de línea **envuelve** en móvil
  (no se aplasta), **barra decorativa de coste oculta** en móvil, **papelera y "+merma" visibles
  en táctil** (no dependen de hover), **solapas con scroll horizontal** (Histórico/Más no se
  cortan), **badge Validado/Revisar** no se corta (cabecera con flex-wrap + min-w-0).
- Commit `b1f72cf` en `origin/main` (push hecho, `5bc27e1..b1f72cf`). `tsc -b` + Vite limpios.
- ENCUADRE HONESTO (regla nº2): R1 = **paridad** (dejar de perder por desbordamiento), NO goleada.
  La goleada va encima (editar en tablet donde meez solo deja ver, estados didácticos, Cook Mode G9).
- Deuda cosmética menor: `pl-[88px]` del panel de merma queda algo metido en móvil estrecho.

### B — SISTEMA DE DISEÑO Y BENCHMARK DEL MÓDULO KITCHEN

**Doc nuevo:** `folvy_kitchen_benchmark_y_plan.md` (en outputs; subir a knowledge + docs/).
Benchmark verificado el 01/06 en webs/docs oficiales de Apicbase, meez, R365, Galley + gstock/tspoon
del proyecto. Tesis de goleada (resuelve la tensión del 16/05 "Cocina suficientemente buena"):
NO se gana out-featureando a gstock en back-office clásico; se gana **cambiando el eje** — toda la
categoría calcula coste TEÓRICO / varianza AvT; Folvy ya tiene **11.894 tickets reales + escandallo
validado al céntimo + comisiones por marca×canal (Capa 2)** → vende **margen REAL por mezcla de
ventas real, a nivel de modificador, por marca y canal**, con **fricción de arranque casi-cero**
(foto→IA sobre datos ya unidos) y **honestidad** (no inventa costes). Plan en 8 fases K1–K8 con gate
de benchmark por pieza. Table stake que HOY falta: **alérgenos + nutrición automáticos** (K6).

**Análisis de tspoon (10 pantallas reales del incumbente de Llorente29):**
- RESPETAR: el modelo mental español (Productos → Herramientas → Elaboraciones Intermedias →
  Finales → Agrupaciones) y el idioma del operador. Validan la arquitectura de coste de Folvy:
  "Cálculo del precio = Último precio de compra" (= `last_purchase`), conversión "1 Bote = 0,85 Kg"
  (= `recipe_item_unit_conversion`), "Cálculo del coste = Del detalle".
- SUPERAR: sobrecarga (15+ acordeones, formularios de edición de 20+ campos en modales gigantes),
  estados vacíos desperdiciados (tutoriales de YouTube en el panel principal), listas planas.

**SISTEMA DE DISEÑO FIJADO (patrón único, válido para TODO Kitchen):**
1. **Shell**: top nav (Inicio/Team/Safety/Sales/Kitchen) + **sidebar izquierdo** del módulo
   (Resumen/Ingredientes/Proveedores/Recetas/Rentabilidad/Ingeniería).
2. **Hero cálido** (`bg-terracota-bg`) = identidad de la entidad: foto/icono + nombre (Fraunces) +
   tipo + estado (Validado/Estrella) + acción.
3. **Pestañas** = divulgación progresiva (Escandallo/Receta/Etiquetado/Histórico). Adiós a los
   modales de 20 campos de tspoon: el alta serán 3 campos + foto→IA.
4. **Dos columnas**: izquierda = el trabajo (composición / proveedores / artículos); **derecha =
   PANEL NAVY "EN VIVO"** = verdad económica de la entidad, siempre en el mismo sitio. Es el SELLO
   del módulo (viene del editor real ya en producción).
   - Receta → coste total + food cost + distribución + margen real por canal (con semáforo).
   - Artículo → coste por unidad base + estrategia + "usado en N platos" + última compra.
   - Proveedor → compras del mes/año + último pedido + próxima entrega.
5. **Honestidad** ("sin terminar"), **IA donde aporta** ("Sugerir mermas IA"), **didáctica**.

**REGLA DE INTERACCIÓN (todo el módulo):** TODO es clicable → lleva a su sección ya filtrada.
Ver un dato y profundizar a un clic (KPIs, filas, chips, segmentos de barra, marcas, canales).

**ÁMBITO / FILTRADO (jerarquía de Julio):** selector **Negocio → Ubicaciones → Marcas** en la
cabecera (Llorente29 → Alcalá/Pza Castilla/Carabanchel → Smash Brothers/Lobbers/Cloudtown). Scopea
toda la app de forma consistente y persiste entre sesiones. Distinción clave a mostrar en UI:
- COMPARTIDO del negocio (no cambia al filtrar por ubicación): definición de receta/escandallo,
  catálogo de ingredientes, "recetas sin terminar", coste (salvo que el proveedor cobre distinto
  por local).
- POR UBICACIÓN/MARCA (sí cambia): ventas, margen real, food cost, ingeniería de menús.
- PENDIENTE (golpe multi-local): vista "comparar ubicaciones" (los locales lado a lado, marcando
  el que se desvía). Ningún incumbente español lo enseña bien.

**FICHA DE RECETA — PATRÓN DEFINITIVO (validado por Julio):**
- Hero cálido: foto + nombre + chips Estrella (con popularidad "1.240 uds/mes · +8%" que la gana)
  + Validado.
- Banner "Importar receta (foto/PDF)": una subida → la IA rellena **ingredientes (pestaña
  Escandallo) Y pasos (pestaña Receta)**, todo como borrador `needs_review`. La IA PROPONE, el
  cocinero MANDA.
- Estado honesto arriba ("1 ingrediente sin coste → tu coste real podría ser mayor").
- Izquierda: composición con **% de coste por línea**, top primero, "+N más" plegado, "sin
  terminar" honesto, enlace "Receta · 7 pasos", alérgenos (recuperados, legal).
- Derecha: **PANEL NAVY COSTE EN VIVO** = coste total + chip food cost (semáforo) + barra de
  distribución del coste + MARGEN REAL POR CANAL (Local/Glovo/JustEat/Uber con € y % semaforizados)
  + insight accionable ("Local rinde casi el doble que delivery — promociona retirada").

**DASHBOARD DE KITCHEN ("Resumen", primer ítem del sidebar) — PATRÓN FIJADO:**
- Barra de ámbito Negocio→Ubicaciones→Marcas + periodo.
- Empuje didáctico arriba ("Empieza por aquí: 12 ingredientes sin coste...").
- Tira navy de KPIs: food cost medio, margen medio, **margen del mes en €** (sobre ventas reales),
  platos·ingredientes.
- "Necesita tu atención" (el corazón): ingredientes sin coste, recetas sin terminar, platos sobre
  food cost objetivo, subidas de precio (con nº de platos afectados = cascada visible), platos sin
  alérgenos, sin foto. Ordenado por severidad. Cada fila → su lista filtrada.
- Salud del food cost (verde/ámbar/rojo), ingeniería de menús (estrellas/puzzles/vacas/perros),
  margen por canal, por marca (dark kitchen nativa), movimientos de precio 7 días.
- **Lenguaje de color ÚNICO con leyenda**: verde=sano · ámbar=ajustado · rojo=pierde ·
  azul=oportunidad. Mismo significado en todo el módulo.
- Nota de ámbito (compartido vs por ubicación/marca).

### DEUDA DE DISEÑO DECLARADA (autocrítica honesta, no esconder)
- Las maquetas son a **680px (el visualizador), NO especificaciones**. El Kitchen real es pantalla
  ancha con sidebar izquierdo; proporciones, ancho del panel navy y grid del dashboard hay que
  **rehacerlos a los breakpoints reales**. El lenguaje vale; las medidas no se dan por buenas.
- **Datos mock**: margen por canal, "Estrella", 18.400 €/mes, etc. son placeholder. NO anclarse:
  el margen real por canal a nivel de modificador es **K7, pendiente**. Marcar mock agresivamente.
- **Contraste en navy (modo oscuro)**: vigilar el texto secundario y los % de color sobre navy en
  el build real con los tokens Folvy.
- **Validar con usuario real (Pamela) con datos reales ANTES de más maquetas.** Una séptima
  maqueta vale menos que ver si "entra por los ojos" a quien la va a usar. (Principio rector nº2:
  se mide sobre datos reales, no de laboratorio.)
- Posible exceso de densidad en el dashboard: si pesa, plegar los bloques inferiores (canal/marca/
  precio) en un "ver más".

### PENDIENTE DE DISEÑO (próximas pantallas)
- Flujo **Importar receta → foto → IA** (ingredientes + pasos) — mayor golpe de comodidad.
- **Lista de Recetas** (catálogo con foto + coste + margen + Estrella de un vistazo).
- **Alta de ingrediente en 3 pasos** (matar el formulario gigante de tspoon).
- Vista **comparar ubicaciones** del dashboard.

DOCS NUEVOS: `folvy_kitchen_benchmark_y_plan.md` (benchmark + plan K1–K8 + sistema de diseño).
---

## SESIÓN 01/06/2026 (CIERRE 5) — Dashboard de Kitchen + ECONOMÍA DE PLATAFORMAS DE DELIVERY

> Continuación tras el CIERRE 4. Dos frentes que NO quedaron registrados en su momento (recuperados
> el 02/06 al revisar los transcripts): (A) el dashboard "Resumen" de Kitchen construido; (B) el
> descubrimiento y diseño completo de la Economía de Plataformas de Delivery. El segundo es el frente
> estratégico más grande abierto del proyecto.

### A — DASHBOARD "RESUMEN" DE KITCHEN (construido, EN PROD LOCAL, SIN COMMIT)

**D1 — `kitchenDashboardService.ts`:** agregador a nivel cuenta, SOLO LECTURA. Reutiliza los services
reales (`menuEngineeringService`, `costCascadeService`, `recipeItemService`, `menuItemService`); NO
reinventa el cálculo. Declara honestamente lo que aún no tiene fuente. `costCascadeService` es
recálculo de coste, NO histórico de precios (confirmado al leer el fichero).

**D2 (a/b) — `KitchenDashboardPage.tsx` + ítem en `module.tsx`:** la página "Resumen", primer ítem del
sidebar de Kitchen. Tira navy de KPIs (food cost medio, margen medio, margen del mes €, platos·
ingredientes) + "Necesita tu atención" + salud food cost + ingeniería de menús + margen por canal/marca.
Construido sobre el sistema de diseño del CIERRE 4.

**Contrato de color (todo Kitchen):** navy de marca = token **`accent`** (#1E3A5F). Verde=sano,
ámbar=ajustado, rojo=pierde, azul=oportunidad. Leyenda única en todo el módulo.

**Diagnóstico K1 (cerrado):** el motor de coste está SANO. Los ~120 platos sin coste son **cáscaras
vacías** (sin `recipe_line`), NO un bug del motor; cero platos con líneas que den coste 0. El invariante
`SUM(line_cost)=computed_cost` se mantiene. Los 144 needs_review / 120 sin coste son datos desechables
que se resuelven solos al cargar los datos definitivos. No se tocó nada (rellenar a mano = tirar trabajo).

**Hallazgo del periodo:** las ventas reales van de **nov-2025 a may-2026**; junio (mes en curso) está
vacío → el KPI "margen del mes" salía 0 € por mirar el mes natural actual. El mapeo venta→`menu_item`
es >99% sano (líneas sin `menu_item_id`: 6/38/36 frente a miles). La cadena venta→margen SÍ cierra;
solo el periodo por defecto caía en un mes vacío. DECISIÓN PENDIENTE: periodo por defecto del dashboard
(ventana móvil de 30 días en vez de mes natural).

**⚠️ ESTADO GIT:** D1 NO se commiteó (criterio: un service sin consumidor no aporta valor verificable;
mejor un commit que cierre unidad con sentido = service + página). Se iba a commitear D1+D2 juntos al
ver el dashboard funcionando, pero la sesión saltó al descubrimiento del margen falso y la economía.
**El dashboard quedó EN PROD LOCAL, SIN COMMIT.** Verificar al retomar si se consolidó después.

### B — ECONOMÍA DE PLATAFORMAS DE DELIVERY (descubierta y diseñada — gran frente estratégico)

**El disparador:** el dashboard mostraba **81,2% de margen IDÉNTICO en los 4 canales** = falso. Causa raíz
verificada en BBDD: (1) `brand_channel` **VACÍA** (0 filas; `default_commission_pct` de `sales_channel`
también null en los 4 canales Glovo/JustEat/Uber/Shop) → la RPC no tiene comisión que restar → margen
bruto idéntico; (2) `menu_item`↔`recipe_item` sin enlazar en estos datos → coste "—". **Las RPC funcionan;
falta el dato.** Julio rechazó la salida fácil ("dejarlo honesto y ya") y exigió CERRAR el tema
construyendo la herramienta de gestión de comisiones, no metiendo datos desechables. Y advirtió: "una
comisión marca-plataforma es mucho más que el 30%".

**Análisis con FACTURA REAL de Glovo** (Meraki Pita, 01–15 may 2026; PDF + Excel `invoice-200342777943.XLSX`,
48 pedidos), cruzada al céntimo (cuadran: tasa de acceso 99,44 € · recargo Prime 18,00 € · Productos
1.190,40 €). **La comisión NO es un % plano.** Tiene DOS naturalezas que no se deben mezclar:
- **Por PEDIDO** (varían pedido a pedido): comisión % sobre productos, servicio de entrega (−3,00/−4,50 €),
  recargo Prime (0,75 € en pedidos Prime), promoción producto asumida por partner (en 8 de 48 pedidos),
  promoción oferta flash a cargo del partner, coste de incidencias (−32,27 € total), recargo por mínimo.
- **Mensual del CANAL** (no por pedido): tasa de acceso a plataforma (99,44 €), tarifa recurrente (10 €),
  tarifas de oferta flash (162,07 €), + **IVA 21 % aparte** (60,79 €).

**Mapa de fuentes DEFINITIVO (verificado contra `sale`/`raw_products` reales):**

| Dato | Fuente | Cómo |
|---|---|---|
| Venta, PVP, productos, modificadores, combos | **Last** (`sale` + `raw_products`) | ya se lee |
| Descuento/oferta por línea + concepto + promotionId | **Last** (`raw_products`) | ya está, hay que parsearlo |
| Transporte cobrado al cliente | **Last** (`delivery_cost`) | ya está |
| Incidencias/devoluciones | **Last** (`refund_amount`) | ya está |
| **Comisión de plataforma (fija)** | **Capa A** (configurar) | el único config manual de verdad |
| **Comisión oferta flash (Glovo)** | **Deducción/cálculo** | regla de plataforma, no dato a meter |
| **Prime / tarifa de uso / acceso** | **Factura mensual (Capa B)** | importar |
| **Coste real transporte propio** | **Catcher** (4ª integración) | integración futura, por distancia |

Cruce confirmado entre fuentes: pedido `ca666b7e` → `discount_amount`=6,54 € en Last = "Promoción producto
asumida por partner" 6,54 € en Excel; otro pedido `delivery_cost`=4,5 = "Servicio de entrega −4,5" en factura.

**FÓRMULAS DEMOSTRADAS al céntimo con el pedido real `101643741487` (abierto en el portal de Glovo):**
- Subtotal 21,80 € · envío +3,00 € · descuento financiado por ti −6,54 € · **comisión −2,29 €** · impuestos
  −0,48 € · **ganancias 15,49 €** · método "Entrega gestionada por el Partner" (= reparto propio).
- **Comisión = % × (PVP − descuento financiado por ti)**, NO sobre PVP bruto: 2,29 = 15% × 15,26, donde
  15,26 = 21,80 − 6,54. ⚠️ CORRIGE el cálculo del margen — es regla general, no solo flash.
- El envío que la plataforma cobra/abona es **NEUTRO** (te lo abonan): +3,00 € entra; tu coste real de
  reparto propio es **Catcher**. No confundir (evita doble conteo).
- "Impuestos −0,48 €" = IVA 21% de la comisión (0,48 = 21% × 2,29). El portal lo resta, pero **se compensa**
  (soportado↔repercutido) → FUERA del margen real.
- Cuadre: 21,80 − 6,54 − 2,29 − 0,48 + 3,00 = **15,49 €** ✓✓.

**IVA (decisión de Julio):** el margen se calcula SIEMPRE sobre bases SIN IVA. Tipos que conviven: venta
de comida 10% (tipo reducido hostelería, `menu_item.vat_rate` default 10), comisión/tasas de plataforma 21%.
Repercutes al 10%, soportas al 21% — no se anulan al mismo tipo, pero ambos van a la liquidación y el neto
se compensa en caja → para el MARGEN el IVA es neutro y desaparece; para TESORERÍA (Capa B) se registra por
su tipo. Pregunta abierta P1: ¿la comisión % se aplica sobre PVP con o sin IVA?

**OFERTA FLASH Glovo (regla del portal, parcialmente cerrada):** para clientes nuevos o inactivos +60 días;
modelo coste-por-pedido; Glovo aplica su **comisión normal (15%) DESPUÉS de quitar el 30% de descuento al
cliente**. ⚠️ **HILO A MEDIAS (aquí se cortó la sesión 01/06):** la factura de mayo NO tiene flash desglosado
por pedido (columnas "Tarifas de oferta flash" y "Promoción flash a cargo del partner" a 0 en las 48 filas;
solo aparecen agregadas en el PDF: 162,07 € + 283,71 €). Los 8 pedidos con promo de esa factura son
"Promoción producto asumida por partner" (descuento cofinanciado normal, NO flash). Julio iba a subir OTRA
factura que SÍ tiene flash desglosado (la última: 260,13 € tarifas flash + 472,23 € promo flash partner) y
Claude iba a localizar los pedidos flash concretos (Código de Glovo) para cerrar la mecánica al céntimo
cruzándolos con Last. **PENDIENTE: retomar con esa factura.**

**MODELO EN 3 CAPAS** (documento de diseño `folvy_economia_plataformas_diseno.md`, v1, en outputs — subir a
knowledge + docs/). Mismo método que el editor de escandallos: diseño aprobado antes de tocar BBDD.
- **Capa A — config de comisiones → margen teórico por plato.** Tarifa por **(marca × canal × tipo de
  reparto)**. Tabla NUEVA `brand_channel_rate` (hija de `brand_channel`): `service_type` CHECK
  ('platform_delivery'|'own_delivery'|'pickup'), `commission_pct`, `commission_fixed`, `commission_base`
  ('pvp_con_iva'|'pvp_sin_iva'), `est_delivery_fee`, RLS, UNIQUE(brand_channel_id, service_type).
  `brand_channel` se mantiene como cabecera. **Es lo que ENCIENDE el margen real del dashboard hoy.** La RPC
  `menu_item_economics` (SECURITY DEFINER) ya devuelve `commission_pct/amount/fixed`, `delivery_fee`,
  `revenue_share_pct`, `net_margin` — fue diseñada para esto; solo le falta el dato y leer por tipo de reparto.
- **Capa B — economía del canal → P&L real desde la factura.** Tablas NUEVAS `channel_invoice` +
  `channel_invoice_line` (concept/concept_kind/amount_base/amount_vat/`external_order_id`/meta jsonb).
  Importar la factura (manual → IA/parser). `external_order_id` = llave que enlaza con `sale` para Capa C.
- **Capa C — reconciliación AvT (la corona).** Función/vista que cruza margen teórico (Capa A × ventas
  reales) contra pago real (Capa B) → "dónde se fuga el margen" por concepto. "Nadie lo tiene" (a verificar
  con benchmark web: Deliverect/Otter/Nory/MarginEdge — marcado como afirmación a auditar, no vendida como
  goleada sin comprobar).
- **Plan:** EP1 (Capa A) → EP2 (Capa B) → EP3 (Capa C) → EP4 (visión).
- **Las cedidas (Cloudtown):** `brand_licensing_agreement` ya cubre revenue share + reembolso de consumos;
  la RPC ya ramifica por `flow_type='licensed'`. Preguntas P2/P3/P4 abiertas (quién asume la comisión, base
  del revenue share, cómo entra el reembolso de consumos).

**VISIÓN (Julio, EP4, no en este cierre):** el envío propio depende de la distancia y lo hace **Catcher**;
las ofertas son variables y compuestas (2x1, 30% en un plato, flash 50%=30% cliente+comisión Glovo). La
forma realista NO es configurar tarifas a mano sino **conectarse y EXTRAER** de Glovo/Uber/JE/Catcher, y el
gol definitivo es **hacer las ofertas EN Folvy y publicarlas a las plataformas** (Fase 2 bidireccional del
conector TPV). La config manual (Capa A) queda como fallback. Esto reescribe la tesis: de "tabla de
comisiones" a "conector de economía de plataformas + logística".

**PREGUNTAS ABIERTAS P1–P6** (cerrar antes de construir EP1, en el doc): P1 base de comisión con/sin IVA ·
P2 quién asume la comisión en cedidas · P3 revenue share sobre qué base · P4 reembolso de consumos · P5 tipos
de reparto y % por plataforma · P6 alcance del cierre (¿EP1 solo?).

DOCS NUEVOS: `folvy_economia_plataformas_diseno.md` (modelo 3 capas, v1).

---

## SESIÓN 02/06/2026 — Marca y comunicaciones (web pública + correo + HubRise). NO toca repo/BBDD.

> Jornada NO técnica. Tres entregables cerrados + corrección del nombre del CEO. La app no se tocó:
> sigue en el estado del 01/06 (dashboard sin commit, economía en diseño). Detalle autónomo en el doc
> `CIERRE_SESION_2026-06-02.md` (outputs).

### CORRECCIÓN DE DATO
El CEO es **Julio Gª Colón (García Colón)**, no "Julio Gascón" (error arrastrado desde el inicio).
Corregido en §2 y §1.0. Usar en firmas/correos/documentos formales.

### 1 — WEB PÚBLICA folvy.app (PUBLICADA Y OPERATIVA)
- 7 páginas HTML bilingües EN/ES, logos reales, mismo sistema de diseño (navy #1E3A5F / terracota #D67442 /
  cream #F5F4F0, Fraunces + Plus Jakarta Sans): **index** (home, mercado partido, "Profundiza" con 5
  tarjetas), **margen-real** (waterfall 81%→58%, economía por canal, 4 audiencias), **kitchen** ("del
  albarán al margen", stepper, escandallo, matriz ingeniería), **compras-inventario** (Disponible +
  Próximamente), **ia-equipo** ("un día con Pamela"), **auditoria-visual** (exclusivo: foto plato→IA→
  semáforo), **plataforma** (roadmap).
- **Repo `Llorente29/folvy-landing`** — SEPARADO de `llorente29-app`. 8 ficheros (7 .html + `vercel.json`)
  en la raíz. **Proyecto Vercel `folvy-landing`** (Root raíz, Framework Other, auto-deploy). Dominio
  `folvy.app` apex ya estaba ahí. `vercel.json`: `{"cleanUrls":true,"trailingSlash":false}` → sirve
  `/kitchen`, `/margen-real`… sin `.html`. Enlaces internos sin `.html`.
- BUG arreglado: hero a medio animar (título cortado/solapado) → fix global en las 7 páginas
  `.phero .reveal,.hero .reveal{opacity:1!important;transform:none!important}`. Stepper kitchen a fondo claro.
- Navegación arreglada: nav con dropdown "Producto ▾" (6 páginas) + hamburguesa móvil (#mobileMenu) +
  "Profundiza" (5 tarjetas). Ninguna página huérfana.
- **Cifras de escaparate** (MARKETING, defendibles, NO extracción 1:1 de BBDD): 312.000 €/mes (Alcalá 118k/
  Pza Castilla 104k/Carabanchel 90k); canal Sala 96k/Glovo 82k/Uber 71k/JustEat 63k; ~16.800 pedidos, ticket
  18,40 €; contribución 108.000 € (34,6%); FC medio 29,4%, margen 62%; margen real por canal Local 68/JustEat
  52/Glovo 41/Uber 38; marca Smash 64/Lobbers 58/Cloudtown 44; waterfall 81% − 18 comisión − 4 promos − 1
  packaging = 58%.
- CABO SUELTO: **`www.folvy.app` → DNS_PROBE_FINISHED_NXDOMAIN** (subdominio www sin registro; `folvy.app` a
  secas SÍ funciona). Arreglo: Vercel → folvy-landing → Settings → Domains → Add `www.folvy.app` → redirección
  al apex. (Opcional) optimizar peso (logos base64 → archivos).

### 2 — CORREO @folvy.app (OPERATIVO)
- Dominio en **OVH**. El MX Plan gratuito solo hacía redirecciones. Google Workspace DESCARTADO: la cuenta
  `jgcolon@idasal.com` es **G Suite legacy free** (edición antigua gratuita) → no deja añadir folvy.app ni
  como dominio secundario ni alias, ni "Enviar como" SMTP externo por defecto. [Callejón sin salida: no repetir.]
- SOLUCIÓN: contratado **OVH MXPLAN 5** (Activo 02/06, ~5 €+IVA = **6,05 €/AÑO**, 5 cuentas, webmail Roundcube,
  DKIM). Buzones reales: **`hello@folvy.app`** y **`partners@folvy.app`** (contraseñas las tiene Julio).
  `postmaster@folvy.app`→`jgcolon@idasal.com` se deja intacto.
- Servidores OVH (Gmail/móvil): SMTP `ssl0.ovh.net:465 SSL` · IMAP `:993 SSL` · POP3 `:995 SSL` · usuario =
  dirección completa.
- Julio reportó "ya funciona" (envío). PENDIENTE: confirmar prueba real (enviar+recibir test) y, si quiere
  todo en su bandeja de Gmail, terminar config (recibir POP3 / "Enviar como" SMTP).
- NO confundir con Resend (§3): Resend con `no-reply@folvy.app` es el correo TRANSACCIONAL de la app; los
  buzones `hello@`/`partners@` son correo humano/comercial. Conviven (MX del dominio en OVH, correcto para ambos).

### 3 — CORREO A HUBRISE (ENVIADO)
- HubRise (middleware FR, Sophia Antipolis): conecta TPV/online ordering/plataformas; programa de partners
  marca blanca, modelo reventa (el partner crea/gestiona cuentas a nombre del cliente y factura con margen),
  precio por local/mes + descuento volumen + tarifa multimarca. Candidato a capa multi-POS / catálogo-pedidos
  de Folvy (frente TPV bidireccional Fase 2).
- **Enviado a `contact@hubrise.com`** desde `partners@folvy.app`, en inglés, firma "Julio Gª Colón / Folvy —
  folvy.app / partners@folvy.app". Sin llamada (Julio no conversa en inglés fluido; todo por email).
- 4 puntos: (1) **LA CRÍTICA — convivencia/dual-running de la misma marca en Last.app + HubRise durante la
  transición; y plan B: si no es posible en producción, ¿hay sandbox/entorno test?**; (2) modelo reventa marca
  blanca; (3) precio 5/7/10 marcas/local; (4) cobertura España Glovo/Uber/JustEat ingesta + publicación.
- PENDIENTE: esperar respuesta. Lo crítico a leer = la pregunta nº1 (de ello depende cómo migrar Llorente29
  sin romper producción).

### CONTEXTO ESTRATÉGICO (recordatorio TPV/integración)
Integración TPV bidireccional en 2 fases: Fase 1 = Folvy LEE del TPV (Last.app webhook ya en producción);
Fase 2 = Folvy PUBLICA catálogo+precios. Dirección del catálogo configurable por marca (`catalog_source`
'folvy'|'pos'), no global. Llorente29 mixto: marcas propias en Folvy, cedidas (Cloudtown) en Last.app.
Conector = capa genérica multi-POS; Last.app primer adaptador; HubRise candidato a segundo adaptador/capa.

DOCS NUEVOS (02/06, en outputs): `CIERRE_SESION_2026-06-02.md` (cierre autónomo de la jornada).


---

## SESIÓN 02/06/2026 (TÉCNICA) — Economía de Plataformas EP1 + Módulo de Integraciones I1 + Catcher

> Sesión técnica larga, posterior a la de marca/comunicaciones del mismo día. 8 commits, todo en `origin/main`, build verde, nada a medias. Resumen vivo en §1; aquí el detalle.

### Método y disciplina (lecciones reforzadas en vivo por Julio)
- **Cerrar problemas, no rodearlos.** Cuando falta un dato (coste de Catcher), se consigue el dato; no se construye un cálculo "a medias" ni se mete deuda con otro nombre. Un cálculo con info incompleta es info errónea.
- **No sesgar hacia cerrar la sesión.** Julio decide cuándo parar; recomendar cierre SOLO por riesgo técnico real, nunca por duración. (Corregido en vivo: Claude tiraba a cerrar de más.)
- **Benchmark antes de diseñar cada pieza** (economía, forma de salida de la RPC, módulo de integraciones).
- **Informarse (web/doc) antes de preguntar a Julio** lo que es averiguable (Catcher).

### FRENTE A — Economía de Plataformas, Capa A (EP1)
- **Doc v2** (`folvy_economia_plataformas_diseno.md`): P1 (comisión sobre PVP CON IVA), P2 (cedidas las paga el dueño), P3 (revenue share sobre ventas netas sin IVA), Cloudtown 25% editable + reembolso materiales, reparto propio (fee − Catcher, NO neutro), "un motor, tres vistas" (por pedido / ponderada A / por reparto B), benchmark honesto (Otter/Deliverect/MarginEdge/R365: su AvT es de ingrediente, no de canal → Capa C diferenciador defendible).
- **`brand_channel_rate`**: id, account_id, brand_channel_id FK, service_type CHECK, commission_pct, commission_fixed, commission_base default 'pvp_con_iva', own_customer_fee, own_courier_cost, is_active, archived_at, timestamps, created_by/name, UNIQUE(brand_channel_id, service_type). RLS `bcr_read`/`bcr_write`.
- **`sale.service_type`** poblado por el webhook desde `pickupType`. Históricos en null.
- **RPC pendiente** (ver §1.3 deuda 1): diseño cerrado, espera coste de Catcher para hacerse completa de una vez.

### FRENTE B — Módulo de Integraciones (I1)
- Cara visible del conector multi-fuente que Folvy ya es por dentro (Last, Catcher, futuros Glovo/Uber/JE, HubRise). Disparado por observación de Julio sobre el panel de Last.app.
- **`connector`** (catálogo global, estilo `submodules`): code, category, connection_type, managed_by, direction, config_schema jsonb, features, is_available, status, sort_order. RLS: lectura autenticada, escritura `current_user_is_admin()`.
- **`account_connector`** (conexión por cuenta, RLS calcada de `brand_channel`): estados available→requested→connecting→connected→paused→error, scope account/brand/location, `credentials_ref` = referencia cifrada NUNCA en claro, external_account_id, UNIQUE por cuenta+conector+alcance.
- **Seed:** `lastapp` (POS, inbound, credentials/superadmin) + `catcher` (logistics, bidirectional, credentials/either, config_schema app_id/app_secret/location_id).
- **`connectorService`** + `types/integrations.ts` en módulo nuevo `src/modules/integrations/`.

### CATCHER (API confirmada, integración pendiente de credenciales)
- Marketplace B2B de última milla (no tarifa fija; coste por match repartidor↔precio máximo + stacking 2,5€/pedido extra).
- API `staging-api.catcher.es`, auth `appId`/`appSecret`/`client_secret` → token 24h cacheable.
- **Coste real = `transportPrice`** en `Webhook - Orders` (campo `courier`); también `payment` en `Get Order Detail` (presetPrice/matchedPrice/pitcherDeliveryPrice).
- Llave de cruce: **`externalId`** ↔ venta `sale`. `locationId` por local.
- `Order Create` → VISIÓN futura: Folvy podría publicar repartos a Catcher. No ahora.
- Integración = frente propio (como Last): Edge Function `catcher-webhook` + captura coste + cruce. Arranca al recibir credenciales.

DOCS NUEVOS (02/06 técnica): `folvy_economia_plataformas_diseno.md` v2 (reescrito), `folvy_integraciones_modulo_diseno.md` v1.


---

## SESIÓN 02/06/2026 (TARDE — DECISIÓN INTEGRADOR DIRECTO)

> Continuación de la jornada técnica. Foco: evaluación de integradores de delivery y decisión estratégica de arquitectura. NO se tocó código (salvo lo ya commiteado por la mañana). Trabajo de investigación, negociación y diseño estratégico. Resumen vivo en §1.0.bis, §1.2, §1.2.bis.

### El problema que disparó todo
Julio detectó que depender de Last.app (o de cualquier intermediario) es insostenible por 4 razones: coste (525€/mes estrangula la propuesta Folvy+cliente), pérdida del concepto 360, pérdida de control del flujo de datos (materia prima de todo Folvy), y que el integrador propio fideliza estructuralmente (cambiar de integrador que funciona es casi imposible). Ver §1.0.bis.

### Evaluación de integradores (ver §1.2)
Last.app (actual, caro, dueño del dato), HubRise (middleware puro, white-label, barato, pero Glovo-España incierto e incompatible con Last), KitchenHub (modelo ideal para revendedores pero USA, sin plataformas europeas), Otter (producto final que compite), Deliverect (tiene Glovo-España pero compite y caro). Conclusión: ningún intermediario resuelve el control del dato → ir DIRECTO.

### HubRise — negociación (a la espera)
Pricing: estándar 35€/local, dark kitchen por pedidos (3 locales de Llorente29 caen en tramo 35€ → ~105€/mes), partner desde 6ª cuenta (−28,6%), setup 25€/marca/plataforma/local. Negociado a 450€ (descuento agrupación 50%, primera marca gratis). Glovo-España sin fecha ni certeza. Correo enviado a Janaina (ES+EN) pidiendo: agrupación, hacer Folvy las configs (rechazado: alta JustEat/Glovo la hace HubRise), camino partner. NO hay sandbox (cuenta test "Folvy" en producción con cuota exenta).

### Glovo API directa (ver §1.2.bis) — PRIORIDAD Nº1
API oficial `glovoapp.com` (definition.yaml, OpenAPI 3.0). Staging `stageapi.glovoapp.com`. Acceso por email a partner.integrationseu@glovoapp.com. Auth por shared token + firma Glovo-Signature opcional. Recepción (Order Dispatched/Cancelled) + ciclo de vida completo (accept/ready/out_for_delivery/picked_up) + push de menú bidireccional + LAAS (repartidores de Glovo). El dato de pedido es MEJOR que Last para EP1 (order_type nativo, fees y descuentos desglosados y separados por pagador).

### Plan conector Glovo (frente mayor próxima sesión)
Diseñar doc primero (mapeo Glovo↔recipe_item/menu_item). Fases: G1 recepción (glovo-webhook→sale), G2 push menú, G3 ciclo estados, G4 LAAS. Vive en módulo Integraciones (I1 ya construido). Primer paso real: pedir acceso a Glovo por email.

DATO CLAVE: Llorente29 = 0% reparto propio hoy → RPC EP1 cerrable entera ya (100% platform_delivery), sin esperar a Catcher.


---

## SESIÓN 02/06/2026 (NOCHE — CIERRE: Módulo Folvy Connect completo + D2 Vault)

> Continuación de la jornada. Foco: terminar el módulo de Integraciones y avanzar el conector Glovo todo lo posible sin el acceso (que se solicitó y entró en cola: ticket INTSUPPO-1382). Resumen vivo en §1.1.

### Lo construido (commits del tramo)
- **Seed conector Glovo** en catálogo (`20260602T0300`).
- **Módulo Folvy Connect (I2):** module.tsx + moduleRegistry (línea, sin tocar App.tsx) + IntegrationsPage + IntegrationsMarketplacePage. Verificado en producción (aparece en TopBar, lista los 3 conectores).
- **Logos de marca:** bucket `connector-logos`, ConnectorAvatar (logo + fallback color/inicial). Logos procesados por Claude (256×256 fondo blanco) desde los originales de Julio. `connector.logo_url` poblado.
- **D2 cifrado de credenciales (completo):**
  - D2.1: columna `account_connector.config jsonb` + tipos regenerados.
  - D2.2a: funciones wrapper Vault (`20260602T2200`), SECURITY DEFINER, solo service_role.
  - D2.2b: Edge Function `connector-credentials` desplegada (valida JWT + wrappers, doble gating).
  - D2.3: ConnectorDetailPage (formulario dinámico desde config_schema) + connectorCredentialsService + enganche en Marketplace.
  - **Verificado end-to-end en prod:** save (token cifrado en Vault), status, clear (borra de Vault). Conexión de prueba creada y luego borrada → todo limpio (0 conexiones, 0 secretos).

### Glovo respondió
Email a partner.integrationseu@glovoapp.com → Glovo creó ticket **INTSUPPO-1382** vía su Internal Service Desk (Jira). "We're on it" (en cola). Esto desbloqueará G1 cuando entreguen credenciales de stage.

### Aprendizajes técnicos del tramo
Ver §1.3.HALLAZGOS: arquitectura modular del Shell (línea en registry), deno.json por Edge Function, gen types UTF-16→UTF-8, patrón Vault (wrappers en public, service_role, nunca INSERT crudo), gating de rol con p_user_id en el wrapper.

### Pendiente declarado
G1 Glovo (espera acceso), RPC EP1 (cerrable ya), Catcher I3 (espera credenciales), apunte del auto_accept por defecto, pantalla Canales, bandeja superadmin.

## SESIÓN 04/06/2026 — Folvy Supply C2: recepción de albarán + libro mayor de stock (ciclo cerrado) + blindaje anti-error

Sesión larga y muy productiva: se construyó y cerró C2 entero, con varias iteraciones de diseño guiadas por feedback de Julio.

### LO CONSTRUIDO (todo en producción, cuenta Folvy Interno)
- **C2.1 — estructura + ledger + UI base** (commit f96d049): 4 tablas (goods_receipt, goods_receipt_line, stock_movement=ledger, recipe_item_location_stock=snapshot WAC), RLS, correlativo ALB-. RPC confirm/void/recompute (SECURITY DEFINER, se prueban desde la app). WAC perpetuo append-only con coste sellado por movimiento. goodsReceiptService.ts (CRUD + qtyInBaseFromFormat + confirmReceipt con ripple cascadeFromItem RAW→platos→margen + voidReceipt + listLocationStock). UI: pestaña Recepciones, GoodsReceiptsPage, GoodsReceiptForm (contra-pedido/ciego), Registrar recepción en el detalle. Probado E2E (ALB-00001).
- **Cierre C2** (commit 02cb815, migración 20260604T1400): auto-estado del pedido (recompute_purchase_order_status en confirm/void → recibido/recibido_parcial/enviado solo; no toca terminales). Anular y corregir. Cancelar/Cerrar manual de último recurso.
- **Fix anular-y-corregir + UX** (commit 844c71c): BUG corregido — antes anulaba al pulsar aunque salieras sin guardar; ahora la original se anula SOLO al confirmar la corregida (orden seguro: 1º crea+confirma nueva, 2º anula vieja). Auto-volver con toast (fuera la pantalla de franja verde). Celda recibido destacada.
- **Recepción ANTI-ERROR / blind receiving** (commit fc74fa5): feedback de Julio (precargar la cantidad pedida en Recibido es peligroso con 30 líneas = confirmation bias). Benchmark (Finale/DataDocks/eFulfillment): blind count estándar para alto valor/volumen; híbrido. DISEÑO: celda Recibido VACÍA siempre; Pedido/Ya recibido/Pendiente referencia gris (listOrderLineReceived); botón Rellenar con lo pendiente opt-in; resumen antes de confirmar siempre; 2º clic reforzado solo si anomalía.
- **Resumen detallado + lenguaje llano** (commits 97d25cf, 9f4a09e): el contador 'De más: 1' confundía (se leía como 1 unidad). Panel reescrito en humano, con nombre de producto y cantidades: 'Cebolla Morada: cuentas 5, solo faltaban 2 (te sobran 3). Con esto tendrías 6 de un pedido de 3.' Sin contadores abstractos. De menos informa, no frena. Probado E2E.

### DECISIONES CLAVE
- Estado del pedido AUTOMÁTICO; manual (cancelar/cerrar) solo último recurso, terminal; la automatización nunca lo pisa.
- 'De más' no bloquea recibir (recibido≥pedido=completa); si fuera problema se trata con avisos IA (C2.2), no alterando el auto-estado.
- Recibido de más se mide y muestra contra lo pendiente Y contra el pedido total.
- Lote/caducidad: la línea ya los transporta y se persisten (hueco FEFO/APPCC); inputs visibles y lógica en su frente (no media tubería).

### FRENTES NUEVOS ANOTADOS (con disparador)
- **C2.2** — OCR foto albarán como propuesta a validar + create-on-scan (proveedor/artículo no existentes → source='ocr', needs_review, no toca coste hasta resolver) + copiloto IA de avisos en recepción (de más/menos, caducidades). Sobre la misma UI.
- **FEFO + trazabilidad de lote** — capturar lot_code/expiry al recibir → consumo por caducidad más próxima → trazabilidad para alertas sanitarias. Disparador: al construir inventario/consumo.
- **APPCC en recepción** — control de recepción (temperatura, estado embalaje, caducidad, conformidad transporte); una incidencia puede rechazar la línea y deja traza en recepción y APPCC. Obligación legal. Disparador: tras anti-error.
- **LOCAL ACTIVO de sesión** (DEUDA) — el location_id operativo debe salir del contexto sesión/dispositivo, no de un selector manual (en cocina = error seguro). Modelo de datos ya correcto; es solo UI. Contención: ninguna pantalla nueva añade selector manual de local. Disparador: antes de producción.

### NOTA OPERATIVA
- **ALB-00003 quedó ANULADO** por el bug viejo de anular-y-corregir (se anuló al pulsar, antes del fix). Si ese stock debía estar dentro, rehacer esa recepción.
- **Higiene git:** los últimos push empaquetaron muchos objetos (cruft); al arrancar, revisar `git status` por si quedó algo sin trackear (incluida data confidencial Llorente29 JSON — saneamiento git ya pendiente, sesión dedicada).

### MÉTODO REFORZADO
- El anti-error nació de feedback de Julio + benchmark obligatorio ANTES de diseñar (confirmation bias / blind receiving). UI pensada para personal de cocina poco formado: frases con nombre de producto, no jerga ni contadores abstractos.

## SESIÓN 05/06/2026 (MAÑANA — Catálogo de Marca Fase A + importador Last.app + pantalla Menú)

### LO CONSTRUIDO
- **Esquema Fase A + A6 (commits 8716f9c, 47eb640):** 8 tablas nuevas para el catálogo comercial de marca: menu_category, menu_item_override, modifier_group, modifier_option, modifier_group_assignment, modifier_recipe_impact, combo_slot, combo_slot_option. menu_item ampliado (product_type, external_id; channel_id+recipe_item_id NULLABLE). sale_line normalizada. RLS + idempotencia. Modelo: menu_item = verdad de MARCA, canal = variante en override. Combo sin escandallo propio, coste = Σslots.
- **Importador Last.app (commit ae855fa):** Edge Function `lastapp-catalog-import` (auth dual, `--no-verify-jwt`). Trae catálogo comercial "en uso": locations→brands→catalogs.default, filtra vacías + canal informes, cruzado con GET org catalog. Marca por nombre + BRAND_ALIAS. Idempotente por external_id. NO crea recipe_items ni costes. Componentes de combo entran como productos. Real Llorente29: 151 productos, 17 combos, 43 grupos modificadores, 9 marcas. Tabla rasa total previa.
- **Pantalla Menú (commit 9ace0e7):** KitchenMenuPage + brandCatalogService, ruta 'menu'. Carta de marca READ-ONLY: selector marca, KPI cobertura escandallo (0%=onboarding), categorías + productos con estado escandallo, combos expandibles.

## SESIÓN 05/06/2026 (TARDE — Ficha de Producto B1 + Economía de Canal E1)

### LO CONSTRUIDO
- **B1 — Ficha de producto (commit 9b0abdf):** CatalogProductDetailPage con índice sticky lateral + secciones apiladas (decisión UX Baymard: tabs esconden; índice pegajoso da overview, como Otter). Secciones: Datos (editable), Precios (contenedor E2), Modificadores (lectura), Disponibilidad (contenedor), Avanzado (contenedor).
- **Documento de diseño economía/canal/promos (commit 7a3b0db):** `docs/folvy_economia_canal_promociones_diseno_2026-06-05.md` — modelo completo margen 3 niveles, IVAs, conector multi-broker, gestor campañas Ómnibus, 10 fases.
- **E1 datos (commit efd8f5e, migración 20260605T0300):** tabla channel_rate (defecto por canal) + función menu_item_economics con fallback por especificidad. database.ts regenerado.
- **E1 UI (commit 6c52f54):** zona Ajustes en sidebar Kitchen + channelRateService + KitchenSettingsPage. Configura comisión % por canal + tipo de servicio.

### DECISIONES CLAVE
- Catcher = broker reparto propio (last-mile), NO agregador de comisiones. Coste real ~6,30€/pedido Llorente29. JELP = segundo broker → conector multi-broker.
- Margen en 3 niveles: (1) unitario PVP, (2) real por pedido, (3) canal por periodo. Ads solo nivel 3.
- Ley Ómnibus: precio promocionado sobre mínimo 30 días. Técnica artículo-espejo para esquivar legalmente. NADIE cierra este bucle.
- IVA heterogéneo: comida 10%, bebida alcohólica/azucarada 21%, transporte 21%. Bases homogéneas.
- Ficha producto: secciones apiladas + índice sticky (NO tabs). Baymard.

### PENDIENTE
- Verificar E1 en vivo. E2 cascada margen en ficha. brand_channel vacío. Fotos catálogo (Last.app no las trae).
- CONTEXTO_CLAUDE.md NO se actualizó al cierre de esta sesión → actualizado en la sesión del 06/06.

---

