# Indicadores para dirigir el despacho · diseño v2

> Rama `despacho/indicadores-diseno` · 19/12/2026 · **solo diseño, sin código de
> producto**. Sustituye a `indicadores_diseno.md` (v1), que se conserva para ver qué
> cambió. Maqueta: `indicadores_maqueta_v2.html` (estática, piel del CRM, todo
> inventado, T11). Capturas: rama `capturas/despacho/indicadores-diseno`, carpeta
> `indicadores_v2/`, al lado de las de la v1.

## 0 septies. v2.6.1 (séptima revisión: 9 · 9 · 9 · 9)

| Revisión | v2.6.1 |
|---|---|
| 1. El 123 no puede salir «por confirmar» | No puede tener cliente: `conta_crm_cliente_modelo.form_code` no lo admite, y `conta_crm_cliente_modelo_poner` da error sin regla ni fecha de la AEAT. Añadirlo es un cambio en caliente (ampliar el check). Mientras tanto, se pesa fuera del calendario con `journal_line.withholding_model='123'`, y la pantalla lo dice (§3.4). |
| 2. Valor de la horquilla de horas | De 36 a 104 h valen entre 690 y 2.500 €: incluso el mejor caso queda por debajo de los 3.240 € de ingresos perdidos (§3.2). |

## 0 sexies. Qué cambia en la v2.6, la final (sexta revisión: 9 · 9 · 9 · 9)

| Revisión | v2.6 |
|---|---|
| 1. Los plazos de los clientes | Salen de `conta_crm_plazo(p_modelo, p_cadencia, p_ejercicio, p_periodo)` (FD12a; comprobada en su migración, y se vuelve a comprobar en `pg_proc` de staging antes de construir, regla 40), no de `conta_impuesto_plazo`, que es de las empresas con libros en Sumied. El 123 sale «por confirmar». |
| 2. Valor de las horas ahorradas | A coste de personal: 392.300 € ÷ 20.525 h registradas ≈ 19,1 €/h (hasta unos 24 €/h con extras), no 29,2. |
| 3. Exclusión de más de 3 personas | Se cuenta también el trabajo contable (`journal_entry.created_by` y `validated_by`; `customer_invoice` y `supplier_invoice.created_by`). En `conta_crm_tarea`, `creada_por` y `hecha_por`. El 9 % y el 17 % son un mínimo. |
| 4. Horizonte | Las bajas de la tanda liberan horas de febrero de 2027 a enero de 2028: los meses por encima del 100 % son abril, julio, octubre y enero de 2028. |

## 0 quinquies. Qué cambia en la v2.5 (quinta revisión: 9 · 8,5 · 9 · 9)

| Revisión | v2.5 |
|---|---|
| 1. Los 14 por debajo de 49 no cuadraban | Los siete peores suman el 6,17 % del trabajo y el 2,28 % de los ingresos. Los otros siete, con índices de 46 a 49, el 3,83 % y el 1,82 %. **Total: 10 % del trabajo, 4,1 % de los ingresos, índice 41** (§10.5). |
| 2. El 123 no tiene regla de plazo | Dicho: no está en `tax_form_deadline` ni en `conta_crm_plazo_regla`. Se propone la regla (solo añadir, en otro PR). El 130 sí la tiene, en `conta_crm_plazo_regla` (FD12a). Revisados todos los modelos que se usan (§3.4). |
| 3. «Contribución 38,2 %» | Pasa a **margen sobre personal dedicado**: 634.700 − 313.840 = 320.860 € (**50,6 %**), igual en el panel completo, el cierre y el §10.4. |
| 4. ρ inflado por la muestra | ρ solo con la parte al azar: 12 por cuartil, Q4 incluido (n = 48; IC95 de 0,36 a 0,77). Los 15 de la tanda y los 5 con volumen supuesto se comprueban aparte. Se mide qué parte de la cartera deja fuera la regla de más de 3 personas (§9). |
| 5. Horas que ahorra una baja | Solo en los meses por encima del 100 %: abril, julio y octubre. **Unas 51 h al año** (de 27 a 78), unos 1.490 € a coste, frente a 3.240 € de ingresos perdidos (§3.2, §6). |
| 6. Festivos de 2027 provisionales | Enero (19 días, 131 %) va marcado «provisional: falta el BOCM» (`tax_holiday_year.provisional_reason`). |

## 0 quater. Qué cambia en la v2.4 (cuarta revisión: 8,5 · 8,5 · 9 · 9)

| Revisión | v2.4 |
|---|---|
| 1. El 62 incluía el tiempo interno; soltar no puede depender del índice | El umbral pasa a ser el **personal dedicado a clientes**: 392.300 × 0,8 ÷ 634.700 = **49**. Es informativo. Soltar un cliente depende **solo** de la falta de capacidad o de no reponer una baja de plantilla (§3.2). |
| 2. Plazos de enero de 2027 | El 303, el 390, el 190 y el 180 vencen el **lunes 1 de febrero** (el 30 y el 31 son sábado y domingo; art. 30 de la Ley 39/2015). El 347, el 1 de marzo. Salen de `conta_impuesto_plazo` (`tax_form_deadline` + `tax_holiday`), no a mano. |
| 3. Noviembre | `tax_holiday` ya trae el 2/11 (ES-MD): 20 días sin la tabla local; con el 9/11 local serían 19. |
| 4. Día de la semana del cierre | El 3/12/2026 es jueves. La cabecera sale del calendario. |
| 5. Horas liberadas | Se liberan desde el mes en que el cliente deja de necesitar trabajo: desde febrero, después del 4T y los resúmenes anuales. En febrero la carga es del 84 %, así que no ahorran nada. |
| 6. Validación | IC de Spearman con Bonett y Wright. La muestra sube a 50 (IC95 de 0,36 a 0,76). Queda dicho quién entra en la muestra y quién ficha. |
| 7. Octubre 48.050 frente a 48.045 | 48.045 en todo; la conciliación se ajusta. |
| 8. Detalle en móvil | Se ve «Cambiar de paquete». |
| Extra · huella | `propuesta_huella` reutiliza `journal_entry_canonico` y `journal_huella` (c04). |

## 0 ter. Qué cambia en la v2.3 (tercera revisión: 8,5 · 7,5 · 8,5 · 8,5)

| Revisión | v2.3 |
|---|---|
| 1. R1 reparte el coste completo | Dos umbrales: **contribución** (índice < 62: no cubre ni el personal directo) y **estructura** (índice < 75). R1 se llama «trabajo que aporta poco a la estructura». La baja solo se plantea con carga > 100 % o índice < 62 (§3.2). |
| 2. 111, 115 y 123 del 4T: del 1 al 20 de enero | Corregido en §3.4 y en el cierre. |
| 3. Horas liberadas (26 frente a 17) | 17 h en todo, con horquilla de 9 a 26. |
| 4. La propuesta sale de los estables | 49 cartas de R1 (54 estables menos 5 con volumen supuesto) + 40 solo por IPC = **89 clientes, +2.910 €/mes** (§3.2, §10.6). |
| 5 y 16. Recuento de fuera y vigilar | Cada bloque dice «n fuera · n vigilar». |
| 6 y 16. Carga a 12 meses | De diciembre de 2026 a noviembre de 2027. |
| 7 y 16. Línea de cuotas sin revisar | Solo desde enero de 2026, el primer mes con 24 meses detrás. |
| 8. Recurrentes 571.300 € frente a la serie de C1 | Conciliado en §10.4: C1 es la cuota fija a fin de mes. Lo facturado suma la parte por trabajador y el mes de baja. |
| 9. Sensibilidad sistemática | Dos escenarios (volumen ×0,7 con tareas ×1,3, y al revés) y volumen supuesto ±50 % (§2.6). |
| 10. Validación | 40 clientes por cuartiles, misma ventana de 4 semanas, IC95 (§9). |
| 11. Festivos locales | No caben en el esquema: se propone una tabla que solo añade (§3.4). |
| 12. «Validado sin cambios» | No hay columna. Se propone una y, mientras tanto, se pesa por `confidence` (§2.4). |
| 13. §10 quater | Rehecho sobre las 20 capturas de la v2.3. |
| 14. Medir antes de escribir | Los de volumen supuesto y los inestables no reciben carta por reparto: «medir» (§3.2). |
| 15. Probabilidad de baja en horquilla | 1–5 % y 5–15 %, con el peor caso en cada tanda, hasta tener 3 tandas de seguimiento (§3.2). |
| 17. Detalle en móvil | Índice y propuesta enteros; la carta, en su línea; menú sin cortes. |

## 0 bis. Qué cambia en la v2.2 (segunda revisión: 8,5 · 6 · 8 · 8,5)

| Revisión | v2.2 |
|---|---|
| A. La maqueta no cuadra con el §10 | Rehecha desde el §10. Cada número de cada pantalla, también en móvil, está en la tabla de comprobación (§10 quater). |
| B1. R1 no depende de las horas totales | Dicho y demostrado (§2.3): el factor y el tiempo interno se cancelan. El registro de jornada no mejora R1; sirve para E1 y para el €/h de contexto. R1 ya no espera al registro. |
| B2. Peso por origen del documento | Factura recibida por OCR o a mano; emitida automática o a mano; apunte conciliado automático o manual (§2.4). |
| B3. Doble cuenta con plantillas de volumen | Lista cerrada y programable de plantillas que no suman si se cuenta su volumen (§2.4). |
| B4. Un solo factor | Factor único a 12 meses; el del mes es solo diagnóstico (§2.3). |
| B5. Prueba de sensibilidad | Pesos ±30 %, 200 simulaciones. El orden solo se enseña si cambia de cuartil menos del 15 % de los clientes (§2.6). En el ejemplo, 11 %. |
| B6. Festivos | `conta_despacho_festivos` (comunidad del despacho). Enero de 2027 tiene 19 días hábiles: la carga sube al 131 % (§3.4). |
| B7. Volumen supuesto 23 % > 20 % | Marca visible en el detalle, en la cifra y en cada fila afectada. |
| B8. Segundo despacho | En el plan de validación (§9). |
| C. Una propuesta por cliente y año, por tandas, con seguimiento y calendario legal | §3.2 (propuesta anual única), §6 (tandas, bajas esperadas, seguimiento) y §3.4 (qué se puede adelantar de verdad). |
| D. Diseño | Sin línea de 12 meses en las cifras sin historia; cada semáforo enseña su umbral. |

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
| Lanzamiento con 6–7 cifras y un panel que no parezca vacío | Siete cifras con historia real (C1, C3, C5, R0, R2, S1, K2) y una franja «Llegan después» con fecha (§5.2). |
| Historia del año anterior: ¿Bitrix24, ERP10/Cegid o GoCardless? | Tabla cifra por cifra en §5.1. Bitrix24 da altas y fichas, pero no tareas. DiezREC da cuotas, bajas y extras. GoCardless, 6 meses (13 con una lectura). |
| Contabilidad en transición de Cegid a Sumied | Regla de conteo por empresa y mes, sin doble cuenta (§2.5). |
| Registro de jornada | Reutilizar el de Folvy y añadir lo que le falta a una gestoría (§2.1). |
| (Revisión propia) R1 repetía el margen | R1 pasa a medir dónde está el trabajo de poco margen (§3.2; v2.3: «aporta poco a la estructura»). |
| (Revisión propia) La carga comparaba horas estándar con horas reales | E1 escala por el factor (§3.4). |
| (Revisión propia) Cómo puede engañar cada cifra | §10 ter. De cada fórmula, su tabla: §10 bis. |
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

**Para qué sirven las horas registradas** (y para qué no): dan la **carga prevista
(E1)** y el **€/h del despacho** de contexto. **No mejoran R1**, que solo depende de
los pesos relativos (§2.3). Por eso R1 no espera al registro.

**Propuesta: reutilizar el registro de Folvy tal cual, no hacer otro.** Es la misma
plataforma y ya cumple el art. 34.9 ET: fichaje en servidor, correcciones auditadas,
firma mensual y conservación. El despacho es una cuenta más con su plantilla.

**Lo que falta para usarlo en el despacho:**
1. **Que el despacho fiche en Sumied.** Hay que tener su plantilla en `employees` de la
   cuenta del despacho, con el módulo laboral activo. No está comprobado que hoy sea
   así: es lo primero que se mira en la fase 1.
2. **Enlazar a cada persona del CRM con su ficha de empleado.** `conta_crm_persona`
   tiene `user_id` y no tiene `employee_id`. Hace falta una columna o una tabla
   puente que solo añade.
3. **Un agregado por persona y día**, sobre `clock_entries` o sobre
   `registro_jornada_mensual`.
4. **Fichar desde Sumied:** hoy se ficha desde el portal del trabajador o la tableta
   de Folvy. En una oficina basta con un botón «Empezar / Terminar jornada» en la barra
   del CRM que llame a `fichar()`. Sin geolocalización: `lat` y `lng` vacíos, por el
   art. 90 LOPDGDD (§7).
5. **Teletrabajo y pausas:** el registro de Folvy ya distingue entrada y salida. Las
   pausas no retribuidas se descuentan como en Folvy.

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

### 2.3 El reparto: un solo factor, a 12 meses

```
actividad(c)   = Σ_tipo veces(c, tipo) × peso(tipo, origen)          [horas estándar]
factor         = horas a clientes de 12 meses ÷ actividad de 12 meses    [uno solo]
horas(c)       = actividad(c) × factor
Σ_c horas(c)   = horas a clientes de 12 meses                          [por construcción]
```

- **Un solo factor, a 12 meses** (1,15 en el ejemplo). El del mes (1,17 en noviembre)
  sale solo como diagnóstico en ajustes. Si se usara mes a mes, la estacionalidad del
  calendario fiscal movería el orden de los clientes sin que nada hubiera cambiado.
- **Aviso:** si el factor de 12 meses pasa de 1,4 o baja de 0,7, los pesos están mal
  calibrados en conjunto.

**R1 no depende de las horas totales.** El índice de un cliente es lo que ingresa por
hora asignada frente a la media:

```
índice(c) = [ingresos(c) ÷ horas(c)] ÷ [ingresos ÷ horas]
          = [ingresos(c) ÷ (actividad(c) × factor)] ÷ [ingresos ÷ (actividad × factor)]
          = [ingresos(c) ÷ actividad(c)] ÷ [ingresos ÷ actividad]
índice de coste = [coste ÷ horas] ÷ [ingresos ÷ horas] = coste ÷ ingresos  (75 en el ejemplo)
```

El factor, las horas registradas y el tiempo interno **se cancelan**. R1 depende
solo de los **pesos relativos**, de los ingresos por cliente y del cociente coste ÷
ingresos. Lo que lo hace fiable es la calibración de los pesos (§2.7), la prueba de
sensibilidad (§2.6) y la validación (§9), no el registro de jornada.

### 2.4 Los pesos, por tipo y por origen

El volumen contable es el 45 % de la actividad. Su coste depende de cómo llega cada
documento, y por eso se pesa por origen:

| Grupo | Hecho y origen | Tabla y marca de origen | Peso |
|---|---|---|---|
| **Volumen contable** | Factura recibida por OCR, revisada | `supplier_invoice.source='ocr'` | 3 min |
| | Factura recibida a mano | `supplier_invoice.source='manual'` | 8 min |
| | Factura emitida automática (recurrente, tienda, cierre del día) | `customer_invoice.origin in ('recurrente','automatica','tienda','cierre_dia')` | 0,5 min |
| | Factura emitida a mano | `customer_invoice.origin in ('a_mano','presupuesto')` | 4 min |
| | Apunte conciliado automático | `journal_entry.source_type='bank'` con `confidence='seguro'` (ver nota) | 0,3 min |
| | Apunte o asiento manual | `journal_entry.source_type in ('bank','manual')` el resto | 4 min |
| | Nómina (por trabajador y mes) | `payroll_cost`; si no, `conta_linea.employee_id` vigentes | 22 min |
| | Alta, baja o variación | `conta_solicitud`, `conta_linea.alta_el/baja_el` | 30 min |
| | Histórico migrado (sin origen) | `journal_entry.source_type='migrated'` | peso medio de su clase |
| **Modelos AEAT** | Presentación | `tax_return` presentada (`filed_at`) | 15–240 min por `form_code` (303: 60) |
| **Tareas** | Tarea hecha con plantilla | `conta_crm_tarea.hecha_at` + `plantilla_id` | `estimado_min` de la plantilla (media 52) |
| | Tarea sin tipo | Idem, sin plantilla | 30 min |
| **Documentos** | Documento recibido | `conta_crm_archivo`, `conta_portal_subida` | 2 min |
| **Comunicación** | Enviado · leído · llamada | `conta_crm_canal_mensaje` (solo humanos), `conta_crm_actividad.tipo='llamada'` | 1 · 0,5 · 5 min |

- **«Validado sin cambios» no se guarda hoy.**
  - `journal_entry` tiene `status`, `confidence`, `validated_at` y `validated_by`,
    pero no lo que cambió entre la propuesta y la validación.
  - `conta_asiento_modificado` solo guarda los cambios **después** de validar.
  - Propuesta, de solo añadir: `journal_entry.propuesta_huella`, calculada al proponer
    con las funciones que ya existen (`journal_huella(journal_entry_canonico(id))`,
    `20261010T0120_c04_funciones.sql`), sin un hash nuevo. Si al validar la huella es
    otra, el apunte se tocó.
  - Mientras tanto, el peso sale solo de `confidence`: `seguro` pesa 0,3 min;
    `probable` o `duda`, 4 min.
- **SII:** solo existe la marca `company.sii`, sin envíos registrados. Una empresa en
  SII lleva ×1,25 en las facturas, hasta que haya envíos que contar.
- **La comunicación pesa poco a propósito:** el 6,6 % de la actividad en el ejemplo.
  **Nunca es motivo de subida ni sale en la carta.** Si pasa del 25 % de la
  actividad de un cliente, se avisa a su responsable, no al cliente.
- **Sin doble cuenta, en tres reglas:**
  1. **Plantillas de volumen.** Una lista cerrada de plantillas de tarea que **no
     suman si se cuenta su volumen**: «contabilizar el trimestre», «cierre
     contable», «nóminas del mes», «conciliar bancos». Es programable: columna
     `excluye_si_volumen` en `conta_desp_peso`, que el despacho marca por plantilla.
     En el ejemplo, 140 de las 610 tareas con plantilla de noviembre están en la
     lista y no suman.
  2. **Modelos.** Si una tarea tiene plantilla de un modelo y el modelo se presenta,
     cuenta la tarea; el modelo solo suma si no hubo tarea.
  3. **Fichaje.** Los mensajes dentro de una tarea con tiempo fichado no suman.

### 2.5 La contabilidad en transición: de Cegid y ERP10 a Sumied

La contabilidad de los clientes se está pasando de Cegid (Cegid Diez) y ERP10 a
Sumied. Cada asiento tiene que contarse **una vez y desde un solo sitio**.

**Lo que hay en la base:**

| Fuente | Tabla y marca | Desde cuándo |
|---|---|---|
| Asientos traídos de Cegid Diez | `journal_entry` con `source_type='migrated'` y `external_program='diez'` (`20261019T0150_diez_importar.sql`) | Ejercicios 2023 a 2025 y 2026 hasta el corte `fiscal_year.imported_until` (30/09/2026 en la primera empresa) |
| Empresas importadas de ERP10 | `conta_erp10_empresa_importada` (`20261211T0900_a01_importar_empresa.sql`); entran inactivas, con lectura «histórico» | Lo que traiga cada fichero; hay que medirlo |
| Asientos hechos en Sumied | `journal_entry` sin `migrated` ni `external_program` | Desde `conta_empresa_activada.activada_en` de cada empresa |
| Documentos que viven en los dos | `conta_erp10_vinculo` (clave única por documento, `origen` sumied o erp10) | Desde el 17/12/2026 |
| Facturación del despacho a sus clientes | DiezREC de Cegid: `conta_cegid_factura`, `conta_cegid_cliente`, `conta_cegid_concepto` | Un ejercicio por lectura; hoy, seguro, 2026 |

Ojo: **DiezREC no es la contabilidad de los clientes**, es lo que el despacho les
factura. Da cuotas e ingresos, no volumen.

**Regla de conteo, por empresa y mes** (una sola fuente cada mes):

1. Si el mes es anterior o igual al corte de la empresa (`fiscal_year.imported_until`,
   o anterior a `activada_en`), se cuentan **solo** los asientos `migrated`.
2. Si es posterior, se cuentan **solo** los asientos hechos en Sumied.
3. Un documento enlazado en `conta_erp10_vinculo` con las dos claves cuenta una
   vez, con la de `origen='sumied'`.
4. Una empresa que sigue en ERP10 sin histórico importado no aporta volumen. A su
   cliente se le asigna el **volumen medio de su servicio** (`conta_linea.servicio_id`)
   y la fila sale marcada «volumen supuesto».
5. El mes de corte se marca en la serie de volumen. Si el volumen salta más de un
   50 % en ese mes, es una pista de doble cuenta o de hueco: sale un aviso en ajustes.

**Qué parte del trabajo ocurre de verdad en Sumied:** el repositorio no trae
recuentos. Esta consulta lo mide en un minuto, y es el primer paso de la fase 0:

```sql
-- Volumen contable por fuente en los últimos 12 meses (solo lectura, regla 9).
select case when je.source_type = 'migrated' or je.external_program is not null
            then coalesce(je.external_program, 'migrado') else 'sumied' end as fuente,
       date_trunc('month', je.entry_date)                                  as mes,
       count(distinct je.company_id)                                       as empresas,
       count(*)                                                            as asientos
  from public.journal_entry je
  join public.conta_despacho_empresa d
    on d.company_id = je.company_id and d.account_id = $1
 where je.entry_date >= date_trunc('month', now() - interval '12 months')
 group by 1, 2 order by 2, 1;
```

Mientras haya más de un 20 % de clientes con «volumen supuesto», el orden por
cliente lleva esa marca.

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
- **Volumen supuesto:** con más de un 20 % de clientes con «volumen supuesto» (§2.5),
  la marca se ve en la cifra, en la cabecera del detalle y en cada fila afectada.
  En el ejemplo son 48 de 212, el 23 %: la marca se ve.

**Prueba de sensibilidad, cada mes, antes de enseñar el orden:**

1. 200 simulaciones. En cada una, cada peso de §2.4 se multiplica por un número al
   azar entre 0,7 y 1,3 (±30 %), independiente por tipo y origen.
2. En cada simulación se recalculan los índices y los cuartiles.
3. **Inestabilidad** = mediana, entre simulaciones, del % de clientes que cambian de
   cuartil frente al cálculo con los pesos actuales.
4. **El orden por cliente solo se enseña si la inestabilidad es menor del 15 %.** Si
   no, la pantalla enseña solo las cifras del despacho y el motivo: «los pesos todavía
   no separan bien a los clientes».
5. Además, cada cliente por debajo de 75 lleva su **estabilidad**: el %
   de simulaciones en que sigue por debajo de 75. Las cartas solo se proponen con un
   90 % o más.

**Dos escenarios sistemáticos**, además del ruido. Las tareas con plantilla son el 35 %
de la actividad y su `estimado_min` no está medido; el sesgo de un grupo entero no se
ve con ruido independiente:
- **A:** volumen contable ×0,7 y tareas ×1,3.
- **B:** volumen contable ×1,3 y tareas ×0,7.

Se cuenta qué parte de los clientes cambia de cuartil en cada uno.

**Volumen supuesto ±50 %.** A los clientes con volumen supuesto se les varía ese
volumen entre la mitad y el 150 %, para ver si siguen bajo el umbral.

**Regla:** el orden se enseña si el ruido **y** los dos escenarios quedan por debajo
del 15 %. Un cliente solo recibe carta por reparto si es estable en el 90 % o más
del ruido, sigue bajo el umbral en los dos escenarios y no tiene volumen supuesto.

En el ejemplo:
- **Ruido:** 11 % (percentil 90, 14 %).
- **Escenario A:** 13 %. **Escenario B:** 12 %. Se enseña.
- De los 61 bajo 75:
  - 54 son estables;
  - 7 son inestables;
  - 6 llevan volumen supuesto: 5 de ellos entre los estables y 1 entre los
    inestables. Con su volumen ±50 %, solo 2 de los 6 siguen bajo 75 en los dos
    extremos.
- **Cartas por reparto:** 54 − 5 = **49**.
- **A medir:** 7 + 6 − 1 = **12**.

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

Fiabilidad:
- **A** = dato contable, de cobro o coste declarado por el despacho.
- **B** = uso del CRM: vale si el equipo trabaja en el CRM.
- **R** = depende de pesos o de supuestos (reparto, tiempo interno). Se enseña como
  orden o con su supuesto a la vista. Cada cifra se compara con el mes anterior y con el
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

**R1 · Trabajo que aporta poco a la estructura** (redefinida: el €/h del despacho ya
está en R0, y un cliente que no llega al coste completo puede seguir aportando).
- **Dos umbrales, porque el coste no es todo igual:**
  - **Índice de personal dedicado** = coste de personal × (1 − tiempo interno) ÷
    ingresos × 100 = 392.300 × 0,8 ÷ 634.700 = **49**. Por debajo, el cliente no cubre
    ni las horas de personal que se le dedican. Depende del 20 % de tiempo interno, que
    es un supuesto: R.
  - **Índice de estructura** = coste completo ÷ ingresos × 100 = **75**. Entre 49 y 75,
    el cliente cubre el personal que se le dedica y aporta poco al resto (tiempo
    interno, alquiler, programas, dirección).
- **Cifra del panel:** % de las horas a clientes de 12 meses en clientes por debajo de
  75, con cuántos son y qué parte de los ingresos aportan. Debajo, cuántos de ellos
  están por debajo de 49, como información.
- **Con la plantilla fija, perder a cualquier cliente baja el margen**, esté por
  encima o por debajo de 49: se pierde su ingreso y el coste no baja. Por eso **el
  índice nunca decide soltar a nadie**. Decide qué subir o qué servicio cambiar.
- **Soltar a un cliente** (no renovar, o subir aceptando que se vaya) se plantea
  **solo** si:
  - falta capacidad: la carga prevista pasa del 100 % en los meses en que se
    liberarían sus horas, y esas horas evitan refuerzo u horas extra; **o**
  - el despacho decide no reponer una baja de plantilla y tiene que quitar trabajo.

  En ese caso, se empieza por los de menor índice.
- **Fuente:** el reparto de §2 y los ingresos de 12 meses por cliente
  (`customer_invoice` y, antes de Sumied, `conta_cegid_factura`). R. Depende solo de
  los pesos relativos (§2.3).
- **Objetivo:** ≤ 20 % del trabajo. Ámbar 20–30 %; rojo por encima.
- **Contexto, no cifra:** el €/h del despacho (38,7) y su objetivo (38,9), marcados R
  porque dependen del tiempo interno supuesto.
- **Al cliente:** la lista ordenada por índice, con el cuartil y «% del trabajo
  frente a % de los ingresos». El motivo sale **solo del volumen** (trabajadores
  frente a servicio contratado, facturas al año, modelos, cuota sin revisar). La
  subida propuesta es lo que falta para el índice 100, con **tope del 25 % por vez**
  y redondeo a 5 € a la baja (95 € → +20 €).
- **Medir antes de escribir.** Un cliente con **volumen supuesto** o **inestable** en
  la prueba de sensibilidad (§2.6) no recibe carta por reparto. Su acción es
  «medir»: pedirle la contabilidad, si se lleva fuera, o fichar sus tareas dos
  semanas. Si está además en R2, puede recibir la subida del IPC, que no depende del
  reparto.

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

**Una sola propuesta de cuota por cliente y año (R1 + R2).** Un cliente puede estar
en las dos listas; recibe **una carta al año**, no dos:
- **Subida propuesta** = la mayor de dos: el IPC acumulado desde su última revisión
  (R2) o lo que falta para el índice 100 (R1, solo si es apto para carta), con tope del
  25 % y redondeo a 5 € a la baja.
- **En el ejemplo:**
  - Aptos por reparto: los **49** (54 estables menos 5 con volumen supuesto).
  - R2 tiene 71: 31 están entre los 49; 5 están entre los 12 «a medir» (solo IPC); 35
    están solo en R2. Por IPC sin reparto: 35 + 5 = **40**.
  - **89 clientes con carta**: +2.450 €/mes los 49 (unos 50 € de media, casi todos
    con el tope del 25 %) y +460 €/mes los 40 (200 € de cuota media × 5,8 %). Total,
    **+2.910 €/mes**.
  - **12 clientes a medir** antes de cualquier subida por reparto.
- **Por tandas, nunca de golpe.** Tandas de 15 como mucho, una por cierre. El orden:
  1. primero, los de riesgo bajo (sin devoluciones, quejas ni suspensión en 12
     meses);
  2. dentro de cada riesgo, de menor a mayor índice.
- **Los clientes en riesgo no reciben carta**: van a una llamada.
- **Bajas esperadas, en horquilla hasta tener tres tandas de seguimiento:**
  - Probabilidad de baja por cliente: **1–5 %** con una subida ≤ 10 % y **5–15 %**
    con una mayor.
  - Cada tanda enseña el valor central y el **peor caso**: ingresos en riesgo y las
    horas que se liberarían.
  - Con la plantilla fija, una baja **baja el margen**. Las horas que libera cuentan
    **desde el mes en que el cliente deja de necesitar trabajo**, no antes. Un
    cliente que se va en diciembre suele dejar hecho el 4T y los resúmenes anuales,
    así que libera horas desde febrero. Esas horas **solo ahorran en los meses en que
    la carga pasa del 100 %**. En los 12 meses de febrero de 2027 a enero de 2028, son
    abril (112 %), julio (120 %), octubre (110 %) y enero de 2028 (previsto como el de
    2027).
  - **Cuánto ahorran:** con 17 h al mes de central, **unas 68 h** (de 36 a 104).
    Valoradas a coste de personal (392.300 € ÷ 20.525 h registradas ≈ 19,1 €/h, hasta
    unos 24 €/h si fueran horas extra):
    - valor central, entre 1.300 y 1.630 €;
    - horquilla completa, **entre 690 € (36 h × 19,1) y 2.500 € (104 h × 24)**.

    Incluso el caso más favorable queda por debajo de los 3.240 € de ingresos perdidos en el
    mismo año: la baja es pérdida neta.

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
- **Cifra del panel:** el mes más alto de los próximos tres, como **horas previstas ÷
  horas disponibles para clientes** del despacho entero.
- **Horas previstas** = horas estándar planificadas × factor de los últimos 12 meses
  (§2.3). Sin el factor se compararían minutos estándar con horas reales. Las horas
  estándar planificadas son Σ clientes × pesos de lo que les toca ese mes: modelos
  del calendario (`tax_obligation` o `conta_crm_cliente_modelo` +
  `conta_crm_plazo_aeat`), volumen contable medio de sus últimos 12 meses (§2.5) y
  tareas recurrentes (`conta_crm_tarea.repetir`).
- **Horas disponibles para clientes** = (días hábiles × jornada − ausencias conocidas)
  × (1 − tiempo interno).
  - **Días hábiles** con los festivos de la comunidad del despacho
    (`conta_despacho_festivos.comunidad`, la misma que usa el cálculo de días hábiles
    de la T2, `_conta_crm_comunidad_de`).
  - Jornada de `employees.weekly_hours` (o `conta_crm_horario`).
  - Enero de 2027: 21 laborables − 1 y 6 de enero = **19 días hábiles**.
  - **Faltan los festivos locales.** El esquema no los admite:
    `conta_despacho_festivos` guarda solo la comunidad, y `tax_holiday.scope` solo
    acepta `ES` o `ES-XX`. Madrid capital, por ejemplo, tiene el 9 de noviembre y el
    15 de mayo.
  - **Propuesta, de solo añadir:** `conta_despacho_festivo_local(account_id, dia,
    nombre)`, con los dos días del municipio del despacho, que se cargan a mano
    una vez al año.
  - Noviembre de 2026: 21 laborables − el 2 de noviembre (ES-MD, que `tax_holiday`
    ya trae) = **20 días**. Con el 9 de noviembre local serían 19. A enero de 2027 no
    le afecta.
- **Lectura:** 100 % = el equipo lleno a jornada normal. Por encima, horas extra o
  retrasos.
- **Comprobación cada mes:** lo previsto frente a lo que pasó. En noviembre se
  previeron 1.155 h estándar y se hicieron 1.170,9 (+1,4 %).
- **«Adelantar» respeta el calendario legal.** Solo se propone adelantar
  **preparación**, nunca presentaciones fuera de su plazo:
  - Las fechas **no se escriben a mano**. Para los clientes del despacho salen de
    `conta_crm_plazo(p_modelo, p_cadencia, p_ejercicio, p_periodo)`
    (`20261217T1340_fd12a_obligaciones.sql`), en este orden:
    1. la fecha leída en la sede de la AEAT (`conta_crm_plazo_aeat`): «confirmado»;
    2. si no está, la regla (`conta_crm_plazo_regla` y las de los modelos comunes)
       con los festivos nacionales del BOE, pasando al primer día hábil el plazo que
       cae en sábado, domingo o festivo (art. 30 de la Ley 39/2015): «calculado»;
    3. si no hay regla, sin fecha y con el motivo: «por confirmar».

    `conta_impuesto_plazo` y `tax_form_deadline` son de las empresas que llevan sus
    libros en Sumied y aquí no se usan.
  - **El 123 no entra en el calendario de obligaciones**, ni siquiera como «por
    confirmar»:
    - `conta_crm_cliente_modelo.form_code` (FD12a) solo admite 303, 390, 111, 115,
      130, 180, 190, 200, 202, 347, 349 y 100.
    - `conta_crm_cliente_modelo_poner` da error si un modelo no tiene regla ni fecha
      de la AEAT. Así que al 123 nunca se le asigna un cliente.
  - **Mientras tanto, el 123 se pesa fuera del calendario:** por cada cliente con
    líneas de asiento `journal_line.withholding_model = '123'` en el trimestre, se suma
    el peso del modelo en el mes de su plazo. La carga y el calendario lo dicen: «el
    123 se estima por los asientos, no está en el calendario».
  - **Añadirlo no es solo añadir.** Hay que ampliar el check de `form_code` y poner su
    regla en `conta_crm_plazo_regla` (trimestral, días 1 a 20; el 4T, del 1 al 20 de
    enero). Es un cambio en caliente, con su cabecera `-- cambia: … · prueba: …`, en
    otro PR.
  - **Festivos de 2027 provisionales:** `tax_holiday_year` marca 2027 como provisional
    porque falta cotejar el BOCM, y `conta_crm_plazo` lo dice en `fuente`. Todo lo de
    2027 (los 19 días de enero, el 131 %, los plazos) lleva la marca «provisional»
    hasta entonces.
  - Plazos del 4T de 2026 y anuales: el 111 y el 115, el **miércoles 20 de enero**
    (el 123, fuera del calendario, §3.4); el 303, el 130, el 390, el 190 y el 180, el
    **lunes 1 de febrero** (el 30 y el 31 de enero son sábado y domingo); el 347, el
    **lunes 1 de marzo** (el 28 de febrero es domingo).

  Lo adelantable en diciembre es el cierre contable hasta noviembre, el cuadre de
  terceros del 347 y del 190 con los datos hasta noviembre, la petición de documentos
  del 4T (`conta_crm_documento_peticion`) y los certificados de retenciones. Cada
  plantilla de tarea lleva su ventana legal (`vence_regla`) y la lista solo enseña lo
  que cabe.
- **Temporada:** la vista de 12 meses marca enero, abril, julio y octubre, con dos
  meses de margen para adelantar trabajo o reforzar.
- **Objetivo:** ≤ 100 %. Ámbar 100–110 %; rojo > 110 %. En el ejemplo, enero sale al
  **131 %**.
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
| Deuda de más de 60 días (primer año) | Cualquier importe | Dueño, en el cierre |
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

## 5. Lanzamiento: las siete cifras con historia real

### 5.1 Historia del año anterior, cifra por cifra

Lo que se ha encontrado en el código (los volúmenes reales hay que medirlos con las
consultas de §5.3):

- **Copia de Bitrix24** (`conta_crm_bitrix_crudo`, `conta_crm_bitrix_usuario`,
  `20261211T1915_crm05_copia_bitrix.sql`):
  - Guarda leads, contactos, empresas, negocios, procesos inteligentes (`t<id>`),
    embudos y etapas, con su fecha de creación (`n->>'creado'`). Las fichas pasan a
    `conta_crm_registro` **con la fecha original**.
  - Los chats de canales abiertos (WhatsApp) pasan a mensajes con su hora
    (`20261212T1705_crm06_chats_bitrix.sql`).
  - **No copia las tareas clásicas** (`tasks.task.*`) ni las llamadas o correos
    como entidad, y no normaliza la fecha de cierre (`CLOSEDATE`, que puede estar
    en `datos`).
  - Empieza el día que se enciende la carga inicial (`carga_inicial_at`).
- **DiezREC (Cegid, facturación del despacho):** `conta_cegid_factura` con
  `fecha_cegid` y líneas por concepto (001 recurrente mensual, 002 cuotas
  especiales); `conta_cegid_concepto.extraordinario`. **Se lee un ejercicio por
  pasada:** hoy, seguro, 2026.
  **Corregido el 19/12 (INDCR, Julio):** el 001 no es la cuota (con los datos de
  QBO es un servicio que se factura en bloque unos meses). La cuota es lo
  facturado a cada cliente que coincide, por código de concepto, con los
  conceptos fijos de su ficha (`conta_cegid_cliente.conceptos`, lo que factura
  «Facturar el mes»); el resto, no recurrente. Desde 11/2026 se suma lo emitido
  desde Sumied (`conta_factura_sumied_emitida` + `customer_invoice`), con el
  concepto de sus líneas retiradas de Cegid. Pega: los conceptos fijos son los
  de hoy, y la pantalla lo dice. Contraste: `scripts/conta/despacho/indicadores/contraste_cuota.sql`.
  **Corregido otra vez el 19/12 (INDCP, coordinadora):** en QBO solo 190 de 2.608
  clientes (7,3 %) tienen conceptos fijos en la ficha, y lo facturado sin ficha
  era el 40,10 %. La cuota de un cliente en un mes es: (a) sus líneas con un
  concepto fijo de la ficha, si la ficha tiene alguno; (b) si no, sus líneas con
  un concepto (código tal cual: 0011 ≠ 00011) facturado en al menos 3 de los 4
  meses anteriores, de DiezREC + Sumied. Cada línea lleva su origen (ficha,
  patrón o no recurrente) y lo no recurrente su clase: extra (fuera de la
  ficha), alta (cliente nuevo: su primera factura es del mes o de los dos
  anteriores), puntual (0 o 1 de los 4) y sin clasificar (2 de 4, o sin código
  repetido). **Un alta entra en la cuota cuando completa el patrón (al cuarto
  mes, como pronto); hasta entonces cuenta como no recurrente.** Lo mismo en los
  tres primeros meses de la historia leída. Los cuatro criterios del aviso «En
  pruebas», en la cabecera de `contraste_cuota.sql`.
- **Contabilidad migrada (Cegid Diez y ERP10):** asientos de 2023 a 09/2026 en las
  empresas importadas (§2.5).
- **GoCardless:** `conta_gc_cobro` guarda **los últimos 6 meses** (lo pide así el
  lector, `conta-gocardless-leer/lectura.ts`). Las fotos de `conta_gc_copia` empiezan
  el 25/11/2026.
- **Sumied:**
  - CRM y tareas desde el 10/12/2026.
  - Modelos (`tax_return`) desde el 22/11/2026, sin histórico importado.
  - Recibos (`conta_recibo`) desde el 09/11/2026.

| Cifra | Fuente de la historia | Hay dato desde | Año anterior desde el primer día | Fiabilidad |
|---|---|---|---|---|
| C1 Cuota recurrente | DiezREC + lo emitido desde Sumied, por cliente y mes: los conceptos fijos de su ficha o, sin ficha, los facturados 3 de los 4 meses anteriores (19/12; antes, solo la ficha, y antes, el 001); después `conta_linea` | 01/2026 (ejercicio leído); 01/2024 si se leen 2024 y 2025 | **Sí**, leyendo 2025 | A |
| Altas (en el puente de C1) | Primera factura de DiezREC por cliente; contraste: fecha de creación de la empresa en Bitrix24 | Igual que C1; Bitrix24, desde el alta en Bitrix | **Sí**, leyendo 2025 | A (DiezREC), B (Bitrix24) |
| C3 Pérdida de clientes | DiezREC: clientes con cuota hace 12 meses y hoy | Valor de hoy, con 2025 leído; su año anterior, con 2024 | **Sí**, leyendo 2024 y 2025 | A |
| C5 No recurrentes | DiezREC, conceptos `extraordinario` y 002; después `conta_cargo_extra` | Igual que C1 | **Sí**, leyendo 2024 y 2025 | A |
| R0 Margen | Ingresos: DiezREC. Coste: grupos 62 y 64 de la contabilidad propia del despacho, si está en Sumied con histórico migrado; si no, a mano | Ingresos como C1; coste según el caso | **Solo si** la contabilidad propia está migrada | A / declarado |
| R1 Trabajo que aporta poco a la estructura | Reparto; volumen migrado desde 2023 | Pesos (fase 1) | No: abril de 2027 como «año en curso» | R |
| R2 Cuotas sin revisar | DiezREC: importe por cliente y concepto, mes a mes; `conta_cambio_precios` | Con 2024–2026 leídos, 24 meses atrás | Valor de hoy, **sí**; el de hace un año pide 2023 | A |
| R3 Extras sin facturar | Plantilla marcada + `conta_cargo_extra` | Desde la marca (fase 1) | No | B |
| S1 Plazos con justificante | `tax_return` (`filed_at`, `aeat_csv`) | 22/11/2026 | No (Bitrix24 no copia las tareas) | A |
| S2 Respuesta en 1 día | Sumied; antes, chats de canales abiertos de Bitrix24 (solo WhatsApp) | Lo que traiga la copia de canales abiertos | **Parcial**: solo WhatsApp, si la copia trae 12 meses | B |
| S3 Trabajo atrasado | Tareas de Sumied | 10/12/2026 | No (Bitrix24 no copia las tareas) | B |
| S4 Calidad | `tax_return.kind`, `conta_cyn_notificacion` + causa | Desde la causa obligatoria (fase 2) | No | B |
| E1 Carga prevista | Calendario de obligaciones + volumen migrado | Es previsión: no necesita historia | No aplica | R |
| E2 Cuota por persona | C1 + `employees` / `conta_crm_persona` | Plantilla: desde hoy | No (no hay plantilla histórica fiable) | A / B |
| K2 Devoluciones | GoCardless `conta_gc_cobro` (`estado`, `devuelto_el`) | 06/2026 (6 meses) | **Sí**, con una lectura de 13 meses | A |
| K3 Deuda de más de 60 días | `conta_recibo_control` + `conta_deuda_anterior` | Foto del día | No | A |

**Para que la historia exista desde el primer día hacen falta tres lecturas**, todas
de solo lectura y sobre tablas que ya existen. Las lanza Julio en producción:

1. DiezREC, ejercicios **2024 y 2025** (la misma lectura de hoy, con otro `anio`).
2. GoCardless, **13 meses** de cobros una vez (el lector admite el rango; hoy pide 6).
3. Medir la copia de Bitrix24: qué tipos hay y desde cuándo (§5.3).

### 5.2 El panel del primer año

**Siete cifras con historia real:** C1 (con las altas en su puente), C3, C5, R0,
R2, S1 y K2.

- **Sube** C5, no recurrentes: estaba en «Llegan después» y tiene historia en
  DiezREC.
- **Baja** K3, deuda de más de 60 días: es una foto sin historia. Durante el primer
  año sale como aviso en el cierre y entra al panel cuando haya recibos de Sumied
  con más de 60 días (febrero de 2027).
- **S1** entra aunque no tenga historia: lo que mide es el mes en curso, y es la
  cifra que nunca puede estar en rojo.
- **R0** entra con 12 meses si la contabilidad propia está migrada. Si no, con «año en
  curso» desde el primer cierre.

**El resto va en «Llegan después»**, con fecha y meses acumulados, sin tarjetas vacías:

| Cifra | Aparece | Le falta |
|---|---|---|
| K3 Deuda de más de 60 días | Febrero de 2027 (antes, aviso) | Recibos de Sumied con más de 60 días |
| E2 Cuota por persona | Febrero de 2027 | Plantilla del despacho en `employees` |
| S2 Respuesta · S3 Atrasos | Marzo de 2027 | Tres meses de CRM; S2 antes si la copia de canales abiertos trae historia |
| E1 Carga prevista | Marzo de 2027 | Pesos (fase 1) |
| R1 Trabajo que aporta poco a la estructura | Abril de 2027 («año en curso») | Pesos y volumen (fase 1) y la prueba de sensibilidad por debajo del 15 %; no espera al registro de jornada |
| R3 Extras sin facturar | Abril de 2027 | Marca «se factura aparte» (fase 1) |
| S4 Calidad | Septiembre de 2027 | Causa obligatoria (fase 2) y seis meses de datos |

### 5.3 Consultas para medir la historia (solo lectura, regla 9)

```sql
select ejercicio, count(*), min(fecha_cegid), max(fecha_cegid)
  from public.conta_cegid_factura f join public.company c on c.id = f.company_id
 where c.account_id = $1 group by 1 order by 1;

select min(fecha), max(fecha), count(*) filter (where devuelto_el is not null)
  from public.conta_gc_cobro g join public.company c on c.id = g.company_id
 where c.account_id = $1;

select tipo, count(*), min((n->>'creado')::timestamptz), max(leido_at)
  from public.conta_crm_bitrix_crudo where account_id = $1 group by 1 order by 2 desc;
```

## 6. El cierre mensual (la pieza central)

Día 3 hábil, 7:00 (en diciembre de 2026, el jueves 3: el día de la semana y el día hábil salen del calendario, no se escriben). Una notificación al dueño. Quince minutos, cinco pasos:

0. **El coste del mes**, con dos casillas (personal y estructura). Viene propuesto de
   las nóminas o de la contabilidad propia si están en Sumied.
1. **El mes en cinco líneas**, una por bloque, en frases.
2. **Lo que ha cambiado:** cifras que cambian de color, avisos nuevos y los cinco
   clientes que más han movido la cuota.
3. **Tres decisiones**, por € en juego. Cada botón confirma con contenido (regla 8).
   Las del ejemplo:
   - **«Primera tanda de cuotas: 15 cartas.»**
     - Sale de la propuesta anual única: 89 clientes, +2.910 €/mes (§3.2).
     - La tanda suma +640 €/mes si aceptan todos.
     - Bajas: entre 0,8 y 2,3, con 1,5 de valor central. Ingresos en riesgo entre
       −140 y −405 €/mes (peor caso, −405).
     - Las horas que liberarían (9 a 26 al mes, 17 de central) cuentan desde
       febrero y solo ahorran en los meses por encima del 100 %: abril, julio,
       octubre y enero de 2028. Son unas 68 h: entre 1.300 y 1.630 € a coste de
       personal, y entre 690 y 2.500 € con toda la horquilla, frente a 3.240 € de
       ingresos perdidos.
     - 12 clientes quedan para medir, no para carta.
     - Las tandas siguientes van en los cierres de diciembre y enero.
   - **«Facturar 14 extras de noviembre hechos sin cobrar (1.260 €).»** Abre la lista.
   - **«Enero al 131 % (provisional, falta el BOCM): adelantar preparación y
     reforzar.»**
     - 1.771 h previstas para 1.350 disponibles para clientes: 421 h de más.
     - Plazos, de `conta_crm_plazo` (2027 provisional): el 111 y el 115 del 4T, el 20
       de enero; el 303, el 130, el 390, el 190 y el 180, el lunes 1 de febrero. El 123
       no está en el calendario: se estima por los asientos. Nada de eso se presenta
       en diciembre.
     - Adelantable a diciembre: 190 h de preparación (lista de §3.4). Con eso,
       diciembre queda al 100 % y enero al 117 %.
     - Las 231 h que quedan piden refuerzo o horas extra.
4. **Lo que pasó con las decisiones anteriores.** Cada decisión queda registrada con
   su resultado esperado y se sigue sola:
   - subidas aceptadas, rechazadas y pendientes;
   - bajas de esos clientes a los 6 meses;
   - € de verdad frente a los € esperados.

   Del ejemplo, la tanda de septiembre (8 cartas): 6 aceptadas (+410 €/mes, aplicadas
   en noviembre, que son las «Subidas · 6» del puente de C1), 1 baja (150 €/mes, una
   de las tres bajas de noviembre) y 1 pendiente. Bajas esperadas entre 0,4 y 1,2 (0,8 de
central); reales, 1.
   Así se recalibra la probabilidad de baja de §3.2.

Lo aparcado vuelve el mes siguiente si sigue fuera.

Tablas nuevas, de solo añadir:
- `conta_desp_decision` (mes, tipo, clientes, esperado, estado);
- `conta_desp_decision_cliente` (resultado por cliente: aceptada, rechazada, baja,
  con su fecha).

El cierre revisado congela la foto del mes (`conta_desp_indicador_mes`, fase 2).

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

1. **Medir** con las consultas de §2.5 y §5.3 (volumen por fuente, ejercicios de
   DiezREC, meses de GoCardless, tipos de la copia de Bitrix24).
2. **Tres lecturas de historia**, que lanza Julio: DiezREC 2024 y 2025, y
   GoCardless 13 meses (§5.1). Escriben en tablas que ya existen y no tocan la
   emisión.
3. **Funciones de solo lectura** con filtro `account_id` y el panel del primer año:
   C1 (con su puente), C3, C5, R0 (ingresos; coste a mano o de la contabilidad
   propia), R2 (sin IPC hasta la fase 1: solo «24 meses sin tocar»), S1 y K2. Más los
   avisos de concentración, días de cobro y deuda de más de 60 días.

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

1. **Fichaje completo de contraste**, durante **4 semanas**:
   - **Muestra al azar para ρ:** 12 clientes por cuartil, Q4 incluido, elegidos al
     azar (**n = 48**). ρ se calcula **solo** con ellos. Elegir a mano los peores
     estiraría los extremos e inflaría ρ.
   - **Comprobaciones aparte**, que no entran en ρ:
     - los 15 de la primera tanda: aprobado si al menos 11 siguen por debajo de 75
       con el fichaje;
     - 5 con volumen supuesto, entre ellos Academia Imaginaria, para ver cuánto se
       aparta su volumen real del supuesto.
   - **Quién ficha:** todas las personas que tocan un cliente de la muestra fichan
     todo lo de ese cliente esas 4 semanas. Se excluyen los clientes en los que
     trabajan más de tres personas, y se reponen con otro del mismo cuartil.
   - **Lo que deja fuera esa regla** se mide antes de empezar: clientes con más de
     tres personas distintas en los últimos 3 meses, contando todo el trabajo:
     - CRM: `conta_crm_tarea.creada_por` y `hecha_por`,
       `conta_crm_canal_mensaje.creado_por`;
     - contabilidad, por su empresa (`conta_despacho_empresa`):
       `journal_entry.created_by` y `validated_by`, `customer_invoice.created_by` y
       `supplier_invoice.created_by`.

     En el ejemplo, el 9 % de los clientes y el 17 % del trabajo. **Es un mínimo:**
     los asientos traídos de fuera no tienen autor y los clientes con volumen
     supuesto no aportan personas de la parte contable. Para esos clientes el
     resultado no vale, y el informe lo dice.
   - **Misma ventana:** el reparto se calcula con la actividad de esas 4 semanas y
     se compara con el fichaje de esas 4 semanas, no con 12 meses.
   - **IC95 de Spearman, con Bonett y Wright** (error típico √(1 + ρ²/2) ÷ √(n − 3)):
     con ρ = 0,6, n = 25 da de 0,23 a 0,82; n = 40, de 0,33 a 0,78; **n = 48, de
     0,36 a 0,77**.
   - **Aprobado si ρ ≥ 0,6 y el extremo inferior del IC95 ≥ 0,35** en la muestra al
     azar, y la tanda pasa su comprobación.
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
6. **Un segundo despacho, con los pesos sin ajustar a sus datos.** Se repite el punto 1
   en otro despacho con los pesos por defecto, sin calibrar. Así se ve si los pesos
   generalizan o solo encajan con el primero. Aprobado con ρ ≥ 0,5 sin calibrar y ρ ≥
   0,6 tras un mes de calibración.

---

## 10. La cuenta de la maqueta (noviembre de 2026, todo inventado)

**Supuestos del ejemplo:**
- Comunidad del despacho: Madrid (ES-MD).
- Están hechas las lecturas de DiezREC 2024–2026 y de 13 meses de GoCardless.
- La contabilidad propia del despacho está migrada desde 2023, así que el coste tiene
  historia.
- Las cifras de Servicio, Equipo, R1 y R3 se enseñan con datos de noviembre «como si
  ya existieran», para ver el panel completo. No tienen serie de 12 meses.

### 10.1 Horas

| | |
|---|---|
| Noviembre | 21 laborables − el 2 de noviembre (ES-MD, ya en `tax_holiday`) = 20 días hábiles. Con el 9 de noviembre local (tabla propuesta en §3.4) serían 19 |
| Teóricas | 20 × 8 h × 11,5 personas = 1.840 h |
| Ausencias | 128 h |
| **Registradas** | **1.712 h** |
| Tiempo interno, 20 % | 342 h |
| **A clientes** | **1.370 h** (1.369,6) |
| A clientes, 12 meses | 16.420 h |

### 10.2 Actividad de noviembre (veces × peso)

| Tipo | Veces | Peso | Horas est. | % |
|---|---|---|---|---|
| Factura recibida · OCR revisado | 1.600 | 3 | 80,0 | 6,8 |
| Factura recibida · a mano | 700 | 8 | 93,3 | 8,0 |
| Factura emitida · automática | 1.900 | 0,5 | 15,8 | 1,4 |
| Factura emitida · a mano | 660 | 4 | 44,0 | 3,8 |
| Apunte conciliado automático | 4.650 | 0,3 | 23,3 | 2,0 |
| Apunte o asiento manual | 1.550 | 4 | 103,3 | 8,8 |
| Nómina | 388 | 22 | 142,3 | 12,2 |
| Alta, baja o variación | 41 | 30 | 20,5 | 1,8 |
| 303 · 111 · 115 | 14 · 12 · 3 | 60 · 20 · 15 | 18,8 | 1,6 |
| Tarea con plantilla (470 de 610; 140 en la lista de volumen) | 470 | 52 | 407,3 | 34,8 |
| Tarea sin tipo | 210 | 30 | 105,0 | 9,0 |
| Documento recibido | 1.210 | 2 | 40,3 | 3,4 |
| Mensaje enviado · leído · llamada | 2.450 · 2.930 · 140 | 1 · 0,5 · 5 | 76,9 | 6,6 |
| **Total** | | | **1.170,9** | 100 |

- **Volumen contable:** 522,5 h, el 44,6 %.
- **Factor único de 12 meses:** 16.420 h ÷ 14.278 h de actividad = **1,15**.
- **Diagnóstico del mes:** 1.370 ÷ 1.170,9 = 1,17. Noviembre reparte 1.170,9 × 1,15
  = 1.346,5 h; el 1,7 % de diferencia con 1.370 se compensa en los 12 meses.
- **Propuesta de peso del ejemplo** (§2.7): nómina, fichada en 27 min de mediana con
  40 medidas. (20 × 22 + 40 × 27) ÷ 60 = 25,3, es decir **25 min** (+14 %). El 303
  (62 min con 31 medidas frente a 60) no se propone: cambia menos del 10 %.

### 10.3 Carga (E1)

Horas previstas = estándar planificadas × 1,15. Disponibles para clientes =
disponibles × 0,8.

| Mes | Días hábiles | Disponibles | Para clientes | Estándar planificadas | Previstas | Carga |
|---|---|---|---|---|---|---|
| Nov 2026 | 20 | 1.712 | 1.370 | 1.155 | 1.328 | **97 %** |
| Dic 2026 | 23 − 3 (7, 8 y 25) = 20 | 1.840 − 180 = 1.660 | 1.328 | 993 | 1.142 | **86 %** |
| Ene 2027 (provisional: falta el BOCM) | 21 − 2 (1 y 6) = 19 | 1.748 − 60 = 1.688 | 1.350 | 1.540 | 1.771 | **131 %** |

- **Noviembre:** lo hecho fueron 1.170,9 h estándar, un 1,4 % más de lo planificado.
- **Enero:** 1.771 − 1.350 = **421 h de más**.
- **Adelantar:** 190 h de preparación pasan a diciembre. Diciembre queda en 1.142 +
  190 = 1.332 ÷ 1.328 = 100 %; enero, en (1.771 − 190) ÷ 1.350 = 117 %. Quedan **231 h**
  para refuerzo u horas extra.
- **El gráfico de 12 meses va de diciembre de 2026 a noviembre de 2027**, todo
  previsión: dic 86 %, ene 131 %, feb 84 %, mar 90 %, abr 112 %, may 95 %, jun 99 %, jul
  120 %, ago 62 %, sep 82 %, oct 110 %, nov 2027 95 %. Noviembre de 2026 (97 %) ya ha
  pasado y no sale en el gráfico.

### 10.4 Dinero (12 meses móviles, de diciembre de 2025 a noviembre de 2026)

| | |
|---|---|
| Ingresos recurrentes facturados | 571.300 € (conciliación debajo) |
| No recurrentes | 63.400 € (renta 41.200 + extras 22.200) = 10,0 % |
| **Ingresos** | **634.700 €** |
| Coste | 478.900 € (personal 392.300 + estructura 86.600) |
| **Margen** | **155.800 € = 24,5 %**: ámbar (objetivo 25 %; ámbar del 20 al 25) |
| €/h del despacho | 634.700 ÷ 16.420 = **38,65 → 38,7** |
| Coste por hora | 478.900 ÷ 16.420 = 29,17 → 29,2 |
| Objetivo de €/h | 29,17 ÷ 0,75 = **38,89 → 38,9**; el despacho está un **0,6 %** por debajo |
| Índice de coste | coste ÷ ingresos = **75** (75,45) |

**Conciliación de los ingresos recurrentes con la serie de C1:**
- Σ de C1 a fin de mes, de diciembre de 2025 a noviembre de 2026: 44.980 + 45.300 +
  45.620 + 45.800 + 46.140 + 46.350 + 46.600 + 47.100 + 47.520 + 47.800 + 48.045 +
  48.920 = **560.175 €**.
- \+ Parte variable por trabajador (`conta_paquete.exceso_por_trabajador` y líneas
  `por_empleado`), que C1 no cuenta porque C1 es la cuota fija: **8.265 €**.
- \+ Cuotas del mes de baja, que se cobran enteras (`conta_linea.hasta` incluido)
  pero ya no están en C1 a fin de mes: **2.860 €**.
- = **571.300 €**. La diferencia, 11.120 € (1,9 %), queda explicada.

**Personal dedicado y estructura:**
- Personal dedicado a clientes: 392.300 × 0,8 = 313.840 €.
- Índice de personal dedicado = 313.840 ÷ 634.700 = **49** (49,4).
- Margen sobre personal dedicado = 634.700 − 313.840 = **320.860 € (50,6 %)**.
- Margen completo, 155.800 € (24,5 %).

**Noviembre solo:**
- Ingresos: 48.920 + 2.150 de extras = 51.070 €.
- Coste: 33.350 + 7.400 = 40.750 €.
- Margen: 10.320 € (20,2 %).

### 10.5 Clientes

**Cuartiles** (53 clientes cada uno):

| | Q1 | Q2 | Q3 | Q4 |
|---|---|---|---|---|
| Trabajo | 12 % | 21 % | 29 % | **38 %** |
| Ingresos | 31 % | 26 % | 22 % | **21 %** |

Índice medio de Q4 = 21 ÷ 38 × 100 = 55.

**R1:** por debajo de 75 están los 53 de Q4 y 8 de Q3: **61 clientes, con el 42 % del
trabajo y el 24 % de los ingresos** (índice del grupo 57). Rojo: el objetivo es ≤ 20 %
y el rojo empieza en el 30 %.
- De ellos, por debajo de 49 (no cubren ni el personal que se les dedica): **14
  clientes, con el 10 % del trabajo y el 4,1 % de los ingresos** (índice del grupo 41).
  - Los siete de la tabla suman el 6,17 % del trabajo y el 2,28 % de los ingresos.
  - Los otros siete, con índices de 46 a 49, suman el 3,83 % y el 1,82 % (índice 47,5).
- Con la plantilla fija, perder a cualquiera de los 61 bajaría el margen. El índice
  decide qué subir, no a quién soltar.

**Los siete peores** (horas de 12 meses = ingresos ÷ (índice × 38,654 €/h)):

| Cliente | Ingresos 12 m | Horas 12 m | % trabajo · % ingresos | Índice | Propuesta (tope 25 %) |
|---|---|---|---|---|---|
| Taller Ficticio Uno | 2.160 € | 200 | 1,22 · 0,34 | 28 | +45 €/mes (de 180) |
| Bodega Modelo Dos | 2.520 € | 198 | 1,21 · 0,40 | 33 | +50 €/mes (de 210) |
| Estudio Prueba Tres | 1.140 € | 82 | 0,50 · 0,18 | 36 | +20 €/mes (de 95) |
| Comercial Supuesta | 2.880 € | 191 | 1,16 · 0,45 | 39 | +60 €/mes (de 240) |
| Academia Imaginaria (volumen supuesto) | 1.920 € | 121 | 0,74 · 0,30 | 41 | Medir: pedir la contabilidad |
| Panadería Ejemplo | 1.560 € | 92 | 0,56 · 0,25 | 44 | +30 €/mes (de 130) |
| Reformas Muestra | 2.280 € | 128 | 0,78 · 0,36 | 46 | +45 €/mes (de 190) |

**Sensibilidad:**
- Ruido 11 % (percentil 90, 14 %); escenario A 13 %; escenario B 12 %. Los tres por
  debajo del 15 %: el orden se enseña.
- 54 de los 61 son estables y 7 inestables.
- 6 llevan volumen supuesto (5 entre los estables y 1 entre los inestables); con
  ±50 %, solo 2 de los 6 siguen bajo 75 en los dos extremos.
- **Aptos para carta por reparto: 49. A medir: 12.**
- De los siete de la tabla, seis son aptos. Academia Imaginaria lleva volumen
  supuesto: su acción es «medir», no carta.

**Volumen supuesto:** 48 de 212 clientes, el 22,6 %. Pasa del 20 %, así que lleva marca.

### 10.6 Resto de cifras

| Cifra | Cuenta |
|---|---|
| C1 | 48.920 €/mes. Puente: +1.240 (4 altas) + 410 (6 subidas) − 95 (1 bajada) − 680 (3 bajas: 310 + 150 + 220) = **+875 €**. Frente a octubre (48.045): +1,8 %. Frente a noviembre de 2025 (44.710): +4.210 €, +9,4 % |
| C3 | 8,1 % de los clientes; 6,9 % de la cuota. −0,3 pp frente a octubre y −2,4 pp frente a noviembre de 2025 |
| C5 | 63.400 € = 10,0 % de los ingresos. Serie de 12 meses móviles: noviembre de 2025, 58.500 € (+4.900 €); octubre de 2026, 63.100 € (+300 €). En noviembre entraron 2.150 € de extras |
| R0 | 24,5 %; −0,2 pp frente a octubre; −0,3 pp frente a noviembre de 2025 |
| R2 | 71 de 212 = 33 % (rojo: objetivo < 10 %, rojo > 20 %). 14.200 €/mes afectados × 5,8 % = 820 €/mes = **9.840 €/año**. Serie desde enero de 2026: es el primer mes con 24 meses de DiezREC detrás |
| Propuesta anual (R1 + R2) | 49 aptos por reparto + 40 solo por IPC (35 solo en R2 + 5 a medir que están en R2) = **89 clientes**. +2.450 + 460 = **+2.910 €/mes**. 12 a medir |
| Tanda 1 | 15 cartas, todas de más del 10 %: +640 €/mes. Bajas 15 × (5–15 %) = **0,8–2,3** (1,5 central). Ingresos en riesgo, con 180 € de cuota media: −140 a **−405** (peor caso), −270 central. Horas: 11,6 h/mes por cliente → 9–26 h (**17** central), **desde febrero**. Solo ahorran en los meses por encima del 100 % de febrero de 2027 a enero de 2028 (abril, julio, octubre y enero): 4 × 17 = **68 h** (36–104). A coste de personal, 392.300 ÷ 20.525 = 19,1 €/h (hasta 24 €/h): **1.300 a 1.630 €** (horquilla completa, 36 × 19,1 = 690 a 104 × 24 = 2.500 €), frente a 270 × 12 = 3.240 € de ingresos |
| Tanda de septiembre | 8 cartas: 6 aceptadas (+410 €/mes), 1 baja (150 €/mes), 1 pendiente; esperadas 0,4–1,2 (0,8 central), reales 1 |
| R3 | 2.150 ÷ (2.150 + 1.260) = **63 %** (rojo por debajo del 75 %) |
| S1 | 28 de 29 con CSV en plazo; 1 sin CSV: ámbar. Sin comparación: `tax_return` empieza el 22/11 |
| S2 | 91 % (objetivo ≥ 90 %) |
| S3 | 31 de 774 = 4 % (objetivo < 5 %) |
| S4 | 3 en 1.912 presentaciones = 0,16 por 100: **ámbar** (objetivo 0; ámbar hasta 0,25) |
| E1 | 131 % (enero) |
| E2 | 48.920 × 12 ÷ 11,5 = **51.050 €** (referencia 50.000; ámbar por debajo de 40.000) |
| K2 | 9 recibos, 1.270 € de 48.845 € cargados = 2,6 % (ámbar: 2–4 %). +1,2 pp frente a octubre; +0,8 pp frente a noviembre de 2025 |
| K3 | 2.940 € en 5 clientes, 2 suspendidos; el umbral es el 1 % de C1 × 12 = 5.870 €: en objetivo. El primer año, aviso |
| Avisos | Días de cobro 7; mayor cliente 3,2 % de C1 |
| Extras de octubre (seguimiento) | 11 sin facturar: 9 facturados después (820 €) y 2 descartados por estar en la cuota |
| Altas y bajas del cierre | Mayor alta 420 ÷ 48.045 = +0,9 %; mayor baja 310 ÷ 48.045 = −0,6 % |

## 10 quater. Comprobación de cada pantalla contra el §10 (v2.6.1)

Hecha a mano sobre las 20 capturas de la v2.6 (ordenador y móvil, claro y oscuro). Los
números son los mismos en las cuatro variantes de cada pantalla. En móvil se ocultan
columnas, pero no cambia ningún valor: en el detalle, el índice y el % pasan bajo el
nombre del cliente.

| Pantalla | Número | Valor | Origen |
|---|---|---|---|
| Panel · primer año | Cuota | 48.920 €/mes; +875 € (+1,8 %, desde 48.045); +4.210 € (+9,4 %); ≥ +8 % al año | §10.6 C1 |
| | Puente | +1.240 · +410 · −95 · −680 = +875 | §10.6 C1 |
| | Pérdida de clientes | 8,1 % (6,9 %); −0,3 pp; −2,4 pp; ≤ 10 % | §10.6 C3 |
| | No recurrentes | 63.400 € (10,0 %); +300 €; +4.900 €; < 25 % | §10.6 C5 |
| | Margen | 24,5 % (155.800 €; nov 20,2 %); −0,2 pp; −0,3 pp; vigilar · 25 % | §10.4 |
| | Cuotas sin revisar | 71 · 33 %; 9.840 €/año; serie de 11 puntos desde ene-26; fuera · < 10 % | §10.6 R2 |
| | Plazos | 28 de 29; sin serie; vigilar · 29 de 29 | §10.6 S1 |
| | Devoluciones | 2,6 %; 9 · 1.270 €; +1,2 pp; +0,8 pp; vigilar · < 2 % | §10.6 K2 |
| | Llegan después | K3 feb · E2 feb · S2/S3 mar · E1 mar · R1 abr · R3 abr · S4 sep | §5.2 |
| Panel · completo | Margen (cabecera) | 155.800 € · 24,5 %; sobre personal dedicado 50,6 %; 634.700 − 392.300 − 86.600 | §10.4 |
| | Recuento por bloque | Crecimiento: todo en objetivo · Rentabilidad: 3 fuera · Servicio: 2 vigilar · Equipo y caja: 1 fuera · 1 vigilar | §10.6 |
| | Aporta poco a la estructura | 42 %; 61 · 24 %; 14 por debajo de 49; fuera · ≤ 20 % | §10.5 |
| | Extras | 63 %; 14 · 1.260 €; fuera · ≥ 90 % | §10.6 R3 |
| | Servicio | 91 % (≥ 90) · 4 % (31 de 774) · 0,16 (vigilar · objetivo 0) | §10.6 |
| | Carga | 131 % (provisional); 1.771 h para 1.350; dic 86 % · feb 84 %; 190 h adelantables | §10.3 |
| | Cuota por persona · Deuda | 51.050 € · 2.940 € (5 · 2; < 5.870 €) | §10.6 |
| Detalle | Cabecera | 42 %; 61 · 24 %; 14 < 49 (10 % · 4,1 %); €/h 38,7 (R) · 38,9 · 29,2 | §10.4, §10.5 |
| | Cuartiles | 12/31 · 21/26 · 29/22 · 38/21 | §10.5 |
| | Banda | ruido 11 %; escenarios 13 % y 12 %; 48 de 212 = 23 %; 49 aptos · 12 a medir | §10.5 |
| | Siete peores | índices 28 · 33 · 36 · 39 · 41 · 44 · 46; horas 200 · 198 · 82 · 191 · 121 · 92 · 128; propuestas cambiar de paquete +45 · +50 · +20 · +60 · medir · +30 · +45 (también en móvil) | §10.5 |
| Cierre | Cabecera | jueves 3 de diciembre, 3.<sup>er</sup> día hábil | §6 |
| | Cinco líneas | 48.920 (+875); 8,1 %; 24,5 % (50,6 % sobre personal dedicado); 42 %; 71 (9.840 €); 28 de 29; 131 % (19 días, provisional); 51.050 €; 2,6 %; 2.940 € | §10 |
| | Decisión 1 | 89 clientes (49 + 40); +2.910 €/mes; tanda 15: +640; bajas 0,8–2,3; −270 (peor −405); horas desde febrero, ahorran solo en abr/jul/oct/ene: 68 h (1.300–1.630 €; horquilla 690–2.500 €) frente a 3.240 €; 12 a medir | §10.6 |
| | Decisión 2 | 14 · 1.260 € · 63 % | §10.6 R3 |
| | Decisión 3 | 131 % provisional; 1.771 / 1.350; 421 h; plazos de `conta_crm_plazo`: 20 de enero (111, 115) y 1 de febrero (303, 130, 390, 190, 180); el 123 fuera del calendario, estimado por los asientos; 190 h → dic 100 %, ene 117 %; 231 h | §10.3, §3.4 |
| | Seguimiento | Sept.: 8 · 6 (+410) · 1 (150) · 1; esperadas 0,4–1,2; oct.: 11 · 9 (820 €) · 2 | §10.6 |
| Tiempo y costes | Cascada | 1.712 − 342 = 1.370; 1.171 h est.; factor 1,15 (nov 1,17) | §10.1, §10.2 |
| | Ajustes | 20 % · 25 % (38,9) · 478.900 € · 48 clientes (23 %) | §10.4, §10.5 |
| | Pesos | 17 filas; total 1.170,9; nómina 27 min (40) → 25 | §10.2 |
| | Carga | dic 2026 – nov 2027: 86 · 131 · 84 · 90 · 112 · 95 · 99 · 120 · 62 · 82 · 110 · 95; 2027 provisional | §10.3 |

## 10 bis. De cada fórmula, su tabla

| Cifra | Numerador | Denominador | Tablas |
|---|---|---|---|
| C1 | Σ cuota vigente | — | `conta_linea`, `conta_tarifa`, `conta_precio`; contraste `conta_crm_cliente_estado.cobro_al_mes`; antes, `conta_cegid_factura` (001) |
| C3 | Clientes con cuota hace 12 meses sin cuota hoy | Clientes con cuota hace 12 meses | `conta_linea` (`desde/hasta`), `conta_cliente_union`; antes, DiezREC |
| C5 | Extras + sueltos + renta, 12 meses | Ingresos de 12 meses | `conta_cargo_extra`, `conta_linea.tipo='suelto'`, `customer_invoice`; antes, DiezREC (`extraordinario`, 002) |
| R0 | Ingresos − personal − estructura | Ingresos | Ingresos como C1+C5; `conta_desp_coste_mes` (nueva) o `payroll_cost` / grupos 62 y 64 de `journal_entry` propios |
| R1 | Horas de clientes con índice < índice de coste | Horas a clientes | `clock_entries` → reparto (§2) sobre `journal_entry`, `customer_invoice`, `supplier_invoice`, `payroll_cost`, `tax_return`, `conta_crm_tarea`, `conta_crm_canal_mensaje`, `conta_crm_archivo` |
| R2 | Clientes sin revisar en 24 meses o bajo el IPC | Clientes con cuota | `conta_cambio_precios(_linea)`, `conta_tarifa.desde`, `conta_precio.desde`, `conta_linea.importe_propio`; `conta_desp_ipc` (nueva) |
| R3 | Extras facturados | Extras hechos | Plantilla marcada (nueva), `conta_crm_tarea`, `conta_cargo_extra` |
| S1 | Presentaciones con `filed_at` ≤ `due_date` y `aeat_csv` | Presentaciones que vencen | `tax_return`; renta: `conta_renta_declaracion` |
| S2 | Entradas con respuesta humana ≤ 1 día hábil | Entradas de clientes | `conta_crm_actividad`, `conta_crm_canal_mensaje`, `conta_crm_horario` |
| S3 | Tareas abiertas vencidas | Tareas abiertas | `conta_crm_tarea` |
| S4 | Incidencias con causa «despacho» | Presentaciones ÷ 100 | `tax_return.kind`, `conta_renta_declaracion.estado`, `conta_cyn_notificacion` + causa (nueva) |
| E1 | Horas estándar planificadas × factor | Horas disponibles × (1 − interno) | `tax_obligation`, `conta_crm_cliente_modelo`, `conta_crm_plazo_aeat`, volumen (§2.5), `employees.weekly_hours`, `conta_crm_ausencia` |
| E2 | C1 × 12 | Personas equivalentes | `employees.weekly_hours` o `conta_crm_horario` |
| K2 | Cuota devuelta | Cuota cargada | `conta_recibo` (`estado`, `cobrar_cent`); contraste `conta_gc_cobro` |
| K3 | Deuda viva con recibo > 60 días | — | `conta_recibo_control`, `conta_deuda_anterior`, `conta_cliente_suspension` |

## 10 ter. Cómo cada cifra podría llevar a una mala decisión

| Cifra | La mala decisión | Lo que lo impide |
|---|---|---|
| C1 | Celebrar el crecimiento con altas que entran baratas | El puente separa altas, subidas y bajas, y cada alta enseña su índice a los 6 meses |
| C3 | Tratar igual una baja por cierre del negocio que una que se va a la competencia | Motivo de baja obligatorio (fase 2); la cifra separa «evitables» |
| C5 | Depender de la campaña de renta y leerlo como crecimiento | > 25 % de los ingresos avisa de dependencia; C1 es la protagonista, no C5 |
| R0 | Coste del mes olvidado o mal puesto, y el margen se dispara | El cierre no se marca revisado sin coste; un salto de más del 15 % frente a la media pide confirmación |
| R1 | Subir o echar a un cliente por un peso mal puesto | Orden «provisional» hasta validar (§9); nunca un €/h por cliente; con «volumen supuesto», marca; el motivo enseña el volumen real |
| R1 | Que el tiempo interno mal estimado cambie la lista | El interno cambia el nivel, no el orden: los clientes se ordenan igual con un 15 % o un 25 % |
| R2 | Subir el IPC a un cliente en riesgo y perderlo | La propuesta excluye a los «clientes en riesgo» (devoluciones, quejas, suspensión) y ordena por índice: primero los de Q3 y Q4 |
| R3 | Facturar lo que el contrato sí incluía | Solo cuentan las plantillas marcadas por el despacho; cada extra se revisa antes del cargo |
| S1 | Dar por presentado lo que solo está marcado | Sin CSV no cuenta como en plazo (ámbar) |
| S2 | Responder «recibido» para cumplir el día | Las respuestas automáticas y las de plantilla de acuse no cuentan; se cuenta la primera respuesta humana |
| S3 | Mover fechas de vencimiento para bajar el atraso | Los cambios de `vence_at` después de vencer se cuentan aparte y salen en el detalle |
| S4 | Que nadie marque «error del despacho» | La causa la pone quien cierra la notificación y el dueño ve las que tienen causa «otro» |
| E1 | Contratar por un pico de enero que se puede adelantar | La vista de 12 meses enseña que el pico es de temporada; la decisión propuesta es adelantar antes que contratar |
| E2 | Leerlo como productividad personal | Solo despacho; nunca por persona |
| K2 | Perseguir a un cliente por un fallo del banco | El motivo de la devolución (`motivo_devolucion`) se ve, y la primera devolución no genera acción |
| K3 | Suspender a un cliente con un pago en curso | Enlaza a la cobranza, que ya cruza promesas y pagos en curso |

## 11. Revisión premium de la v2

| Pregunta | Panel del primer año | Panel completo | Detalle | Cierre | Reparto |
|---|---|---|---|---|---|
| ¿Se distingue cada sección? | Siete cifras arriba; «Llegan después» aparte y en gris | Cinco bloques | Cuartiles, después la lista | Pasos 0 a 3 numerados | Cascada de horas, después pesos |
| ¿Hay una protagonista? | La cuota, con su puente | La cuota | «42 % del trabajo aporta poco a la estructura» | Las tres decisiones (bloque con acento) | 1.712 → 1.370 h |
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
