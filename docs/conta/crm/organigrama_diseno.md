# Organigrama del despacho y reparto a partir de él — diseño (v2)

> Rama `crm/organigrama-diseno`. **Solo diseño y maqueta**: no construye nada ni toca la base.
> Maqueta: `docs/conta/crm/organigrama_maqueta.html`. Se navega con el selector de arriba o con la dirección:
> `?p=arbol|lista|persona|miarea|mover|reparto|baja|vacaciones|arranque|estados&paso=1..3&hecho=1&tema=oscuro`.
> Capturas: rama `capturas/crm/organigrama-diseno`, en `docs/conta/capturas/crm/organigrama-diseno/`.
> Todo lo que sale es inventado y se ve inventado (T11): «Despacho Ejemplo», «Ana Ejemplo», «Bruno Prueba»…
> v3: responde a la segunda ronda del experto (esquema, cifras y utilidad). Las tablas de respuestas están en el §15.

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

  Ejemplos: Carla 96 → 110,4 → **120**; Marco 38 → 43,7 → **50**. El jefe puede poner otra: la de Carla es 130 y la de
  Marco, 80. La maqueta enseña las dos cifras, la puesta y la sugerida.
- **Suplente fijo** (`conta_crm_persona.suplente_id`, nueva): se usa cuando la ausencia no dice otro. Solo puede ser
  suplente una persona **con usuario**.
- **Ritmo de tareas** (punto 14): las tareas que cerró por semana, de media, en las últimas 8 semanas. Se calcula al
  vuelo desde `conta_crm_tarea.hecha_at`, sin columna. Sale en «Tu gente», en «Asignar» y en las vacaciones, siempre
  con su unidad: «6 tareas/semana».

### Carga: una sola definición, una sola regla y un solo umbral

> **Carga en un área = clientes de esa persona en esa área (vigentes + aceptados a la espera) ÷ su capacidad en esa área.**
> **Cabe** quien, con el cliente nuevo, queda **en el 100 % o por debajo**. **Llena** = 100 %: ya no recibe más.
> **Pasada** = más del 100 %: solo se llega moviendo a mano, y se avisa.
> **Regla de elección por carga: el miembro con el porcentaje más bajo**, el mismo en el reparto, en Mi área y en el
> alta. Si empatan, el que tiene más sitio en número de clientes.

- Las **tareas no entran en la carga.** Para elegir a quién va **una tarea** de la cola, «Asignar» sugiere a quien tiene
  **más margen esta semana frente a su ritmo** («Bruno · 3 de 6 tareas/semana»). Es otra cifra, con su nombre.
- Jaime Modelo queda **exactamente** en el 100 %: en Bitrix24 llevaba 252 clientes de Laboral y su jefa le puso una
  capacidad de 240. La regla 2 le da 240; los 12 que no caben van por carga a Lucía (79 %).
- **Carga media** = media de las 15 cargas de miembro, sin el apoyo de Carla y sin Mercantil: 1.230 ÷ 15 = **82 %**.

## 5. Un responsable por cliente y área

El modelo de FD10 no cambia: una fila vigente por `(cliente, área)`. Cambia **de dónde sale** (del organigrama) y que
se apunta la **persona** (`persona_id`) aunque todavía no tenga usuario.

## 6. Cómo propone el reparto

### 6.1 Reglas, en orden (`conta_crm_reparto_por_area`, nueva; **único generador** de propuestas)

**De dónde salen los pares cliente-área (punto 5).** Hoy, de los campos de Bitrix24 de cada área
(`conta_crm_bitrix_campo_area` confirmados): un cliente «tiene» Fiscal si su campo «Asesor fiscal» tiene algo, apunte a
quien apunte. Son los **3.686**. El esquema no tiene «área contratada». Hay dos fuentes posibles para más adelante (D10):

- las cuotas del cliente (`conta_linea.servicio_id`, de la cuenta A, **solo lectura**);
- una tabla nueva `conta_crm_servicio_area` (servicio → área).

Para cada par cliente-área sin vigente, sin aceptada y sin descartada:

1. **Lo que ya hay manda.** Vigente, aceptada o descartada: no se toca.
2. **Pista de Bitrix24.** Si el campo apunta a una persona que **es miembro del área** y **cabe** → ella. Motivo:
   «Lo llevaba en Bitrix24».
3. **Mismo grupo.** Si otro cliente del mismo grupo tiene a un miembro del área que **cabe** → esa persona. Motivo:
   «Lleva el resto del grupo».
4. **Carga.** Si no, **el miembro con el porcentaje más bajo** (§4). Motivo: «Por carga», con el porcentaje de antes y
   de después.
5. **Cola.** Solo si **ningún** miembro cabe. Motivo: «Nadie cabe en Fiscal».

Ejemplos de la maqueta:

- **Inmobiliaria Supuesta del Valle:** en Bitrix24 apuntaba a Irene Supuesta, que es de Laboral. Le toca la regla 4:
  Bruno Prueba, el más bajo de Fiscal (79 %).
- **Comercial Inventada:** en Bitrix24 apuntaba a Jaime Modelo, también de Laboral. Le toca Bruno.

### 6.2 Quién genera, dónde se guarda y qué hace «Recalcular» (puntos 1 y 5)

- **Un solo generador: `conta_crm_reparto_por_area`.** `conta_crm_cliente_responsable_proponer` (fd10:376) **se retira
  como generador**. `conta_crm_reparto_recalcular` (crmrep:165), que hoy lo llama, cambia en caliente y pasa a llamar a
  `conta_crm_reparto_por_area`. Así ya no hay dos funciones escribiendo propuestas, y el `insert` de proponer
  (fd10:384–399), que chocaría con `…_propuesta_key`, deja de ejecutarse.
- **Qué hace por_area, en una transacción:**
  1. borra las propuestas **no aceptadas** de cualquier origen: `estado = 'propuesta' and aceptada_at is null`;
  2. inserta una por par libre, con **`persona_id` siempre relleno** y `user_id` si la persona ya tiene usuario;
  3. **no inserta** donde ya hay propuesta aceptada, vigente o descartada.

  Así el índice único `…_propuesta_key` no puede saltar.
- **Origen.**
  - Regla 2: `origen = 'bitrix'`, con `bitrix_usuario` y `bitrix_campo`, como exige el `check`.
  - Reglas 3 y 4: `origen = 'sumied'`.
  - La regla, la pista y la carga de antes y de después van en `motivo` (jsonb).
- **«Recalcular»** llama a `conta_crm_reparto_por_area`: rehace lo no aceptado con el organigrama y la copia de Bitrix24
  de ahora. Nunca toca lo aceptado, lo vigente ni lo descartado. Responde con su contenido: «812 propuestas: 4
  cambian, 808 igual».
- **«Qué decía Bitrix24»** (la pestaña de comparar) **no escribe nada**: lee al vuelo `_conta_crm_bitrix_valores_area`.
  Bitrix24 solo entra en la base como `origen = 'bitrix'` de las propuestas que salen de la regla 2.
- **Aceptar sin usuario** apunta `aceptada_at` y `aceptada_por`, y la fila sigue en `propuesta`. Lo hacen
  `conta_crm_cliente_responsable_aceptar` (en caliente, §11.2) y la nueva `conta_crm_reparto_aceptar_area` («Aceptar
  812 de Fiscal»).

### 6.3 Cuando la persona tiene usuario (punto 2)

- **El gancho es un disparador sobre `conta_crm_persona`**: `after update of user_id`, cuando pasa de nulo a un valor.
  Llama a `_conta_crm_persona_al_tener_usuario` (nueva). Lo cubre venga de donde venga:
  - `conta_crm_persona_guardar` (crm15:188), que es por donde pasan `reparto_casar`, `reparto_tras_invitar`, Equipo ›
    Personas y `reparto_unir_usuarios`;
  - o de cualquier otro camino que cambie la columna.
- **Qué hace, en la misma transacción:**
  1. sus propuestas con `aceptada_at` pasan a `vigente` con el `user_id` nuevo, pasando por
     `_conta_crm_responsable_poner`, como hoy;
  2. sus tareas apartadas (`para_persona_id` = ella, `responsable_id` nulo) pasan a su usuario y salen de la cola;
  3. sus propuestas sin aceptar toman el `user_id`.
- **Cuándo pasa:** al crear el usuario con la invitación (§0), no al primer acceso. Hugo pasaría sus 258 a vigentes en
  el momento en que se le invita. Es lo buscado: desde ahí ya se le pueden asignar.
- Si `user_id` cambia de un valor a otro (unir dos usuarios), el disparador no hace nada:
  `conta_crm_reparto_unir_usuarios` ya mueve lo del usuario malo al bueno.

La pantalla de invitar lo cuenta: «Al invitar a Hugo: 258 clientes pasan a vigentes y 6 tareas salen de la cola de
Contable».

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
- **El trabajo nocturno:**
  - es `conta-crm-traspasos-programados`, en `cron.schedule` como los demás (consumo, kds…), a las 00:10 de Madrid;
  - llama a `conta_crm_traspasos_aplicar_programados()` (nueva, `security definer`, sin `auth.uid()`);
  - **no llama a `conta_crm_persona_baja`**, que exige `_conta_crm_admin_de` y sin usuario da 42501. Se saca su cuerpo a
    una función interna `_conta_crm_persona_baja_hacer(cuenta, persona, a, por)`, sin comprobación de permiso.
    `conta_crm_persona_baja` pasa a ser la comprobación de administrador más esa llamada (en caliente, §11.2). El
    trabajo llama a la interna con `por` = quien programó la baja.
- **Si falla de noche** (punto 15):
  - el traspaso pasa a `fallido`, con el error del servidor en `resumen.error`, y **no se aplica nada a medias** (es una
    sola transacción);
  - avisa a quien la programó y a los administradores con el aviso del CRM (campana) y por correo;
  - pantalla de error: «No se aplicó la baja de Marco Borrador», con el motivo y dos botones, «Reintentar ahora» y
    «Cambiar el traspaso». Está en `?p=estados`.
- **Orden al aplicar:**
  1. clientes por área, con las reglas del §6 y sin la pista de Bitrix24 que apunta a quien se va;
  2. **fichas** (`conta_crm_registro.responsable_id`): `persona_baja` las pasaría **todas** a una sola persona. Antes de
     llamarla, cada ficha pasa al nuevo responsable de ese cliente en el área que llevaba quien se va; si llevaba
     varias, la principal de su `persona_area`. Las fichas sin cliente con área, a su suplente;
  3. tareas abiertas: las que tienen cliente siguen a su cliente; las internas del área, a su suplente fijo; las de
     clientes sin responsable en el área, a la cola del área;
  4. por último, `_conta_crm_persona_baja_hacer` con `a` = el suplente, para lo que queda: conversaciones, colas de
     conversación, encargos y `baja_at`. Para entonces ya no encuentra fichas ni tareas suyas.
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
- columnas de tarea: `conta_crm_tarea.area`, `conta_crm_tarea.para_persona_id`;
- otras columnas: `conta_crm_departamento.area`, `conta_crm_persona.suplente_id`, `conta_crm_canal_buzon.area`;
- columnas de `conta_crm_cliente_responsable`: `.persona_id`, `.motivo`, `.aceptada_at`, `.aceptada_por`;
- funciones de reparto y organigrama: `conta_crm_organigrama`, `conta_crm_reparto_por_area`,
  `conta_crm_reparto_aceptar_area`, `conta_crm_persona_area_guardar`;
- funciones de traspaso: `conta_crm_traspaso_preparar`, `_aplicar`, `_deshacer`,
  `conta_crm_traspasos_aplicar_programados`;
- funciones internas: `_conta_crm_persona_baja_hacer`, `_conta_crm_persona_al_tener_usuario`,
  `_conta_crm_bch_responsable_area`;
- el trabajo `conta-crm-traspasos-programados`.

| Objeto | Qué |
|---|---|
| `conta_crm_departamento.area` | `text null check (area in ('general','fiscal','contable','laboral','renta'))`. **Sin índice único** (varios equipos por área). |
| `conta_crm_persona.suplente_id` | `uuid null references conta_crm_persona(id) on delete set null` |
| `conta_crm_persona_area` | `account_id`, `persona_id → conta_crm_persona`, `area` (el mismo `check`), `papel` ∈ {`miembro`, `apoyo`}, `capacidad int null check (capacidad > 0)`, `cambiado_at`, `cambiado_por`. PK `(persona_id, area)`. |
| `conta_crm_cliente_responsable.persona_id` | `uuid null references conta_crm_persona(id)`. La rellena siempre `reparto_por_area`. |
| `conta_crm_cliente_responsable.motivo` | `jsonb null` |
| `conta_crm_cliente_responsable.aceptada_at`, `.aceptada_por` | `timestamptz null`, `uuid null` |
| `conta_crm_tarea.area` | `text null`, con el mismo `check` |
| `conta_crm_tarea.para_persona_id` | `uuid null references conta_crm_persona(id)` |
| `conta_crm_canal_buzon.area` | `text null`, con el mismo `check` |
| `conta_crm_traspaso` | `id`, `account_id`, `causa` ∈ {`baja`, `ausencia`, `reparto`}, `persona_id`, `ausencia_id null → conta_crm_ausencia`, `aplicar_el date`, `estado` ∈ {`preparado`, `programado`, `aplicado`, `fallido`, `deshecho`, `vuelto`}, `resumen jsonb`, `programado_por`, `aplicado_at`/`por`, `deshecho_at`/`por` |
| `conta_crm_traspaso_linea` | `traspaso_id`, `orden`, `que` ∈ {`cliente`, `ficha`, `tarea`}, `party_id`, `registro_id` o `tarea_id`, `area`, `de_persona`, `a_persona null`, `a_cola bool`, `motivo`, `temporal bool` |
| Disparador | `after update of user_id on conta_crm_persona` → `_conta_crm_persona_al_tener_usuario` |
| Trabajo | `cron.schedule('conta-crm-traspasos-programados', '10 23 * * *', …)`: 00:10 de Madrid en invierno. El horario de verano se ajusta como en los otros trabajos. |

### 11.2 Cambiar en caliente

No es «solo añadir». Cada cambio lleva su cabecera `-- cambia: … · prueba: …`, su `_respaldar_funcion` y su prueba en
`supabase/staging/sql/`. Ninguno añade parámetros a una función que ya existe (regla 2): donde haría falta, se crea una
función nueva.

| Función o restricción | Dónde está | Qué cambia |
|---|---|---|
| `conta_crm_reparto_recalcular` | crmrep:165 | Llama a `conta_crm_reparto_por_area` en vez de a `proponer`. |
| `conta_crm_cliente_responsable_proponer` | fd10:376 | Se retira como generador; queda sin llamadores. Se borra en una tanda posterior, en dos pasos. |
| `conta_crm_cliente_responsable_aceptar` | fd10:262 | Acepta también `origen = 'sumied'`. Con `user_id` nulo apunta `aceptada_at` en vez de fallar. Pasa a `_conta_crm_responsable_poner` el origen y el campo de la propia fila, no siempre `'bitrix'`. |
| `conta_crm_reparto_aceptar_todas` | crmrep:26 | Igual: con persona sin usuario, `aceptada_at`. |
| Disparador de tareas automáticas | bch1:213 | Llama a `_conta_crm_bch_responsable_area`, con `new.area`. |
| Función de bch1 que reasigna | bch1:259 | Igual. |
| `_conta_crm_reparto_reasignar` | crmrep:187 | Pregunta por el área de la tarea, no por `general`. |
| Reasignación en caliente | crmrep_en_caliente:58 | Igual. |
| `conta_crm_persona_baja` | crm15:325 | Su cuerpo pasa a `_conta_crm_persona_baja_hacer`; ella queda como comprobación de administrador más la llamada. |
| `conta_crm_persona_deshacer_baja` | crm15:421 | Se niega si la baja tiene traspaso. |
| `_conta_crm_mi_gente` | crm19_ausencias_reparto | El jefe ve a todos los equipos de su área. |
| `check` de `conta_crm_cliente_responsable.area` | fd10 | **Solo si D2 = sí** (Mercantil). |

`conta_crm_reparto_casar` y `conta_crm_reparto_tras_invitar` **ya no cambian**: el disparador del §6.3 hace el trabajo.
Nada destruye ni borra datos. Nada toca el camino del pedido, ni facturación, cobros, `conta_recibo*` o
`conta_recobro*`: `conta_linea` solo se leería en la fase 2 (D10).

### 11.3 Cifra → pantalla → cálculo

| Cifra | Pantalla | Cálculo |
|---|---|---|
| 3.686 pares cliente-área | Reparto, arranque 3 | Clientes con el campo de su área lleno en Bitrix24: Fiscal 812 + Contable 798 + Laboral 640 + Renta 1.021 + General 415 |
| 2.871 · 214 · 601 | Reparto | Bitrix24 + grupo + carga = 3.686. Cola: 0, porque en todas las áreas cabe alguien. |
| Fiscal 812 = 604 · 61 · 147 | Reparto, filtros | 604 = Bruno 170 + Carla 96 + Dario 160 + Elena 178 (Bitrix24) |
| Fiscal por persona | Reparto, organigrama | Bruno 190/240 = 79 %; Carla 118/130 = 91 %; Dario 262/320 = 82 %; Elena 242/280 = 86 % |
| Contable | organigrama | Fabio 240/300 = 80 %; Gloria 300/320 = 94 %; Hugo 258/340 = 76 % (a la espera) |
| Laboral | organigrama | Irene 180/220 = 82 %; Jaime 240/240 = **100 %** (252 en Bitrix24, capacidad 240; 12 a Lucía); Lucía 220/280 = 79 % |
| Renta | organigrama, baja | Marco 38/80 = 48 %; Nerea 512/620 = 83 %; Óscar 471/560 = 84 % |
| General | organigrama | Ana 215/260 = 83 %; Óscar 200/240 = 83 % |
| Carga media 82 % · 1 llena | organigrama | 1.230 ÷ 15 cargas de miembro (sin el apoyo de Carla y sin Mercantil). Llena: Jaime |
| Capacidad sugerida | arranque 2 | ⌈Bitrix24 × 1,15⌉ a la decena: Bruno 170 → 200; Carla 96 → 120; Dario 160 → 190; Elena 178 → 210; Fabio 200 → 230; Gloria 260 → 300; Hugo 220 → 260; Irene 150 → 180; Jaime 252 → 290; Lucía 190 → 220; Marco 38 → 50; Nerea 480 → 560; Óscar R 450 → 520 y G 180 → 210; Ana 215 → 250 |
| 215 vigentes ya · 3.471 a la espera | arranque 3 | Ana es la única con usuario hoy: sus 215 de General. 3.686 − 215 = 3.471 |
| 114 tareas sin nadie = 9 + 87 + 18 | arranque 3 | 9 a Ana; 87 apartadas para su persona; 18 sin nadie = Mercantil 11 + sin área 7 |
| 22 tareas en colas | organigrama («en marcha») | Mercantil 11 + Contable 6 (apartadas para Hugo) + Fiscal 3 + sin área 2. Paula no tiene tareas apartadas: Mercantil no tiene responsables por cliente. |
| 6 áreas · 6 equipos | organigrama | un equipo por área en la maqueta (el diseño admite varios) |
| Fiscal 3 en cola | Mi área | 3 mensajes del buzón fiscal de clientes sin campo de Fiscal |
| Carga del área 84 % | Mi área | 812 ÷ (240 + 130 + 320 + 280 = 970) |
| Cooperativa → Bruno | Mi área | por carga: el más bajo de Fiscal, 79 % → 80 % |
| Baja de Marco: 38 = 21 + 17 | baja | Nerea 512 → 533 (86 %), Óscar 471 → 488 (87 %) |
| 21 tareas = 15 + 4 + 2 | baja | siguen a su cliente (8 Nerea + 7 Óscar) + a su suplente Nerea + a la cola de Renta |
| Vacaciones de Carla: 9 de 23 | vacaciones | vencen del 23/12 al 3/1; las otras 14, después |
| Dario 11 → 20 tareas en dos semanas | vacaciones | su ritmo es 6 tareas/semana, 12 en dos semanas |
| Pasar 20 de Dario a Elena | pasar clientes | Dario 262 → 242 (76 %); Elena 242 → 262 (94 %) |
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
   - Al aceptar: 215 vigentes ya y 3.471 aceptadas a la espera.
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
- **D10.** Fase 2: ¿el área de un cliente sale también de sus cuotas (`conta_linea`, de la cuenta A, solo lectura) con una tabla `conta_crm_servicio_area`, o solo de los campos de Bitrix24?
