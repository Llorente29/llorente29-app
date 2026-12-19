# Indicadores para dirigir el despacho · diseño

> Rama `despacho/indicadores-diseno` · 19/12/2026 · **solo diseño, sin código de
> producto**. Maqueta: `indicadores_maqueta.html` (estática, piel del CRM, todos los
> datos inventados, T11). Capturas: rama `capturas/despacho/indicadores-diseno`.

## 0. En una página

- **Quince cifras, cinco bloques** (Crecimiento, Rentabilidad, Servicio, Equipo y
  Caja), cada una con su dueño, su objetivo y el camino hasta el cliente o la persona
  que la mueve. Ni una más: una cifra que no lleva a una decisión no entra.
- **El tiempo se estima, no se ficha.** Cada cosa que ya pasa en Sumied (tarea
  cerrada, modelo presentado, mensaje, documento) vale un tiempo estándar que el
  despacho ajusta. Cuando alguien usa el cronómetro de la tarea, el estándar se
  corrige solo. Lo estimado se ve siempre como estimado, con su horquilla.
- **Con eso sale lo que ningún programa español da sin fichar:** € por hora por
  cliente, la lista de clientes que no pagan lo que cuestan y la subida de cuota que
  toca, con su carta.
- **Se usa una vez al mes, quince minutos:** el día 3 hábil, el sistema prepara el
  cierre (cinco líneas, lo que ha cambiado y tres decisiones con su botón).
- **Fase 0 sin tocar la base:** 11 de las 15 cifras salen ya de tablas que existen.
  Las cuatro que faltan necesitan una tabla de tiempos estándar y una foto mensual.

---

## 1. Investigación

### 1.1 Qué ofrece el mercado

| Producto | Lo que mide | Lo que enseña (y lo que no) |
|---|---|---|
| **Karbon** (Practice Intelligence / Analytics) | Realización, utilización, trabajo en curso (WIP), cobros, cuellos de botella. Exporta a Snowflake/BI. | Cuadernos completos, pero pensados para quien ficha. Un cliente cuenta que la realización le señala «dónde subir precio o dónde ha crecido el alcance»; un revisor lo llama «torpe para el informe de dirección». [1][2][3] |
| **Xero Practice Manager** | Tiempo, WIP sin facturar, libro de WIP. | Los informes giran sobre el tiempo, no sobre el WIP ni el presupuesto del trabajo; los usuarios llevan años pidiendo un panel de WIP «de un vistazo». [4][5][6] |
| **TaxDome** | Facturas, tiempos, trabajos, tareas y embudo; panel de equipo, actividad de clientes y plazos. Informes con IA (2024). | Mucho informe a medida; poca opinión sobre qué mirar. [7][8] |
| **Financial Cents** | Capacidad (horas programadas frente a disponibles por persona), rentabilidad por cliente y por tiempo. Nueva suite en 2025. | Lo más cercano a «dirigir»: capacidad y rentabilidad. Pero sin fichar no hay rentabilidad. [9][10] |
| **Canopy** | Panel de prioridades y carga del equipo; capacidad en planes altos. | Poco sobre rentabilidad (fuente: comparativa de un competidor). [11] |
| **CCH iFirm** | Panel configurable: caja, ingresos, flujo de trabajo, rentabilidad, empleados, facturación, cobros. | Amplio y genérico; el usuario decide qué mirar. [12][13] |
| **a3innuva / a3ASESOR Ges** (Wolters Kluwer) | «Cuadros de mando para analizar el negocio» y «análisis de rentabilidad del despacho», sobre contabilidad analítica por centros de coste. | La rentabilidad por cliente pasa por imputar horas o costes. [14][15][16] |
| **Cegid Profiture** | Clientes más y menos rentables, segmentos. | Única que anuncia rentabilidad «sin introducir horas manualmente»: es la misma apuesta que este diseño. [17] |
| **Sage Despachos** | — | La búsqueda no devolvió nada sobre su panel de dirección; sí el diagnóstico de Sage: los despachos son el 2 % de las empresas y aportan el 0,92 % del PIB, margen de productividad. [18] |

**Lectura:** los americanos miden bien pero **exigen fichar**; los españoles venden
cuadros de mando genéricos sobre contabilidad analítica. Nadie junta las tres cosas
que necesita una gestoría española de cuota fija: **cuota recurrente, coste en tiempo
sin fichar y cumplimiento de plazos AEAT**. Ahí está el hueco.

### 1.2 Las cifras del sector y sus referencias

| Cifra | Referencia | Fuente y advertencia |
|---|---|---|
| Realización (facturado ÷ valor estándar del tiempo) | Mediana 87,5–100 % según tamaño (MAP 2025, datos 2024); 85–90 % en varias encuestas; 87,1 % en firmas >20 M$ (Rosenberg 2025). | [19][20][21]. Firma americana, por horas. Aquí se traduce a «€ por hora frente al precio hora objetivo». |
| Utilización (horas productivas ÷ horas trabajadas) | Mediana 58–61,5 % (MAP); 50 % típico, 60–70 % las mejores (Xero); 68 % mediana, 78 % cuartil alto (SPI). Socios 40–60 %. | [19][22][23]. Las fuentes no coinciden: se usa una banda, no un número. |
| Crecimiento de honorarios | Mediana +6,7 % (MAP 2025), frente a +9,1 % en 2023. | [24] |
| Retención de clientes | ≥ 90 % anual «sano»; < 85 % es aviso estructural. | [22][25]. Reglas de oficio, no encuesta. |
| Subida de precios | El 80 % de 219 firmas americanas prevé subir, casi todas un 5 % o un 10 %. | [26] |
| Días bloqueados (*lockup*) | Despachos de abogados: mediana 43 días de trabajo sin facturar y 93 en total (Clio 2025). | [27]. Otro sector; en una gestoría con cuota domiciliada el WIP no existe y el *lockup* es solo cobro. |
| Facturación por empleado (España) | La mayoría de asesorías tienen 4–10 personas; el 43,8 % factura 150.000–500.000 €. Solo el 1,7 % factura por horas; el 13,3 % con iguala única; el 26 % por servicio. | [28]. De ahí sale una referencia gruesa de **35.000–60.000 € por persona**: orientativa, no medida. |

### 1.3 Por qué casi nadie usa estos paneles

1. **Demasiadas cifras.** Se miden cientos; la dirección mira unas 30 y solo 5–7
   mueven la cuenta de resultados. Quien borra el 80 % ve que lo que queda se usa. [29][30]
2. **Ninguna tiene dueño.** Una cifra sin responsable se queda vieja. [31]
3. **El dato no se cree.** «Un indicador sin dato fiable es un deseo.» En los
   despachos, el dato que falta es el tiempo, porque nadie ficha. [31]
4. **No llevan a una acción.** El panel dice que la realización bajó, pero no qué
   cliente ni qué hacer el lunes.
5. **Se mira cuando apetece.** Sin una cita fija, no se mira.

**Las cinco respuestas de este diseño:** quince cifras y no más; cada una con dueño;
el tiempo, estimado con su horquilla y corregido por el fichaje cuando lo haya; cada
cifra baja hasta el cliente y propone la acción; y una cita mensual que el sistema
prepara.

---

## 2. El sistema: quince cifras

### 2.0 Reglas comunes

- **Cuenta.** Toda consulta filtra por `account_id` (regla 9). Las tablas de cobro
  llevan `company_id`: se unen a `company` y se filtra `company.account_id`.
- **Mes.** Mes natural en `Europe/Madrid` (regla 4). `conta_recibo.mes`,
  `conta_cargo_extra.mes` y `conta_linea.desde/hasta` ya vienen como mes.
- **Comparaciones.** Cada cifra se enseña con **Δ frente al mes anterior** y **Δ
  frente al mismo mes del año anterior**. Lo que no tiene historia de un año lo dice
  («sin dato de dic-2025»), no pone un cero.
- **Semáforo.** Tres estados y nada más: *en objetivo* (verde), *vigilar* (ámbar),
  *fuera* (rojo). El color va siempre con su palabra y su icono, nunca solo.
- **Fiabilidad.** Cada cifra lleva una de tres marcas: **A** (dato contable o de
  cobro, exacto), **B** (dato de uso del CRM, exacto si el equipo trabaja en el CRM),
  **E** (estimado con el modelo de tiempo; con horquilla).
- **Comprobado (regla 40).** Todas las tablas y columnas citadas salen de
  `supabase/migrations` (última definición, con los `ALTER` posteriores):
  `conta_linea`, `conta_tarifa`, `conta_precio`, `conta_crm_cliente_estado`,
  `conta_recibo`, `conta_recibo_control`, `conta_deuda_anterior`,
  `conta_cliente_suspension`, `conta_gc_cobro`, `conta_cargo_extra`,
  `customer_invoice`, `conta_crm_registro`, `conta_crm_paso`, `conta_crm_tarea`,
  `conta_crm_tarea_tiempo`, `conta_crm_tarea_plantilla`, `conta_crm_actividad`,
  `conta_crm_canal_mensaje`, `conta_crm_canal_conversacion`,
  `conta_crm_cliente_modelo`, `conta_crm_cliente_modelo_periodo`,
  `conta_crm_plazo_aeat`, `conta_crm_cliente_responsable`, `conta_crm_persona`,
  `conta_crm_horario`, `conta_crm_ausencia`, `conta_crm_archivo`,
  `conta_portal_subida`. Funciones que se **leen**: `conta_crm_inf_carga`,
  `conta_crm_cobranza_lista`, `_conta_cuota_devuelta_pagada`. **Antes de construir,
  se vuelve a comprobar contra `pg_class` y `pg_proc` en staging y se pega.**

### 2.1 Crecimiento

**C1 · Cuota recurrente mensual** — *la protagonista del panel.*
- **Definición.** Lo que el despacho factura cada mes en cuotas fijas a clientes
  activos, sin IVA, a fecha de fin de mes. No incluye extras ni Renta suelta.
- **Fórmula.** Σ por `conta_linea` vigente en el mes (`desde ≤ mes ≤ coalesce(hasta,
  ∞)`, `periodo` mensual o prorrateado ÷12 si es anual) de `coalesce(importe_propio,
  tarifa del cliente, tarifa general)`, con la tarifa de `conta_tarifa`/`conta_precio`
  vigente ese mes (`desde/hasta`), como describe el comentario de `conta_linea`
  (`20261106T1530_g01_clientes_cuotas.sql`). Contraste: Σ
  `conta_crm_cliente_estado.cobro_al_mes` de los `estado='activo'`.
- **Fuente y fiabilidad.** A. Si las dos sumas difieren más de un 1 %, la cifra sale
  con «revisar» y la lista de clientes que no cuadran.
- **Objetivo.** El que fije el dueño en ajustes (por defecto, +8 % anual, algo por
  encima de la mediana del sector, +6,7 % [24]). Verde ≥ ritmo del objetivo; ámbar
  entre 0 y el ritmo; rojo si baja.
- **Al cliente.** Puente de cuota (C2) → lista de clientes que la movieron.

**C2 · Crecimiento neto de cuota del mes (puente)**
- **Definición.** C1 de este mes − C1 del anterior, partido en cuatro: **altas**,
  **bajas**, **subidas** y **bajadas** de clientes que siguen.
- **Fórmula.** Por `party_id`: alta = sin línea vigente el mes anterior y con ella
  este; baja = al revés (`conta_linea.hasta` = mes anterior o `baja_el` en el mes);
  subida/bajada = diferencia de su cuota cuando sigue.
- **Fiabilidad.** A.
- **Objetivo.** Neto > 0. Rojo si las bajas superan a las altas dos meses seguidos.
- **Al cliente.** Cada tramo abre su lista; cada baja, su motivo (ver §5, falta).

**C3 · Pérdida de clientes, 12 meses (en clientes y en €)**
- **Definición.** De los clientes con cuota hace 12 meses, cuántos ya no la tienen.
  Se enseñan las dos: por número y por € de cuota perdida.
- **Fórmula.** `1 − |activos(m−12) ∩ activos(m)| / |activos(m−12)|`, con «activo» =
  línea vigente en `conta_linea`. En €: Σ cuota en m−12 de los perdidos ÷ C1(m−12).
- **Fiabilidad.** A. Se excluyen las bajas por fusión de fichas
  (`conta_cliente_union`).
- **Objetivo.** ≤ 10 % (retención ≥ 90 % [22][25]). Ámbar 10–15 %, rojo > 15 %.
- **Al cliente.** Lista de perdidos con su cuota, antigüedad, responsable y última
  señal (última tarea, último mensaje, si hubo devolución o suspensión antes).
  **Acción:** con los que aún están, «clientes en riesgo» (C3b, abajo).
- **C3b, clientes en riesgo** (no es cifra del panel; es su lista): cliente activo
  con dos o más de: recibo devuelto en 90 días, suspensión, sin mensajes de entrada
  en 90 días, bajada de cuota, queja (nota con etiqueta). Ordena, no esconde.

**C4 · Captación: altas y conversión**
- **Definición.** Clientes nuevos del mes (con su cuota) y, de las oportunidades
  cerradas en los últimos 90 días, qué parte se ganó.
- **Fórmula.** Altas = tramo «altas» de C2. Conversión = fichas de
  `conta_crm_registro` cuyo `paso_id` tiene `conta_crm_paso.cierre='ganado'` ÷ las
  que tienen `cierre in ('ganado','perdido')`, con `paso_desde` en los últimos 90
  días. Origen: `conta_crm_registro.origen`.
- **Fiabilidad.** B (vale si las oportunidades se llevan en el embudo).
- **Objetivo.** Altas ≥ bajas (en €). Conversión: sin objetivo por defecto el primer
  año; se fija con la propia historia.
- **A la persona.** Por origen y por responsable de la ficha: qué canal trae
  clientes que se quedan.

### 2.2 Rentabilidad

**R1 · € por hora estimada (tarifa efectiva)**
- **Definición.** Lo que el despacho ingresa por cada hora de trabajo, despacho
  entero y por cliente, en los últimos tres meses (un mes solo es ruido: el 303
  trimestral cae en uno de cada tres).
- **Fórmula.** (C1 del cliente + `conta_cargo_extra` no anulados) de los 3 meses ÷
  horas del cliente en los 3 meses, con horas = fichadas donde las haya y estimadas
  (§3) en el resto.
- **Fiabilidad.** E, con horquilla. Se enseña «41 €/h (36–48)» y la proporción
  fichada.
- **Objetivo.** El **precio hora objetivo** que fije el despacho (por defecto 45
  €/h). Verde ≥ objetivo; ámbar 80–100 %; rojo < 80 %. Es la «realización» del
  sector traducida a cuota fija: R1 ÷ objetivo ≈ realización. [19][21]
- **Al cliente.** Distribución de clientes por €/h (cada punto, un cliente; tamaño,
  su cuota). Clic: ficha de rentabilidad del cliente.

**R2 · Clientes por debajo del suelo**
- **Definición.** Clientes cuyo €/h, **con la horquilla entera por debajo** del
  suelo (por defecto 70 % del precio objetivo), lleva así dos trimestres. Se
  enseñan el número y la cuota anual que habría que recuperar para llevarlos al
  objetivo.
- **Fórmula.** Para cada cliente: `subida_propuesta = max(0, horas_3m × objetivo −
  ingreso_3m) ÷ 3`, redondeada a 5 € y con tope del 25 % por vez (el resto, al año
  siguiente o con cambio de servicio).
- **Fiabilidad.** E. Un cliente cuya horquilla cruza el suelo no entra: sale en
  «vigilar», con la sugerencia de fichar dos semanas para salir de dudas.
- **Objetivo.** ≤ 5 % de los clientes. Rojo > 10 %.
- **Al cliente. Acción:** «Proponer subida»: la plantilla de carta del CRM
  (`conta_crm_plantilla`) con la cuota nueva, el motivo en palabras del cliente
  («este año hemos presentado 14 modelos y respondido 120 consultas») y la fecha.
  **No se cambia ninguna cuota desde aquí**: la subida se decide aquí y se aplica en
  la ficha de cuotas, como hoy (no se toca facturación).

**R3 · Concentración de la cuota**
- **Definición.** Parte de C1 que viene del mayor cliente y de los diez mayores
  (contando grupos: clientes unidos por `conta_crm_relacion` como uno).
- **Fórmula.** `max(cuota) ÷ C1` y `Σ top-10 ÷ C1`.
- **Fiabilidad.** A.
- **Objetivo.** Mayor cliente < 5 %; diez mayores < 30 %. Ámbar hasta 8 % / 40 %.
- **Al cliente.** Los diez, con su €/h: un cliente grande y poco rentable es la
  peor combinación.

### 2.3 Servicio

**S1 · Modelos presentados en plazo**
- **Definición.** De los modelos cuyo plazo venció en el mes, qué parte se presentó
  a tiempo.
- **Fórmula.** Sobre `conta_crm_cliente_modelo_periodo` unido a
  `conta_crm_plazo_aeat` por (`form_code`, `ejercicio`=`fiscal_year`,
  `periodo`=`period`) con `due_on` en el mes, y modelo vigente en
  `conta_crm_cliente_modelo` (`valid_from/valid_to`): `estado='presentada' and
  presentada_el ≤ due_on` ÷ todos menos `no_procede`. Con domiciliación, el plazo es
  `direct_debit_on`.
- **Fiabilidad.** B (vale si se marca «presentada» al presentar).
- **Objetivo.** 100 %. Ámbar ≥ 99 %, rojo por debajo. Es la cifra que nunca puede
  estar en rojo.
- **A la persona.** Por responsable del área fiscal (`conta_crm_cliente_responsable`
  con `area` fiscal y `hasta_at is null`). **Aviso previo** (no es cifra): modelos
  `pendiente` a ≤ 5 días hábiles del plazo, en «Hoy».

**S2 · Primera respuesta al cliente**
- **Definición.** Mediana, en horas hábiles, desde que entra un mensaje de un
  cliente (WhatsApp o correo) hasta la primera respuesta de una persona.
- **Fórmula.** La que ya calcula el informe del CRM (`20261211T1440_crm04_informes.sql`,
  sobre `conta_crm_actividad.tipo in ('wa_entrada','correo_entrada')` y la siguiente
  salida humana `wa_salida|correo_salida|llamada` sin `regla_id` ni origen
  `automatizacion`), recortada al horario de `conta_crm_horario`.
- **Fiabilidad.** B.
- **Objetivo.** ≤ 4 h hábiles. Ámbar ≤ 8 h; rojo > 8 h.
- **A la persona.** Por cola y responsable de la conversación. Acción: las
  conversaciones que siguen sin respuesta, primero.

**S3 · Trabajo atrasado**
- **Definición.** Tareas abiertas con su fecha pasada, como parte de las abiertas.
- **Fórmula.** `conta_crm_tarea` con `estado not in ('hecha','cancelada')`,
  `archivado_at is null`, `vence_at < now()` y `estado <> 'esperando'` (lo que espera
  al cliente se cuenta aparte) ÷ abiertas. Se apoya en `conta_crm_inf_carga`.
- **Fiabilidad.** B.
- **Objetivo.** < 5 %. Ámbar 5–10 %; rojo > 10 %.
- **A la persona.** Por responsable y por cliente: el cliente con más tareas
  atrasadas es candidato a perderse (entra en C3b).

### 2.4 Equipo

**E1 · Carga por persona (utilización estimada)**
- **Definición.** Horas de trabajo de clientes de cada persona en el mes ÷ sus
  horas disponibles.
- **Fórmula.** Numerador: horas estimadas o fichadas (§3) atribuidas a la persona
  (quien cerró la tarea `hecha_por`, quien firmó el modelo `hecho_por`, autor del
  mensaje `creado_por`). Denominador: horas de `conta_crm_horario` en los días
  hábiles del mes menos `conta_crm_ausencia` sin `quitada_at`.
- **Fiabilidad.** E.
- **Objetivo.** Banda 65–85 % (el sector da 58–70 % de mediana [19][22]; aquí lo
  estimado no cuenta reuniones ni formación, por eso la banda sube). Ámbar < 55 % o
  85–95 %; **rojo > 95 %: sobrecarga**, que es la que se pierde gente.
- **A la persona.** Ver §4.2: el dueño ve a todos; cada uno, lo suyo. Acción:
  «Reasignar clientes» con la lista de los que más carga dan.

**E2 · Cuota por persona**
- **Definición.** C1 × 12 ÷ personas del equipo (equivalentes a jornada completa).
- **Fórmula.** Personas = `conta_crm_persona` con `baja_at is null`, ponderadas por
  sus horas de `conta_crm_horario` ÷ 40.
- **Fiabilidad.** A en el numerador; B en el denominador.
- **Objetivo.** Por defecto 50.000 €/persona/año; ámbar < 40.000; rojo < 35.000.
  Referencia gruesa a partir del Barómetro de la Asesoría [28].
- **A la persona.** Cartera por responsable: clientes, cuota y €/h de la cartera.

### 2.5 Caja

**K1 · Días de cobro**
- **Definición.** Cuántos días de facturación están pendientes de cobro.
- **Fórmula.** Deuda viva a fin de mes ÷ (facturación de los últimos 90 días ÷ 90).
  Deuda viva = la que usa la cobranza: `conta_recibo_control` con `estado not in
  ('pagado','incobrable','anulado')` + `conta_deuda_anterior` sin `quitada_at` y no
  pagada (`_conta_cuota_devuelta_pagada`). Facturación = `customer_invoice.total`
  `status='emitida'` por `issue_date`.
- **Fiabilidad.** A.
- **Objetivo.** ≤ 10 días (cuota domiciliada). Ámbar ≤ 20; rojo > 20.
- **Al cliente.** La lista de la cobranza (`conta_crm_cobranza_lista`), sin
  duplicarla: se enlaza.

**K2 · Devoluciones del mes**
- **Definición.** Parte de la cuota cargada en el mes que el banco devolvió.
- **Fórmula.** Σ `conta_recibo.cobrar_cent` con `estado in ('devuelto','retrocedido')`
  y `mes` = mes ÷ Σ de los `enviado|en_el_banco|cobrado|devuelto|retrocedido`.
  Contraste: `conta_gc_cobro` + `conta_gc_devolucion`.
- **Fiabilidad.** A.
- **Objetivo.** < 2 %. Ámbar 2–4 %; rojo > 4 %.
- **Al cliente.** Devueltos con su motivo (`motivo_devolucion`) y si es la segunda
  vez. Acción: «Pedir otra forma de pago».

**K3 · Deuda de más de 60 días**
- **Definición.** € y clientes con deuda viva cuyo recibo más antiguo tiene más de
  60 días, y cuántos están suspendidos (`conta_cliente_suspension` sin
  `levantada_at`).
- **Fiabilidad.** A.
- **Objetivo.** < 1 % de C1 × 12. Rojo > 2 %.
- **Al cliente.** Abre la cobranza filtrada. Acción: carta o suspensión, que ya
  existen allí.

> **Fuera del panel, a propósito:** número de clientes (lo dice C1 mejor),
> facturación total (mezcla cuota y extras), horas totales (sin €/h no dice nada),
> NPS (no hay encuesta; si se añade, va a S).

---

## 3. El tiempo, sin obligar a fichar

### 3.1 El modelo

Cada cosa que ya queda registrada en Sumied vale un **tiempo estándar**. Las horas
de un cliente en un mes son la suma:

```
horas(cliente, mes) = Σ tareas hechas      × estándar(tipo de tarea)
                    + Σ modelos presentados × estándar(modelo)       [si no hay tarea de ese modelo]
                    + Σ mensajes de salida  × estándar(mensaje, canal)
                    + Σ mensajes de entrada × estándar(lectura)
                    + Σ documentos recibidos × estándar(documento)
                    + Σ llamadas y notas    × estándar(llamada)
                    + fondo(servicio contratado)                    [contabilidad, nóminas: mensual]
```

| Hecho | Tabla y condición | Tipo |
|---|---|---|
| Tarea hecha | `conta_crm_tarea.hecha_at` en el mes, `estado='hecha'` | por `plantilla_id` → `conta_crm_tarea_plantilla`; sin plantilla, `estimado_min` de la tarea; sin nada, el estándar «tarea suelta» |
| Modelo presentado | `conta_crm_cliente_modelo_periodo.estado='presentada'`, `hecho_at` en el mes | por `form_code` (303, 111, 115, 130, 390, 190, 347, 200, Renta…) |
| Mensaje | `conta_crm_canal_mensaje` por `momento_at`, `direccion`, canal de `conta_crm_canal_conversacion`; solo humanos (`creado_por` no nulo, `origen` no automático) | salida WA / salida correo / entrada |
| Documento | `conta_crm_archivo` y `conta_portal_subida` del cliente | por documento |
| Llamada, nota | `conta_crm_actividad.tipo in ('llamada','nota')` | — |
| Fondo | `conta_linea` vigente por `servicio_id` | por servicio y, en nóminas, por trabajador |

**Para no contar dos veces:** si una tarea tiene plantilla de un modelo y el modelo
se marca presentado, cuenta la tarea; el modelo solo suma si no hubo tarea. Los
mensajes dentro de una tarea con tiempo fichado no suman (ya están dentro).

**Estándares por defecto** (los ajusta el despacho en *Ajustes › Tiempos
estándar*; son un punto de partida de oficio, no un dato medido):

| Tipo | Minutos |
|---|---|
| 303 trimestral · 130 · 111 · 115 | 45 · 30 · 20 · 15 |
| 390 · 190 · 180 · 347 | 60 · 45 · 30 · 40 |
| Impuesto de Sociedades (200) · Renta sencilla · Renta compleja | 240 · 45 · 120 |
| Mensaje de salida WA · correo · lectura de entrada | 3 · 6 · 1 |
| Documento recibido · llamada | 2 · 8 |
| Fondo contabilidad (mes) · nómina por trabajador (mes) | 60 · 12 |
| Tarea sin tipo | 20 |

### 3.2 Calibración con el fichaje

Cuando alguien usa el cronómetro (`conta_crm_tarea_tiempo.minutos`, que escribe
`conta_crm_tarea_cronometro`), esa tarea cuenta con su tiempo real y además enseña al
estándar de su tipo:

```
estándar_nuevo = (k × estándar_del_despacho + n × mediana_fichada) / (k + n),   k = 20
```

- Con pocas medidas manda el estándar; con 20 ya pesan igual; con 100, casi solo
  el fichaje. Se usa la **mediana**, no la media: un cronómetro olvidado encendido
  toda la noche no estropea nada. Las sesiones > 4 h o < 1 min se descartan.
- La propuesta **no se aplica sola**: en *Ajustes* aparece «El 303 se está fichando
  en 62 min de mediana (31 medidas). Tu estándar es 45. ¿Cambiar a 58?». Un clic.
- Por persona también se mide el **factor** (fichado ÷ estándar), pero solo lo ve la
  propia persona y el dueño, y solo para planificar la carga (§4.2).

### 3.3 Error esperado y cómo se enseña

Dos errores distintos:

1. **Ruido de cada pieza.** Un 303 puede costar 20 minutos o dos horas. Con un
   coeficiente de variación de ~0,6 por pieza y ~30 piezas al trimestre por cliente
   medio, el error de la suma es ~0,6/√30 ≈ **±11 %**. Con 5 piezas (cliente pequeño),
   ±27 %.
2. **Sesgo del estándar.** Si el despacho cree que el 303 son 45 minutos y son 60,
   todos los clientes salen un 25 % más rentables de lo que son. Este error no baja
   con más datos: baja con calibración. Antes de calibrar se supone **±25 %**; con
   20 medidas de un tipo, ~±10 %.

Horquilla mostrada = combinación de los dos (`√(ruido² + sesgo²)`), al 80 %.
Ejemplo: cliente medio sin fichaje ≈ ±27 %; calibrado ≈ ±15 %.

**Cómo se ve:**
- Las cifras estimadas llevan la marca **E** y su horquilla: «41 €/h (36–48)».
- En los gráficos, lo fichado es **relleno**; lo estimado, **contorno**; la
  horquilla, una barra fina.
- Cada pantalla de tiempo dice arriba: «14 % fichado · 86 % estimado».
- Un cliente solo entra en «no rentable» si **toda su horquilla** está por debajo
  del suelo. Si la cruza, sale en «vigilar» con la sugerencia: «ficha sus tareas dos
  semanas y sales de dudas».

### 3.4 Lo que da

- **€ por hora por cliente** (R1) y su lista ordenada, de peor a mejor.
- **Clientes no rentables** (R2) con su motivo legible: «muchas consultas» (mensajes
  por encima del doble de la mediana), «mucho papel» (documentos), «servicio mal
  puesto» (paga contabilidad simple y tiene 14 trabajadores), «cuota vieja» (sin
  revisar desde hace más de dos años).
- **Propuesta de subida**: la cifra, el tope del 25 % y una carta con lo hecho en el
  año (modelos, consultas, documentos), que es lo que convence a un cliente.

---

## 4. El uso

### 4.1 El cierre mensual de quince minutos

El **día 3 hábil** de cada mes, a las 7:00, el sistema deja preparado el cierre del
mes anterior y avisa al dueño (una sola notificación). Tiene tres partes:

1. **Resumen en cinco líneas**, escritas en frases, no en tabla: cuota y su Δ,
   pérdida de clientes, €/h, plazos, caja. Una por bloque.
2. **Lo que ha cambiado**: las cifras que han cambiado de color y los cinco clientes
   que más han movido la cuota o el €/h.
3. **Tres decisiones**, elegidas por el sistema entre las cifras fuera de objetivo y
   por € en juego, cada una con su botón:
   - «Subir la cuota a 3 clientes (+1.380 €/año)» → crea las tres cartas en borrador.
   - «Repartir 6 clientes de Persona A (carga 104 %)» → abre el reparto.
   - «Llamar a los 2 clientes con dos devoluciones» → crea dos tareas.

   Cada botón confirma con contenido (regla 8): «Creadas 3 cartas en borrador para
   Taller Ficticio Uno, Bodega Modelo Dos y Estudio Prueba Tres».
   «Ahora no» deja la decisión aparcada y vuelve al mes siguiente si sigue ahí.

El cierre se marca como **revisado** con quién y cuándo. Los cierres pasados quedan
en un histórico (la foto mensual, §5).

### 4.2 Quién ve qué

| | Dueño (administrador) | Responsable de área | Cada persona |
|---|---|---|---|
| Crecimiento, Caja | Todo | Sus clientes | — |
| Rentabilidad por cliente | Todo | Sus clientes | Sus clientes (sin €/h del resto) |
| Servicio | Todo, por persona | Su equipo | Lo suyo |
| Carga (E1) | Todos | Su equipo | La suya |
| Cuota por persona (E2) | Todos | — | La suya |
| Factor fichado ÷ estándar | Todos | — | El suyo |
| Cierre mensual | Sí | Una versión de su área | — |

Se apoya en los roles que ya existen (`conta_crm_rol`, `conta_crm_rol_def`) y en
`conta_crm_cliente_responsable` para «sus clientes».

**La rentabilidad por persona, con cuidado:**
- **Se mide la cartera, no a la persona.** «La cartera de Persona A da 38 €/h» habla de
  los clientes que lleva, que casi nunca ha elegido ella. El precio lo pone el
  despacho.
- **No hay ranking.** Ninguna pantalla ordena personas por rentabilidad ni por
  productividad. El estimado no es un parte de horas: si se usara para juzgar,
  la gente aprendería a cerrar tareas pequeñas y el modelo dejaría de servir
  (ley de Goodhart).
- **La carga sí se enseña, porque protege**: sobrecarga en rojo, a la vista del
  dueño y de la persona.
- El factor personal (fichado ÷ estándar) sirve para planificar, nunca como nota, y
  solo lo ven el dueño y el interesado.

### 4.3 Avisos

Regla 7: **un umbral ordena, no esconde.** Las pantallas que se abren a propósito
enseñan todas las filas, ordenadas por lo que más se sale. Solo se filtra lo que
interrumpe:

| Aviso | Cuándo | A quién | Canal |
|---|---|---|---|
| Modelo en riesgo | `pendiente` a ≤ 5 días hábiles | Responsable fiscal | «Hoy» y push |
| Cifra pasa a rojo | Al calcular el día | Dueño | Una línea en «Hoy»; nada más |
| Sobrecarga | E1 > 95 % dos semanas | Dueño y la persona | «Hoy» |
| Cierre listo | Día 3 hábil | Dueño | Push y correo |

Una cifra en ámbar no avisa: se ve en el cierre. Nunca dos avisos de lo mismo en la
misma semana.

---

## 5. Qué datos faltan y qué habría que añadir

### Fase 0 · sin tocar nada (vistas de lectura)

Salen ya, con funciones SQL de solo lectura (`security definer`, filtro por
`account_id`) y una pantalla:

| Cifra | Listo hoy | Ojo |
|---|---|---|
| C1 Cuota, C2 Puente, C3 Pérdida, R3 Concentración | Sí | Año anterior solo si `conta_linea` trae la historia de Cegid/Bitrix (comprobar `desde` mínimo). |
| C4 Captación | Sí | Solo si las oportunidades se llevan en el embudo; el embudo es de diciembre de 2026. |
| S1 Plazos | Sí | `conta_crm_cliente_modelo_periodo` es del 17/12/2026: sin historia hasta 2027. |
| S2 Respuesta, S3 Atrasos | Sí | CRM nuevo (10/12/2026): Δ anual «sin dato» durante un año. |
| E2 Cuota por persona | Sí | Requiere `conta_crm_horario` relleno. |
| K1 Días de cobro, K2 Devoluciones, K3 Deuda vieja | Sí | Solo lectura de cobro y cobranza: no se toca nada de facturación, GoCardless ni `conta_recobro*`. |

**Coste:** 2 sesiones (funciones + panel + detalle) y 1 de pruebas.

### Fase 1 · el tiempo estimado (R1, R2, E1 y la mitad del cierre)

- **Tabla nueva `conta_desp_tiempo_estandar`** (`account_id`, `tipo`, `clave`
  —plantilla, `form_code`, canal o servicio—, `minutos`, `desde`, `cambiado_por`).
  Se siembra con la tabla de §3.1. Solo **añadir** (pasa siempre).
- **Función `conta_desp_horas_estimadas(p_cuenta, p_mes)`**: horas por cliente y
  persona, con horquilla y parte fichada.
- **Precio hora objetivo y suelo** en `conta_gestoria_ajustes` (o una tabla de
  ajustes propia, si esa no es de este dominio: decidir al construir).
- Pantalla *Ajustes › Tiempos estándar*.

**Coste:** 3 sesiones + 1 de pruebas contra la población real (regla 31: el antes y
el después de cada cliente, con la misma vara).

### Fase 2 · el cierre y la historia

- **Foto mensual `conta_desp_indicador_mes`** (`account_id`, `mes`, `cifra`, `valor`,
  `horquilla`, `detalle jsonb`, `calculado_at`): congela cada cierre para que el
  año que viene la comparación sea con lo que se vio, no con un recálculo. Sin ella,
  un cambio de estándar reescribiría el pasado.
- **Cierre mensual**: tabla `conta_desp_cierre` (mes, decisiones, estado,
  `revisado_por/at`) y la tarea programada del día 3 hábil.
- **Motivo de baja del cliente**: hoy `conta_linea.baja_el` dice cuándo, no por
  qué. Una lista cerrada (precio, servicio, cierre del negocio, cambio de
  gestoría, impago, otro) al dar de baja.

**Coste:** 3 sesiones.

### Fase 3 · lo que mejora la precisión (opcional)

- **Volumen contable por cliente** (asientos y facturas registradas al mes) para un
  «fondo» variable en vez de fijo, si la contabilidad del cliente se lleva en Sumied
  o se lee de ERP10. Baja el error de los clientes de contabilidad a la mitad.
- **Coste por hora de cada persona** (para margen real, no solo €/h). Dato
  sensible: solo el dueño, cifrado, y opcional. Sin él, el sistema funciona con el
  precio hora objetivo.
- **Cronómetro en la ficha del cliente** (hoy solo existe en la tarea, `PanelTarea.tsx`):
  para el trabajo que no es tarea (una consulta larga por teléfono).
- **Encuesta de satisfacción** de una pregunta tras cada modelo anual.

**Coste:** 2–4 sesiones, según qué se elija.

### Lo que ya existe y se reutiliza (no se duplica)

- `crm/informes/InformesPage.tsx` (embudo, origen, respuesta, ingresos, carga; se
  declara «no aún la pantalla final»): S2 y S3 salen de sus funciones. El panel de
  dirección puede ser su sustituto o una pestaña nueva; se decide al construir.
- `crm/cobranza/`: K1–K3 enlazan a su lista, no la copian.
- `crm/hoy/HoyPage.tsx`: recibe los avisos de §4.3.

---

## 6. Maqueta

`indicadores_maqueta.html`, estática, con los tokens de `src/modules/conta/crm/piel/piel.css`
(copiados como en `docs/conta/crm/plantillas_maqueta.html`). Cuatro vistas por ancla:
`#panel`, `#detalle`, `#cierre`, `#tiempos`; en ordenador y en móvil, claro y oscuro.
Todos los clientes, personas e importes son inventados.

Revisión de cada captura con las cinco preguntas: ver §6.1.

### 6.1 Revisión premium

| Pregunta | Panel | Detalle | Cierre | Tiempos |
|---|---|---|---|---|
| ¿Se distingue cada sección? | Cinco bloques con su título y su regla; la protagonista, aparte. | Cabecera de cifra, gráfico, lista. | Tres partes numeradas. | Tabla por familia de tipo. |
| ¿Hay una protagonista? | La cuota recurrente, grande, con su puente. | El € por hora de la cifra, con horquilla. | Las tres decisiones. | La propuesta de calibración. |
| ¿El color significa algo? | Solo el semáforo (con palabra e icono) y el azul de acción. Nada decorativo. | Rojo = bajo el suelo, ámbar = horquilla cruza. | Igual. | Ámbar = el fichaje discrepa del estándar. |
| ¿Sobra algo? | Sin gráficos de adorno: una línea de 12 meses por cifra y no más. | — | — | — |
| ¿Está cuidado el detalle? | Cifras tabulares, Δ con signo, «E» y horquilla en lo estimado, «sin dato» en vez de cero. | | | |

---

## 7. Fuentes

1. Karbon, *Practice Intelligence*: https://karbonhq.com/practice-intelligence
2. Karbon, historia de cliente (realización y subida de precio): https://karbonhq.com/resources/karbon-practice-intelligence-pretium-solutions
3. TrustRadius, opiniones de Karbon: https://www.trustradius.com/products/karbon
4. FYI, conciliación de WIP tras migrar de XPM: https://support.fyi.app/hc/en-us/articles/26572739792793
5. Xero Product Ideas, «XPM – Work in progress reporting»: https://productideas.xero.com/forums/967127-practice-tools/suggestions/50393952-xpm-work-in-progress-reporting
6. Xero Product Ideas, widget de WIP en Partner Hub: https://productideas.xero.com/forums/966573-xero-partner-hub/suggestions/51223786-xero-partner-hub-homepage-add-in-a-work-in-pro
7. TaxDome, *Firm dashboard*: https://taxdome.com/firm-dashboard
8. CPA Practice Advisor, TaxDome lanza informes con IA (2024): https://www.cpapracticeadvisor.com/2024/06/17/taxdome-launches-ai-powered-reporting-with-advanced-analytics-and-data-visualization/106902/
9. Financial Cents, *Reporting and insights*: https://financial-cents.com/budget-and-reporting/
10. CPA Practice Advisor, nueva suite de Financial Cents (2025): https://www.cpapracticeadvisor.com/2025/06/06/financial-cents-launches-new-reporting-suite-to-help-accounting-firms-operate-smarter-and-scale-faster/162482/
11. Financial Cents, comparativa con Canopy: https://financial-cents.com/?p=3322
12. Wolters Kluwer, CCH iFirm Practice Manager: https://www.wolterskluwer.com/en-ca/solutions/cch-ifirm/cch-ifirm-practice-manager
13. Wolters Kluwer, CCH iFirm Analytics: https://www.wolterskluwer.com/en-nz/solutions/cch-ifirm-apac/analytics
14. Wolters Kluwer, a3innuva para asesorías: https://www.wolterskluwer.com/es-es/solutions/a3innuva/asesorias
15. Ficha de a3ASESOR Ges: https://assets.contenthub.wolterskluwer.com/api/public/content/2411614-ficha-producto-a3asesor-ges-b084771441
16. Ficha de a3innuva Contabilidad despacho: https://assets.contenthub.wolterskluwer.com/api/public/content/3121101-ficha-a3innuva-contabilidad-despacho-cf2f45dcd5
17. Cegid Profiture: https://www.cegid.com/ib/?p=10535
18. Sage, «Entre el despacho ideal y el deseado»: https://www.sage.com/es-es/blog/entre-el-despacho-ideal-y-el-deseado-donde-se-situa-el-tuyo/
19. Accountably, *Accounting firm KPIs* (cita el AICPA National MAP Survey 2025): https://accountably.com/blog/accounting-firm-kpis/
20. Webtonic, *Dashboards and Reporting in Tax and Accounting*: https://www.webtonic.io/blog/tax-accounting-marketing-dashboards-statistics
21. CPA Trendlines, Rosenberg Survey 2025: https://cpatrendlines.com/2025/10/14/partner-pay-hits-615000-but-lags-behind-revenue-growth/
22. Xero, *Evaluate firm performance*: https://www.xero.com/us/accountant-bookkeeper-guides/evaluate-firm-performance
23. Xero, *Firm performance* (Reino Unido): https://www.xero.com/uk/resources/accountant-bookkeeper-guides/business-management/firm-performance
24. AICPA, «CPA firms report steady growth in revenue and profit» (MAP 2025): https://www.aicpa-cima.com/news/article/cpa-firms-report-steady-growth-in-revenue-and-profit-aicpa-research-finds
25. Karbon, *8 reasons for client churn at accounting firms*: https://karbonhq.com/resources/reasons-for-client-churn-at-accounting-firms/
26. NYSSCPA, «Firms plan fee increases in 2026» (Ignition, 219 firmas): https://www.nysscpa.org/article-content/firms-plan-fee-increases-in-2026-as-value-pricing-accelerates-082225
27. Clio, *Legal Trends benchmarks*: https://clio.com/resources/legal-trends/benchmarks/
28. Wolters Kluwer, *Radiografía del despacho profesional* (Barómetro de la Asesoría): https://www.wolterskluwer.com/es-es/expert-insights/radiografia-del-despacho-profesional-2023
29. HubSpot, *KPI dashboard*: https://blog.hubspot.com/marketing/kpi-dashboard
30. MentorCruise, *Dashboard fever*: https://mentorcruise.com/blog/dashboard-fever-when-too-many-metrics-make-you-cross-eyed/
31. Klipfolio, *Why KPIs fail*: https://www.klipfolio.com/blog/why-kpis-fail

> **Advertencia de las fuentes:** casi todo lo cuantitativo es americano y de
> despachos que facturan por horas; los valores de referencia se han traducido a
> cuota fija y se presentan como bandas por defecto que el despacho cambia. Para
> España no hay encuesta pública de facturación por empleado ni de pérdida de
> clientes: la referencia de E2 es una deducción del Barómetro, no un dato.
