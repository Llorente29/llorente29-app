# Renta · Paso 7: arrastres entre años, y rezagados del paso 4. Diseño para construir

Diseño de Opus del 16/12/2026, para que lo construya una sesión de Sonnet. **Sin código todavía.**
Zona: `src/modules/conta/renta/motor/`, `conta_renta_*`, `tests/conta/renta/`. Rama de construcción:
`renta/paso7-arrastres` (y `renta/paso4-rezagados` si se separa, ver §8).

> **A CONFIRMAR** = cifra, casilla o criterio que no se pudo leer en la AEAT desde la sesión de diseño
> (la red no llega a `sede.agenciatributaria.gob.es`). Quien construya lo comprueba en el Manual
> práctico IRPF 2025, cap. 12 y 13, y en la ayuda de Renta WEB **antes** de escribir el código, y
> pega la cita en `parametros2025.ts`. Si el manual dice otra cosa, manda el manual y se corrige
> este documento en el mismo PR.

## 1. Qué es un arrastre y qué no

Un importe que una declaración **no pudo aplicar** y que la ley deja aplicar en los años siguientes, con
plazo. En este paso entran:

| tipo (`conta_renta_arrastre.tipo`) | Qué es | Ley | Plazo |
|---|---|---|---|
| `perdida_general` **(nuevo)** | Saldo negativo de ganancias y pérdidas **no derivadas de transmisión** (base general) | art. 48.b LIRPF | 4 años |
| `perdida_ahorro` | Saldo negativo de ganancias y pérdidas del ahorro | art. 49.1.b | 4 años |
| `rcm_negativo` | Saldo negativo del capital mobiliario del ahorro | art. 49.1.a | 4 años |
| `base_general_negativa` | Base liquidable general negativa | art. 50.3 | 4 años |
| `gasto_inmueble` | Intereses y reparación de un inmueble alquilado por encima de sus ingresos íntegros | art. 23.1.a).1.º | 4 años, **por inmueble** |
| `exceso_prevision` **(nuevo)** | Aportaciones a previsión social no reducidas por **insuficiencia de base** o por el **límite del 30 %** (no por el límite absoluto) | art. 52 LIRPF y art. 51.? RIRPF, A CONFIRMAR el apartado | 5 años, **solo si se pidió** en la declaración de origen |
| `deduccion` | Deducciones con importe pendiente, distinguidas por `clave` (ver §5) | según la deducción | según la deducción |

**Fuera de este paso** (se anota para no perderlo; cada uno va con su paso):
- Excesos de patrimonio protegido de personas con discapacidad (art. 54, 4 años) y de mutualidades de
  deportistas: con el paso 6. Se reservan los tipos `exceso_patrimonio_protegido` y `exceso_deportista`
  en el `check`, sin lógica.
- Cosas que cruzan años y **no son importes a compensar**: ganancias en operaciones a plazos (art. 14.2.d),
  compromiso de reinversión en vivienda (paso 5), «reducción del art. 18.2 aplicada en los 5 años anteriores»
  (hoy es requisito de entrada de `Datos.irregulares`). Irán a una tabla de **marcas por año** cuando haga
  falta, no a esta.

## 2. Principio del motor: sigue siendo puro

El motor no lee la base de datos. Recibe lo pendiente y devuelve lo aplicado y lo que queda:

```ts
// calcular.ts, en Datos
/** Importes pendientes de años anteriores al empezar el ejercicio. */
arrastres?: Pendiente[]

export interface Pendiente {
  tipo: TipoArrastre
  /** Año en que nació el importe (2021–2024 en la renta de 2025). */
  origen: number
  /** '' salvo en gasto_inmueble (referencia del inmueble) y deduccion (clave de la deducción). */
  clave?: string
  importe: number            // céntimos, > 0
  /** En conjunta: de qué miembro es (0 o 1). En individual se ignora. */
  titular?: number
  /** Solo exceso_prevision: si se pidió arrastrar en la declaración de origen. */
  solicitado?: boolean
}

// en Resultado
arrastres?: {
  aplicados: (Pendiente & { aplicado: number })[]   // lo que se usó este año, por partida
  pendientes: Pendiente[]                            // lo que queda para el año siguiente (viejo sin agotar + nuevo del año)
  caducados: Pendiente[]                             // lo que muere este año sin aplicar: se enseña, no se esconde (regla 7)
}
```

- `Datos.ejercicio` (nuevo, `number`): hace falta para saber qué caduca. Hoy está implícito en `parametros2025`;
  se toma de `p.ejercicio` si existe, y si no se añade a `Parametros` (más limpio: el ejercicio va con sus
  parámetros).
- `p.arrastres = { plazoAnios: Record<TipoArrastre, number>, cita }`, con cita por tipo.
- Cada partida aplicada deja su línea en la traza («Pérdida del ahorro de 2022: 1.200 € aplicados de
  3.000 €; quedan 1.800 € hasta 2026»).
- **Siempre por antigüedad**, la más vieja primero, y **en la cuantía máxima que permita cada año**:
  ni se elige ni se guarda para más adelante (arts. 48, 49 y 50: «en la cuantía máxima que permita cada uno
  de los ejercicios siguientes», A CONFIRMAR literal).
- Lo que caduca: `origen + plazo < ejercicio` ⇒ va a `caducados` y no se aplica. Lo de `origen + plazo ===
  ejercicio` es su último año: se aplica lo que quepa y lo que sobre, también a `caducados`.
- Función pura nueva `arrastresSiguientes(res: Resultado): Pendiente[]` = `res.arrastres.pendientes`
  sin los que ya no tienen plazo en el año siguiente. Es la que usa quien guarda (§6).

## 3. Reglas de cálculo por bloque (orden dentro de `calcular`)

### 3.1 Base general: ganancias no derivadas de transmisión (art. 48)
Hoy (0420) entra como dato positivo y (0431), (0433), (0434) son dato. Con el paso 5 habrá saldo negativo
del año; este paso deja el sitio:
1. Saldo del año de ganancias y pérdidas generales `S` (con el paso 5; hasta entonces, `9420`/dato).
2. Si `S > 0`: se le restan los `perdida_general` pendientes, **sin límite**, por antigüedad.
3. Si `S < 0`: se compensa con el saldo positivo de rendimientos e imputaciones (0432) hasta el **25 %**.
4. Los `perdida_general` pendientes que no cupieron en 2 se compensan contra (0432) **dentro del mismo 25 %**:
   el límite es uno solo, compartido (así lo dice el manual 2024 para el ahorro; para la general, A CONFIRMAR).
   Orden dentro del 25 %: **A CONFIRMAR** si primero lo del año o lo pendiente (ver §3.2).
5. Lo que queda de `S` negativo ⇒ `perdida_general` nueva con `origen = ejercicio`.
Casillas: (0431), (0433), (0434) dejan de ser dato; su significado exacto, **A CONFIRMAR** en el modelo 2025.

### 3.2 Base del ahorro (art. 49), sustituye a lo que hoy hace con 0439 y 0446
Entradas del año: `R` = saldo del capital mobiliario (0041); `G` = saldo de ganancias y pérdidas
(0424 − 0425). Pendientes: `rcm_negativo[]` y `perdida_ahorro[]`.
1. **Del propio componente, sin límite:** si `G > 0`, se le restan los `perdida_ahorro` pendientes por
   antigüedad. Si `R > 0`, se le restan los `rcm_negativo` pendientes por antigüedad.
2. **Cruzado, con el 25 %:** el saldo negativo del año de un componente se compensa con el saldo positivo
   del otro hasta el 25 % **de ese saldo positivo**; lo pendiente que no cupo en 1 también, **con el mismo
   límite del 25 % para el conjunto** (manual 2024: «el conjunto no puede superar el 25 % del saldo positivo»).
3. **A CONFIRMAR, decide los números:** (a) el 25 % se calcula sobre el saldo positivo **antes** o **después**
   de restarle sus propios pendientes del paso 1 (el caso práctico del manual dice «sobre el saldo positivo
   antes de compensaciones», que es la lectura más probable), y (b) dentro del 25 %, qué va primero, lo del
   año o lo de años anteriores. Se resuelve con el caso práctico del cap. 12 del manual 2025, que entra
   como test (§7).
4. Lo que queda negativo del año ⇒ `rcm_negativo` o `perdida_ahorro` nuevos, `origen = ejercicio`.
5. (0460) = lo que queda positivo de los dos.
Casillas: el manual de Patrimonio 2024 sitúa los pendientes de ganancias de 2020–2023 en **(0439) a (0442)**
y los de capital mobiliario en **(0443) a (0447)**; en 2025 serán los de 2021–2024. Hoy el motor usa (0446)
para la compensación del año: **puede chocar**. A CONFIRMAR las casillas 2025 antes de tocar (0446), y
comprobar en la muestra que las 50 siguen cuadrando.

### 3.3 Base liquidable general negativa (art. 50.3)
Hoy (0501) compensa `1380+1382+1385+1388` de golpe y sin decir qué año se gasta. Pasa a:
1. Si (0500) > 0: se le restan los `base_general_negativa` pendientes por antigüedad, hasta dejarla en 0.
   (0501) = lo aplicado. Las casillas por año (1380…1388) pasan a ser la **salida** de lo pendiente de cada
   origen, no la entrada.
2. Si (0500) < 0: `base_general_negativa` nueva con `origen = ejercicio` = −(0500) (hoy ya sale en (1391)).
3. Las reducciones que no caben (hoy `sinAplicar`) siguen yendo al ahorro como ahora; solo pasa a
   `exceso_prevision` lo que la ley deja arrastrar (§3.5).

### 3.4 Gastos de inmuebles alquilados (art. 23.1.a).1.º)
Cambio de datos: `inmueblesAlquilados[]` gana `referencia: string` (clave estable del inmueble, la de
`conta_renta_inmueble`, **no** la catastral en el repo) y separa `financiacionReparacion` del resto de
`gastos`. Por inmueble:
1. Tope = ingresos íntegros del inmueble. Primero lo pendiente de **ese** inmueble (por antigüedad) y luego
   lo del año (A CONFIRMAR el orden; es lo habitual en Renta WEB, que pide «gastos de 2021–2024 aplicados»
   por inmueble).
2. Lo que pase del tope ⇒ `gasto_inmueble` con `clave = referencia`, `origen = ejercicio`.
3. Lo pendiente de un inmueble que ya no está alquilado: **A CONFIRMAR** si se puede aplicar contra otro
   inmueble. Hasta confirmarlo, se queda en su inmueble y caduca si no hay ingresos (se enseña en `caducados`).

### 3.5 Excesos de previsión social (arts. 51–52; manual 2024 cap. 13)
Confirmado por el manual 2024 (resumen del buscador):
- Solo los excesos de los 5 años anteriores **que se pidió arrastrar** en su declaración (`solicitado`).
- Se aplican **antes** que las aportaciones del año, **por antigüedad**, dentro del límite del año de **cada
  partícipe** (el menor del 30 % de rendimientos y 1.500 € + incremento, como ya calcula el motor).
- Desde el RD 1039/2022, sin reparto proporcional entre aportaciones y contribuciones de empresa.
Salida: lo aportado este año que no cupo **por el 30 % o por falta de base** ⇒ `exceso_prevision` nuevo;
lo que pasa del límite absoluto (1.500 € + incremento) **se pierde** y se dice en la traza.
En conjunta, cada partícipe con los suyos (`titular`).
La declaración de origen debe llevar la marca «pido arrastrar». Por defecto, **sí**: es lo que conviene al
cliente. Va a `Datos.previsionSocial[].solicitarArrastre?: boolean` (por defecto, `true`).

## 4. Conjunta

Ley: art. 84.5 LIRPF (A CONFIRMAR el apartado). Las partidas pendientes de las individuales de cada miembro
se pueden compensar en la conjunta. Las que nacen en una conjunta, si luego hay individual, solo las aplica
**el miembro al que correspondan** según las reglas de individualización.
- **Al aplicar en conjunta:** se juntan los pendientes de los dos y se aplican por antigüedad. Con el mismo
  origen y tipo, a prorrata de lo pendiente de cada uno, y el último se lleva el resto del redondeo. Cada
  partida aplicada conserva su `titular`.
- **Al nacer en conjunta:** `compararTributacion` ya calcula la individual de cada miembro. Lo nuevo de la
  conjunta (de cada tipo) se reparte entre los miembros **a prorrata del negativo de ese tipo en sus
  individuales**. Si solo uno tiene negativo, todo es suyo. Es la regla de Sumied para individualizar;
  **A CONFIRMAR** con un caso de la muestra o de Renta WEB.
- `armarConjunta` junta `arrastres` de los dos con su `titular`, como hace con `previsionSocial`.
- La comparación individual/conjunta ya es correcta con arrastres: cada lado aplica los suyos.
  **Aviso para la pantalla:** la conjunta puede salir mejor este año y peor después, porque se gasta
  pendiente de los dos. El motor solo calcula el año. La propuesta enseña en una línea lo que se gasta
  de arrastres en cada opción.

## 5. Deducciones pendientes (`tipo = 'deduccion'`, por `clave`)

En la cartera (autónomos pequeños y asalariados) casi no hay. Se diseña la estructura y se construye
**una**:
- `rehabilitacion_edificio`: deducción por obras de mejora energética en edificios residenciales (DA 50.ª
  LIRPF). Lo pagado por encima de la base máxima anual se deduce en los 4 años siguientes, con el límite
  acumulado. **A CONFIRMAR**: porcentaje, base máxima anual (5.000 €), base acumulada (15.000 €) y si sigue
  vigente para lo pagado en 2025. Es la única de deducción que se construye en este paso. Las de vivienda
  habitual, maternidad, donativos y SMI **no** arrastran.
- `actividad_economica:<código>`: incentivos del Impuesto sobre Sociedades aplicados en IRPF (art. 68.2), con
  plazos de 15 o 18 años y límite sobre la cuota. Se reserva la clave: **dato** (entra y sale tal cual, con
  aviso «revisar a mano»).
- `autonomica:<CCAA>:<código>`: igual, reservada como dato hasta el paso 9.
Un `deduccion` con `clave` que el motor no conoce **no se pierde**: pasa de pendientes a pendientes sin
tocar y avisa en la traza.

## 6. Base de datos

`conta_renta_arrastre` existe (#1103) pero su clave no deja guardar varios años ni varios inmuebles, y
`pendiente_cents` se pisaría al recalcular. Cambia a **«lo pendiente al empezar el ejercicio N»**:

```sql
-- cambia: conta_renta_arrastre pasa a ser por ejercicio · prueba: supabase/staging/sql/<fecha>_renta_arrastre_prueba.sql
alter table public.conta_renta_arrastre
  add column ejercicio int,                                   -- el año que los usa (N)
  add column clave text not null default '',
  add column origen text not null default 'manual'
    check (origen in ('manual', 'importado', 'calculo')),     -- a mano, datos fiscales (paso 12) o declaración de N−1 en Sumied
  add column calculo_id uuid references public.conta_renta_calculo(id) on delete restrict,  -- si origen = 'calculo'
  add column solicitado boolean;                              -- solo exceso_prevision
-- relleno si hubiera filas: ejercicio = ejercicio_origen + 1 (comprobar antes que la tabla está vacía en producción y pegar el count)
alter table public.conta_renta_arrastre alter column ejercicio set not null;
alter table public.conta_renta_arrastre drop constraint conta_renta_arrastre_key;
alter table public.conta_renta_arrastre add constraint conta_renta_arrastre_key
  unique (account_id, titular_party_id, ejercicio, tipo, ejercicio_origen, clave);
-- check de tipo: + perdida_general, exceso_prevision, exceso_patrimonio_protegido, exceso_deportista
-- check: ejercicio_origen < ejercicio
```
Y en `conta_renta_calculo`: `add column arrastres jsonb not null default '{}'` (el `Resultado.arrastres`
de ese cálculo; el cálculo sigue inmutable).

- **Antes de escribir:** `information_schema` y `pg_constraint` de las dos tablas (regla «la BBDD es la
  verdad»), `count(*)` de `conta_renta_arrastre` en producción y el nombre real de la constraint y del check.
  Pegar las salidas (regla 5).
- Nombre: `AAAAMMDDTHHMM_renta_arrastre_por_ejercicio.sql`, con hora posterior a la última de
  `ls supabase/migrations | tail`. Vuelta atrás en `supabase/vuelta-atras/`. Tanda en
  `supabase/produccion/tandas/sumied/renta-paso7-arrastres/` y
  `supabase/staging/tandas/sumied/renta-paso7-arrastres.txt`. Producto: **Sumied**, el mismo que #1103.
- RLS: la misma que ya tiene la tabla (por `account_id`). No hace falta función nueva.
- **Quién escribe N+1:** al dar por **presentada** la declaración de N (hoy no hay ese estado; llega con las
  pantallas), se insertan las filas `origen='calculo'` de `arrastresSiguientes`. Si ya hay filas `manual`
  para ese titular y año, **no se pisan**: se enseña la diferencia y decide la persona (regla 8). En este
  paso **solo** se deja la función pura y un test; la escritura va con las pantallas.
- **Entrada en la campaña 2025** (la primera en Sumied): los pendientes salen de la renta de 2024 del cliente
  (su PDF, el anexo de pendientes) a mano, `origen='manual'`. Con el paso 12, de los datos fiscales.

## 7. Pruebas

`tests/conta/renta/arrastres.test.ts`, casos **inventados** (importes redondos, sin personas):
1. Pérdida del ahorro de 2022 (3.000) y ganancia de 2025 (1.000) ⇒ aplica 1.000, quedan 2.000, `origen` 2022.
2. RCM negativo del año (−800) con ganancias 2.000 ⇒ compensa 500 (25 %), quedan 300 nuevos de 2025.
3. Pendientes de 2021 y 2023 con poca base ⇒ se gasta primero 2021. El resto de 2021 que no cabe **caduca**
   (2021 + 4 = 2025 es su último año) y sale en `caducados`.
4. Pendiente de 2020 ⇒ caducado sin aplicar.
5. Base liquidable general negativa de 2023 (5.000) contra (0500) = 3.000 ⇒ (0501) = 3.000, quedan 2.000.
6. (0500) negativa ⇒ nueva de 2025 y (1391).
7. Inmueble con intereses 6.000 e ingresos 4.000 ⇒ 2.000 a `gasto_inmueble` de ese inmueble. Al año
   siguiente, con ingresos 9.000 y 3.000 de intereses, se aplican los 2.000 pendientes.
8. Exceso de previsión de 2023 (`solicitado`) aplicado antes que lo de 2025. El mismo sin `solicitado` ⇒ no
   se aplica. Aportación por encima del límite absoluto ⇒ se pierde, con traza.
9. Conjunta: pendientes de los dos del mismo año ⇒ a prorrata. Nacida en conjunta ⇒ repartida por las
   individuales.
10. `deduccion` con clave desconocida ⇒ pasa intacta y avisa.
11. **El caso práctico del cap. 12 del Manual IRPF 2025** (AEAT, público, sin personas), con sus cifras.
    Es el que decide los dos A CONFIRMAR de §3.2.
- Los 50 reales (`muestraReal.test.ts`) y las 510 casillas de conjuntas **siguen cuadrando al céntimo**.
  Si la muestra trae pendientes en el anexo, `muestra.ts` los lee como `Datos.arrastres` y se comprueba
  lo aplicado. Hoy entran como casilla dato (0439, 1380–1388…), y el cambio no puede romper esas rentas.
- Las reales nuevas con arrastres, en febrero, solo en producción (T11).

## 8. Rezagados del paso 4

### 8.1 Conjunta con un cónyuge en directa normal y otro en simplificada
> **Hecho** en `renta/paso7-arrastres` (PR A, 16/12/2026). Cita del art. 28.1 RIRPF (párrafo exacto): sigue A CONFIRMAR.

Hoy `armarConjunta` devuelve `sinConjunta` («el motor aún aplica una sola modalidad»). La modalidad es **por
contribuyente**, no por declaración: quien está en normal en una actividad lleva todas sus actividades en
normal (art. 28.1 RIRPF, A CONFIRMAR el párrafo).
- `Datos.actividades[]` gana `modalidad?: 'normal' | 'simplificada'`. Si falta, se toma la de
  `datos.modalidad`. `armarConjunta` la rellena con la de cada miembro.
- En `calcular`, las dos pasadas preguntan por la modalidad **del bloque** (`b.modalidad`), no por
  `datos.modalidad`. La difícil justificación solo recorre bloques en simplificada, con su tope por titular,
  igual que ahora.
- Validación: un mismo titular con bloques de dos modalidades ⇒ error claro («art. 28.1: todas sus
  actividades en la misma modalidad»), no `sinConjunta`.
- Se quita el `sinConjunta` de modalidades distintas. Test: cónyuge A en normal y B en simplificada; la
  conjunta sale y su (0231) = suma de las dos individuales.

### 8.2 Deducción del SMI en conjunta (DA 61.ª Ley 5/2025)
> **PENDIENTE de confirmación de Julio / AEAT; NO construido en el PR A.** El criterio (por contribuyente o sobre la suma) decide si hay código o solo test.

Hoy en conjunta mira (0012) **sumado** de los dos, y no está bien si trabajan los dos (dos sueldos de
10.000 € suman 20.000 € y la dejan a cero). Diseño: **por contribuyente**. Para cada miembro con trabajo,
sus propios ingresos del trabajo y sus otras rentas (≤ 6.500 €) dan su importe. En la conjunta se suman y se
limita a la parte de la cuota que corresponde a los rendimientos del trabajo, como ahora.
**A CONFIRMAR** que el criterio de la AEAT es por contribuyente (FAQ de la deducción o Renta WEB con un
caso inventado). Si fuera sobre la suma, el código de hoy vale y solo se añade el test.
Para eso, `armarConjunta` pasa en `Datos` un `trabajoPorMiembro?: { ingresos: number; otrasRentas: number }[]`
sacado de las individuales, que ya calcula.

### 8.3 Tope de 2.000 € de difícil justificación repartido en proporción
**Ya está construido** (`calcular.ts`, art. 30.2.4.ª: tope por contribuyente repartido a prorrata de lo que
daría cada actividad). La ley no dice cómo repartirlo entre actividades. El reparto solo cambia la casilla
(0222) de cada actividad, no el total ni la cuota. **Sin código**: en la lectura de febrero se busca una
renta con un titular que tenga dos actividades en simplificada y un 5 % que pase de 2.000 €, y se mira cómo
lo reparte Renta WEB. Si es distinto (p. ej. todo a la primera), se ajusta el reparto en un PR de una línea.

## 9. Orden de construcción (Sonnet, un PR cada uno)

> **PR B hecho** en `renta/paso7-arrastres-b` (17/12/2026): `motor/arrastres.ts` (tipos, antigüedad, caducidad, prorrata de la conjunta,
> `arrastresSiguientes`), §3.2 (cada componente con lo suyo, sin límite; lo negativo del año contra el otro al 25 % del saldo positivo bruto y conjunto con lo pendiente, el del año primero; lo que sobra, nuevo; **fuente: Manual práctico Renta 2025, cap. 12, Caso práctico, solo ejercicio 2025**),
> §3.3, §3.4, §3.5 (solo se aplican los excesos pedidos, antes que lo del año; lo que la base no admite de ellos vuelve a pendientes; **no** se anota ningún exceso nuevo),
> §4 «al aplicar», migración del §6 (`20261217T1200_renta_arrastre_por_ejercicio`) y tests `arrastres.test.ts` y `actividadesPasoA.test.ts`.
> **NO construido, sigue A CONFIRMAR (pendiente de Julio / AEAT):**
> 1. §3.1 pérdidas generales (art. 48) y las casillas (0431), (0433), (0434): dependen del paso 5 y de su significado en el modelo 2025.
> 2. §3.2: lo pendiente que se compensa **cruzado** (el 25 % con pendientes) y el orden dentro del 25 % (año o pendiente primero). Hoy el 25 % del
>    cruce se mide sobre el saldo positivo **bruto** (antes de compensaciones), con límite **conjunto** entre lo del año y lo pendiente, y lo del año primero: **resuelto** con el caso práctico del Manual Renta 2025 cap. 12 (3.800 de compensaciones, base del ahorro 200), que es una prueba. Vale para 2025; otros ejercicios pueden variar. Queda por confirmar el orden entre pérdidas pendientes de ganancias y capital mobiliario pendiente cuando ambos cruzan a la vez, que el caso no distingue.
>    Las casillas por año de los pendientes (0439–0447, 1380–1388) no se escriben: el motor sigue leyéndolas como dato si no hay lista.
> 3. §3.4: el orden «pendiente primero, luego lo del año» (solo cambia a qué año se le asigna lo que caduca, no el total deducido) y si lo pendiente de
>    un inmueble ya no alquilado se aplica a otro (hoy se queda en el suyo).
> 4. §3.5: el apartado exacto del art. 51/52 y el reparto, en conjunta, de lo que no cabe por insuficiencia de base (hoy, al primer partícipe con aportación).
> 4b. §3.5: crear excesos nuevos (por el 30 % o por la base) y si el límite de 1.500 € + incremento cuenta lo aplicado de años anteriores.
> 5. §4 «al nacer en conjunta»: el reparto de lo nuevo entre los miembros por las individuales.
> 6. §5: la deducción por rehabilitación (DA 50.ª): porcentaje y bases. Las `deduccion` pasan intactas con aviso.
> 7. §8.2 deducción del SMI por contribuyente: sigue pendiente.
> Quién escribe N+1 y las pantallas: con las pantallas (§6).

1. **PR A, `renta/paso4-rezagados`** (solo motor, sin base): 8.1 y 8.2, con tests. Pequeño y aparte, porque
   toca la conjunta que ya cuadra.
2. **PR B, `renta/paso7-arrastres`**: confirmar los A CONFIRMAR (§3.2, casillas) y pegar las citas →
   tipos y `Datos.arrastres` → §3.3 y §3.2 (los más frecuentes) → §3.4 → §3.5 → §4 → §5 → tests §7.
   La migración del §6 va en este PR con su tanda (ensayo en `rollback`, real lo lanza Julio, T10), o en un
   **PR C** solo de base si el B crece demasiado.
3. Al cerrar: actualizar `docs/traspaso/TRASPASO_RENTA.md` (paso 7 ✔ y lo que quede A CONFIRMAR).

Riesgos: (0446) puede cambiar de significado y romper la muestra (§3.2). Un fallo en el orden del 25 %
mueve céntimos en rentas con fondos. Por eso el caso práctico de la AEAT va antes que el código.
