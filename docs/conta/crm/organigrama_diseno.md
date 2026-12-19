# Organigrama del despacho y reparto a partir de él — diseño (v2)

> Rama `crm/organigrama-diseno`. **Solo diseño y maqueta**: no construye nada ni toca la base.
> Maqueta: `docs/conta/crm/organigrama_maqueta.html`. Se navega con el selector de arriba o con la dirección:
> `?p=arbol|lista|persona|miarea|mover|reparto|baja|vacaciones|arranque|estados&paso=1..3&hecho=1&tema=oscuro`.
> Capturas: rama `capturas/crm/organigrama-diseno`, en `docs/conta/capturas/crm/organigrama-diseno/`.
> Todo lo que sale es inventado y se ve inventado (T11): «Despacho Ejemplo», «Ana Ejemplo», «Bruno Prueba»…
> v2: responde punto por punto a la revisión del experto independiente. La tabla de respuestas está en el §15.

## 0. El problema y la idea

Hoy **Reparto** copia de Bitrix24 a los responsables persona por persona. 14 de las 15 personas no tienen usuario en
Sumied, así que las 3.686 propuestas nacen con `user_id` nulo. `conta_crm_reparto_aceptar_todas`
(20261217T2230_crmrep_reparto_responsables.sql:26) solo acepta las que tienen usuario y sale a 0. Además, 114 tareas
se quedan sin nadie.

La idea: **el responsable de un cliente en un área sale del organigrama**, es decir, de quién está en esa área y cuánto
lleva. Bitrix24 es solo una pista. La propuesta se ancla a la **persona**, no al usuario.

**Lo que hay que decir sin rodeos (punto 19):** el organigrama ordena, pero **lo que desatasca es invitar a las 14**.
Mientras una persona no entra en Sumied:

| No puede… | Porque… |
|---|---|
| ser responsable **vigente** de un cliente | el `check` `conta_crm_cliente_responsable_vigente_con_usuario` (fd10) exige `user_id` |
| recibir una tarea | `conta_crm_tarea.responsable_id` es un usuario (crm01:330) |
| cubrir a nadie ni tomarse vacaciones con traspaso | `conta_crm_ausencia` va por `user_id` y `suplente`, y `_conta_crm_suplente_de` (crm19_horarios:134) exige que el suplente esté activo en `user_profiles` |
| ver sus clientes ni su Hoy | no entra |

Lo que **sí** puede, desde el primer día, es tener clientes **propuestos y aceptados a la espera** y tareas **apartadas
con su nombre** en la cola de su área. En cuanto entra, todo eso pasa a ella sola, sin repetir el reparto (§6.3).
Por eso el primer arranque (§12) pone «Invitar a las 14» en el centro.

### Dos momentos, siempre etiquetados (punto 13)

La maqueta enseña dos momentos y nunca los mezcla. Cada pantalla dice el suyo en la barra de arriba.

- **Hoy, sábado 19/12.** 1 de 15 personas con usuario y 3.686 propuestas sin aceptar. Pantallas: **Reparto** y
  **Primer arranque**.
- **En marcha, lunes 22/12.** Reparto aceptado, invitaciones enviadas, 13 de 15 dentro. Siguen sin entrar Hugo Maqueta
  y Paula Ficción. Pantallas: **organigrama**, **persona**, **Mi área**, **pasar clientes**, **baja**, **vacaciones** y
  **estados**.

En el momento «en marcha», los clientes de quien aún no ha entrado salen como **«a la espera»**, nunca como vigentes.

## 1. Cómo lo resuelven los líderes (lo que sirve para 15–40 personas)

| Producto | Pieza | Qué nos llevamos |
|---|---|---|
| **Salesforce** | *Role hierarchy* (se ve hacia arriba), *Territories* con reglas de asignación, *Queues* (el registro es de la cola hasta que alguien lo coge), *Omni-Channel* por habilidad y capacidad | Tres ideas separadas: **quién ve** (jerarquía), **quién lleva** (regla por territorio, que para nosotros es el área) y **cola** cuando no hay nadie. Sin territorios anidados. |
| **HubSpot** | *Teams* jerárquicos (uno principal y otros adicionales), visibilidad «del equipo», rotación de propietario en los *workflows* | Una persona puede estar en **varias áreas**. La rotación reparte a ciegas: nosotros, por carga y con motivo. |
| **Zoho CRM** | Roles y perfiles, *Territory management*, asignación *round robin* y *load balancing* | El **equilibrio por carga** como criterio explícito. |
| **Pipedrive** | *Teams* y grupos de visibilidad; la asignación, con automatizaciones | Sin estructura, el reparto acaba en reglas sueltas. Es lo que nos pasa hoy. |
| **Bitrix24** | *Estructura de la empresa*: departamentos en árbol con jefe; gráfico de ausencias; al despedir a alguien, el administrador reasigna sus tareas en bloque con un filtro ([ayuda](https://helpdesk.bitrix24.com/open/25979355/)) | El árbol con jefe (lo copiamos ya). Lo que le falta: la ausencia **no** reasigna nada y la baja se reparte a mano. Ahí ganamos. |
| **Karbon** | *Client owner* y *client manager*, capacidad semanal por persona con su vista de carga, **reasignación en bloque** ([capacidad](https://karbonhq.com/project-management), [en bloque](https://help.karbonhq.com/en/articles/9788361-reassign-work-items-in-bulk)) | **Capacidad por persona** y **pasar trabajo en bloque** entre dos personas (§9.2). Sus usuarios se quejan de que solo hay dos papeles fijos: nosotros, **un responsable por área**. |
| **TaxDome** | Roles de cuenta y automatizaciones que asignan el trabajo al rol de ese cliente ([roles](https://help.taxdome.com/article/1863-workflow-advanced-using-account-roles)) | La tarea va **al papel en el cliente** («el de Laboral de este cliente»). Es nuestro FD10. |
| **Canopy** | Roles por cliente, tareas de plantilla asignadas al rol, colas por rol ([roles](https://www.getcanopy.com/blog/using-roles-to-build-a-work-queue/)) | **Cola por área** cuando el papel no tiene persona. |
| **a3ASESOR (Wolters Kluwer)** | Reparto de trabajos y clientes entre empleados; carga y rentabilidad por responsable ([Business 360](https://assets.contenthub.wolterskluwer.com/api/public/content/2411606-ficha-producto-a3asesor-business-360-a155194bd8)) | La carga por responsable como cifra de dirección. |
| **Sage Despachos** | Expedientes, tareas y cargas de trabajo ([producto](https://www.sage.com/es-es/productos/sage-despachos/)) | Su material público no describe responsable por área ni suplencias. *No verificado más allá de eso.* |

**Para 15–40 personas:**

- un árbol corto: despacho → área → personas;
- **un responsable por cliente y área**;
- **capacidad** por persona y área;
- **cola por área**;
- **traspasos con vista previa** (baja, vacaciones, pasar clientes).

## 2. Lo que ya existe, y qué se hace con ello

| Pieza | Dónde | En este diseño |
|---|---|---|
| Equipo: pestañas Personas · Departamentos · Roles · Colas · Horarios | `src/modules/conta/crm/equipo/EquipoPage.tsx` | El organigrama sustituye a «Departamentos» (D1). |
| `conta_crm_departamento` (árbol: `padre_id`, `responsable_id` → persona) | 20261213T0905_crm16_departamentos.sql:25 | Un departamento con `area` es un **equipo del área**. **Su `responsable_id` es el jefe y es la única fuente** (punto 6). |
| `conta_crm_departamentos_empezar(p_cuenta, p_desde)` | crm16:413 | **Se reutiliza** en el paso 1 del arranque para crear el árbol desde Bitrix24. Después se le pone el área a cada uno (punto 10). |
| `conta_crm_persona` (`user_id` opcional, `departamento_id`, `baja_*`) | 20261213T0815_crm15_personas.sql:31; crm16:77 | La persona es el ancla. |
| `conta_crm_persona_baja(p_cuenta, p_clave, p_a)` | crm15:325 | **El traspaso nuevo la llama** al final, con lo que sobra (punto 9, §8.3). |
| `conta_crm_cliente_responsable` (FD10) | 20261217T1530_fd10_responsables.sql:35 | Un responsable por cliente y área. Se le añaden columnas (§11). |
| `conta_crm_cliente_responsable_proponer` | fd10:383 | **Cambia en caliente**: hoy borra todas las propuestas `bitrix` en cada recálculo (punto 5). |
| `conta_crm_reparto_aceptar_todas` | crmrep:26 | Cambia en caliente (§11.2). |
| `conta_crm_reparto_casar` y `conta_crm_reparto_tras_invitar` | 20261217T2330_crmrepb_invitar_unir.sql:152 y :126 | Cambian en caliente: al casar un usuario con su persona, sus aceptadas pasan a vigentes y sus tareas apartadas pasan a él (§6.3). |
| `conta_crm_tarea` (`responsable_id` = usuario, `equipo` texto libre, `cola` ∈ {`bandeja`}) | crm01:323; bch1:47 | Se añaden `area` y `persona_id` (puntos 2 y 3). |
| `_conta_crm_bch_responsable` | **20261219T0100_bch1_correo_cliente.sql:179** | Cambia en caliente: hoy pregunta por el área `general`; pasará a preguntar por el área de la tarea. |
| `conta_crm_ausencia` (`user_id`, `suplente`), `_conta_crm_suplente_de`, `_conta_crm_cubro` | crm19_horarios:49, :134 | **Se reutilizan tal cual.** Vacaciones y suplencias exigen usuario (punto 1). |
| `_conta_crm_mi_gente` | 20261214T1236_crm19_ausencias_reparto.sql | Cambia en caliente: el jefe de área ve a la gente de todos los equipos de su área. |
| Colas de conversaciones: `conta_crm_canal_cola`, `_cola_persona` (cw8:42, :56), `_conta_crm_cola_repartir` (crm18:81; crm19_ausencias_reparto:56) y la pestaña «Colas» | — | **No se usan para tareas.** Se reutiliza su criterio «a quien menos lleva» (punto 8, §10). |
| `conta_crm_rol_def` (`fichas`, `tareas` y `conversaciones` ∈ suyo/departamento/todo; `cambiar` ∈ **nada**/suyo/departamento/todo; `ajustes`) y `_conta_crm_puede` | crm17_roles:35; crm17_permisos:107 | Permisos (§13). |
| Copia de Bitrix24: `conta_crm_bitrix_crudo` (crm05:91), `conta_crm_bitrix_departamento` (crm08:46), **`conta_crm_bitrix_usuario.departamentos`** (crm08:30, de `UF_DEPARTMENT`), `conta_crm_departamento_bitrix` (crm16:57) | — | **Solo lectura.** |
| Folvy: `employees` (con `account_id` desde 20260807T1700), `clock_entries`, `vacations` | baseline:2975, :2846, :3930 | Fase 2 (D7). No se toca. No he comprobado cómo se enlaza `employees` con los usuarios. |

## 3. Áreas y equipos

- Las **áreas** de responsable son las de FD10: General, Fiscal, Contable, Laboral y Renta. **Mercantil no está en el
  `check` de FD10**: ampliarlo es un cambio en caliente (D2). Hasta entonces, Mercantil es un **equipo sin área de
  responsable**: tiene personas y tiene cola, pero no tiene responsables por cliente.
- Un **equipo** es un `conta_crm_departamento`. Si tiene `area`, pertenece a esa área. **Pueden ser varios por área**
  (punto 7): «Fiscal · Villaejemplo» y «Fiscal · Puerto Inventado». Por eso **no hay índice único** por área.
- El **jefe** de un equipo es su `responsable_id`. Un área con varios equipos tiene varios jefes, y todos ven la cola del
  área. `conta_crm_persona_area` **no** tiene papel de jefe (punto 6): solo `miembro` o `apoyo`.

## 4. Personas

- **Usuario de Sumied:** con usuario · invitada (aún no ha entrado) · sin usuario. La tabla del §0 dice qué cambia.
- **Áreas** (`conta_crm_persona_area`, nueva): una fila por área, con **papel** y **capacidad**.
  - Papel `miembro`: recibe clientes en el reparto.
  - Papel `apoyo`: no recibe clientes nuevos; solo cubre ausencias.
- **Capacidad, por área** (punto 15): el número de clientes que puede llevar en esa área. Óscar, por ejemplo: Renta 560
  y General 240.
  - **De dónde sale la propuesta:** los clientes que ya llevaba en Bitrix24 en esa área, más un 15 %, redondeado a la
    decena. Sin dato, la media del área.
  - La cambia su jefe.
- **Suplente fijo** (`conta_crm_persona.suplente_id`, nueva): se usa cuando la ausencia no dice otro. Solo puede ser
  suplente una persona **con usuario**.

### Carga: una sola definición y un solo umbral (punto 11)

> **Carga en un área = clientes de esa persona en esa área (vigentes + aceptados a la espera) ÷ su capacidad en esa área.**
> **Umbral único: 100 %.** Por debajo, normal. Al 100 %, **llena**: el reparto ya no le propone más. Por encima,
> **pasada**: solo se llega moviendo a mano, y se avisa.

- Las **tareas no entran en la carga.** Van aparte, como «tareas por semana frente a su ritmo» en la ficha de la persona.
- El reparto **nunca** deja a nadie por encima del 100 % (§6). En la maqueta, el máximo es Jaime Modelo, al 100 %.
- Las barras de todas las pantallas usan este cálculo y este umbral, y la leyenda dice lo mismo.

## 5. Un responsable por cliente y área

El modelo de FD10 no cambia: una fila vigente por `(cliente, área)`. Cambia **de dónde sale** (del organigrama) y que
se apunta la **persona** (`persona_id`) aunque todavía no tenga usuario.

## 6. Cómo propone el reparto

### 6.1 Reglas, en orden (`conta_crm_reparto_por_area`, nueva; propone y no acepta)

Para cada cliente con el área contratada y sin vigente ni aceptada:

1. **Lo que ya hay manda.** Si tiene vigente o aceptada, no se toca.
2. **Pista de Bitrix24.** Si el campo de Bitrix24 de esa área apunta a una persona que **está en el área como miembro**
   y queda por debajo del 100 % → ella. Motivo: «Lo llevaba en Bitrix24».
3. **Mismo grupo.** Si otro cliente del mismo grupo ya tiene a alguien del área → esa persona, si cabe. Motivo:
   «Lleva el resto del grupo».
4. **Carga.** Si no, el miembro del área con menos carga. Motivo: «Por carga», con la cifra de antes y después.
5. **Cola.** Solo si **nadie** del área cabe: todos al 100 % o el área sin miembros. Motivo: «Nadie cabe en Fiscal».

Inmobiliaria Supuesta del Valle (punto 12) no tenía fiscal en Bitrix24. Le toca la regla 4, Dario, que va al 82 %. No
va a la cola.

### 6.2 Dónde se guarda (punto 5)

- Las propuestas viven en `conta_crm_cliente_responsable` con `estado = 'propuesta'`, como hoy. El índice único
  `…_propuesta_key` sigue igual: **una sola propuesta por cliente y área**.
- **Origen.**
  - Si la regla es la pista de Bitrix24: `origen = 'bitrix'`, con su `bitrix_campo`, como exige el `check`.
  - Si la regla es otra (grupo o carga): `origen = 'sumied'`.
  - La regla exacta va en `motivo` (jsonb, columna nueva): `{regla, pista_bitrix, carga_antes, carga_despues}`.
- **Aceptar sin usuario** apunta `aceptada_at` y `aceptada_por` (columnas nuevas). La fila sigue en `propuesta`, porque
  el `check` impide que sea vigente sin usuario.
- `conta_crm_cliente_responsable_proponer` (fd10:383) **cambia en caliente**: el borrado de la línea 383 añade
  `and aceptada_at is null`. Así un recálculo de Bitrix24 nunca borra lo aceptado.
- **«Desde Bitrix24» deja de guardarse.** La pestaña se calcula al vuelo con `_conta_crm_bitrix_valores_area`, solo para
  comparar. Así no choca con el índice único.

### 6.3 Cuando la persona entra

`conta_crm_reparto_casar` y `conta_crm_reparto_tras_invitar` (crmrepb:152, :126) cambian en caliente. Al unir el
usuario con su persona, en la misma transacción:

- sus filas con `aceptada_at` pasan a `vigente` con su `user_id`;
- sus tareas apartadas (`persona_id` = ella, `responsable_id` nulo) pasan a `responsable_id` = su usuario y salen de la
  cola.

La pantalla de invitar lo cuenta: «Al entrar Hugo: 258 clientes pasan a vigentes y 6 tareas salen de la cola de
Contable».

## 7. Tareas: área, cola y para quién

- **`conta_crm_tarea.area`** (nueva; mismo `check` que FD10, o nula). Se rellena así (punto 3):
  1. la plantilla o la regla que crea la tarea, si dice área;
  2. si no, el área del buzón por el que entró el correo;
  3. si no, el área en la que su responsable lleva a ese cliente;
  4. si no, nula, y va a la cola general.

  `equipo` (texto libre) se queda como está.
- **`conta_crm_tarea.persona_id`** (nueva): para quién es, mientras esa persona no tiene usuario. La tarea queda con
  `responsable_id` nulo, `cola = 'bandeja'` y su área, y sale en la cola «a la espera de Hugo Maqueta» (punto 2).
- **Responsable de una tarea sin responsable** (`_conta_crm_bch_responsable`, en caliente):
  1. el responsable vigente del cliente **en el área de la tarea** (hoy pregunta siempre por `general`);
  2. si está ausente, su suplente (`_conta_crm_suplente_de`, como hoy);
  3. si la persona no tiene usuario, se aparta con `persona_id`;
  4. la regla del buzón (como hoy);
  5. la **cola del área** o, sin área, la cola general.

## 8. Altas, bajas, vacaciones y ausencias

Todo cambio pasa por **un traspaso** (`conta_crm_traspaso` y sus líneas):

1. se **prepara**: vista previa con todo su contenido;
2. se **confirma**;
3. se **aplica**, al momento o en una fecha;
4. se puede **deshacer** durante 24 h.

Regla 8: el botón dice lo que hace y el resultado lo cuenta.

### 8.1 Vacaciones y ausencias (exigen usuario, punto 1)

- Se apunta la `conta_crm_ausencia` de siempre, con `user_id` y `suplente`. **Las dos personas tienen que tener
  usuario.** Si no, la pantalla lo dice y no deja seguir.
- **Clientes:** no se mueven. El suplente los ve y recibe sus avisos, como ya hace CRM19.
- **Tareas:** las que **vencen dentro de la ausencia** pasan al suplente, marcadas «cubriendo a…». Las demás esperan.
- **Vuelta (D5):** al día siguiente laborable, las que no estén hechas vuelven solas, con aviso a los dos.
- Si el suplente se pasa de su ritmo de tareas, la pantalla ofrece repartir entre dos.

### 8.2 Baja larga

Igual que las vacaciones. Si pasa de **30 días** (D6), el reparto propone repartir sus clientes.

### 8.3 Baja definitiva (punto 9 y punto 14)

- **Es programada.** El último día lo elige quien da la baja. El traspaso queda `programado` y se aplica solo al
  empezar el día siguiente. Hasta entonces se puede cambiar o anular. Si el último día es hoy, se aplica al momento.
- **Clientes:** por área, con las reglas del §6, sin la pista de Bitrix24 que apunta a quien se va.
- **Tareas abiertas:**
  1. las que tienen cliente siguen a su cliente, es decir, al nuevo responsable del área;
  2. las internas del área, a su suplente fijo;
  3. las de clientes sin responsable en esa área, a la cola del área.
- **Si era jefe de un equipo:** el nuevo jefe se elige en la misma pantalla. Se propone **su suplente fijo, si es
  miembro de ese equipo**; si no, el miembro con más antigüedad en el área.
- **Al aplicarse**, `conta_crm_traspaso_aplicar`:
  1. mueve clientes y tareas línea a línea;
  2. **llama a `conta_crm_persona_baja`** (crm15:325) con `p_a` = el suplente, para lo que esa función ya mueve
     (conversaciones, colas de conversación, encargos) y para desactivar el usuario.

  Así, `baja_traspaso` de CRM15 sigue siendo el registro de la baja, y `conta_crm_traspaso` guarda el detalle por área.
- **Si no tiene usuario**, no hay nada que desactivar y la pantalla no lo menciona. Marco Borrador, en la maqueta, sí
  tiene usuario («en marcha»).
- **Avisos:** a quien recibe algo y a dirección. En la maqueta: Nerea Prueba, Óscar Ejemplar y Ana Ejemplo.

### 8.4 Alta

No recibe clientes de golpe. Si alguien de su área va lleno, el reparto propone pasarle clientes (§9.2).

## 9. Pantallas del jefe

### 9.1 Mi área (puntos 20 y 24: es también la pantalla de la cola de un área)

Es la pantalla del jefe de un área. Tiene:

- **La cola del área.** Cada tarea con su porqué y dos botones: «Coger» (se la asigna quien pulsa) y «Asignar ▾»
  (elegir a alguien, con su carga al lado).
- **Las propuestas pendientes del área.** Clientes nuevos o cambios de contrato, con «Aceptar».
- **Las ausencias de esta semana y de la siguiente.**
- **Su gente**, con la carga y quién va lleno.

### 9.2 Pasar clientes entre dos personas (punto 21, a lo Karbon)

1. Se elige de quién y a quién, dentro del área.
2. Se filtran los clientes (todos, por etiqueta o a mano).
3. Se ve la carga de los dos antes y después, y qué pasa con sus tareas abiertas (siguen al cliente).

Botón: «Pasar 20 clientes de Dario a Elena». Es un traspaso con `causa = 'reparto'` y se puede deshacer.

## 10. La cola (punto 8)

- La cola de tareas es la de hoy: `conta_crm_tarea.cola = 'bandeja'`, ahora con `area`. **No se crea tabla.**
- **No se usan las colas de conversación** (`conta_crm_canal_cola`). Son de conversaciones de WhatsApp y correo, con
  turnos y permiso de «leer/escribir» por persona, y su pestaña «Colas» configura eso. Meter tareas en ellas mezclaría
  dos cosas que se reparten distinto.
- **Lo que sí se reutiliza** es su criterio «a quien menos lleva» (`_conta_crm_cola_gente`) para la sugerencia de
  «Asignar ▾».
- **Quién reparte la cola de un área:** sus jefes. Mercantil no tiene jefe: hoy la reparte dirección, Ana Ejemplo (D9).
- En el organigrama, cada área enseña su cola con número. Es un badge, así que aquí sí se filtra (regla 7). El badge de
  Bandeja es de conversaciones y no se confunde con las colas de tareas (punto 25).

## 11. Qué haría falta en la base

### 11.1 Añadir

He comprobado en `supabase/migrations` (regla 40) que **ningún nombre nuevo existe** hoy:

- `conta_crm_persona_area`, `conta_crm_traspaso`, `conta_crm_traspaso_linea`;
- `conta_crm_tarea.area`, `conta_crm_tarea.persona_id`, `conta_crm_departamento.area`, `conta_crm_persona.suplente_id`;
- `conta_crm_cliente_responsable.persona_id`, `.motivo`, `.aceptada_at`, `.aceptada_por`;
- `conta_crm_organigrama`, `conta_crm_reparto_por_area`, `conta_crm_traspaso_preparar`, `_aplicar`, `_deshacer`,
  `conta_crm_persona_area_guardar`.

`conta_crm_ausencia` ya existe y se reutiliza sin tocarla.

| Objeto | Qué |
|---|---|
| `conta_crm_departamento.area` | `text null check (area in ('general','fiscal','contable','laboral','renta'))`. **Sin índice único** (varios equipos por área). |
| `conta_crm_persona.suplente_id` | `uuid null references conta_crm_persona(id) on delete set null` |
| `conta_crm_persona_area` | `account_id`, `persona_id → conta_crm_persona`, `area` (el mismo `check`), `papel` ∈ {`miembro`, `apoyo`}, `capacidad int null check (capacidad > 0)`, `cambiado_at`, `cambiado_por`. PK `(persona_id, area)`. |
| `conta_crm_cliente_responsable.persona_id` | `uuid null references conta_crm_persona(id)` |
| `conta_crm_cliente_responsable.motivo` | `jsonb null` |
| `conta_crm_cliente_responsable.aceptada_at`, `.aceptada_por` | `timestamptz null`, `uuid null` |
| `conta_crm_tarea.area` | `text null`, con el mismo `check` |
| `conta_crm_tarea.persona_id` | `uuid null references conta_crm_persona(id)` |
| `conta_crm_traspaso` | `id`, `account_id`, `causa` ∈ {`baja`, `ausencia`, `reparto`}, `persona_id`, `ausencia_id null → conta_crm_ausencia`, `aplicar_el date`, `estado` ∈ {`preparado`, `programado`, `aplicado`, `deshecho`, `vuelto`}, `resumen jsonb`, `aplicado_at`/`por`, `deshecho_at`/`por` |
| `conta_crm_traspaso_linea` | `traspaso_id`, `que` ∈ {`cliente`, `tarea`}, `party_id` o `tarea_id`, `area`, `de_persona`, `a_persona null`, `a_cola bool`, `motivo`, `temporal bool` |
| Funciones nuevas | `conta_crm_organigrama` (lee el árbol con la carga), `conta_crm_persona_area_guardar`, `conta_crm_reparto_por_area`, `conta_crm_traspaso_preparar`, `_aplicar`, `_deshacer` |

### 11.2 Cambiar en caliente (punto 4)

No es «solo añadir». Cada cambio lleva su cabecera `-- cambia: … · prueba: …`, su `_respaldar_funcion` y su prueba en
`supabase/staging/sql/`.

| Función o restricción | Dónde está | Qué cambia |
|---|---|---|
| `_conta_crm_bch_responsable` | bch1:179 | Pregunta por el área de la tarea, aparta para la persona sin usuario y manda a la cola del área. |
| `conta_crm_cliente_responsable_proponer` | fd10:383 | No borra las aceptadas (`and aceptada_at is null`). |
| `conta_crm_reparto_aceptar_todas` | crmrep:26 | Con persona sin usuario, apunta `aceptada_at` en vez de saltarla. |
| `conta_crm_reparto_casar` y `conta_crm_reparto_tras_invitar` | crmrepb:152, :126 | Al casar el usuario: aceptadas → vigentes; tareas apartadas → al nuevo usuario. |
| `_conta_crm_mi_gente` | crm19_ausencias_reparto | El jefe ve a todos los equipos de su área. |
| `check` de `conta_crm_cliente_responsable.area` | fd10 | **Solo si D2 = sí** (Mercantil). |

Nada destruye ni borra datos. Nada toca el camino del pedido, ni facturación, cobros, `conta_recibo*` o
`conta_recobro*`.

### 11.3 Cifra → pantalla → cálculo (punto 18)

| Cifra | Pantalla | Cálculo |
|---|---|---|
| 3.686 propuestas | Reparto, arranque 3 | Fiscal 812 + Contable 798 + Laboral 640 + Renta 1.021 + General 415 = 3.686 |
| 2.871 · 214 · 601 | Reparto (motivo) | Bitrix24 + grupo + carga = 3.686. **Cola: 0**: todas las áreas tienen miembros con sitio. |
| Fiscal 812 = 604 · 61 · 147 | Reparto, filtros | 604 + 61 + 147 = 812. Sin cola. |
| Fiscal por persona | Reparto (carga), organigrama | Bruno 190/240 = 79 %; Carla 118/130 = 91 %; Dario 262/320 = 82 %; Elena 242/280 = 86 %; total 812 |
| Contable | organigrama | Fabio 240/300 = 80 %; Gloria 300/320 = 94 %; Hugo 258/340 = 76 % (a la espera); total 798 |
| Laboral | organigrama | Irene 180/220 = 82 %; Jaime 240/240 = **100 % llena**; Lucía 220/280 = 79 %; total 640 |
| Renta | organigrama, baja | Marco 38/80 = 48 %; Nerea 512/620 = 83 %; Óscar 471/560 = 84 %; total 1.021 |
| General | organigrama | Ana 215/260 = 83 %; Óscar 200/240 = 83 %; total 415 |
| Carga media 77 % · 1 llena | organigrama | media de las 16 cargas por área (Óscar cuenta en Renta y en General; Mercantil no cuenta) = 1.230 ÷ 16. Llena: Jaime (100 %) |
| 215 vigentes ya · 3.471 a la espera | arranque 3 | Ana es la única con usuario: sus 215 de General. 3.686 − 215 = 3.471 |
| 114 tareas sin nadie = 9 + 87 + 18 | arranque 3 | 9 a Ana; 87 apartadas para su persona; 18 sin nadie = Mercantil 11 + sin área 7 |
| 22 en colas | organigrama («en marcha») | Mercantil 11 + Contable 6 (apartadas para Hugo) + Fiscal 3 + sin área 2 |
| Fiscal 3 en cola | Mi área | 3 correos de clientes sin Fiscal contratado, que entraron por el buzón fiscal |
| Baja de Marco: 38 = 21 + 17 | baja | Nerea 512 → 533 (86 %), Óscar 471 → 488 (87 %) |
| 21 tareas = 15 + 4 + 2 | baja | siguen a su cliente + a su suplente Nerea + a la cola de Renta |
| Vacaciones de Carla: 9 de 23 | vacaciones | vencen del 23/12 al 3/1; las otras 14, después |
| Dario 11 → 20 tareas, ritmo 12 | vacaciones | sus tareas de esa quincena más las 9 |
| Pasar 20 de Dario a Elena | pasar clientes | Dario 262 → 242 (76 %); Elena 242 → 262 (94 %) |
| 6 áreas · 5 jefes · 1 vacante | arranque 1 | Mercantil sin jefe |
| 15 personas = 4 + 3 + 3 + 3 + 1 + 1 | arranque 1 y 2 | Dpto. fiscal + Contabilidad + Laboral + Renta + Dirección + Mercantil. Óscar cuenta en Renta. |

## 12. El camino desde hoy (15 personas de Bitrix24, 1 con usuario, 3.686 propuestas)

Es un asistente de tres pasos (`crm/equipo/empezar`) que se puede dejar a medias.

1. **Áreas.** Llama a `conta_crm_departamentos_empezar(p_cuenta, 'bitrix')`, que crea el árbol desde
   `conta_crm_bitrix_departamento`. Propone un área por departamento y su jefe de Bitrix24. Cada fila tiene un
   interruptor «Entra / Fuera». Resultado: 6 áreas, 5 jefes y 1 vacante (Mercantil). «Recepción», fuera.
2. **Personas e invitaciones.** Las 15, con su área (de `conta_crm_bitrix_usuario.departamentos`), su papel, la
   capacidad **por área** con su origen y su suplente.
   - **El botón principal es «Invitar a las 14».** Al lado, lo que desbloquea cada invitación: sus clientes pasan a
     vigentes y sus tareas salen de la cola.
   - Se puede seguir sin invitar: el reparto no espera.
3. **Reparto.** 3.686 propuestas por área, con la carga máxima del área tras aceptar **antes del botón** y el reparto
   por persona.
   - Al aceptar: 215 vigentes ya y 3.471 a la espera.
   - Tareas: 9 a Ana, 87 apartadas para su persona y 18 a colas.

## 13. Permisos

| Quién | Puede |
|---|---|
| Rol con `ajustes = true` (Administrador) | Todo: áreas, equipos, jefes, personas, capacidades, suplentes, aceptar cualquier reparto, bajas definitivas. |
| **Jefe de un equipo** (`responsable_id` del departamento) | En su área: aceptar o cambiar propuestas, pasar clientes entre su gente, repartir la cola, poner capacidades y confirmar las vacaciones de su gente (D8). No crea ni borra áreas. |
| Cualquiera con `cambiar` ≠ `nada` | Pedir sus propias vacaciones (el traspaso lo confirma su jefe). |
| Cualquiera | Ver el organigrama entero: quién lleva qué es información de trabajo. |

Se comprueba en el servidor con `_conta_crm_puede` y `conta_crm_rol_def`. La baja definitiva exige `ajustes`.

## 14. Rutas, menú y Ctrl+K

| Pantalla | Ruta | Menú | Ctrl+K |
|---|---|---|---|
| Organigrama (árbol o lista) | `crm/equipo?vista=organigrama` | CRM › Despacho › Equipo › Organigrama | «Organigrama», «Áreas» |
| Mi área (con su cola) | `crm/equipo/area/:area` | CRM › Despacho › Equipo › Mi área (solo jefes) | «Mi área», «Cola de Fiscal» |
| Ficha de persona | `crm/equipo/persona/:id` | desde el organigrama | el nombre |
| Pasar clientes | panel sobre Mi área | botón en Mi área y en la ficha | «Pasar clientes» |
| Baja y vacaciones | panel sobre la ficha o la lista | botón en la ficha | «Dar de baja…», «Vacaciones de…» |
| Reparto | `crm/responsables-bitrix?vista=areas` | CRM › Despacho › **Reparto** (hoy «Reparto y usuarios») | «Reparto» |
| Primer arranque | `crm/equipo/empezar` | aviso en Equipo y en Reparto mientras no esté hecho | «Empezar el organigrama» |

Todas entran en `PAGINAS_CRM` (`src/modules/conta/crm/menu.ts`), en `module.tsx` y en el mapa único
`src/modules/conta/mapa/pantallas.ts`, con su «## Dónde vive» en el PR (regla 50). Ctrl+K es el buscador de la piel
(`src/modules/conta/crm/piel/Piel.tsx:79`).

**Estados (punto 24).** Cada pantalla tiene los suyos:

- **vacío:** sin áreas, con «Empezar desde Bitrix24»;
- **cargando:** esqueleto con la forma del árbol;
- **error:** el texto del servidor y «Reintentar»;
- **en una acción:** el error en la propia hoja, sin perder lo elegido.

Están en la maqueta, en `?p=estados`.

## 15. Respuesta a la revisión (v2)

| # | Qué pedía | Qué he hecho |
|---|---|---|
| 1 | Vacaciones y suplencias sin usuario | Declarado: exigen usuario (§0, §8.1). La maqueta las enseña «en marcha», con usuario, y la hoja no deja seguir sin él. |
| 2 | Tarea a persona sin usuario | `conta_crm_tarea.persona_id`, «apartada para», y su paso a usuario al casarlo (§6.3, §7). |
| 3 | Área de la tarea | `conta_crm_tarea.area` y cómo se rellena (§7). |
| 4 | «Solo añadir» era falso | §11.2: seis cambios en caliente nombrados, con su fichero. |
| 5 | La aceptada se perdía; índice; origen | Columnas `aceptada_at`/`por`; proponer no borra aceptadas; «Desde Bitrix24» al vuelo; origen `bitrix` o `sumied` (§6.2). |
| 6 | Dos fuentes de jefe | Manda `departamento.responsable_id`. `persona_area` sin papel de jefe (§3). |
| 7 | Dos departamentos de Fiscal | Sin índice único: varios equipos por área (§3). |
| 8 | Colas existentes | No se usan para tareas, con su porqué; se reutiliza su criterio (§10). |
| 9 | Baja de CRM15 | El traspaso la llama al final (§8.3). |
| 10 | Citas | Corregidas: `bitrix_usuario.departamentos`, `cambiar` con `nada`, se usa `departamentos_empezar`. |
| 11 | Carga | Una definición, un umbral (100 %); tareas aparte; Jaime al 100 % (§4). |
| 12 | Cifras de reparto | Inmobiliaria por carga; cola 0; Fiscal 604 + 61 + 147 = 812; sin «2 frente a 4» (§11.3). |
| 13 | Momentos mezclados | Dos momentos fijos y etiquetados en la barra (§0); «a la espera» separado de vigente. |
| 14 | Baja de Marco | Programada para el 1/1; usuario sí («en marcha»); avisos iguales en §8.3 y en pantalla; criterio del jefe nuevo. |
| 15 | Arranque | 4 en Dpto. fiscal (15 en total); 5 jefes y 1 vacante; interruptor con texto; capacidad por área con su origen. |
| 16 | Pico fiscal | El pico cae en la semana del 19/1 (111 y 303 del 4T vencen el 20/1). |
| 17 | Cola de Mercantil | La reparte dirección; **D9**. |
| 18 | Tabla de cifras | §11.3. |
| 19 | Invitar en el centro | §0 y paso 2 del arranque. |
| 20 | Mi área | Pantalla nueva (`?p=miarea`). |
| 21 | Pasar en bloque | Pantalla nueva (`?p=mover`). |
| 22 | Móvil | Resumen y carga plegables arriba, áreas plegables, carga antes del botón (reparto y paso 3). |
| 23 | Defectos visuales | Corregidos: el botón de la baja en móvil, los desplegables de jefe, las etiquetas del paso 3, el punto de estado de las caras pequeñas y la línea de ritmo. |
| 24 | Estados | `?p=estados`: vacío, cargando, error y error en una acción. |
| 25 | Badge de Bandeja | Bandeja enseña sus conversaciones (7), lejos de las cifras de cola. |

## 16. Decisiones para Julio

- **D1.** ¿El organigrama sustituye la pestaña «Departamentos»? (Recomendado: sí.)
- **D2.** ¿Mercantil es área con responsable por cliente? Exige ampliar el `check` de FD10, en caliente.
- **D3.** Persona sin usuario: «aceptada a la espera», que pasa a vigente al entrar (recomendado), o invitar primero.
- **D4.** Orden del reparto: Bitrix24 primero si cabe (recomendado), o la carga primero siempre.
- **D5.** Vacaciones: las tareas no hechas vuelven solas al volver (recomendado).
- **D6.** Baja larga: a partir de cuántos días se reparten sus clientes (propuesta: 30).
- **D7.** Fase 2: ¿las vacaciones de Folvy crean la ausencia del CRM?
- **D8.** ¿El jefe de equipo confirma las vacaciones de su gente, o solo el administrador?
- **D9.** Mercantil no tiene jefe ni usuario: ¿reparte su cola dirección (propuesto), o se nombra jefe ya?
