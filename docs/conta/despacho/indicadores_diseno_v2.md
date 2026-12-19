# Indicadores para dirigir el despacho · diseño v2

> Rama `despacho/indicadores-diseno` · 19/12/2026 · **solo diseño, sin código de
> producto**. Sustituye a `indicadores_diseno.md` (v1), que se conserva para ver qué
> cambió. Maqueta: `indicadores_maqueta_v2.html` (estática, piel del CRM, todo
> inventado, T11). Capturas: rama `capturas/despacho/indicadores-diseno`, carpeta
> `indicadores_v2/`, al lado de las de la v1.

## 0. Qué cambia frente a la v1

La revisión independiente dio «sí, con cambios» (acierto 7, **rigor 4**, utilidad 6,
diseño 8). Esto es lo que se ha hecho con cada punto:

| Revisión | v2 |
|---|---|
| La maqueta no cuadra: unas 740 h dan una carga del 45 % y 66 €/h, no el 78 % y los 41 €/h que salían | Rehecha entera desde una sola cuenta (§10). Ahora sí cuadran todas las cifras: horas, €/h, margen, carga y cuota por persona. |
| El tiempo, de arriba abajo | Horas totales del registro de jornada → menos tiempo interno → reparto entre clientes por actividad ponderada. La suma cuadra por construcción (§2). |
| €/h como orden, no como valor con horquilla falsa | Valor exacto solo para el despacho entero. Por cliente, cuartil y «% del trabajo frente a % de los ingresos» (§2.6). |
| El fichaje por tarea solo calibra los pesos | Así queda (§2.7). |
| Los mensajes pesan poco y nunca justifican una subida | Pesan un 6 % del total, y quedan fuera del motivo y de la carta (§2.4). |
| Volumen contable en la fase 1, obligatorio; de dónde sale | Sale de Sumied (`journal_entry`, `customer_invoice`, `supplier_invoice`, `payroll_cost`, `conta_linea`). Lo que hoy se sabe de qué pasa dentro y fuera, en §2.5. |
| Rentabilidad a 12 meses | 12 meses móviles en todo lo de rentabilidad. |
| Quitar R3, K1 y C4 | Concentración y días de cobro pasan a avisos. De captación quedan las altas, dentro del puente de C1. |
| Añadir margen, cuotas sin revisar, extras sin facturar, no recurrentes, calidad y carga prevista | Son R0, R2, R3, C5, S4 y E1 (§3). El objetivo de €/h sale del coste (§4). |
| S2, S1 y E1 redefinidos | S2 = % respondido en 1 día hábil. S1 = con la fecha del justificante (CSV). E1 = carga prevista del despacho, con las personas aparte como aviso. |
| Personas y ley | Carga por persona solo planificada, y una nota legal (§7). |
| Lanzamiento con 6–7 cifras y un panel que no parezca vacío | Siete cifras el primer año y una franja «Llegan después» con fecha (§5). |
| Plan de validación | §9. |

La investigación de mercado y de referencias del sector de la v1 (§1 y §7 de
`indicadores_diseno.md`) sigue valiendo y no se repite. Las fuentes nuevas van en §11.

---

## 1. Principios

1. **Pocas cifras, cada una con su decisión.** Quince en el panel completo y siete el
   primer año. Lo demás son avisos, que solo aparecen cuando algo se sale.
2. **Exacto arriba, orden abajo.** Lo que se puede medir (ingresos, horas
   registradas, coste, margen) se da con su valor. Lo que es un reparto (cuánto
   cuesta cada cliente) se da como orden, nunca como un euro por hora con decimales.
3. **El cierre mensual es la pieza central.** El panel existe para que el cierre
   tenga de dónde salir.
4. **Nada por persona que no sea planificado** hasta que el modelo esté validado y
   haya pasado revisión legal.

---

## 2. El tiempo, de arriba abajo

### 2.1 Las horas totales: el registro de jornada

El registro diario de jornada es obligatorio en España (art. 34.9 ET, desde el RDL
8/2019). Por eso **las horas totales del equipo son un dato, no una estimación**.

**En Sumied ya existe**, pero es del producto Folvy (módulo laboral):

| Pieza | Dónde |
|---|---|
| Fichajes | `clock_entries` (`employee_id`, `type` entrada/salida, `datetime`, `source`), `00000000000000_baseline.sql` |
| Correcciones auditadas | `clock_entry_audit`, `clock_correction_request` (`20260709T1200_clock_edit_audit.sql`) |
| Fichar en servidor (PIN, tableta, móvil) | `fichar()` (`20261027T1905_l1a_fichar_en_el_servidor.sql`) |
| Informe mensual | `registro_jornada_mensual(p_employee_id, desde, hasta)` (`20260807T3000_f5_registro_jornada.sql`) |
| Plantilla con jornada y salario | `employees` (`weekly_hours`, `salary`, `start_date`, `end_date`) |
| Coste real por persona y mes | `payroll_cost` (`gross`, `employer_ss`, `total_cost`, `period_year/month`) |

**Lo que falta para usarlo en el despacho:**
1. **Que el despacho fiche en Sumied.** Hay que tener su plantilla en `employees` de la
   cuenta del despacho, con el módulo laboral activo. No está comprobado que hoy sea
   así: es lo primero que se mira en la fase 1.
2. **Enlazar a cada persona del CRM con su ficha de empleado.** `conta_crm_persona`
   tiene `user_id` y no tiene `employee_id`. Hace falta una columna o una tabla
   puente que solo añade.
3. **Un agregado por persona y día**, sobre `clock_entries` o sobre
   `registro_jornada_mensual`.

**Si el despacho ficha en otro programa:** se importa un CSV mensual de horas por
persona (una tabla que solo añade). **Mientras no haya ni lo uno ni lo otro:** horas
teóricas = `conta_crm_horario` − `conta_crm_ausencia`, marcadas en pantalla como
«teóricas».

### 2.2 De horas registradas a horas a clientes

```
horas a clientes = horas registradas × (1 − tiempo interno)
```

El **tiempo interno** (dirección, formación, comercial, administración propia) es
un ajuste del despacho, con un 20 % por defecto. Se calibra si el equipo ficha
tareas internas (tareas sin cliente: `conta_crm_tarea` sin `party_id` ni
`registro_id`).

### 2.3 El reparto: la suma cuadra por construcción

```
actividad(c)      = Σ_tipo  veces(c, tipo) × peso(tipo)                [minutos estándar]
factor            = horas a clientes ÷ Σ_c actividad(c)
horas(c)          = actividad(c) × factor
Σ_c horas(c)      = horas a clientes                                   [por construcción]
```

El factor no es un error que esconder: dice cuánto se desvían los pesos de la
realidad en conjunto. Se enseña en la pantalla de ajustes («factor 1,14: el trabajo
real es un 14 % más de lo que dicen los pesos»). Si pasa de 1,4 o baja de 0,7, los
pesos están mal y el orden entre clientes pierde valor. Sale un aviso al dueño.

### 2.4 Los pesos y de dónde sale cada hecho

| Grupo | Hecho | Tabla (cliente → empresa por `conta_despacho_empresa`) | Peso por defecto |
|---|---|---|---|
| **Volumen contable** | Factura registrada | `customer_invoice` y `supplier_invoice` por `company_id`, fecha del documento | 4 min |
| | Apunte bancario y asiento manual | `journal_entry` por `company_id` y `entry_date`, sin `source_type='migrated'` | 1,3 min |
| | Nómina (por trabajador y mes) | `payroll_cost` y `journal_entry.source_type='payroll'`; si no, trabajadores de `conta_linea.employee_id` vigentes | 18 min |
| | Alta, baja o variación | `conta_solicitud` y `conta_linea.alta_el/baja_el` | 25 min |
| **Modelos AEAT** | Presentación | `tax_return` con `status` presentada (`filed_at`); si no, `conta_crm_cliente_modelo_periodo` | 15–240 min por `form_code` |
| **Tareas** | Tarea hecha | `conta_crm_tarea.hecha_at`; con plantilla, su `estimado_min` | el de la plantilla; si no tiene, 25 min |
| **Documentos** | Documento recibido | `conta_crm_archivo`, `conta_portal_subida` | 1 min |
| **Comunicación** | Mensaje enviado, mensaje leído, llamada | `conta_crm_canal_mensaje` (solo humanos), `conta_crm_actividad.tipo='llamada'` | 1 · 0,5 · 5 min |

- **SII:** solo existe la marca `company.sii`; no hay envíos registrados. Una empresa
  en SII lleva un peso mayor por factura (×1,25), hasta que haya envíos que contar.
- **La comunicación pesa poco a propósito:** en el ejemplo es el 6,4 % de la
  actividad. **Nunca es motivo de subida ni sale en la carta.** Un cliente que
  pregunta mucho no paga más por preguntar. Si la comunicación es más del 25 % de la
  actividad de un cliente, se avisa al responsable para que lo revise; no al cliente.
- **Sin doble cuenta:** si una tarea tiene plantilla de un modelo y el modelo se
  presenta, cuenta la tarea; el modelo solo suma si no hubo tarea. El volumen
  contable no se cuenta como tarea.

### 2.5 ¿Qué parte del trabajo ocurre de verdad en Sumied?

Lo que se ve en el código, sin datos de producción:

- **Las empresas de los clientes viven en Sumied.** `conta_despacho_empresa` (`e7a`)
  enlaza cliente (`party_id`) y empresa (`company_id`), con `origen` `erp10` o
  `sumied`. La cabecera de `20261216T0100_e7a_empresas_del_despacho.sql` dice: «ERP10
  es provisional y en la E7b solo alimentará la lista».
- **La contabilidad se lleva en Sumied, con ERP10 en paralelo** durante la
  transición. `conta_erp10_vinculo` cruza los documentos de los dos (`clase`
  emitida, recibida o asiento). Los asientos traídos de fuera llevan
  `external_program` o `source_type='migrated'`.
- **Cegid y a3 no tienen tablas de contabilidad.** De Cegid solo hay facturación del
  propio despacho (`conta_cegid_factura` y compañía).
- **Nóminas:** `payroll_cost` y los asientos `payroll` existen, pero no está
  comprobado que todas las nóminas de los clientes pasen por Sumied.
- **El repositorio no trae recuentos.** Ni en `docs/` ni en `CONTEXTO_CLAUDE.md` hay
  cifras de empresas activas ni de clientes. Esta consulta lo dice en un minuto, y es
  el primer paso de la fase 1:

```sql
-- Qué parte del volumen contable se ve hoy en Sumied (solo lectura).
select d.origen,
       count(distinct d.party_id)                                        as clientes,
       count(je.id) filter (where je.source_type <> 'migrated'
                            and je.external_program is null)             as asientos_hechos_en_sumied,
       count(je.id) filter (where je.source_type = 'migrated'
                            or je.external_program is not null)          as asientos_traidos
  from public.conta_despacho_empresa d
  left join public.journal_entry je
         on je.company_id = d.company_id
        and je.entry_date >= date_trunc('month', now() - interval '3 months')
 where d.account_id = $1                                                 -- regla 9
 group by d.origen;
```

**Regla para el reparto:** a un cliente con la contabilidad fuera de Sumied no se le
puede contar el volumen. Se le asigna el **volumen medio de su servicio**
(`conta_linea.servicio_id`) y la fila sale marcada «volumen supuesto». Mientras haya
más de un 20 % de clientes así, el orden por cliente se enseña con esa marca.

### 2.6 Cómo se enseña: orden, no euros por hora

- **El despacho entero sí tiene €/h** con valor: ingresos de 12 meses ÷ horas a
  clientes de 12 meses. Las dos son datos; solo el tiempo interno es un ajuste.
- **Por cliente, no.** Su €/h depende de los pesos, y un «23 €/h (19–27)» aparenta una
  precisión que no tiene. En su lugar:
  - **Cuartil:** los 212 clientes, en cuatro grupos de 53 según lo que ingresan por
    hora asignada. Q4 = «los que más cuestan».
  - **% del trabajo frente a % de los ingresos:** «se lleva el 0,68 % del trabajo y
    aporta el 0,34 % de los ingresos». Se entiende sin saber qué es un peso.
  - **Índice** (media del despacho = 100) solo para ordenar la lista.
- El orden lleva la marca «provisional» hasta que pase la validación (§9).

### 2.7 El fichaje por tarea solo calibra pesos

El cronómetro de la tarea (`conta_crm_tarea_tiempo`, `conta_crm_tarea_cronometro`)
no cambia las horas de nadie: las horas totales salen del registro de jornada. Sirve
para **proponer pesos**:

```
peso propuesto = (20 × peso actual + n × mediana fichada) / (20 + n)
```

Se descartan las sesiones de más de 4 h o de menos de 1 min. La propuesta sale en
ajustes solo si cambia un 10 % o más, y se aplica con un clic. Nunca sola.

### 2.8 12 meses móviles

Todo lo de rentabilidad (€/h, cuartiles, margen) se calcula a **12 meses móviles**.
Así el 303 trimestral, la renta y el Impuesto de Sociedades pesan lo que pesan en el
año, y no según el mes en que caen. El primer año, mientras no hay 12 meses, se
enseña el **año en curso** con esa etiqueta.

---

## 3. Las cifras

Fiabilidad: **A** = dato contable o de cobro; **B** = uso del CRM; **R** = reparto
(§2), que se enseña como orden. Cada cifra se compara con el mes anterior y con el
mismo mes del año anterior; sin historia pone «sin dato», nunca un cero.

### 3.1 Crecimiento

**C1 · Cuota recurrente mensual** *(la protagonista)*. Igual que en la v1: Σ de las
cuotas vigentes en `conta_linea` con su `conta_tarifa`/`conta_precio`, contrastada
con `conta_crm_cliente_estado.cobro_al_mes`. **El puente del mes** (altas, subidas,
bajadas, bajas) va dentro, y de la antigua C4 solo quedan **las altas**, en el
puente. A. Objetivo +8 % anual.

**C3 · Pérdida de clientes en 12 meses**, en número y en €. Como en la v1. A. Objetivo
≤ 10 %. Historia anterior a Sumied: facturas de Cegid (`conta_cegid_factura`).

**C5 · Ingresos no recurrentes en 12 meses** (nueva). Renta + extras + trabajos
sueltos, en € y como % de los ingresos.
- Fuente: `conta_cargo_extra` (sin `anulado_at`) + `conta_linea` con `tipo='suelto'` +
  facturas emitidas (`customer_invoice`, `status='emitida'`) que no salen de cuota.
- **Falta:** la renta no guarda su precio ni su factura (`conta_renta_declaracion` no
  tiene importe). Se añade un enlace de la declaración a su cargo (fase 1).
- Sin objetivo de nivel; se vigila la tendencia. Más del 25 % de los ingresos es un
  aviso de dependencia de la campaña.

### 3.2 Rentabilidad (todo a 12 meses móviles)

**R0 · Margen** (nueva, la protagonista del bloque).
- **Definición:** ingresos − coste de personal − coste de estructura, en € y en %.
- **Ingresos:** C1 + C5 cobrables del periodo (facturado sin IVA).
- **Coste:** se mete a mano cada mes en un ajuste sencillo de dos líneas, «Personal» y
  «Estructura». Si el despacho lleva su propia nómina en Sumied, «Personal» se
  propone desde `payroll_cost.total_cost` y se confirma.
- A en ingresos; el coste es declarado.
- **Objetivo:** el margen deseado que fije el despacho (25 % por defecto). Verde ≥
  objetivo; ámbar entre el 80 % y el 100 % del objetivo; rojo por debajo.

**R1 · € por hora del despacho y quién cuesta más de lo que paga.**
- **Valor:** ingresos de 12 meses ÷ horas a clientes de 12 meses (§2.2). Valor exacto
  si hay registro de jornada; «teórico» si no.
- **Objetivo, que no se inventa:** `coste de 12 meses ÷ horas a clientes de 12 meses ÷
  (1 − margen deseado)`. Ejemplo: 478.900 € ÷ 16.420 h = 29,17 €/h de coste; con un
  25 % de margen, **38,9 €/h**.
- **Debajo, el orden:** lo que se lleva y lo que aporta el cuartil que más cuesta
  («Q4: 38 % del trabajo, 21 % de los ingresos»).
- **Al cliente:** la lista de Q4 con su motivo, que sale **solo del volumen**
  (trabajadores frente a servicio contratado, facturas al año, modelos, cuota sin
  revisar), y su propuesta: subir la cuota, cambiar de servicio o paquete, o
  revisar.

**R2 · Cuotas sin revisar** (nueva, **la palanca n.º 1**).
- **Definición:** clientes cuya cuota no ha cambiado en 24 meses, o que han subido
  menos que el IPC acumulado desde su última revisión. Se da el número, la parte de
  la cuota que representan y **lo que se deja de ingresar**: Σ cuota × (IPC acumulado
  desde la última revisión − subida aplicada).
- **Fuente:** última revisión = máximo de `conta_cambio_precios.aplicado_at` (estado
  `aplicado`) por `party_id` en `conta_cambio_precios_linea`, o el último cambio de
  `conta_tarifa.desde`, `conta_precio.desde` o `conta_linea.importe_propio`. Antes de
  Sumied, el importe facturado en `conta_cegid_factura`.
- **Falta el IPC:** no hay nada en la base. Tabla de solo añadir
  `conta_desp_ipc(mes, indice)` con el índice general del INE, que se carga a mano
  cada mes (una cifra) o con un importador.
- **Objetivo:** < 10 % de clientes. Ámbar hasta el 20 %; rojo por encima.
- **Acción:** «Revisar con el IPC» prepara las cartas con la cuota nueva y la fecha.
  La subida **se aplica en la ficha de cuotas, como hoy** (`conta_cambio_precios`):
  desde aquí no se cambia nada de facturación.

**R3 · Trabajo fuera de cuota sin facturar** (nueva; es la realización de verdad).
- **Definición:** de los trabajos que no entran en la cuota del cliente, qué parte se
  ha facturado. Se da el % y los € sin facturar a precio de tarifa.
- **Qué está fuera de cuota:** una tarea cuya plantilla está marcada «se factura
  aparte», o cuyo servicio no está en las `conta_linea` vigentes del cliente (por
  ejemplo, un alta de trabajador para un cliente sin laboral).
- **Facturado:** existe un `conta_cargo_extra` del cliente en ese mes con la misma
  plantilla o el mismo concepto.
- **Falta:** hoy ni las tareas ni las plantillas tienen campo de facturable, y
  `conta_servicio.incluye` es texto libre. Hay que añadir a la plantilla «se factura
  aparte» y su precio (fase 1).
- **Objetivo:** ≥ 90 % facturado. Ámbar 75–90 %; rojo por debajo.
- **Acción:** «Revisar y facturar» abre la lista. Cada fila lleva a crear el cargo
  extra donde se crea hoy.

### 3.3 Servicio

**S1 · Modelos en plazo, con justificante** (redefinida).
- **Definición:** de las presentaciones que vencen en el mes, qué parte tiene
  justificante con fecha no posterior al plazo.
- **Fecha que vale, por orden:**
  1. `tax_return.filed_at` con `aeat_csv` (la base exige los dos para «presentada»).
  2. Para Renta, `conta_renta_declaracion.presentada_at` con `justificante`.
  3. Solo la marca del CRM (`conta_crm_cliente_modelo_periodo.presentada_el`) **no
     vale como prueba**: cuenta como «sin justificante».
- **Plazo:** `tax_return.due_date` (o `due_date_direct_debit` si se domicilia).
- **Semáforo:** verde = todas con justificante en plazo. Ámbar = las únicas que faltan
  son «sin justificante» (presentadas según el CRM, falta apuntar el CSV). Rojo = alguna
  presentada fuera de plazo o sin presentar.
- **Acción:** apuntar el CSV con `conta_impuesto_justificante_apuntar`.

**S2 · Respuesta en un día hábil** (redefinida). % de mensajes de entrada de
clientes con respuesta humana antes del final del siguiente día hábil (horario de
`conta_crm_horario`). Misma base que el informe de `crm04`. B. Objetivo ≥ 90 %; ámbar
80–90 %.

**S3 · Trabajo atrasado.** Como en la v1. B. Objetivo < 5 %.

**S4 · Calidad: incidencias por error del despacho** (nueva).
- **Definición:** requerimientos, recargos y complementarias o sustitutivas causados
  por un error del despacho, por cada 100 presentaciones, a 12 meses.
- **Fuentes que ya existen:**
  - `tax_return.kind in ('complementary','substitutive')` con `replaces_return_id`.
    Aviso: `i01c` dice que todavía no se apunta ahí.
  - `conta_renta_declaracion.estado='rectificada'`.
  - Notificaciones de la AEAT en `conta_cyn_notificacion` (DEHú, `asunto`, `plazo_hasta`).
- **Lo que falta:** la **causa**. Al cerrar una notificación o al crear una
  complementaria, una pregunta obligatoria con lista cerrada: error del despacho,
  dato tardío del cliente, cambio normativo, criterio de la AEAT u otro. Y, si hubo
  recargo o sanción de Hacienda, su importe y quién lo paga.
  `conta_recargo_perdonado` **no sirve**: es el recargo de la cuota del propio
  despacho (GoCardless), no un recargo de la AEAT.
- **Objetivo:** 0. Ámbar ≤ 0,25 por cada 100 presentaciones; rojo por encima.

### 3.4 Equipo

**E1 · Carga prevista del despacho** (redefinida, sin mezclar media y alerta).
- **Cifra del panel:** para cada uno de los próximos tres meses, **horas
  planificadas ÷ horas disponibles** del despacho entero. Se enseña el mes más alto.
- **Horas planificadas** = Σ clientes × peso de lo que les toca ese mes: modelos del
  calendario (`tax_obligation` / `conta_crm_cliente_modelo` + `conta_crm_plazo_aeat`),
  volumen contable medio de los últimos 12 meses y tareas recurrentes (`repetir`).
- **Horas disponibles** = jornada de `employees.weekly_hours` (o `conta_crm_horario`)
  − ausencias conocidas.
- **Temporada:** la vista de 12 meses marca enero, abril, julio y octubre. Así se
  decide con dos meses de margen si hay que adelantar trabajo o reforzar.
- **Objetivo:** ≤ 90 %. Ámbar 90–105 %; rojo > 105 %.
- **Aviso aparte** (no es cifra del panel), **apagado hasta la revisión legal** (§7):
  personas con carga **planificada** > 100 % en alguno de esos meses, con los
  clientes que se la dan.

**E2 · Cuota por persona.** C1 × 12 ÷ personas equivalentes a jornada completa
(horas de contrato ÷ 40). Referencia: 50.000 €.

### 3.5 Caja

**K2 · Devoluciones** y **K3 · Deuda de más de 60 días.** Como en la v1. A.

### 3.6 Avisos (fuera del panel)

Regla 7: un umbral ordena, no esconde. Lo que interrumpe se filtra; las pantallas
enseñan todas las filas.

| Aviso | Cuándo salta | A quién |
|---|---|---|
| Concentración | Un cliente > 5 % de C1, o los diez mayores > 30 % | Dueño, en el cierre |
| Días de cobro | Deuda viva > 20 días de facturación | Dueño, en el cierre |
| Persona sobrecargada (tras la revisión legal) | Planificada > 100 % en los próximos tres meses | Dueño |
| Modelo en riesgo | Sin presentar a ≤ 5 días hábiles del plazo | Responsable fiscal, en «Hoy» |
| Pesos desajustados | Factor < 0,7 o > 1,4 | Dueño, en ajustes |
| Comunicación alta | > 25 % de la actividad de un cliente | Su responsable |

---

## 4. El margen y el objetivo de €/h

Ajuste de dirección, una vez al mes, antes del cierre (dos casillas y un valor fijo):

| Ajuste | Ejemplo (noviembre) | Origen |
|---|---|---|
| Coste de personal del mes | 33.350 € | A mano, o propuesto desde `payroll_cost` |
| Coste de estructura del mes | 7.400 € | A mano (alquiler, programas, seguros, gestoría propia…) |
| Margen deseado | 25 % | Fijo hasta que se cambie |
| Tiempo interno | 20 % | Fijo; se calibra con el fichaje de tareas internas |

Salen solos:
- **Coste por hora** = coste de 12 meses ÷ horas a clientes de 12 meses.
- **Objetivo de €/h** = coste por hora ÷ (1 − margen deseado).
- **Suelo por cliente**: un cliente cuyo índice queda por debajo del índice que
  correspondería al coste por hora (el 75 % de la media con estos datos) no cubre ni
  su coste. Es la frontera que usa la propuesta de subida.

Tabla nueva de solo añadir: `conta_desp_coste_mes(account_id, mes, personal_cent,
estructura_cent, puesto_por, puesto_at)`. Sin el coste del mes, el cierre no se
puede marcar como revisado: es la única casilla obligatoria.

---

## 5. Lanzamiento: siete cifras el primer año

Casi todo lo del CRM empezó en diciembre de 2026, así que el panel no puede salir con
quince cifras «sin dato». **El primer año arranca con siete que ya tienen historia o
no la necesitan:**

| Cifra | Por qué puede ir desde el primer día |
|---|---|
| C1 Cuota recurrente | `conta_linea` con `desde/hasta` y facturas de Cegid anteriores |
| C3 Pérdida de clientes | Mismo origen (12 meses de facturación) |
| R0 Margen | Ingresos con historia + coste a mano desde el primer cierre («año en curso») |
| R2 Cuotas sin revisar | Importe facturado por cliente en Cegid + `conta_cambio_precios` |
| S1 Plazos con justificante | Mira el mes en curso; no necesita historia |
| K2 Devoluciones | Historia de GoCardless (`conta_gc_cobro`, `devuelto_el`) |
| K3 Deuda de más de 60 días | Foto del día |

**El resto, «Llegan después»:** una franja bajo el panel con cada cifra, la fecha en
que aparece y lo que le falta, con una barra de meses acumulados. No hay tarjetas
vacías. Calendario previsto:

| Cifra | Aparece | Le falta |
|---|---|---|
| E2 Cuota por persona | Febrero de 2027 | Plantilla del despacho en `employees` |
| S2 Respuesta en 1 día · S3 Atrasos | Marzo de 2027 | Tres meses de CRM |
| E1 Carga prevista | Marzo de 2027 | Pesos (fase 1) |
| R1 €/h y cuartiles | Abril de 2027 («año en curso»); 12 meses en enero de 2028 | Registro de jornada y volumen contable (fase 1) |
| R3 Extras sin facturar | Abril de 2027 | Marca «se factura aparte» (fase 1) |
| C5 No recurrentes | Julio de 2027 | Una campaña de renta con precio enlazado |
| S4 Calidad | Septiembre de 2027 | Causa obligatoria (fase 2) y seis meses de datos |

El cierre mensual funciona desde el primer mes con las siete.

---

## 6. El cierre mensual (la pieza central)

Día 3 hábil, 7:00. Una notificación al dueño. Quince minutos, cuatro pasos:

0. **El coste del mes**, con dos casillas (personal y estructura). Si hay nómina en
   Sumied, viene propuesto.
1. **El mes en cinco líneas**, una por bloque, en frases.
2. **Lo que ha cambiado:** cifras que cambian de color, avisos nuevos y los cinco
   clientes que más han movido la cuota.
3. **Tres decisiones**, por € en juego. Cada una con su botón, que confirma con
   contenido (regla 8). Del ejemplo:
   - «Revisar con el IPC 71 cuotas sin tocar en 24 meses (+9.840 €/año)» → prepara 71
     cartas en borrador.
   - «Facturar 14 extras de noviembre hechos sin cobrar (1.260 €)» → abre la lista.
   - «Enero al 118 %: adelantar o reforzar» → abre la carga prevista.

Lo aparcado vuelve el mes siguiente si sigue fuera. El cierre revisado congela la foto
del mes (`conta_desp_indicador_mes`, fase 2), así las comparaciones del año que viene
son con lo que se vio.

---

## 7. Personas y ley

**Qué se mide por persona:**
- **Solo la carga planificada**: clientes asignados × pesos ÷ horas de contrato. Es
  una previsión del trabajo que le toca, no una medida de lo que hace. Aun así,
  se enciende solo tras la revisión legal. La maqueta no enseña nada por persona.
- **Nunca la carga real por persona** (horas repartidas a cada uno según lo que
  cierra) hasta que el modelo esté validado (§9) y haya pasado revisión legal.
- **Ningún ranking** de personas por rentabilidad ni por productividad. La
  rentabilidad es de la cartera de clientes, y el precio lo pone el despacho.
- El factor personal de fichaje (fichado ÷ peso) **no se calcula** en la v2.

**Nota legal, pendiente de revisión por un profesional:**
- **Art. 20.3 ET.** El empresario puede adoptar medidas de vigilancia y control del
  cumplimiento laboral, guardando la consideración debida a la dignidad del
  trabajador. Un indicador por persona construido con su actividad en el programa es
  una medida de control y tiene que ser proporcionado.
- **Art. 34.9 ET.** El registro de jornada es obligatorio y se conserva cuatro años.
  Usarlo para repartir horas entre clientes es un fin distinto del de control de
  jornada: hay que informar de ello y valorar la compatibilidad de fines (art. 6.4
  RGPD).
- **LOPDGDD, arts. 87 a 91** (derechos digitales en el trabajo): intimidad y uso de
  dispositivos digitales (87), desconexión digital (88), videovigilancia y grabación
  de sonido (89), geolocalización (90; `clock_entries` guarda `lat`/`lng`) y garantías
  adicionales por negociación colectiva (91).
- **Información a la representación de los trabajadores.** Art. 64.5.f ET: informe
  previo sobre la implantación o revisión de sistemas de organización y control del
  trabajo. Art. 64.4.d ET: información sobre los parámetros y reglas de los
  algoritmos que afectan a las condiciones de trabajo. Sin representación, a la
  plantilla directamente.
- **Consecuencia para el diseño:** **todo lo que se mida por persona queda detrás de
  un interruptor apagado** hasta tener la revisión legal, la información a la
  plantilla y, si procede, la evaluación de impacto (art. 35 RGPD). Lo que no es por
  persona (despacho, cliente, cartera) no depende de ella.

---

## 8. Qué datos faltan y qué hay que añadir, por fases

### Fase 0 · sin tocar la base (2 sesiones + 1 de pruebas)

Funciones de solo lectura con filtro `account_id` y panel del primer año: C1 (con el
puente), C3, S1 (con `tax_return`), K2 y K3. También el aviso de concentración y el
de días de cobro.

### Fase 1 · el tiempo y el volumen (4 sesiones + 1 de pruebas)

| Qué | Tipo de cambio | Para |
|---|---|---|
| Medir qué volumen está en Sumied (consulta de §2.5) | lectura | decidir si el reparto es fiable |
| Registro de jornada del despacho: plantilla en `employees` + `conta_crm_persona.employee_id` (o tabla puente) + agregado diario | añadir | R1, E1 y E2 |
| Volumen contable por cliente y mes (función sobre `journal_entry`, `customer_invoice`, `supplier_invoice`, `payroll_cost` y `conta_linea`) | lectura | R1 y E1 |
| `conta_desp_peso` (tipo, clave, minutos, desde) | añadir | R1 y E1 |
| `conta_desp_coste_mes` y ajustes de margen e interno | añadir | R0 y R1 |
| `conta_desp_ipc` | añadir | R2 |
| Marca «se factura aparte» y precio en la plantilla de tarea | añadir columna | R3 |
| Enlace de la declaración de renta a su cargo | añadir columna | C5 |

### Fase 2 · cierre, historia y calidad (3 sesiones)

- `conta_desp_indicador_mes` (la foto mensual) y `conta_desp_cierre` (decisiones y
  revisado), con la tarea programada del día 3 hábil.
- La causa obligatoria en notificaciones y complementarias, y que se apunten las
  complementarias en `tax_return` (S4).
- El motivo de baja del cliente al darle de baja.

### Fase 3 · opcional

- Enviar el SII desde Sumied, o leer sus envíos, para pesar por envío.
- Encuesta de una pregunta tras cada modelo anual.
- Medidas por persona, si la revisión legal lo permite.

---

## 9. Plan de validación

No se enseña el orden por cliente sin la marca «provisional» hasta aprobar 1 a 3, y no
se da el sistema por bueno sin 4 y 5.

1. **Fichaje completo de contraste:** 2–3 personas fichan **todo** su trabajo por
   tarea y cliente durante **4 semanas**, en 20–30 clientes.
   - Se compara el orden de esos clientes según el reparto con el orden según el
     fichaje (correlación de Spearman).
   - **Aprobado si ρ ≥ 0,6** y si **al menos 5 de los 7 clientes «bajo el suelo»** del
     reparto se confirman con el fichaje.
   - Los pesos se recalibran con lo fichado y se repite la comparación con el mes
     siguiente, sin reajustar.
2. **Prueba ciega:** antes de ver el panel, el dueño escribe los 10 clientes que cree
   que peor le salen. Se compara con el Q4 del sistema y se repasan uno a uno los
   desacuerdos. Uno que el dueño nombra y el sistema no ve es un peso que falta; uno
   que el sistema ve y el dueño no es una sorpresa que hay que comprobar.
3. **C1 contra la facturación real, al céntimo:** la cuota de un mes se compara con
   la suma de las cuotas facturadas ese mes (`conta_recibo` y `customer_invoice`).
   Las diferencias se explican una a una (altas a mitad de mes, suspensiones,
   extras).
4. **Dos meses de cierre reales**, con el dueño y su tiempo medido. Aprobado si cada
   cierre dura 20 minutos o menos y sale al menos una decisión tomada por cierre.
5. **Revisión legal** de §7 antes de encender nada por persona.

---

## 10. La cuenta de la maqueta (noviembre de 2026, todo inventado)

**Horas:**

| | |
|---|---|
| Plantilla | 11,5 personas a jornada completa |
| Teóricas | 20 días hábiles × 8 h × 11,5 = 1.840 h |
| Ausencias | 128 h |
| **Registradas** | **1.712 h** |
| Tiempo interno, 20 % | 342 h |
| **A clientes** | **1.370 h** |

**Reparto de noviembre** (veces × peso = horas estándar):

| Grupo | Detalle | Horas estándar |
|---|---|---|
| Volumen contable | 4.860 facturas × 4 + 6.200 apuntes × 1,3 + 388 nóminas × 18 + 41 altas o bajas × 25 (min) | 591,8 |
| Modelos | 14 × 303 (45) + 12 × 111 (20) + 3 × 115 (15) (min) | 15,3 |
| Tareas | 610 con plantilla × 40 + 210 sin tipo × 25 (min) | 494,2 |
| Documentos | 1.210 × 1 (min) | 20,2 |
| Comunicación | 2.450 enviados × 1 + 2.930 leídos × 0,5 + 140 llamadas × 5 (min) | 76,9 (6,4 %) |
| **Total** | | **1.198,3** |

Factor = 1.370 ÷ 1.198,3 = **1,14**. La suma de las horas repartidas es 1.370 por
construcción.

**Carga:**
- Planificada de noviembre: **1.164 h = 68 %** de 1.712.
- Enero: 2.209 h planificadas ÷ 1.872 disponibles (21 días × 8 h × 11,5 − 60 h de
  vacaciones) = **118 %**.

**Dinero (12 meses móviles, de diciembre de 2025 a noviembre de 2026):**

| | |
|---|---|
| Ingresos recurrentes | 571.300 € |
| Ingresos no recurrentes | 63.400 € (renta 41.200 + extras 22.200) = 10,0 % |
| **Ingresos** | **634.700 €** |
| Coste | 478.900 € (personal 392.300 + estructura 86.600) |
| **Margen** | **155.800 € = 24,5 %** (objetivo 25 %) → ámbar |
| Horas a clientes | 16.420 h |
| **€/h del despacho** | 634.700 ÷ 16.420 = **38,7 €/h** |
| Coste por hora | 478.900 ÷ 16.420 = 29,2 €/h |
| **Objetivo de €/h** | 29,17 ÷ 0,75 = **38,9 €/h** → ámbar |

**Noviembre solo:**
- Ingresos 48.920 + 2.150 de extras = 51.070 €.
- Coste 33.350 + 7.400 = 40.750 €.
- Margen 10.320 € (20,2 %). €/h del mes 51.070 ÷ 1.370 = 37,3.

**Cuartiles** (53 clientes cada uno, de menos a más coste por € ingresado):

| | Q1 | Q2 | Q3 | Q4 |
|---|---|---|---|---|
| Trabajo | 12 % | 21 % | 29 % | **38 %** |
| Ingresos | 31 % | 26 % | 22 % | **21 %** |

Las dos filas suman 100 %. Índice de Q4 = 21 ÷ 38 = 55 (media = 100).

**Resto de cifras:**
- **E2:** 48.920 × 12 ÷ 11,5 = **51.050 €**.
- **R2:** 71 de 212 clientes (33 %). Cuota afectada 14.200 €/mes, IPC acumulado medio
  sin aplicar 5,8 % → **820 €/mes = 9.840 €/año**. Las cifras de IPC son inventadas.
- **R3:** 38 extras hechos; 24 facturados (2.150 €); 14 sin facturar (1.260 € a tarifa)
  → 2.150 ÷ 3.410 = **63 %**.
- **S1:** 29 presentaciones vencían en noviembre (303, 111 y 115 mensuales). 28 tienen
  justificante en plazo; 1 está presentada según el CRM sin CSV → **97 %**, ámbar.
- **Clientes de la tabla de detalle:** horas de 12 meses = % del trabajo × 16.420.
  Ejemplo: Taller Ficticio Uno, 112 h (0,68 %) y 2.160 € (0,34 %) → índice 50.

---

## 11. Revisión premium de la v2

| Pregunta | Panel del primer año | Panel completo | Detalle | Cierre | Reparto |
|---|---|---|---|---|---|
| ¿Se distingue cada sección? | Siete cifras arriba; «Llegan después» aparte y en gris | Cinco bloques | Cuartiles, después la lista | Pasos 0 a 3 numerados | Cascada de horas, después pesos |
| ¿Hay una protagonista? | La cuota, con su puente | La cuota | «Q4: 38 % del trabajo, 21 % de los ingresos» | Las tres decisiones (bloque con acento) | 1.712 → 1.370 h |
| ¿El color significa algo? | Solo semáforo (con palabra e icono) y acción | Igual | Trabajo en tinta, ingresos en acento; ningún rojo sin motivo | Igual | Ámbar = un peso que el fichaje discute |
| ¿Sobra algo? | Sin tarjetas vacías: lo que no tiene dato va a la franja | — | Sin horquillas falsas | — | La comunicación, agrupada y marcada «pesa poco» |
| ¿Está cuidado el detalle? | La suma cuadra con §10; «año en curso» donde no hay 12 meses | | «Provisional» hasta validar | La casilla de coste obligatoria | Factor visible |

---

## 12. Fuentes nuevas de la v2

1. Ministerio de Trabajo, *Guía sobre el registro de jornada*: https://www.mites.gob.es/ficheros/ministerio/GuiaRegistroJornada.pdf
2. Revista Derecho Social y Empresa (U. de La Rioja), registro de jornada y art. 20.3 ET: https://publicaciones.unirioja.es/ojs/index.php/revistaderechosocialyempresa/article/download/6197/4389/18214
3. El Derecho, «Registro de jornada y protección de datos»: https://elderecho.com/registro-jornada-derecho-la-proteccion-datos
4. Universidad Pontificia Comillas, trabajo sobre los arts. 87–91 LOPDGDD: https://repositorio.comillas.edu/rest/bitstreams/274524/retrieve
5. Tirant, *Control de la jornada laboral y derecho a la desconexión digital*: https://prime.tirant.com/es/wp-content/uploads/sites/10/2025/10/Control-de-la-jornada-laboral-y-derecho-a-la-desconexion-digital-del-trabajador.pdf
6. AEPD, informe 2026-0026 sobre sistemas de registro de jornada: https://www.aepd.es/documento/2026-0026.pdf
7. ADAPT, desarrollo del registro por negociación colectiva: https://ejcls.adapt.it/index.php/rlde_adapt/article/view/1661/1687

> Las citas de artículos (ET 20.3, 34.9, 64.4.d y 64.5.f; LOPDGDD 87–91; RGPD 6.4 y 35)
> se han de contrastar con el BOE vigente en la revisión legal: aquí son la lista de
> qué revisar, no un dictamen.
