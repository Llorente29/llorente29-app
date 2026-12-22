# Organigrama del despacho y reparto a partir de él — diseño (v2)

> Rama `crm/organigrama-diseno`. **Solo diseño y maqueta**: no construye nada ni toca la base.
> Maqueta: `docs/conta/crm/organigrama_maqueta.html`. Se navega con el selector de arriba o con la dirección:
> `?p=arbol|lista|persona|miarea|mover|reparto|baja|vacaciones|arranque|estados&paso=1..3&hecho=1&tema=oscuro`.
> Capturas: rama `capturas/crm/organigrama-diseno`, en `docs/conta/capturas/crm/organigrama-diseno/`.
> Todo lo que sale es inventado y se ve inventado (T11): «Despacho Ejemplo», «Ana Ejemplo», «Bruno Prueba»…
> v4.1: responde a la cuarta ronda del experto (ver §15). v4: responde a la tercera ronda del experto (seguridad, choques con lo que existe, trabajo nocturno, cifras y textos). Las tablas de respuestas están en el §15.

## 0. El problema y la idea

Hoy **Reparto** copia de Bitrix24 a los responsables persona por persona. 14 de las 15 personas no tienen usuario en
Sumied, así que las 3.686 propuestas nacen con `user_id` nulo. `conta_crm_reparto_aceptar_todas`
(20261217T2230_crmrep_reparto_responsables.sql:26) solo acepta las que tienen usuario y sale a 0. Además, 114 tareas
se quedan sin nadie.

La idea: **el responsable de un cliente en un área sale del organigrama**, es decir, de quién está en esa área y cuánto
lleva. Bitrix24 es solo una pista. La propuesta se ancla a la **persona**, no al usuario.

**Lo que hay que decir sin rodeos (punto 19):** el organigrama ordena, pero **lo que desatasca es invitar a las 14**.
Mientras una persona **no tiene usuario** en Sumied:

| No puede… | Porque… |
|---|---|
| ser responsable **vigente** de un cliente | el `check` `conta_crm_cliente_responsable_vigente_con_usuario` (fd10) exige `user_id` |
| recibir una tarea | `conta_crm_tarea.responsable_id` es un usuario (crm01:330) |
| cubrir a nadie ni tomarse vacaciones con traspaso | `conta_crm_ausencia` va por `user_id` y `suplente`, y `_conta_crm_suplente_de` (crm19_horarios:134) exige que el suplente esté activo en `user_profiles` |
| ver sus clientes ni su Hoy | no tiene con qué entrar |

Lo que **sí** puede, desde el primer día, es tener clientes **propuestos y aceptados a la espera** y tareas **apartadas
con su nombre** en la cola de su área. En cuanto tiene usuario, todo eso pasa a ella sola, sin repetir el reparto (§6.3).

**«Tener usuario» = la invitación ya ha creado su usuario de Sumied, activo en `user_profiles` y unido a su
`conta_crm_persona.user_id`.** No espera al primer acceso: desde ese momento ya puede recibir clientes y tareas, y los
verá al entrar. No se usa el primer acceso porque exigiría un disparador sobre `auth`, que no es nuestro.
Por eso el primer arranque (§12) pone «Invitar a las 14» en el centro.

### Dos momentos, siempre etiquetados (punto 13)

La maqueta enseña dos momentos y nunca los mezcla. Cada pantalla dice el suyo en la barra de arriba.

- **Hoy, sábado 19/12.** 1 de 15 personas con usuario y 3.686 propuestas sin aceptar. Pantallas: **Reparto** y
  **Primer arranque**.
- **En marcha, lunes 22/12.** Reparto aceptado e invitaciones enviadas: 13 de 15 con usuario. Ana aún no ha invitado
  a dos personas: Hugo Maqueta (vuelve de una baja médica en enero) y Paula Ficción (pendiente de contrato). Pantallas: **organigrama**, **persona**, **Mi área**, **pasar clientes**, **baja**, **vacaciones** y
  **estados**.

En el momento «en marcha», los clientes de quien aún no tiene usuario salen como **«a la espera»**, nunca como vigentes.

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
| `conta_crm_cliente_responsable_proponer` | fd10:376 | Se retira como generador: lo sustituye `conta_crm_reparto_por_area` (§6.2). |
| `conta_crm_reparto_aceptar_todas` | crmrep:26 | Cambia en caliente (§11.2). |
| `conta_crm_reparto_casar` y `conta_crm_reparto_tras_invitar` | 20261217T2330_crmrepb_invitar_unir.sql:152 y :126 | No cambian. Pasan por `conta_crm_persona_guardar`, y el disparador nuevo sobre `conta_crm_persona.user_id` hace el paso a vigente (§6.3). |
| `conta_crm_tarea` (`responsable_id` = usuario, `equipo` texto libre, `cola` ∈ {`bandeja`}) | crm01:323; bch1:47 | Se añaden `area` y `persona_id` (puntos 2 y 3). |
| `_conta_crm_bch_responsable` | **20261219T0100_bch1_correo_cliente.sql:179** | Cambia en caliente: hoy pregunta por el área `general`; pasará a preguntar por el área de la tarea. |
| `conta_crm_ausencia` (`user_id`, `suplente`), `_conta_crm_suplente_de`, `_conta_crm_cubro` | crm19_horarios:49, :134 | **Se reutilizan tal cual.** Vacaciones y suplencias exigen usuario (punto 1). |
| `_conta_crm_mi_gente` | 20261214T1236_crm19_ausencias_reparto.sql | Cambia en caliente: el jefe de área ve a la gente de todos los equipos de su área. |
| Colas de conversaciones: `conta_crm_canal_cola`, `_cola_persona` (cw8:42, :56), `_conta_crm_cola_repartir` (crm18:81; crm19_ausencias_reparto:56) y la pestaña «Colas» | — | **No se usan para tareas.** Se reutiliza su criterio «a quien menos lleva» (punto 8, §10). |
| `conta_crm_rol_def` (`fichas`, `tareas` y `conversaciones` ∈ suyo/departamento/todo; `cambiar` ∈ **nada**/suyo/departamento/todo; `ajustes`) y `_conta_crm_puede` | crm17_roles:35; crm17_permisos:107 | Permisos (§13). |
| Copia de Bitrix24: `conta_crm_bitrix_crudo` (crm05:91), `conta_crm_bitrix_departamento` (crm08:46), **`conta_crm_bitrix_usuario.departamentos`** (crm08:30, de `UF_DEPARTMENT`), `conta_crm_departamento_bitrix` (crm16:57) | — | **Solo lectura.** |
| Folvy: `employees` (con `account_id` desde 20260807T1700), `clock_entries`, `vacations` | baseline:2975, :2846, :3930 | Fase 2 (D7). No se toca. No he comprobado cómo se enlaza `employees` con los usuarios. |

## 3. Áreas y equipos

- **D2, decidido: Mercantil será la sexta área**, con el `check` ampliado (§16). Lo que sigue describe el estado previo al cambio.
- Las **áreas** de responsable son las de FD10: General, Fiscal, Contable, Laboral y Renta. **Mercantil no está en el
  `check` de FD10**: ampliarlo es un cambio en caliente (D2). Hasta entonces, Mercantil es un **equipo sin área de
  responsable**: tiene personas y tiene cola, pero no tiene responsables por cliente.
- Un **equipo** es un `conta_crm_departamento`. Si tiene `area`, pertenece a esa área. **Pueden ser varios por área**
  (punto 7): «Fiscal · Villaejemplo» y «Fiscal · Puerto Inventado». Por eso **no hay índice único** por área.
- El **jefe** de un equipo es su `responsable_id`. Un área con varios equipos tiene varios jefes, y todos ven la cola del
  área. `conta_crm_persona_area` **no** tiene papel de jefe (punto 6): solo `miembro` o `apoyo`.

## 4. Personas

- **Usuario de Sumied:** con usuario o sin usuario. La tabla del §0 dice qué cambia.
- **Áreas** (`conta_crm_persona_area`, nueva): una fila por área, con **papel** y **capacidad**.
  - Papel `miembro`: recibe clientes en el reparto. **El jefe de un equipo también es miembro** de su área y recibe
    clientes como los demás.
  - Papel `apoyo`: no recibe clientes; solo cubre ausencias. No cuenta en la carga media.
- **Capacidad, por área:** el número de clientes que puede llevar en esa área. Óscar, por ejemplo: Renta 560 y General
  240. **La pone el jefe en el paso 2 del arranque.** La pantalla le sugiere una cifra con una fórmula que se reproduce:
  > **sugerida = clientes que llevaba en Bitrix24 en esa área × 1,15, redondeado hacia arriba a la decena.**

  Ejemplos: Carla 96 → 110,4 → **120**; Marco 38 → 43,7 → **50**. El jefe puede poner otra: Bruno le pone 130 a Carla.
  A Marco, que es jefe de Renta y dedica media jornada a dirigir, Ana le pone 40. La maqueta enseña las dos cifras, la
  puesta y la sugerida.
- **Suplente fijo** (`conta_crm_persona.suplente_id`, nueva): se usa cuando la ausencia no dice otro. Solo puede ser
  suplente una persona **con usuario**.
- **Ritmo de tareas** (punto 14): las tareas que cerró por semana, de media, en las últimas 8 semanas. Se calcula al
  vuelo desde `conta_crm_tarea.hecha_at`, sin columna. Sale en «Tu gente», en «Asignar» y en las vacaciones, siempre
  con su unidad: «6 tareas/semana».

### Carga: una sola definición, una sola regla y un solo umbral

> **Carga en un área = clientes de esa persona en esa área (vigentes + aceptados a la espera) ÷ su capacidad en esa área.**
> **Cabe** quien, con el cliente nuevo, queda **en el 100 % o por debajo**. **Llena** = 100 %: ya no recibe más.
> **Pasada** = más del 100 %: solo se llega moviendo a mano, y se avisa.
> **Regla de carga, reproducible:** los clientes se reparten **de uno en uno**. Cada uno va al miembro con **el
> porcentaje más bajo en ese momento**; si empatan, al que tiene **más sitio** (capacidad − clientes). Se usa igual en
> el reparto, en Mi área y en el alta.

- Las **tareas no entran en la carga.** Para elegir a quién va **una tarea** de la cola, «Asignar» sugiere a quien tiene
  **más margen esta semana frente a su ritmo** («Bruno · 3 de 6 tareas/semana»). Es otra cifra, con su nombre.
- **Jaime Modelo** queda en el 100 %: en Bitrix24 llevaba 252 clientes de Laboral y su capacidad es 240. La regla 2 le
  da 240; los otros 12 ya no caben y van por carga, uno a uno, a Irene y a Lucía.
- **Marco Borrador** está al 95 % antes del reparto (38 de 40) y no recibe nada: siempre hay alguien más bajo.
- **Carga media** = media de las 15 cargas de miembro, sin el apoyo de Carla y sin Mercantil: 1.276 ÷ 15 = **85 %**.

## 5. Un responsable por cliente y área

El modelo de FD10 no cambia: una fila vigente por `(cliente, área)`. Cambia **de dónde sale** (del organigrama) y que
se apunta la **persona** (`persona_id`) aunque todavía no tenga usuario.

## 6. Cómo propone el reparto

### 6.1 Reglas, en orden (`conta_crm_reparto_por_area`, nueva; **único generador** de propuestas)

**De dónde salen los pares cliente-área.** Hoy, de los campos de Bitrix24 de cada área (`conta_crm_bitrix_campo_area`
confirmados): un cliente tiene par en Fiscal si su campo «Asesor fiscal» tiene algo, apunte a quien apunte. Son los
**3.686**. El esquema no sabe qué servicios tiene contratados cada cliente. Por eso las pantallas dicen «sin campo de
Fiscal en Bitrix24» y nunca «sin Fiscal contratado». Las cuotas, como posible segunda fuente, quedan para la fase 2
(D10).

Para cada par sin vigente, sin aceptada y sin descartada por el usuario (§6.2), en este orden:

1. **Lo que ya hay manda.** No se toca.
2. **Pista de Bitrix24.** Si el campo apunta a un miembro del área y **cabe** → él. Motivo: «Lo llevaba en Bitrix24».
3. **Mismo grupo.** Si otro cliente del mismo grupo tiene a un miembro del área que **cabe** → ese. Motivo: «Lleva el
   resto del grupo».
4. **Carga.** Los que quedan, de uno en uno, con la regla del §4. Motivo: «Por carga», con **el porcentaje del momento
   en que se asignó**: «Dario, el más bajo de Fiscal al asignarlo (50 %)».
5. **Cola.** Solo si ningún miembro cabe. Motivo: «Nadie cabe en Fiscal».

Las reglas 2 y 3 se aplican primero a todos los pares; la 4, después, sobre lo que queda. Así el resultado no depende del
orden de los clientes, salvo en qué cliente concreto le toca a cada uno; ese orden es el alfabético del nombre fiscal.
El resultado por persona está en el §11.3.

### 6.2 Quién genera, cómo se acepta y qué hace «Recalcular»

- **Un solo generador: `conta_crm_reparto_por_area`.** `conta_crm_cliente_responsable_proponer` (fd10:376) **se retira
  como generador**. `conta_crm_reparto_recalcular` (crmrep:165) pasa a llamar a `conta_crm_reparto_por_area`.
- **Qué hace por_area, en una transacción:**
  1. borra las propuestas **no aceptadas**: `estado = 'propuesta' and aceptada_at is null`;
  2. inserta una por par libre, con `persona_id` siempre relleno y `user_id` si la persona ya tiene usuario;
  3. no inserta donde hay propuesta aceptada, vigente o **descartada por el usuario** (`descartada_por = 'usuario'`).
- **Origen:** `bitrix` (regla 2, con `bitrix_usuario` y `bitrix_campo`) o `sumied` (reglas 3 y 4). La regla, la pista y
  las cargas van en `motivo`.
- **Aceptar (choques B1, B2 y B3).** Hoy, `_conta_crm_responsable_poner` (fd10:214):
  - inserta una vigente nueva **sin `persona_id` ni `motivo`**;
  - marca la propuesta como `descartada`, igual que si el usuario la hubiera rechazado. Con eso, un par que vuelva a
    quedar libre no se volvería a proponer nunca.

  Para no tocar su firma (regla 2), se hace con piezas nuevas:
  - **`_conta_crm_responsable_aceptar_fila(p_fila uuid)`** (nueva, interna). Convierte **la propia fila** de la
    propuesta en la vigente: la vigente anterior pasa a `anterior` y la propuesta pasa a `vigente`, con su `user_id`. Así
    conserva `persona_id`, `motivo`, `origen`, `bitrix_campo` y `bitrix_usuario`. Sin usuario, solo apunta
    `aceptada_at` y `aceptada_por`. Usa el mismo cerrojo de par (`pg_advisory_xact_lock`) y la misma comprobación de
    `_conta_crm_puede`.
  - **`conta_crm_cliente_responsable_aceptar`** (fd10:262; misma firma, en caliente) pasa a ser un envoltorio de
    `_aceptar_fila`. Ya no fuerza `'bitrix'` ni falla sin usuario.
  - **`conta_crm_reparto_aceptar_area`** (nueva) acepta en bloque un área con `_aceptar_fila`, fila a fila.
  - **`_conta_crm_responsable_poner`** (en caliente, misma firma), para el cambio a mano:
    - rellena `persona_id` buscando la persona por `p_user`;
    - marca la propuesta pendiente con `descartada_por = 'sustituida'`, no como rechazada.
  - **`conta_crm_cliente_responsable_descartar`** (en caliente, misma firma) marca `descartada_por = 'usuario'`.
  - **Columna nueva `descartada_por`** (`'usuario'` o `'sustituida'`). Un arreglo de datos de una sola vez rellena las
    que dejó `poner` hasta hoy: es `'sustituida'` cuando el mismo par tiene una vigente o anterior con
    `desde_at = hasta_at` de la descartada. El resto, `'usuario'`, que es lo prudente. Lleva su cabecera
    `-- cambia: … · prueba: …`.
- **«Recalcular»** llama a por_area: rehace lo no aceptado y nunca toca lo aceptado, lo vigente ni lo descartado por el
  usuario. Responde con su contenido: «812 propuestas: 4 cambian, 808 igual».
- **«Qué decía Bitrix24»** no escribe nada: lee al vuelo `_conta_crm_bitrix_valores_area`.

### 6.3 Cuando la persona tiene usuario (choque B4)

**El disparador.** `conta_crm_persona_tras_usuario`, que es `after insert or update of user_id on conta_crm_persona`,
llama a `_conta_crm_persona_al_tener_usuario(new.id)`. Su condición es:

```
when (new.user_id is not null and (tg_op = 'INSERT' or old.user_id is null))
```

- **La función del disparador** es `_conta_crm_persona_t_usuario()`, que devuelve `trigger`. Es `security definer set
  search_path = public` y lleva `revoke all on function … from public, anon, authenticated`, como
  `_conta_crm_bch_t_tarea` (bch1:206–229). Solo llama a `_conta_crm_persona_al_tener_usuario(new.id)`.
- **INSERT con usuario:** cubre `reparto_unir_usuarios` (crmrepb:207) cuando crea una persona que ya trae `user_id`.
- **De nulo a valor:** cubre la invitación (`reparto_tras_invitar` → `persona_guardar`) y Equipo › Personas.
- **`persona_guardar` (crm17:150) escribe siempre `user_id`, aunque no cambie.** La condición `old.user_id is null`
  evita que se dispare de más.
  - **Prueba** (`supabase/staging/sql/…_organigrama_disparador_prueba.sql`, en `rollback`), con dos casos:
    1. guardar dos veces la misma persona con el mismo usuario: la segunda vez, 0 filas movidas;
    2. dar usuario a una persona con muchas filas, Hugo con 265 aceptadas y 6 tareas apartadas, con una fila forzada a
       fallar: 264 vigentes, 1 a la espera con su error, 6 tareas movidas, y el usuario sigue unido.

    Se pega el resultado.

**Fundir dos personas.** Tiene código explícito, porque no es un cambio de `user_id`. La función nueva es
`_conta_crm_persona_fundir(p_cuenta, p_de, p_a)`, interna. Mueve de una persona a la otra:

- `conta_crm_cliente_responsable.persona_id`;
- `conta_crm_tarea.para_persona_id`;
- `conta_crm_persona_area`, y en un choque gana la de `p_a`;
- los `suplente_id` que apuntaban a `p_de`;
- `conta_crm_departamento.responsable_id`.

Después, si `p_a` tiene usuario, llama a `_conta_crm_persona_al_tener_usuario(p_a)`. La llaman, en caliente:

- **`conta_crm_reparto_casar`** (crmrepb:152): cuando hay dos personas (la de Bitrix24 y la del usuario), hoy solo mueve
  `bitrix_id` y deja huérfanas las aceptadas y las tareas apartadas de la primera. Pasará a fundir la de Bitrix24 en la
  del usuario;
- **`conta_crm_reparto_unir_usuarios`** (crmrepb:207): hoy mueve por `user_id`. Pasará a fundir también por persona.

**Qué hace `_al_tener_usuario`, en la misma transacción:**

1. sus aceptadas pasan a vigentes con `_aceptar_fila`, **cada fila en su propio bloque `begin … exception`**, que es un
   punto de guardado. Corre dentro de `reparto_tras_invitar`, cuando la función `invitar-persona` ya ha creado el
   usuario de auth. Si una fila falla, solo se deshace esa: sigue «aceptada a la espera», con su error en
   `motivo.error`. La respuesta cuenta «264 pasan a vigentes, 1 sigue a la espera (cliente de otra cuenta)», y se avisa
   al administrador. Así un fallo nunca deja suelto el usuario de auth;
2. sus tareas apartadas pasan a su usuario y salen de la cola;
3. sus propuestas sin aceptar toman el `user_id`.

**Cuándo pasa:** al crear el usuario con la invitación, no al primer acceso (§0). La pantalla de invitar lo cuenta:
«Al invitar a Hugo: 265 clientes pasan a vigentes y 6 tareas salen de la cola de Contable».

## 7. Tareas: área, cola y para quién

- **`conta_crm_tarea.area`** (nueva; mismo `check` que FD10, o nula). Se rellena así (punto 3):
  1. la plantilla o la regla que crea la tarea, si dice área;
  2. si no, el área del buzón por el que entró: **`conta_crm_canal_buzon.area`**, columna nueva (punto 5);
  3. si no, el área en la que su responsable lleva a ese cliente;
  4. si no, nula, y va a la cola general.

  `equipo` (texto libre) se queda como está.
- **`conta_crm_tarea.para_persona_id`** (nueva): para quién es, mientras esa persona no tiene usuario. Se llama así y no
  `persona_id` para no confundirla con la tabla `conta_crm_tarea_persona` (crm05_tareas), que guarda usuarios. La tarea
  queda con `responsable_id` nulo, `cola = 'bandeja'` y su área, y sale en la cola como «apartada para Hugo Maqueta».
- **Responsable de una tarea sin responsable:** función nueva `_conta_crm_bch_responsable_area(cuenta, party,
  conversación, mensaje, área)`. **Es nueva y no se cambia la de 4 parámetros**: añadir un parámetro sería DROP +
  CREATE (regla 2) y arrastraría a sus llamadores. Pasan a llamar a la nueva, en caliente, el disparador de bch1 (:213)
  y la función de bch1 (:259). bch4:19 fue un arreglo de datos de una sola vez y no se vuelve a ejecutar. El orden:
  1. el responsable vigente del cliente **en el área de la tarea** (hoy pregunta siempre por `general`);
  2. si está ausente, su suplente (`_conta_crm_suplente_de`);
  3. si el responsable aceptado aún no tiene usuario, se aparta con `para_persona_id`;
  4. la regla del buzón;
  5. la cola del área o, sin área, la cola general.
- **`_conta_crm_reparto_reasignar`** (crmrep:187) y la reasignación en caliente (crmrep_en_caliente:58) también preguntan
  hoy por `general`. Pasan a preguntar por el área de la tarea (en caliente, §11.2).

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

### 8.3 Baja definitiva (punto 3)

- **Es programada.** El último día lo elige quien da la baja. El traspaso queda `programado` y se aplica al empezar el
  día siguiente. Hasta entonces se puede cambiar o anular. Si el último día es hoy, se aplica al momento.
- **El trabajo nocturno (choque 3):**
  - es `cron.schedule('conta-crm-traspasos-programados', '10 22,23 * * *', 'call public.conta_crm_traspasos_aplicar_programados()')`;
  - **la hora:** pg_cron va en UTC fijo y no sabe de horario de verano (20260811092549_db_health_watchdog.sql:420–421).
    Se usa el arreglo que ya existe en la pasada de noche (20261028T1025_s01_pasada_de_noche.sql:93):
    - el trabajo se lanza a las dos horas UTC posibles, 22:10 y 23:10;
    - el procedimiento sale sin hacer nada si
      `extract(hour from (now() at time zone 'Europe/Madrid')) <> 0`.

    Así corre siempre a las 00:10 de Madrid, en invierno y en verano;
  - **la fecha:** es la de Madrid, no la de UTC. Aplica los traspasos con
    `aplicar_el <= (now() at time zone 'Europe/Madrid')::date` (regla 4). A las 23:10 UTC del 31/12 la fecha UTC aún es
    el 31, pero la de Madrid ya es el 1/1;
  - **es un procedimiento invoker, no `security definer`.** Un `commit` dentro de un procedimiento `security definer` da
    «invalid transaction termination». Copia el patrón de `conta_propuestas_de_noche_todas` (s01:87–113) y de
    `conta_cierre_del_dia_todas`:
    - `language plpgsql`, sin `security definer`. Corre como `postgres`, que es quien lanza el cron;
    - en un bucle:
      1. `select … for update skip locked limit 1` del siguiente traspaso `programado` que toque;
      2. lo aplica dentro de un bloque `begin … exception`, que llama a las funciones internas (esas sí `security definer`);
      3. `commit`, **fuera** del bloque `begin … exception`;
    - al final, si alguno falló, `raise exception` con la lista, como s01, para que el cron lo apunte;
    - `revoke execute on procedure public.conta_crm_traspasos_aplicar_programados() from public, anon, authenticated;`

    Un traspaso que falla no deshace a los demás, y dos ejecuciones a la vez no cogen el mismo;
  - **no llama a `conta_crm_persona_baja`**, que exige `_conta_crm_admin_de` y sin `auth.uid()` da 42501. Su cuerpo pasa
    a una interna, `_conta_crm_persona_baja_hacer(p_traspaso uuid)`, **sin parámetro «por»**: el autor sale de
    `conta_crm_traspaso.programado_por`, y la persona y el destino, de la misma fila. `conta_crm_persona_baja` pasa a
    crear un traspaso inmediato y a llamar a la interna, tras comprobar que quien llama es administrador (en caliente,
    §11.2).
    - **Al pasar el cuerpo a `_conta_crm_persona_baja_hacer`, cada `auth.uid()` se cambia por
      `conta_crm_traspaso.programado_por`.** De noche no hay usuario. Son tres sitios de crm15:
      - `creado_por` y `cambiado_por` del alta de la persona (:350);
      - `baja_por` (:402);
      - `cambiado_por` (:404).
    - **La comprobación «No puedes darte de baja a ti mismo»** (crm15:355) pasa a `conta_crm_traspaso_preparar`, que es
      donde hay un usuario que la pide.
- **Si falla de noche:**
  - el traspaso pasa a `fallido`, con el error del servidor en `resumen.error`, y **no se aplica nada a medias** (es una
    sola transacción);
  - avisa a quien la programó y a los administradores con el aviso del CRM (campana) y por correo;
  - pantalla de error: «No se aplicó la baja de Marco Borrador (programada para el 1/1; el trabajo corrió a las 00:10)»,
    con el motivo y dos botones, «Reintentar ahora» y «Cambiar el traspaso». Está en `?p=estados`.
- **Orden al aplicar:**
  1. clientes por área, con las reglas del §6 y sin la pista de Bitrix24 que apunta a quien se va;
  2. **fichas** (`conta_crm_registro.responsable_id`): `persona_baja` las pasaría **todas** a una sola persona. Antes de
     llamarla, cada ficha pasa al nuevo responsable de ese cliente en el área que llevaba quien se va; si llevaba
     varias, la principal de su `persona_area`. Las fichas sin cliente con área, a su suplente;
  3. tareas abiertas: las que tienen cliente siguen a su cliente; las internas del área, a su suplente fijo; las de
     clientes sin responsable en el área, a la cola del área;
  4. por último, `_conta_crm_persona_baja_hacer(p_traspaso)`, con el suplente como destino, para lo que queda:
     conversaciones, colas de conversación, encargos y `baja_at`. Para entonces ya no encuentra fichas ni tareas suyas.
- **Su usuario no se desactiva aquí.** `conta_crm_persona_baja` tampoco lo hace (crm15:321–323): se quita en
  Administración › Usuarios. La pantalla lo dice con un enlace y ya no promete «se desactiva el 1/1».
- **Un solo deshacer:**
  - manda **`conta_crm_traspaso_deshacer`**, durante 24 h desde que se aplicó: deshace las líneas en orden inverso y
    después llama a `conta_crm_persona_deshacer_baja` (crm15:421) para su parte;
  - `conta_crm_persona_deshacer_baja`, llamada a mano sobre una baja que tiene traspaso, **se niega** («Deshazla desde
    el traspaso»). Es un cambio en caliente pequeño.
- **Si era jefe:** el nuevo jefe se elige en la misma pantalla. Se propone su suplente fijo, si es miembro de ese equipo;
  si no, el miembro con más antigüedad en el área.
- **Avisos:** a quien recibe algo y a dirección. En la maqueta: Nerea Prueba, Óscar Ejemplar y Ana Ejemplo.

### 8.4 Alta

No recibe clientes de golpe. Si alguien de su área va lleno, el reparto propone pasarle clientes (§9.2).

## 9. Pantallas del jefe

### 9.1 Mi área (es también la pantalla de la cola de un área)

Es la pantalla del jefe de un área. Tiene:

- **La cola del área.** Cada tarea con su porqué y dos botones:
  - «Coger»: se la asigna quien pulsa;
  - «Asignar ▾»: sugiere a quien tiene más margen **de tareas** esta semana frente a su ritmo, con la cifra
    («Bruno · 3 de 6 tareas/semana»).
- **Las propuestas pendientes del área**, con la regla de carga del §4 (el porcentaje más bajo).
- **Las ausencias de esta semana y de la siguiente**, en futuro si aún no han empezado: «cubrirá a Carla desde el 23/12».
- **Su gente**, con dos cifras: la carga de clientes y el ritmo de tareas.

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

- tablas: `conta_crm_persona_area`, `conta_crm_traspaso`, `conta_crm_traspaso_linea`;
- columnas:
  - `conta_crm_tarea.area`, `conta_crm_tarea.para_persona_id`;
  - `conta_crm_departamento.area`, `conta_crm_persona.suplente_id`, `conta_crm_canal_buzon.area`;
  - `conta_crm_cliente_responsable`: `.persona_id`, `.motivo`, `.aceptada_at`, `.aceptada_por`, `.descartada_por`;
- funciones, procedimiento, disparador y trabajo: los de la tabla de seguridad, más el disparador
  `conta_crm_persona_tras_usuario` y el trabajo `conta-crm-traspasos-programados`.

| Objeto | Qué |
|---|---|
| `conta_crm_departamento.area` | `text null check (area in ('general','fiscal','contable','laboral','renta'))`. **Sin índice único** (varios equipos por área). |
| `conta_crm_persona.suplente_id` | `uuid null references conta_crm_persona(id) on delete set null` |
| `conta_crm_persona_area` | `account_id`, `persona_id → conta_crm_persona`, `area` (el mismo `check`), `papel` ∈ {`miembro`, `apoyo`}, `capacidad int null check (capacidad > 0)`, `cambiado_at`, `cambiado_por`. PK `(persona_id, area)`. |
| `conta_crm_cliente_responsable.persona_id` | `uuid null references conta_crm_persona(id)` |
| `conta_crm_cliente_responsable.motivo` | `jsonb null` |
| `conta_crm_cliente_responsable.aceptada_at`, `.aceptada_por` | `timestamptz null`, `uuid null` |
| `conta_crm_cliente_responsable.descartada_por` | `text null check (descartada_por in ('usuario','sustituida'))` |
| `conta_crm_tarea.area` | `text null`, con el mismo `check` |
| `conta_crm_tarea.para_persona_id` | `uuid null references conta_crm_persona(id)` |
| `conta_crm_canal_buzon.area` | `text null`, con el mismo `check` |
| `conta_crm_traspaso` | `id`, `account_id`, `causa` ∈ {`baja`, `ausencia`, `reparto`}, `persona_id`, `a_persona_id` (destino de lo que sobra), `ausencia_id null → conta_crm_ausencia`, `aplicar_el date`, `estado` ∈ {`preparado`, `programado`, `aplicado`, `fallido`, `deshecho`, `vuelto`}, `resumen jsonb`, `programado_por`, `aplicado_at`/`por`, `deshecho_at`/`por` |
| `conta_crm_traspaso_linea` | `traspaso_id`, `orden`, `que` ∈ {`cliente`, `ficha`, `tarea`}, `party_id`, `registro_id` o `tarea_id`, `area`, `de_persona`, `a_persona null`, `a_cola bool`, `motivo`, `temporal bool` |
| Disparador | `conta_crm_persona_tras_usuario`: `after insert or update of user_id on conta_crm_persona`, con la condición del §6.3; ejecuta `_conta_crm_persona_t_usuario()` |
| Trabajo | `cron.schedule('conta-crm-traspasos-programados', '10 22,23 * * *', 'call public.conta_crm_traspasos_aplicar_programados()')` con la comprobación de la hora de Madrid: siempre a las 00:10 de Madrid |

#### Seguridad de cada función nueva (choque 1)

El baseline (00000000000000_baseline.sql:8073–8076) da, por defecto, `GRANT ALL ON FUNCTIONS` a `anon` y a
`authenticated`. **Toda función nueva se puede llamar por RPC si no se le quita.** Cada una lleva su `revoke` y su
`grant`, como `_conta_crm_lo_suyo` (crm15:308) y `_conta_crm_responsable_poner` (fd10:436 y :450). Todas son
`security definer set search_path = public`, **salvo el procedimiento del cron**, que es invoker (§8.3). Las públicas comprueban, además, la cuenta con
`p_cuenta = any(current_user_account_ids())`.

| Función | `revoke` / `grant` | Comprobación de permiso dentro |
|---|---|---|
| `conta_crm_organigrama(p_cuenta)` | `revoke all … from public, anon;` `grant execute … to authenticated;` | Ser de la cuenta: todos ven el organigrama. |
| `conta_crm_persona_area_guardar(p_cuenta, p_persona, p_area, p_datos)` | igual | `_conta_crm_admin_de(p_cuenta)`, o ser jefe de un equipo de `p_area`: solo capacidad y papel de su gente. |
| `conta_crm_reparto_por_area(p_cuenta, p_area)` | igual | `_conta_crm_admin_de`, o jefe de `p_area`. Con `p_area` nulo (todas), solo administrador. |
| `conta_crm_reparto_aceptar_area(p_cuenta, p_area, p_filtro jsonb)` | igual | `_conta_crm_admin_de`, o jefe de `p_area`. |
| `conta_crm_traspaso_preparar(p_cuenta, p_causa, p_persona, p_datos jsonb)` | igual | `baja`: solo `_conta_crm_admin_de`. `ausencia` y `reparto`: administrador, o jefe de un área de la persona. Su propia ausencia la puede **pedir** cualquiera con `cambiar` ≠ `nada`, y queda `preparado` hasta que su jefe la aplique. |
| `conta_crm_traspaso_aplicar(p_traspaso)` | igual | **Lo primero:** lee el `account_id` de la fila y comprueba que está en `current_user_account_ids()`; si no, 42501 sin decir si existe. Después, las mismas reglas que preparar, según la `causa`. |
| `conta_crm_traspaso_deshacer(p_traspaso)` | igual | Lo mismo: primero, el `account_id` de la fila contra `current_user_account_ids()`. Después, las mismas reglas, y solo en las 24 h siguientes a `aplicado_at`. |
| `conta_crm_traspasos_aplicar_programados()` (**procedimiento invoker**, sin `security definer`) | `revoke execute on procedure … from public, anon, authenticated;` | Ninguna: lo llama el trabajo, que corre como `postgres`. |
| `_conta_crm_persona_t_usuario()` (función del disparador) | `revoke all … from public, anon, authenticated;` | Ninguna; solo la usa el disparador. |
| `_conta_crm_persona_baja_hacer(p_traspaso)` | `revoke all … from public, anon, authenticated;` `grant execute … to service_role;` | Ninguna: solo la llaman `persona_baja` (tras comprobar) y el procedimiento. |
| `_conta_crm_bch_responsable_area(…)` | igual: solo `service_role` | Ninguna; la llaman los disparadores de bch1. |
| `_conta_crm_responsable_aceptar_fila(p_fila)` | igual | Llama a `_conta_crm_puede`, como `poner`. |
| `_conta_crm_persona_al_tener_usuario(p_persona)` | igual | Ninguna; la llaman el disparador y `_fundir`. |
| `_conta_crm_persona_fundir(p_cuenta, p_de, p_a)` | igual | Ninguna; la llaman `casar` y `unir_usuarios` tras su propia comprobación. |
| `_conta_crm_jefe_de_area(p_cuenta, p_area)` (nueva, ayuda) | igual | Devuelve si `auth.uid()` es el `user_id` de la persona `responsable_id` de algún departamento con esa `area`. |

La prueba de cada tanda incluye, por cada función pública, una llamada como `anon` que debe fallar y otra como un usuario
que no es jefe, que debe dar 42501.

### 11.2 Cambiar en caliente

No es «solo añadir». Cada cambio lleva su cabecera `-- cambia: … · prueba: …`, su `_respaldar_funcion` y su prueba en
`supabase/staging/sql/`. **Ninguno añade parámetros** a una función que ya existe (regla 2): donde haría falta, se crea
una función nueva.

| Función o datos | Dónde está | Qué cambia |
|---|---|---|
| `_conta_crm_responsable_poner` | fd10:214 | Rellena `persona_id` (por `p_user`) en la vigente. La propuesta pendiente queda `descartada_por = 'sustituida'`. |
| `conta_crm_cliente_responsable_aceptar` | fd10:262 | Envoltorio de `_conta_crm_responsable_aceptar_fila`: acepta `sumied` y personas sin usuario. |
| `conta_crm_cliente_responsable_descartar` | fd10 | Marca `descartada_por = 'usuario'`. |
| Datos: `descartada_por` de las descartadas de hoy | `conta_crm_cliente_responsable` | Arreglo de una sola vez (§6.2). |
| `conta_crm_reparto_recalcular` | crmrep:165 | Llama a `conta_crm_reparto_por_area`. |
| `conta_crm_cliente_responsable_proponer` | fd10:376 | Se retira como generador; queda sin llamadores. Se borra en una tanda posterior, en dos pasos. |
| `conta_crm_reparto_aceptar_todas` | crmrep:26 | Pasa por `_aceptar_fila`. |
| `conta_crm_reparto_casar` | crmrepb:152 | Con dos personas, llama a `_conta_crm_persona_fundir`. |
| `conta_crm_reparto_unir_usuarios` | crmrepb:207 | Llama también a `_conta_crm_persona_fundir`. |
| Disparador y función de bch1 | bch1:213 y :259 | Llaman a `_conta_crm_bch_responsable_area` con `new.area`. |
| `_conta_crm_reparto_reasignar` | crmrep:187 | Pregunta por el área de la tarea, no por `general`. |
| Reasignación en caliente | crmrep_en_caliente:58 | Igual. |
| `conta_crm_persona_baja` | crm15:325 | Crea un traspaso inmediato y llama a `_conta_crm_persona_baja_hacer`. Al pasar el cuerpo a la interna, cada `auth.uid()` (`creado_por` y `cambiado_por` en :350, `baja_por` en :402, `cambiado_por` en :404) se cambia por `conta_crm_traspaso.programado_por`, y «No puedes darte de baja a ti mismo» (:355) pasa a `conta_crm_traspaso_preparar`. |
| `conta_crm_persona_deshacer_baja` | crm15:421 | Se niega si la baja tiene traspaso. |
| `_conta_crm_mi_gente` | crm19_ausencias_reparto | El jefe ve a todos los equipos de su área. |
| `check` de `conta_crm_cliente_responsable.area` y de `conta_crm_bitrix_campo_area.area` | fd10 | **D2 = sí:** se añade `'mercantil'`. Se ensancha, no se estrecha: ninguna fila deja de valer. |

`conta_crm_reparto_tras_invitar` (crmrepb:126) **no cambia**: pasa por `persona_guardar`, y el disparador hace el
resto. Nada destruye datos que no sean propuestas sin aceptar, que ya hoy se rehacen. Nada toca el camino del pedido,
ni facturación, cobros, `conta_recibo*` o `conta_recobro*`.

### 11.3 Cifra → pantalla → cálculo

**El reparto, persona a persona** (algoritmo del §4 y del §6.1). «Antes» = Bitrix24 + grupo; «carga» = lo que recibe
de uno en uno; «después» = lo que lleva al aceptar.

| Área | Persona | Capacidad (sugerida) | Bitrix24 | Grupo | Antes | Carga | Después |
|---|---|---|---|---|---|---|---|
| Fiscal | Bruno Prueba | 240 (200) | 170 | 0 | 170 · 71 % | +28 | **198 · 83 %** |
| Fiscal | Carla Ficticia | 130 (120) | 96 | 22 | 118 · 91 % | 0 | **118 · 91 %** |
| Fiscal | Dario Inventado | 320 (190) | 160 | 0 | 160 · 50 % | +105 | **265 · 83 %** |
| Fiscal | Elena Muestra | 280 (210) | 178 | 39 | 217 · 78 % | +14 | **231 · 83 %** |
| Contable | Fabio Demo | 300 (230) | 200 | 30 | 230 · 77 % | +3 | **233 · 78 %** |
| Contable | Gloria Simulada | 320 (300) | 260 | 40 | 300 · 94 % | 0 | **300 · 94 %** |
| Contable | Hugo Maqueta | 340 (260) | 220 | 0 | 220 · 65 % | +45 | **265 · 78 %** |
| Laboral | Irene Supuesta | 220 (180) | 150 | 10 | 160 · 73 % | +16 | **176 · 80 %** |
| Laboral | Jaime Modelo | 240 (290) | 240 de 252 | 0 | 240 · 100 % | 0 | **240 · 100 %** |
| Laboral | Lucía Ensayo | 280 (220) | 190 | 20 | 210 · 75 % | +14 | **224 · 80 %** |
| Renta | Marco Borrador | 40 (50) | 38 | 0 | 38 · 95 % | 0 | **38 · 95 %** |
| Renta | Nerea Prueba | 620 (560) | 480 | 20 | 500 · 81 % | +13 | **513 · 83 %** |
| Renta | Óscar Ejemplar | 560 (520) | 450 | 20 | 470 · 84 % | 0 | **470 · 84 %** |
| General | Ana Ejemplo | 260 (250) | 215 | 0 | 215 · 83 % | +1 | **216 · 83 %** |
| General | Óscar Ejemplar | 240 (210) | 180 | 13 | 193 · 80 % | +6 | **199 · 83 %** |
| **Total** | | | **3.227** | **214** | | **245** | **3.686** |

Los porcentajes se redondean. Bruno 198/240 = 82,5 %, Elena 231/280 = 82,5 % y Dario 265/320 = 82,8 %: por eso los tres
recibieron hasta el final.

| Cifra | Pantalla | Cálculo |
|---|---|---|
| 1.204 clientes | Reparto (cabecera) | clientes distintos en los 3.686 pares: 3,06 áreas por cliente de media |
| 3.686 pares cliente-área | Reparto, arranque 3 | Clientes con el campo de su área lleno en Bitrix24: Fiscal 812 + Contable 798 + Laboral 640 + Renta 1.021 + General 415 |
| 3.227 · 214 · 245 | Reparto (motivo) | Bitrix24 (Fiscal 604 + Contable 680 + Laboral 580 + Renta 968 + General 395) + grupo + carga = 3.686. Cola: 0 |
| Fiscal 812 = 604 · 61 · 147 | Reparto, filtros | tabla de arriba |
| Motivos de las filas de ejemplo | Reparto | el porcentaje del momento: Ejemplo Logística → Dario al 50 %; Comercial Inventada → Dario al 61 %; Inmobiliaria → Bruno al 71 % |
| Carga media 85 % · 1 llena | organigrama | 1.276 ÷ 15 cargas de miembro (sin el apoyo de Carla y sin Mercantil). Llena: Jaime |
| 216 vigentes ya · 3.470 a la espera | arranque 3 | Ana es la única con usuario hoy: sus 216 de General. 3.686 − 216 = 3.470 |
| 114 tareas sin nadie = 9 + 87 + 18 | arranque 3 | 9 a Ana; 87 apartadas para su persona; 18 sin nadie = Mercantil 11 + sin área 7 |
| 22 tareas en colas | organigrama («en marcha») | Mercantil 11 + Contable 6 (apartadas para Hugo) + Fiscal 3 + sin área 2. Paula no tiene tareas apartadas: Mercantil no tiene responsables por cliente. |
| 265 a la espera | organigrama | los de Hugo, sin usuario |
| Fiscal 3 en cola | Mi área | 3 mensajes del buzón fiscal de clientes sin campo de Fiscal en Bitrix24 |
| Carga del área 84 % | Mi área | 812 ÷ 970 |
| Cooperativa → Elena | Mi área | empate al 82,5 % entre Bruno y Elena; Elena tiene más sitio (49 frente a 42) |
| Baja de Marco: 38 = 23 + 15 | baja | de uno en uno: Nerea 513 → 536 (83 → 86 %), Óscar 470 → 485 (84 → 87 %) |
| 21 tareas = 15 + 4 + 2 | baja | siguen a su cliente (9 a Nerea, 6 a Óscar) + a su suplente Nerea + a la cola de Renta |
| Vacaciones de Carla: 9 de 23 | vacaciones | vencen del 23/12 al 3/1; las otras 14, después |
| Dario 11 → 20 tareas en dos semanas | vacaciones | su ritmo: 6 tareas/semana, 12 en dos semanas |
| Pasar 20 de Dario a Elena | pasar clientes | Dario 265 → 245 (77 %); Elena 231 → 251 (90 %) |
| 15 personas = 4 + 3 + 3 + 3 + 1 + 1 | arranque 1 y 2 | Dpto. fiscal + Contabilidad + Laboral + Renta + Dirección + Mercantil |
| 6 áreas · 5 jefes · 1 vacante | arranque 1 | Mercantil sin jefe |

## 12. El camino desde hoy (15 personas de Bitrix24, 1 con usuario, 3.686 propuestas)

Es un asistente de tres pasos (`crm/equipo/empezar`) que se puede dejar a medias.

1. **Áreas.** Llama a `conta_crm_departamentos_empezar(p_cuenta, 'bitrix')`, que crea el árbol desde
   `conta_crm_bitrix_departamento`. Propone un área por departamento y su jefe de Bitrix24. Cada fila tiene un
   interruptor «Entra / Fuera». Resultado: 6 áreas, 5 jefes y 1 vacante (Mercantil). «Recepción», fuera.
2. **Personas e invitaciones.** Las 15, con su área (de `conta_crm_bitrix_usuario.departamentos`), su papel, la
   **capacidad por área** (la que pone el jefe, con la sugerida al lado y su fórmula) y su suplente.
   - **El botón principal es «Invitar a las 14 y seguir».** Al lado, lo que desbloquea la invitación y lo que no
     funciona sin ella.
   - Se puede seguir sin invitar: el reparto no espera.
3. **Reparto.** Las 3.686 propuestas por área, con la carga máxima del área tras aceptar **antes del botón** y el
   reparto por persona.
   - Al aceptar: 216 vigentes ya y 3.470 aceptadas a la espera.
   - Tareas: 9 a Ana, 87 apartadas para su persona y 18 a colas.

## 13. Permisos

| Quién | Puede |
|---|---|
| Rol con `ajustes = true` (Administrador) | Todo: áreas, equipos, jefes, personas, capacidades, suplentes, aceptar cualquier reparto, bajas definitivas. |
| **Jefe de un equipo** (`responsable_id` del departamento) | En su área: aceptar o cambiar propuestas, pasar clientes entre su gente, repartir la cola, poner capacidades y **confirmar las vacaciones de su gente** (D8: decidido; sin jefe, las confirma un administrador). No crea ni borra áreas. |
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
| 2 | Tarea a persona sin usuario | `conta_crm_tarea.para_persona_id` (v3; en la v2 era `persona_id`), «apartada para», y su paso a usuario con el disparador (§6.3, §7). |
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

### Segunda ronda (v3)

| # | Qué pedía | Qué he hecho |
|---|---|---|
| 1 | proponer frente a aceptada_at | `reparto_por_area` es el único generador; `recalcular` lo llama; proponer se retira; «Recalcular» y «Qué decía Bitrix24» definidos (§6.2). |
| 2 | Gancho y «entrar» | Disparador sobre `conta_crm_persona.user_id` (nulo → valor). «Entrar» = tener usuario creado con la invitación. `persona_id` siempre relleno. `para_persona_id` en vez de `persona_id` en tarea (§6.3, §7). |
| 3 | Baja programada | Trabajo `conta-crm-traspasos-programados`; función interna sin permiso; estado `fallido` con aviso y pantalla; un solo deshacer; fichas por área; el usuario no se desactiva (§8.3). |
| 4 | §11.2 incompleto | Añadidos `aceptar`, `recalcular`, `reasignar`, en caliente, `persona_baja` y `deshacer_baja`. El área de la tarea va en una función nueva (sin DROP + CREATE). En §11.1, `reparto_aceptar_area`. |
| 5 | Columnas que faltaban | `conta_crm_canal_buzon.area`. Los pares salen de los campos de Bitrix24; las cuotas, en fase 2 (D10). |
| 6 | Carga media | 82 % (1.230 ÷ 15). |
| 7 | Una sola regla | El porcentaje más bajo en todas partes; Inmobiliaria, Comercial y Cooperativa → Bruno; tareas por ritmo; Jaime al 100 % explicado (§4). |
| 8 | Capacidad | Fórmula con redondeo hacia arriba; la pone el jefe, con la sugerida al lado. |
| 9 | Comercial Inventada | Motivo corregido: apuntaba a Jaime (Laboral). |
| 10 | Bruno el 19/12 | Lo aceptó Ana Ejemplo, la única con usuario ese día. |
| 11 | Tareas de Paula | Paula no tiene tareas apartadas (Mercantil no tiene responsables por cliente); las 6 son de Hugo y están en las 22. |
| 12 | 7 equipos | 6 equipos, uno por área, como enseña el árbol. |
| 13 | Dario cubre el 22/12 | «Cubrirá a Carla desde el 23/12». |
| 14 | Ritmo | En «Tu gente», en «Asignar» y en vacaciones, con su unidad. |
| 15 | Aviso si falla | Estado `fallido`, aviso a quien la programó y a administradores, y pantalla de error. |
| 16 | «su ritmo, 12» | «su ritmo: 6 tareas/semana (12 en dos semanas)». |

### Tercera ronda (v4)

| # | Qué pedía | Qué he hecho |
|---|---|---|
| 1 | Seguridad | §11.1: `revoke` y `grant` de cada función nueva; las internas y el procedimiento, solo para `service_role`; la comprobación de permiso de cada función pública; `_baja_hacer(p_traspaso)` sin «por». |
| 2 B1 | Aceptar marcaba `descartada` | Columna `descartada_por` (`usuario` o `sustituida`); por_area solo respeta las del usuario; arreglo de datos de una vez para las de hoy (§6.2). |
| 2 B2 | La vigente perdía la persona | `_conta_crm_responsable_aceptar_fila`, nueva: la propia propuesta pasa a vigente con todo lo suyo. `poner` rellena `persona_id` por `p_user`. Sin DROP + CREATE. |
| 2 B3 | `aceptar` forzaba `'bitrix'` | Se envuelve: misma firma, por dentro `_aceptar_fila`. |
| 2 B4 | Huecos del disparador | `after insert or update of user_id` con la condición de nulo a valor; `_conta_crm_persona_fundir` para `casar` y `unir_usuarios`; prueba de `persona_guardar` dos veces (§6.3). |
| 3 | Cron | Fecha de Madrid; (en la v4.1, la hora de Madrid fija con dos horas UTC y comprobación); procedimiento con `commit` por traspaso y `for update skip locked`; el texto de error, acorde. |
| 4 | Cifras | Bitrix24 3.227 + grupo 214 + carga 245 = 3.686. Reparto de uno en uno al porcentaje más bajo, con la tabla del antes y el después en el §11.3; los motivos dan el porcentaje del momento. Carga media 85 %. Baja de Marco: 23 + 15. |
| 5 | Textos | «sin campo de Fiscal/Renta en Bitrix24»; «sin usuario» en vez de «sin entrar». |
| — | Móvil y oscuro | Revisados: persona, vacaciones, vacaciones-hecho, mover, arranque-1, arranque-3 y organigrama-arbol. |

### Cuarta ronda (v4.1)

| # | Qué pedía | Qué he hecho |
|---|---|---|
| 1 | Procedimiento no `security definer` | Invoker, con el patrón de s01:87–113: `begin … exception` por traspaso, `commit` fuera y `revoke execute on procedure`. Quitado de «todas son security definer» (§8.3, §11.1). |
| 2 | Fallo dentro de la invitación | Un bloque `begin … exception` por fila (punto de guardado): las que fallen siguen a la espera con su error, se cuentan y se avisa. Prueba con Hugo, 265 filas (§6.3). |
| 3 | Función del disparador | `_conta_crm_persona_t_usuario()`, `security definer` y revocada, como `_conta_crm_bch_t_tarea` (bch1:206–229). |
| 4 | aplicar y deshacer | Lo primero, el `account_id` de la fila contra `current_user_account_ids()` (§11.1). |
| 5 | «22 por carga» de Carla | «22 por grupo» en la ficha. |
| 6 | «entrado», «entra» | «tiene usuario» en Reparto y en la D3. |
| 7 | Menores | Script con redondeo hacia arriba en el ,5; hora de Madrid fija con `'10 22,23 * * *'` y la comprobación de s01:93; fila de «1.204 clientes» en §11.3. |

## 16. Decisiones de Julio (19/12): las diez, cerradas

| # | Decisión | Qué cambia en el diseño |
|---|---|---|
| D1 | **Sí:** el organigrama sustituye la pestaña «Departamentos» de Equipo. | Nada: es lo diseñado. |
| D2 | **Sí: Mercantil pasa a ser un área**, con un responsable por cliente. | Cambio en caliente: se amplía con `'mercantil'` el `check` de `conta_crm_cliente_responsable.area` (fd10) y el de `conta_crm_bitrix_campo_area.area` (fd10), con su cabecera `-- cambia: … · prueba: …`. Los `check` de las columnas nuevas (`departamento.area`, `persona_area.area`, `tarea.area`, `canal_buzon.area`) nacen ya con `'mercantil'`. Mientras Mercantil no tenga jefe, su cola la reparte dirección (D9). Paula Ficción pasa a ser miembro con capacidad. Sus pares cliente-área salen del campo de Mercantil de Bitrix24 cuando se confirme en el mapa de campos; hasta entonces, cero. |
| D3 | **Aceptadas a la espera**, para que el reparto no se pare. **Además, se da de alta a las 14 personas sin mandarles el correo.** | El paso 2 del arranque pasa a «Dar de alta a las 14 (sin correo)». Usa `invitar-persona` con `enviar: false`, que ya existe: crea usuario, perfil y accesos, y no genera enlace ni envía correo. Al tener usuario, el disparador del §6.3 pasa sus aceptadas a vigentes y sus tareas a su nombre. El correo de entrada se manda después, persona a persona, desde Equipo. Cada una necesita un correo en su ficha (lo trae Bitrix24). |
| D4 | **Bitrix24 primero**, si a esa persona le cabe. | Nada: es lo diseñado. |
| D5 | **Sí:** al volver, las tareas no hechas vuelven solas. | Nada. |
| D6 | **30 días.** | Nada. |
| D7 | **Sí**, aprovechando la parte de equipo de Folvy, incluido el portal del trabajador. | Fase 2: la ausencia se pide y se aprueba en el portal del trabajador de Folvy (`vacations`) y crea la `conta_crm_ausencia` con su traspaso. Hace falta enlazar la persona del CRM con su empleado de Folvy (`employees`); está sin comprobar cómo se une hoy `employees` con los usuarios. Es un encargo aparte. |
| D8 | **Las confirma el jefe de área**; si el área no tiene jefe, un administrador. | `conta_crm_traspaso_aplicar` con `causa = 'ausencia'`: puede el jefe de un equipo del área de la persona (`_conta_crm_jefe_de_area`); si el área no tiene jefe, solo `_conta_crm_admin_de`. Quien pide sus vacaciones las deja `preparado` y se avisa al que confirma. |
| D9 | **Dirección, de momento.** | Nada: es lo diseñado. |
| D10 | **Sí**, más adelante. | Fase 2: el área de un cliente sale también de sus cuotas (`conta_linea`, de la cuenta A, solo lectura) a través de una tabla nueva `conta_crm_servicio_area` (servicio → área). |

### Las preguntas, tal como se plantearon

- **D1.** ¿El organigrama sustituye la pestaña «Departamentos»? (Recomendado: sí.)
- **D2.** ¿Mercantil es área con responsable por cliente? Exige ampliar el `check` de FD10, en caliente.
- **D3.** Persona sin usuario: «aceptada a la espera», que pasa a vigente cuando tiene usuario (recomendado), o invitar primero.
- **D4.** Orden del reparto: Bitrix24 primero si cabe (recomendado), o la carga primero siempre.
- **D5.** Vacaciones: las tareas no hechas vuelven solas al volver (recomendado).
- **D6.** Baja larga: a partir de cuántos días se reparten sus clientes (propuesta: 30).
- **D7.** Fase 2: ¿las vacaciones de Folvy crean la ausencia del CRM?
- **D8.** ¿El jefe de equipo confirma las vacaciones de su gente, o solo el administrador?
- **D9.** Mercantil no tiene jefe ni usuario: ¿reparte su cola dirección (propuesto), o se nombra jefe ya?
- **D10.** Fase 2: ¿el área de un cliente sale también de sus cuotas (`conta_linea`, de la cuenta A, solo lectura) con una tabla `conta_crm_servicio_area`, o solo de los campos de Bitrix24?

## 17. Plan de construcción por PR

Cada PR es una rama con **una tanda** (`supabase/produccion/tandas/sumied/<rama>/`). Se ensaya en `rollback` y se aplica
antes de fusionar; **el real lo lanza Julio** (T10). Producto: **Sumied**. «Funciones a desplegar a mano»: ninguna
(`invitar-persona` no cambia). Cada pantalla nace con su botón, su ruta en `PAGINAS_CRM`, el mapa único y su «## Dónde
vive» (regla 50). Pruebas: las de su zona, más staging, ensayo y real por llevar tanda.

| Orden | PR (rama) | Base | Pantallas | Cómo se analiza la base |
|---|---|---|---|---|
| 1 | `crm/org-1-esquema` | Las tablas y columnas nuevas del §11.1, con `'mercantil'` en sus `check`. `descartada_por`. Los `revoke`/`grant`. **Sin funciones que cambien comportamiento.** | Ninguna | Añadir |
| 2 | `crm/org-2-mercantil-y-aceptar` | Ampliar los dos `check` de FD10 con `'mercantil'` (D2). `_conta_crm_responsable_aceptar_fila`. `poner`, `aceptar` y `descartar` en caliente. Arreglo de datos de `descartada_por`. | Ninguna (lo usa Reparto, que no cambia aún) | Cambiar en caliente, con su prueba: aceptar, cambiar a mano, descartar |
| 3 | `crm/org-3-organigrama` | `conta_crm_organigrama`, `conta_crm_persona_area_guardar`, `_conta_crm_jefe_de_area`; `_conta_crm_mi_gente` en caliente. | **Organigrama** (árbol y lista, sustituye a Departamentos, D1) y **ficha de persona** con su carga | Añadir + un cambio en caliente |
| 4 | `crm/org-4-reparto-por-areas` | `conta_crm_reparto_por_area` (algoritmo del §6.1, D4), `conta_crm_reparto_aceptar_area`; `recalcular` y `aceptar_todas` en caliente; `proponer` queda sin llamadores. | **Reparto › Por áreas** y **Qué decía Bitrix24** | Cambiar en caliente, con la prueba del algoritmo contra `reparto_reproducible.py` |
| 5 | `crm/org-5-usuarios-y-arranque` | Disparador `conta_crm_persona_tras_usuario` y `_conta_crm_persona_t_usuario`; `_al_tener_usuario` con un punto de guardado por fila; `_conta_crm_persona_fundir`; `casar` y `unir_usuarios` en caliente. | **Primer arranque** en tres pasos, con «Dar de alta a las 14 (sin correo)» (D3, `invitar-persona` con `enviar: false`) | Cambiar en caliente; prueba de Hugo (265 filas) y de guardar dos veces |
| 6 | `crm/org-6-tareas-y-cola` | `conta_crm_tarea.area`, `para_persona_id`, `conta_crm_canal_buzon.area` (ya del PR 1) en uso; `_conta_crm_bch_responsable_area`; los dos disparadores de bch1 y las dos reasignaciones en caliente. | **Mi área** con su cola (Coger, Asignar por ritmo) | Cambiar en caliente; **camino del pedido: no**. Prueba con tareas automáticas de correo |
| 7 | `crm/org-7-traspasos` | `traspaso_preparar`, `_aplicar`, `_deshacer`; `_conta_crm_persona_baja_hacer`; `persona_baja` y `persona_deshacer_baja` en caliente; el procedimiento invoker y el cron `conta-crm-traspasos-programados` (`'10 22,23 * * *'` y la hora de Madrid). | **Vacaciones** (confirma el jefe de área, D8; D5), **baja programada** (D6: 30 días para la baja larga), **pasar clientes** y los **estados** de error | Cambiar en caliente; prueba de los caminos: vacaciones, vuelta, baja programada, fallo de noche y deshacer |

**Qué queda fuera de este plan:**

- **D7, Folvy y el portal del trabajador:** fase 2, como encargo aparte. Antes hay que comprobar cómo se une `employees`
  con los usuarios de Sumied.
- **D10, el área por cuotas** (`conta_crm_servicio_area`, que lee `conta_linea` de la cuenta A): más adelante.
- **Borrar `conta_crm_cliente_responsable_proponer`:** en una tanda posterior al PR 4, en dos pasos.

