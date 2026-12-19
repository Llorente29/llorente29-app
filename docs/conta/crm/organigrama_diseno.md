# Organigrama del despacho y reparto a partir de él — diseño

> Rama `crm/organigrama-diseno`. **Solo diseño y maqueta**: no construye nada ni toca la base.
> Maqueta: `docs/conta/crm/organigrama_maqueta.html` (selector arriba; también `?p=arbol|lista|persona|reparto|baja|vacaciones|arranque&paso=1..3&tema=oscuro`).
> Capturas: rama `capturas/crm/organigrama-diseno`, en `docs/conta/capturas/crm/organigrama-diseno/`.
> Todos los nombres y cifras de la maqueta son inventados y se ven inventados (T11): «Despacho Ejemplo», «Ana Ejemplo», «Bruno Prueba»…

## 0. El problema, en una línea

Hoy **Reparto** copia de Bitrix24 a los responsables **persona por persona y usuario por usuario**. Como 14 de las 15
personas de Bitrix24 no tienen usuario en Sumied, las 3.686 propuestas nacen con `user_id` nulo,
`conta_crm_reparto_aceptar_todas` (20261217T2230_crmrep_reparto_responsables.sql:26) no acepta ninguna («Aceptar
todas» sale a 0) y 114 tareas se quedan sin nadie. Falta lo que tienen los demás CRM: **una estructura (áreas, jefes,
personas) de la que salga el responsable**, y que Bitrix24 sea una pista, no la fuente.

La idea entera: **el responsable de un cliente en un área sale del organigrama** (quién está en esa área, cuánto
lleva ya y qué decía Bitrix24), y **se ancla a la persona, no al usuario**. El usuario se le da después y no frena el
reparto.

## 1. Cómo lo resuelven los líderes (lo que sirve para 15–40 personas)

| Producto | Pieza | Qué nos llevamos |
|---|---|---|
| **Salesforce** | *Role hierarchy* (ver hacia arriba), *Territories* con reglas de asignación, *Queues* (la ficha es de la cola hasta que alguien la coge), *Omni-Channel* por habilidad y capacidad | Tres ideas separadas: **quién ve** (jerarquía), **quién lleva** (regla por territorio = nuestra área) y **cola** cuando no hay nadie. Para 15–40 personas, sin territorios anidados ni puntuaciones configurables. |
| **HubSpot** | *Teams* jerárquicos (equipo principal y adicionales), visibilidad «del equipo», rotación de propietario en *workflows* | Una persona puede estar en **varios equipos** con uno principal. La rotación sola reparte a ciegas: nosotros, por carga y con motivo. |
| **Zoho CRM** | Roles + perfiles, *Territory management*, reglas de asignación *round robin* y *load balancing* | El **equilibrio por carga** como criterio explícito, no la rueda. |
| **Pipedrive** | *Teams* y grupos de visibilidad; la asignación, a base de automatizaciones | Lo mínimo: equipos y quién ve. Confirma que sin estructura el reparto acaba en reglas sueltas (lo que nos pasa). |
| **Bitrix24** | *Estructura de la empresa*: departamentos en árbol con jefe y adjunto; gráfico de ausencias; al despedir a alguien, el administrador reasigna sus tareas en bloque con un filtro ([ayuda](https://helpdesk.bitrix24.com/open/25979355/)) | El **árbol con jefe** (ya lo copiamos: `conta_crm_bitrix_departamento`). Y lo que le falta: la ausencia **no** reasigna nada, y la baja deja la reasignación a mano. Ahí ganamos. |
| **Karbon** | *Client owner* y *client manager* por cliente, *colleague capacity* semanal con su vista de carga, reasignación en bloque ([capacidad](https://karbonhq.com/project-management), [en bloque](https://help.karbonhq.com/en/articles/9788361-reassign-work-items-in-bulk)) | **Capacidad por persona** y **vista de carga** junto a lo asignado. Sus usuarios se quejan de que solo hay dos papeles fijos: nosotros, **un responsable por área**. |
| **TaxDome** | Roles de cuenta (*account roles*) y automatizaciones del embudo que asignan el trabajo al rol de ese cliente ([roles](https://help.taxdome.com/article/1863-workflow-advanced-using-account-roles)) | **La tarea se asigna al papel en el cliente** («el de Laboral de este cliente»), no a un nombre. Es nuestro `conta_crm_cliente_responsable` por área. |
| **Canopy** | Roles por cliente en la plantilla de ficha; las tareas de plantilla se asignan al rol y se resuelven por cliente; colas por rol ([roles](https://www.getcanopy.com/blog/using-roles-to-build-a-work-queue/)) | **Cola por área** cuando el papel no tiene persona. El trabajo sigue al papel aunque cambie la persona. |
| **a3ASESOR (Wolters Kluwer)** | Reparto de trabajos y clientes entre empleados, carga y rentabilidad por responsable y cliente ([Business 360](https://assets.contenthub.wolterskluwer.com/api/public/content/2411606-ficha-producto-a3asesor-business-360-a155194bd8)) | La **carga por responsable** como cifra de dirección, no solo operativa. |
| **Sage Despachos** | Expedientes, tareas y cargas de trabajo ([producto](https://www.sage.com/es-es/productos/sage-despachos/)) | Lo mismo; su documentación pública no describe responsable por área ni suplencias. |

**Conclusión para un despacho de 15–40 personas:** un árbol corto (despacho → área → personas), **un responsable por
cliente y área**, **capacidad** por persona y área, **cola por área**, y **traspasos con vista previa** (baja,
vacaciones). Ninguno de los de despachos hace bien lo último; es la parte que más vale.

## 2. Lo que ya existe (y se reutiliza)

| Pieza | Dónde | Uso en este diseño |
|---|---|---|
| Pantalla Equipo, pestañas Personas · Departamentos · Roles · Colas · Horarios | `src/modules/conta/crm/equipo/EquipoPage.tsx`, ruta `crm/equipo` | El organigrama es **la pestaña Departamentos renovada** (decisión D1). |
| `conta_crm_departamento` (árbol: `padre_id`, `responsable_id` → persona, `borrado_traspaso`) | 20261213T0905_crm16_departamentos.sql:25 | Las **áreas** son departamentos marcados con su área (columna nueva `area`). El jefe es `responsable_id`. |
| `conta_crm_persona.departamento_id` | misma migración, :77 | Departamento principal de la persona. |
| `conta_crm_persona` (`user_id` opcional, `bitrix_id`, `baja_at`, `baja_a`, `baja_traspaso`) | 20261213T0815_crm15_personas.sql:31 | **La persona es el ancla**; el usuario llega después. La baja ya apunta a quién pasó lo suyo. |
| `conta_crm_cliente_responsable` (`area` ∈ general, fiscal, contable, laboral, renta; `estado` vigente/propuesta/anterior/descartada; `origen` sumied/bitrix; único vigente y único propuesta por cliente y área) | 20261217T1530_fd10_responsables.sql:35 | **Un responsable por cliente y área**: no cambia. Se le añaden `persona_id` y `motivo`. |
| `conta_crm_bitrix_campo_area` (campo de Bitrix24 → área) | misma migración | Para saber qué campo de Bitrix24 dice quién llevaba cada área (la pista). |
| `conta_crm_reparto_aceptar_todas`, `_diagnostico`, `_recalcular`, `_unir_hilos`; invitar y unir usuarios | 20261217T2230, 2235, 2330 | Se conservan. «Por áreas» los llama con la propuesta nueva. |
| `conta_crm_tarea.responsable_id`, `equipo`, `cola` (`'bandeja'`) | 20261210T1830_crm01_nucleo.sql:323; 20261219T0100_bch1_correo_cliente.sql:47 | La **cola del área** = `cola = 'bandeja'` + `equipo = <área>`. No hace falta tabla nueva. |
| Respaldo de responsable `_conta_crm_bch_responsable` y su registro `conta_crm_bch_cambio` | 20261219T0115_bch4_tareas_sin_responsable.sql | Se le añade un escalón: «el responsable del área del cliente», antes de la cola. |
| `conta_crm_ausencia` (tipo vacaciones/baja/permiso/formación/festivo/otra, `suplente`, `quitada_at`); `_conta_crm_suplente_de`, `_conta_crm_cubro` | 20261214T1235_crm19_horarios.sql:49, :134 | **Las vacaciones ya existen** con suplente. Falta lo que pasa con las tareas: el traspaso con vista previa. |
| `conta_crm_rol_def` (`fichas`/`tareas`/`cambiar` = suyo, departamento, todo; `ajustes`) y `_conta_crm_puede` | 20261213T1035_crm17_roles.sql:35; 20261213T1036_crm17_permisos.sql:107 | Los permisos del organigrama salen de aquí (§9). |
| Copia de Bitrix24: `conta_crm_bitrix_crudo` (20261211T1915_crm05:91), `conta_crm_bitrix_departamento` (`nombre`, `padre`, `jefe`; 20261212T1905_crm08:46), `conta_crm_bitrix_equipo.departamentos` (de `UF_DEPARTMENT`), `conta_crm_departamento_bitrix` (enlace) | — | **Solo lectura.** El primer arranque propone las áreas desde sus departamentos. |
| Folvy: `employees` (con `account_id` desde 20260807T1700_f0_5_a1), `clock_entries`, `vacations` | 00000000000000_baseline.sql:2975, :2846, :3930 | Fase 2: la ausencia aprobada en Folvy podría crear la `conta_crm_ausencia` (D7). Hoy no se toca. |

Lo que **no** existe: tabla de áreas por persona (una persona en Fiscal **y** Renta), capacidad, suplente fijo,
propuesta anclada a persona, motivo de la propuesta y el registro de un traspaso. Es lo único que se añade (§10).

## 3. Áreas del despacho

- Las áreas de responsable son las de FD10: **General, Fiscal, Contable, Laboral, Renta**. *Mercantil* no está en el
  `check` de `conta_crm_cliente_responsable.area`: añadirla es «cambiar en caliente» (ampliar el `check`), no «solo
  añadir». Se deja como **D2**. En la maqueta sale como área sin responsables por cliente (solo personas), para que se vea.
- Un **área** es un `conta_crm_departamento` con `area` puesto. Su **jefe** es `responsable_id`. Debajo puede haber
  equipos (departamentos hijos sin `area`, p. ej. «Fiscal · Sociedades» y «Fiscal · Autónomos»): heredan el área del padre.
- Cada área enseña: jefe, personas, clientes con responsable, clientes sin responsable, tareas en su cola y carga
  media. Ordena, no esconde (regla 7): las áreas vacías se ven, con su aviso.

## 4. Personas

Una persona (`conta_crm_persona`) tiene:

- **Usuario de Sumied**: con usuario · invitado (pendiente de entrar) · sin usuario. *Sin usuario no frena nada*: puede
  ser responsable propuesto; lo que no puede es ser **vigente** (el `check` de FD10 exige `user_id`). Ver D3.
- **Áreas** (`conta_crm_persona_area`, nueva): en cuáles trabaja, con papel `jefe` · `miembro` · `apoyo` (apoyo = no
  recibe clientes nuevos, solo cubre). Una principal, que coincide con su `departamento_id`.
- **Capacidad** por área: cuántos clientes puede llevar (p. ej. Fiscal 120, Renta 60). Sin capacidad, cuenta la media del área.
- **Carga** = clientes vigentes del área / capacidad, más tareas abiertas que vencen en 14 días. Tres tramos:
  hasta 85 % normal, 85–100 % llena, más de 100 % pasada. En la maqueta, barra fina con el tramo en color.
- **Suplente fijo** (`suplente_id`, nuevo): quien le cubre si la ausencia no dice otro. Orden: suplente de la ausencia →
  suplente fijo → jefe del área → cola del área.

## 5. Un responsable por cliente y área

No cambia el modelo de FD10: una fila vigente por `(cliente, área)`. Cambia **de dónde sale**: del organigrama, y se
apunta la **persona** (`persona_id`) aunque aún no tenga usuario. Cuando la persona recibe usuario, sus propuestas toman
`user_id` y ya se pueden aceptar (eso arregla el 0 de hoy sin tocar `aceptar_todas`, que sigue exigiendo `user_id`).

## 6. Cómo propone Reparto («Por áreas»)

Para cada cliente y área sin vigente (`conta_crm_reparto_por_area`, nueva; lee, propone y no acepta):

1. **Lo que ya hay manda**: con vigente, no se propone nada.
2. **Pista de Bitrix24**: si el campo de Bitrix24 de esa área (`conta_crm_bitrix_campo_area`) apunta a una persona que
   **está en esa área** y no está pasada de carga → ella. Motivo: «Lo llevaba en Bitrix24».
3. **Mismo grupo**: si otro cliente del mismo grupo (las relaciones de la ficha) ya tiene responsable en el área → ese.
   Motivo: «Lleva el resto del grupo Ejemplo».
4. **Carga**: si no, la persona del área (papel miembro o jefe) con menos carga. Motivo: «Fiscal · 58 % de carga».
5. **Nadie en el área**: no se inventa responsable; se apunta «Sin nadie en Mercantil» y sus tareas van a la cola del área.

Cada propuesta lleva su **motivo** (`motivo jsonb`: `{regla, pista_bitrix, carga_antes, carga_despues}`) y la pantalla
lo enseña en palabras. Si Bitrix24 decía otra cosa, se ve: «En Bitrix24 era de Bruno Prueba, que está en Laboral».
La propuesta reparte **en bloque por área y persona** («Aceptar las 812 de Fiscal») con la carga de cada persona antes
y después a la vista; nunca a ciegas.

## 7. Altas, bajas, vacaciones y ausencias

Todo cambio de persona pasa por **un traspaso**: se prepara (vista previa con su contenido), se confirma y se puede
deshacer. Regla 8: el botón dice lo que hace y el resultado lo cuenta.

| Caso | Clientes | Tareas abiertas | Vuelta |
|---|---|---|---|
| **Alta** | Ninguno de golpe. Reparto propone darle clientes de quien está pasado de carga en su área (opcional). | — | — |
| **Vacaciones / permiso / formación** (`conta_crm_ausencia`) | **No se mueven**: siguen siendo suyos; el suplente los ve y recibe sus avisos (ya lo hace CRM19). | Las que **vencen dentro de la ausencia** pasan al suplente, marcadas «cubriendo a…». | Al volver, las no hechas **vuelven solas** a su responsable (D5), con aviso. |
| **Baja larga** (tipo `baja`) | Igual que vacaciones; si pasa de 30 días, Reparto propone repartir sus clientes (D6). | Todas las abiertas, al suplente. | Igual. |
| **Baja definitiva** (`conta_crm_persona.baja_at`) | Por área, con las reglas del §6 (sin la pista de Bitrix24 si apunta a ella). | Siguen a su cliente: al nuevo responsable del área; las sin cliente, al suplente; si no, a la cola del área. | No. Se puede deshacer 24 h. |

**La pantalla de confirmación** enseña, antes de pulsar: cuántos clientes y a quién, por área, con el motivo; cuántas
tareas y a dónde; quién recibe aviso; y lo que **no** se toca (historial, conversaciones, firmas). El botón:
«Dar de baja y pasar 38 clientes y 21 tareas». Al acabar: «Hecho. 38 clientes y 21 tareas pasados a 3 personas.
Avisadas Nerea Prueba, Óscar Ejemplar y Paula Ficción. · Deshacer». Se registra en `conta_crm_traspaso` (+ líneas), como
hoy `baja_traspaso` y `conta_crm_bch_cambio`.

## 8. La cola, cuando no hay responsable

- Una tarea sin responsable busca, por orden: responsable del cliente en el área de la tarea → (si está ausente) su
  suplente → el escalón de hoy (`_conta_crm_bch_responsable`: persona de la conversación, regla del buzón) → **cola del
  área** (`cola = 'bandeja'`, `equipo = 'Fiscal'`).
- La cola del área la ve todo el área y **la reparte su jefe**; «Coger» la asigna a quien pulsa. En el organigrama,
  cada área enseña su cola con número (badge: aquí sí se filtra, regla 7).
- Sin área conocida, la cola general de la bandeja, como hoy.

## 9. Permisos

| Quién | Puede |
|---|---|
| Rol con `ajustes = true` (Administrador, de serie) | Todo: áreas, jefes, personas, capacidades, suplentes, aceptar cualquier reparto, bajas. |
| **Jefe de un área** (`papel = 'jefe'`) | En su área: aceptar o cambiar propuestas, mover clientes entre sus personas, repartir su cola, confirmar vacaciones de su gente. No crea ni borra áreas. |
| Cualquier persona | Ver el organigrama entero (quién lleva qué es información de trabajo). Pedir sus vacaciones (crea la ausencia; el traspaso lo confirma su jefe). |

Se comprueba en servidor con `_conta_crm_puede` y `conta_crm_rol_def`; la baja definitiva, solo con `ajustes`.

## 10. Qué haría falta en la base (solo añadir)

Comprobado en `supabase/migrations` (regla 40) que **ningún nombre existe** hoy: `conta_crm_persona_area`,
`conta_crm_traspaso`, `conta_crm_traspaso_linea`, `conta_crm_organigrama`, `conta_crm_reparto_por_area`,
`conta_crm_traspaso_preparar`, `conta_crm_traspaso_aplicar`, `conta_crm_traspaso_deshacer`,
`conta_crm_persona_area_guardar`, `conta_crm_organigrama_empezar`; y que las columnas no chocan. **`conta_crm_ausencia`
ya existe y se reutiliza** (no se crea otra).

| Objeto | Qué | Tipo |
|---|---|---|
| `conta_crm_departamento.area` | `text null`, `check (area in ('general','fiscal','contable','laboral','renta'))`; único por cuenta donde no es nulo y no está borrado | columna, añadir |
| `conta_crm_persona.suplente_id` | `uuid null references conta_crm_persona(id) on delete set null` | columna, añadir |
| `conta_crm_persona.employee_id` | `uuid null` (Folvy `employees.id`; fase 2, D7) | columna, añadir |
| `conta_crm_persona_area` | `account_id`, `persona_id → conta_crm_persona`, `area` (mismo `check`), `papel` (`jefe`/`miembro`/`apoyo`), `capacidad int null`, `principal bool`, `cambiado_at/por`; PK `(persona_id, area)`; único `(account_id, area)` donde `papel = 'jefe'` | tabla, añadir |
| `conta_crm_cliente_responsable.persona_id` | `uuid null references conta_crm_persona(id)`. El `check` de vigente sigue con `user_id` | columna, añadir |
| `conta_crm_cliente_responsable.motivo` | `jsonb null` | columna, añadir |
| `conta_crm_traspaso` | `id`, `account_id`, `causa` (`alta`/`baja`/`ausencia`/`reparto`), `persona_id`, `ausencia_id null → conta_crm_ausencia`, `desde`, `hasta`, `estado` (`preparado`/`aplicado`/`deshecho`/`vuelto`), `resumen jsonb`, `aplicado_at/por`, `deshecho_at/por` | tabla, añadir |
| `conta_crm_traspaso_linea` | `traspaso_id`, `que` (`cliente`/`tarea`), `party_id` o `tarea_id`, `area`, `de_persona`, `a_persona`, `a_cola bool`, `motivo`, `temporal bool` | tabla, añadir |
| Funciones | `conta_crm_organigrama` (lee árbol + carga), `conta_crm_persona_area_guardar`, `conta_crm_reparto_por_area` (propone), `conta_crm_traspaso_preparar` / `_aplicar` / `_deshacer`, `conta_crm_organigrama_empezar` (arranque) | nuevas |

Nada se borra ni se reescribe. La única pieza «en caliente» posible es Mercantil (D2). Ninguna toca el camino del pedido,
facturación, cobros, `conta_recibo*` ni `conta_recobro*`.

## 11. El camino desde hoy (15 personas de Bitrix24, 1 con usuario, 3.686 propuestas)

Un asistente de **tres pasos**, que se puede dejar a medias (`crm/equipo/empezar`):

1. **Áreas.** Lee `conta_crm_bitrix_departamento` y propone un área por departamento («Departamento fiscal → Fiscal»),
   con su jefe de Bitrix24 como jefe propuesto. Se aceptan, se cambian o se dejan fuera.
2. **Personas.** Las 15, cada una con su área de Bitrix24 (`UF_DEPARTMENT`), papel y capacidad propuestos. La columna
   «Usuario» dice: 1 con usuario, 14 sin; «Invitar a las 14» usa el invitar que ya existe (CRMREP). **No hace falta
   esperar a que entren** para el paso 3.
3. **Reparto.** Recalcula las 3.686 propuestas por área (§6), ancladas a persona. Se ven por área con su motivo y la carga
   resultante, y se aceptan por bloques. Las de personas que aún no han entrado quedan «aceptadas, a la espera del
   usuario» y se hacen vigentes solas cuando entran (D3). Sin estado nuevo: siguen en `estado = 'propuesta'` con
   `motivo.aceptada_at` y `motivo.aceptada_por`; al recibir usuario, la misma función que une el usuario las pasa a vigentes. Las 114 tareas sin nadie: las que ya tienen persona con usuario
   pasan a ella; las de personas sin usuario esperan en la cola de su área **con el nombre de su persona** (la tarea se
   asigna a un usuario, `conta_crm_tarea.responsable_id`) y pasan solas cuando entra; las que no tienen a nadie, a la
   cola del área. La pantalla lo cuenta antes y después. Con 1 usuario de 15, **invitar es lo que de verdad desatasca**:
   el organigrama hace que invitar baste, sin repetir el reparto.

La vista «Desde Bitrix24» de hoy se queda como segunda pestaña de Reparto, para comparar.

## 12. Rutas, menú y Ctrl+K

| Pantalla | Ruta | Menú | Ctrl+K |
|---|---|---|---|
| Organigrama (árbol / lista) | `crm/equipo?vista=organigrama` (pestaña de Equipo) | CRM › Despacho › Equipo › Organigrama | «Organigrama», «Áreas» |
| Ficha de una persona | `crm/equipo/persona/:id` | desde el organigrama y Personas | el nombre de la persona |
| Reparto por áreas | `crm/responsables-bitrix?vista=areas` (pestaña por defecto) | CRM › Despacho › **Reparto** (hoy «Reparto y usuarios») | «Reparto», «Responsables» |
| Baja / vacaciones (confirmación) | panel sobre la ficha de la persona | botón en la ficha | «Dar de baja…», «Vacaciones de…» |
| Primer arranque | `crm/equipo/empezar` | aviso en Equipo y en Reparto mientras no esté hecho | «Empezar el organigrama» |

Todas entran en `PAGINAS_CRM` (`src/modules/conta/crm/menu.ts`), en `module.tsx` y en el mapa único
`src/modules/conta/mapa/pantallas.ts`, con su «## Dónde vive» en el PR (regla 50). Ctrl+K es el buscador de la piel
(`src/modules/conta/crm/piel/Piel.tsx:79`), que ya lee `PAGINAS_CRM`.

## 13. Decisiones para Julio

- **D1.** El organigrama sustituye la pestaña «Departamentos» de Equipo (recomendado) o va aparte.
- **D2.** ¿Mercantil es área con responsable por cliente? Exige ampliar el `check` de FD10 (cambio en caliente, con su
  cabecera `-- cambia: … · prueba: …`).
- **D3.** Persona sin usuario: propuesta aceptada «a la espera» que se hace vigente al entrar (recomendado) o invitar
  primero a las 14 y luego aceptar.
- **D4.** Pesos del reparto: Bitrix24 primero si cabe en la carga (recomendado) o carga primero siempre.
- **D5.** Vacaciones: las tareas no hechas vuelven solas al volver (recomendado) o se quedan con el suplente.
- **D6.** Baja larga: a partir de cuántos días se proponen repartir sus clientes (propuesta: 30).
- **D7.** Fase 2: ¿las vacaciones de Folvy (`vacations`) crean la ausencia del CRM?
- **D8.** ¿El jefe de área puede confirmar las vacaciones de su gente, o solo el administrador?
