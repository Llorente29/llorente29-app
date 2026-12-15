## C06b · 16/10/2026 — APARCADO: el IGIC en el cierre del día (propuesta, sin construir)

> Aparcado por Julio el 16/10. **Fuentes sin cotejar:** la red del entorno de
> trabajo bloqueaba BOE, BOC, ICAC, Agencia Tributaria Canaria, DGT y EUR-Lex
> (403). Lo de abajo sale de resúmenes que las citan; antes de construir se
> abren las fuentes.

**El fallo, de verdad (no de la semilla):** la propuesta de ventas del día
(`conta_propuesta_ventas_unidad`, CTE `tipo`) solo busca tipos con
`tax_system = 'iva'`. Una empresa de Canarias no tiene asiento de ventas nunca:
«Falta el IVA de tus ventas…». Lo saca el agente «libro» como día sin asiento
en la empresa B de staging (Cocina de Prueba Sur, Canarias).

**Lo que ya hay:** los tipos de IGIC existen en producción (0, 3, 5, 7, 9,5,
15 y 20 %), y la empresa B tiene sus 477/472 enlazadas a cada tipo. Sus
nombres dicen «IVA repercutido X %» y la del 9,5 % sale «IVA repercutido 95 %»
(47700095): viene del alta del plan.

**La norma (sin cotejar):**
- Tipos: Decreto Legislativo 1/2025, de 13 de octubre (texto refundido del
  IGIC y el AIEM, en vigor desde el 21/10/2025; sustituye a la Ley 4/2012),
  arts. 32–41.
- Consumo en el local: servicio de restauración, tipo general del 7 %
  (consulta ATC 2279/2025, por resumen).
- Para llevar y a domicilio: la ATC lo trata como entrega de bienes, con el
  tipo de cada producto (0, 3 o 7 %). Una consulta citada en prensa pone la
  comida a domicilio al 3 %. Falta el texto de los arts. 32–34.
- Asiento resumen: Decreto 268/2011, art. 50.4. En una versión de 2013 exigía
  el mismo tipo en cada resumen; no se ha visto si sigue.
- Plataforma en nombre propio: el equivalente IGIC del art. 11.Dos.15.º / 8.Dos.6.º
  LIVA. La comisión de una plataforma peninsular sin establecimiento en
  Canarias va por inversión del sujeto pasivo (Ley 20/1991, art. 19.1.2.º).
- Modelos: 420 (trimestral) y 425 (anual), ante la ATC; no 303 ni 390.
- Sin recargo de equivalencia; el régimen de comerciante minorista no encaja
  con restauración.

**Propuesta:**
1. El tipo de las ventas del día sale del impuesto del territorio de la empresa:
   `tax_system = 'igic'` cuando `tax_territory = 'canarias'`.
2. Las citas de la propuesta pasan a ser las del IGIC.
3. Subcuentas «IGIC repercutido X %» / «IGIC soportado X %», y arreglar el
   nombre de la del 9,5 %.
4. Modelos 420/425 en lugar de 303/390.
5. **Decide Julio:** si lo que va a domicilio lleva el tipo de cada producto,
   un pedido puede llevar varios tipos y el asiento se parte por tipo (lo que
   el modelo de hoy no hace). Si es un tipo fijo de ventas por empresa, como
   en el IVA, el cambio es pequeño.

No se ha cambiado la semilla para esconderlo: el rojo del día sin asiento de la
empresa B sigue siendo de verdad hasta que esto se construya.

---

## C06b · 16/10/2026 — DISEÑO: las promociones en el asiento de ventas del día (sin construir)

> Aprobado por Julio el 16/10. Diseño, sin código: la construcción, con su
> tanda y su PR, es la tarea siguiente. Cifras medidas en producción en solo
> lectura el 16/10, solo Foodint (`account_id 51ad1792…`).

**Lo aprobado:**
- La venta **bruta** (precio de carta), en la subcuenta de ventas de su marca (7000000x).
- La **promoción**, en una subcuenta propia del grupo 70 que **resta** (saldo deudor), una por plataforma.
- El **IVA sobre lo que paga el cliente** (Ley 37/1992, art. 78.Tres.2.º: el descuento concedido en la operación no forma parte de la base).
- **Solo lo que entre desde ahora.** Lo validado y enviado a Diez no se toca.

### El asiento del día, con un ejemplo inventado

Marca de Prueba, Uber Eats, un día, dos pedidos:
- Pedido 1: carta 20,00 €, sin promoción. Paga 20,00 €.
- Pedido 2: carta 30,00 €, promoción de la marca de 10,00 € (2×1). Paga 20,00 €.

El cliente paga 40,00 €, IVA dentro al 10 %: base 36,36 y cuota 3,64. La carta, 50,00 €, tiene una base de 45,45. La promoción en base es la diferencia, 45,45 − 36,36 = 9,09, así que el asiento siempre cuadra al céntimo.

| Cuenta | Concepto | Debe | Haber |
|---|---|---|---|
| 430000xx | Cobra Uber Eats | 40,00 | |
| **70009001** | **Promociones Uber Eats** | **9,09** | |
| 7000000x | Ventas Marca de Prueba (carta) | | 45,45 |
| 47700010 | IVA repercutido 10 % · base 36,36 · 2 facturas | | 3,64 |
| | **Total** | **49,09** | **49,09** |

- **El 430** sigue siendo lo que paga el cliente, como hoy.
- **El IVA** va sobre la base neta, y la regla del céntimo se mide sobre esa base.
- **La factura simplificada** de cada pedido es por lo que paga el cliente; el resumen del día lleva esa base.
- **La «Base calculada»** (pedido sin base) se sigue deduciendo del total al tipo de las ventas. La carta se calcula igual: el total más el descuento.

### Las subcuentas nuevas (Julio las crea también en Diez antes del primer envío)

| Número | Nombre | Cuelga de |
|---|---|---|
| **70009001** | PROMOCIONES UBER EATS | 700 Ventas de mercaderías |
| **70009002** | PROMOCIONES GLOVO | 700 |
| **70009003** | PROMOCIONES JUST EAT | 700 |

**Ya creadas en Diez por Julio (16/10).** En la construcción se crean también en el plan de Foodint en Folvy, dentro de la tanda, con esos mismos números y nombres.

- **Por qué en la 700 y no en otra del grupo 70:**
  - La 706 es solo el pronto pago, la 708 las devoluciones y la 709 los rappels por volumen; una promoción no es ninguna de las tres.
  - Colgadas de la 700, con saldo deudor, restan en la misma línea de la cifra de negocios.
- **Los números están libres en Foodint:** las de marca van de 70000001 a 70000011, sin huecos de 7000900x.
- **En Folvy:** las tres se enlazan a su canal (como la 430 de cada plataforma). Si una plataforma no tiene la suya, el asiento sale en «duda» con «Mira esto» y no se valida, igual que la subcuenta de marca.

### De dónde sale el importe de la promoción, y si hoy llega

**Por pedido (lo que usa el asiento del día):** `sale.discount_amount`. Viene de HubRise (`discounts[].price_off`) y **hoy llega** en las tres plataformas.

| Pedidos de octubre, marcas propias (del 01 al 15/10) | Pedidos | Con descuento | Descuento (IVA dentro) |
|---|---|---|---|
| Uber Eats (HubRise) | 279 | 249 | 4.434,57 € |
| Glovo (HubRise) | 240 | 194 | 2.564,68 € |
| Just Eat (HubRise) | 7 | 2 | 11,28 € |

- **Lo que no llega por pedido: quién lo paga.** HubRise dice el importe («Discount», `pricing_effect: price_off`), pero no si lo paga la marca o la plataforma.
- **Glovo:** el `total` del pedido incluye los cargos al cliente (envío), así que la carta no es total + descuento. Es la suma de las líneas.
  - Ejemplo real medido: líneas 27,80, descuento 8,34 y total 23,96. La diferencia son 4,50 € de cargos.
  - **Esto hay que resolverlo al construir:** cómo van esos cargos hoy en el asiento del día.

**Quién la paga (lo dice la liquidación de cada plataforma, no el pedido):**
- **Uber Eats:** el «Resumen de pagos» semanal por marca × local trae «Promociones en artículos», que paga la marca.
  - Lo lee la rama de A `conta/d01-liquidaciones-uber` (#204), columna `channel_settlement.item_promotions`.
  - **Hoy no llega a producción:** la columna no existe aún, el #204 no está aplicado.
- **Glovo:** la liquidación CSV trae `promo_product` («promociones a tu cargo»), `promo_flash` y `offer_flash_credit` (lo que Glovo pone de la flash).
  - Hay liquidaciones importadas hasta junio.
  - **De octubre, ninguna.**
- **Just Eat:** su CSV no trae columna de promociones (0 en las 53 importadas). **No llega.**

**Propuesta para el asiento del día (lo decide Julio al construir):**
- Toma el descuento del pedido como promoción de la marca, que es el caso de «Promociones en artículos».
- La liquidación lo contrasta después. Si la plataforma dice que pagó ella parte de un descuento, esa parte no es menos venta: es cobro de la plataforma, y se ajusta contra su 430 al liquidar.

### Asientos abiertos afectados

- **Ninguno del día.** Los 59 asientos de ventas de octubre (del 01 al 15/10) están **validados**: 526 pedidos, 445 con descuento y 7.010,53 € de descuento. Por lo aprobado, se quedan con la venta neta.
- **Los 7 propuestos que hay son de banco:** no los toca.
- **A coordinar con A (#204):** su liquidación de Uber deja «Promociones en artículos» **apartada en la 430**. Con este diseño, la promoción de la marca ya queda contabilizada el día de la venta, y el 430 de ese día es lo que paga el cliente. Al cuadrar la liquidación no debe volver a restarse ni quedar como pendiente: es un contraste. Si no, saldría dos veces.

### La parte que paga la plataforma: asiento de ajuste (Julio, 16/10)

**El principio:** lo que la plataforma pone de una promoción es **contraprestación de un tercero**, así que es venta con su IVA (Ley 37/1992, art. 78.Uno: la base es la contraprestación «procedente del destinatario o de terceras personas»).

- El asiento del día resta el descuento entero en la 7000900x, como si lo pagara la marca.
- Cuando la liquidación dice que la plataforma pagó X de esos descuentos, se devuelve: menos promoción y más IVA.

| Cuenta | Debe | Haber |
|---|---|---|
| 430 de la plataforma | X | |
| 7000900x Promociones de esa plataforma | | X ÷ 1,10 |
| 47700010 IVA repercutido 10 % (base X ÷ 1,10) | | su IVA |

**Ejemplo inventado.** La liquidación de Glovo de la semana dice que de las promociones de la Marca de Prueba Glovo pagó 5,50 €.

| Cuenta | Concepto | Debe | Haber |
|---|---|---|---|
| 430000xx | Glovo paga su parte de las promociones | 5,50 | |
| 70009002 | Promociones Glovo | | 5,00 |
| 47700010 | IVA repercutido 10 % · base 5,00 | | 0,50 |
| | **Total** | **5,50** | **5,50** |

- **La base** es X ÷ 1,10 al céntimo, y la cuota la diferencia, para que cuadre siempre. La cuota cumple la regla del IVA con su céntimo.
- **El tipo** es el de las ventas del día (10 %). Si una plataforma pagara promociones de algo al 21 %, el ajuste se partiría por tipo como el asiento del día.
- **Queda por decidir al construir:**
  - la fecha y la serie del ajuste: la de la liquidación, en la serie de ventas;
  - si en el libro registro va como un resumen más o como rectificación de los resúmenes de esos días.
  - Lo segundo no está cotejado con el Reglamento de facturación: se mira antes de construir.

### La regla para la liquidación de Uber (para A, #204)

**«Promociones en artículos» ya está en el asiento del día.** La liquidación de Uber **solo la contrasta** y **ajusta la parte de la plataforma**:

1. **No** se vuelve a restar de la venta ni se apunta como gasto.
2. **No** queda apartada como pendiente en la 430: el asiento del día ya puso en la 430 lo que paga el cliente, con la promoción descontada.
3. **Se contrasta:** las promociones de la marca × local de esa semana, según los pedidos (suma de `sale.discount_amount` de sus asientos del día), contra «Promociones en artículos» de la liquidación.
   - **Igual al céntimo:** contrastada, nada que apuntar.
   - **La liquidación dice menos de lo que restaron los pedidos:** la diferencia la pagó Uber, y va con el **asiento de ajuste** de arriba (Debe 430 de Uber, Haber 70009001 y 477).
   - **La liquidación dice más:** se dice como «Mira esto» y no se apunta solo.

### Cargos al cliente (envío, pedido pequeño): medido el 16/10 y decidido por Julio

Pedidos de marcas propias de octubre (del 01 al 15/10, 526 pedidos, todos de HubRise). Los cargos van en `raw_tab.charges` de HubRise.

- **`sale.dispatch_mode`** vale «auto» en los 526 y no dice quién reparte.
- **Quién repartió cada pedido** lo dice su **`sale.service_type`**, que pone al entrar el disparador del R02 con `resolve_delivery_by` (la pantalla «Quién reparte»): `own_delivery` es reparto propio, con Catcher; `platform_delivery` es el rider de la plataforma.

> **Corrección (16/10).** La primera medida decía «18 pedidos sin política».
> Estaba mal: las celdas generales de «Quién reparte» llevan el local
> `00000000-0000-0000-0000-000000000000`, no `null`, y la consulta solo miraba
> `null`. Con `resolve_delivery_by`, que es la resolución que usa todo lo
> demás, los 526 pedidos de octubre tienen su celda (manual o migrada). En 90
> días son 2.423 pedidos en 35 combinaciones marca × plataforma × local, y
> **ninguna sale por defecto**.

| Plataforma | Repartió (guardado en el pedido) | Pedidos | Con envío | Envío | Con pedido pequeño | Pedido pequeño |
|---|---|---|---|---|---|---|
| Glovo | propio | 153 | 152 | 684,00 € | 13 | 39,00 € |
| Glovo | plataforma | 87 | **5** | **22,50 €** | 1 | 3,00 € |
| Uber Eats | propio | 123 | 97 | 403,43 € | 0 | — |
| Uber Eats | plataforma | 155 | **3** | **10,97 €** | 0 | — |
| Uber Eats | recogida | 1 | 0 | — | 0 | — |
| Just Eat | propio | 7 | 7 | 20,93 € | 0 | — |
| **Total** | | **526** | **264** | **1.141,83 €** | **14** | **42,00 €** |

- **Casi todo el envío es de reparto propio.** Hay **8 pedidos con envío que repartió la plataforma**, que suman 33,47 €: eso es lo que irá a «Por aclarar», abajo.
- **27 pedidos de reparto propio sin envío** (1 de Glovo y 26 de Uber): envío gratis para el cliente. No hay nada que apuntar.
- **La celda de hoy no siempre es la del día del pedido:** 30 pedidos de octubre tienen hoy una celda distinta de lo que guardaron al entrar. Manda lo guardado, que es lo que pasó ese día.
- **En los 59 asientos validados de octubre** los 1.183,83 € de cargos (envío + pedido pequeño) están **dentro de la venta**:
  - van en la 7000000x de su marca, con IVA al 10 %;
  - los 526 pedidos llevan «Base calculada», porque HubRise no trae la base, y se calcula del total, cargos incluidos, al tipo de las ventas;
  - el 430 de los 59 suma 12.504,56 €, exactamente la suma de los totales de sus pedidos.

**Lo que decidió Julio (16/10):**
1. Cuando reparte Catcher, **el envío es del restaurante**: la plataforma se lo pasa en la liquidación.
2. El envío va a **una subcuenta propia, «Envíos cobrados», con su local**, para compararlo con lo que factura Catcher.
3. El **pedido pequeño** de Glovo también es del restaurante y **se queda dentro de la venta de la marca**, como hoy: es un recargo sobre el precio.

### La construcción: el asiento del día con promociones y envíos

**La subcuenta nueva de envíos (Julio la crea en Diez antes del primer envío):**

| Número | Nombre | Cuelga de |
|---|---|---|
| **70500001** | ENVÍOS COBRADOS | 705 Prestaciones de servicios |

- **Por qué la 705 y no la 759 (ingresos por servicios diversos):**
  - El envío al cliente es parte de la actividad ordinaria, que es vender comida a domicilio. Va, por tanto, en el **importe neto de la cifra de negocios**, y ahí la cuenta de servicios es la 705.
  - La 759 es para ingresos accesorios ajenos a la actividad y saldría fuera de la cifra de negocios.
  - **Número libre:** en Foodint solo existe la 70500000, la de plantilla.
  - **Una sola subcuenta para todos los locales:** cada apunte del día lleva su local, como todos los del grupo 7, así que «por local» sale del libro sin abrir una subcuenta por local.
- **El IVA del envío: el de la venta** (Julio, 16/10). Ley 37/1992, art. 78.Dos.1.º: los portes forman parte de la base de la operación principal, así que el envío va al tipo de la venta, el 10 %.
- **El asiento del día con envío** (ejemplo inventado, reparto propio por Catcher):
  - Un pedido de carta 25,00 €, con envío de 3,50 € y sin promoción. El cliente paga 28,50 €, IVA dentro al 10 %: base 25,91 y cuota 2,59.
  - El envío en base es 3,50 ÷ 1,10 = 3,18, al céntimo; la venta en base es la diferencia, 25,91 − 3,18 = 22,73.
  - **El IVA va en una sola línea por tipo**, como hoy.

| Cuenta | Debe | Haber |
|---|---|---|
| 430 de la plataforma | 28,50 | |
| 7000000x Ventas de la marca | | 22,73 |
| **70500001 Envíos cobrados** (con su local) | | **3,18** |
| 47700010 IVA 10 % · base 25,91 | | 2,59 |

- Con promoción, va igual que arriba: la promoción en su 7000900x y el IVA sobre lo que paga el cliente.
- **El pedido pequeño** se queda en la 7000000x de la marca, como hoy.

**Quién reparte, desde dónde se lee y qué pasa si no se sabe:**
- Se lee de **`sale.service_type` del pedido**: lo puso `resolve_delivery_by` al entrar el pedido, con `brand_delivery_policy` o su herencia. Es lo que pasó ese día, aunque la celda cambie después.
  - **`own_delivery` con envío:** el envío va a la 70500001.
  - **`platform_delivery` sin envío:** no hay envío que apuntar.
- **A «Por aclarar», sin adivinar:**
  - un pedido con envío que la plataforma repartió (`platform_delivery`): 8 en octubre, 33,47 €;
  - un pedido con envío sin `service_type` de reparto;
  - un pedido cuya celda sale «por defecto» en `resolve_delivery_by` (nadie lo ha dicho). Esa función, sin celda ni herencia, devuelve «plataforma», y **ese «plataforma» por defecto no vale para la contabilidad**. Hoy son 0 pedidos.
- **Qué hace «Por aclarar» en el asiento del día:**
  - El asiento de esa plataforma y día sale en **«duda»** con su «Mira esto»: el código del pedido, la marca, el local y el envío.
  - No se valida hasta que alguien diga quién lo repartió, con dos respuestas: **«Lo repartimos nosotros»**, y el envío va a la 70500001; o **«Lo repartió la plataforma»**.
  - **Lo decidió Julio (16/10): se resuelve con la liquidación de esa semana.**
    - Si la plataforma **paga** ese envío al restaurante, va a la 70500001 como cualquier envío.
    - Si **no lo paga**, sale de la venta y del 430: el envío no era del restaurante.
    - Mientras la liquidación no llega, el pedido sigue en «Por aclarar».
- **La contabilidad está cerrada a 30/09/2026** (regla de Julio, 16/10): nada de esta construcción lleva fecha anterior al 01/10/2026, ni asientos, ni ajustes, ni reprocesos.

**Lo ya validado no se toca:** los 59 asientos de octubre, con la cifra y el IVA bien. Solo cambia la subcuenta desde ahora.

**Las subcuentas que crea la tanda en el plan de Foodint, en Folvy** (con los mismos números y nombres que en Diez):

| Número | Nombre | En Diez |
|---|---|---|
| 70009001 | PROMOCIONES UBER EATS | creada por Julio, 16/10 |
| 70009002 | PROMOCIONES GLOVO | creada por Julio, 16/10 |
| 70009003 | PROMOCIONES JUST EAT | creada por Julio, 16/10 |
| 70500001 | ENVÍOS COBRADOS | la crea Julio (16/10); no lo he comprobado en Diez |

### Construido (16/10, rama `conta/c06b-construccion-promociones`, sin tanda lanzada)

**La base (tanda viva, las dos «sigue» contra el contexto de producción medido en solo lectura):**
- `20261116T0100_c06b_promociones_envios.sql`:
  - **añade** `conta_ventas_canal_cuenta` (la 7000900x y la 70500001 de cada plataforma), `conta_envio_aclarado` (lo que dijo la liquidación: `lo_paga` / `no_lo_paga`), `conta_cargos_de_pedidos(cuenta, pedidos)`, `conta_envio_aclarar(pedido, decisión, motivo)` y el freno al validar (disparador en `journal_entry`);
  - **cambia**, con la misma firma, `conta_propuesta_ventas_unidad` y `conta_resumen_ventas`.
- `20261116T0110_c06b_promociones_envios_datos.sql`: las cuatro subcuentas de Foodint y sus 6 enlaces. Solo inserta.
- **Prueba de staging** `20261116_c06b_promociones_envios_prueba.sql`, en verde: el ejemplo del diseño al céntimo; el «Por aclarar» que no se valida; lo aclarado que sale de la venta y del cobro; y un día de antes que da las mismas líneas.

**Cómo se calcula cada pedido (en céntimos, al tipo de la venta):**
- promoción en base = descuento × 100 / (100 + tipo);
- envío cobrado en base = envío × 100 / (100 + tipo), solo si `service_type = own_delivery` y quién reparte no sale «por defecto», o si la liquidación dijo `lo_paga`;
- venta de la marca = base pagada + promoción − envío cobrado;
- la 430 y la 477, como hoy, sobre lo que paga el cliente.
- Sin la subcuenta de su plataforma, la promoción se queda restada y el envío dentro de la venta, y el asiento sale en «duda» con su «Mira esto».

**«Por aclarar»:**
- El asiento sale en «duda» con el pedido, la marca, el envío y el porqué.
- **No se valida**: el freno lo para con «No se valida: N pedido(s) con envío por aclarar: …».
- `conta_envio_aclarar` apunta lo que dice la liquidación y quita el PROPUESTO de su día; el cierre del día lo vuelve a proponer. Lo validado no se toca.

**Pendiente, dicho y no hecho:**
- El agente «libro» compara el total del resumen con la suma de los pedidos. Un envío aclarado `no_lo_paga` lo pondría en rojo ese día: se ajusta después de la tanda, cuando `conta_cargos_de_pedidos` exista en producción.
- La forma de la factura de Diez con una 7000900x en negativo y una 705 no se ha medido en la C0009. Es la misma que el reembolso (708 en negativo), que sí está medido.

### Orden de puesta en marcha (Julio, 16/10)

1. Julio fusiona el #210 y se comprueba que Vercel diga READY en producción.
2. Julio despliega `conta-diez-enviar` desde `main`.
3. **La factura de prueba en la C0009**, con una línea de promoción en negativo y otra de envíos. Se lanza desde `main`: Actions → «Diez · factura de prueba en C0009» → «Run workflow», con la etiqueta `[prueba-c0009:promociones]`. Script: `scripts/conta/diez/prueba-c0009-promociones.ts`.
   - La base C0009 está escrita en el script, y el cliente no escribe en C0008 sin `escribirEnReal`.
   - Si la 70009002 y la 70500001 no están en la C0009, las crea con los mismos códigos y nombres.
   - Nunca dos veces: si ya está, la lee y no envía otra.
   - Qué se mira, en la salida del run y después en Diez:
     - Diez acepta la factura;
     - vuelve igual: base, cuota, total y los tres apuntes, con la 70009002 en negativo;
     - el asiento que hace Diez cuadra, con la 70009002 al debe, la 70500001 y la venta al haber y la 47700010 con la cuota;
     - la analítica vuelve igual que la mandada;
     - hay una sola factura con ese número.
4. Si Diez la acepta bien, el ensayo y el real de la tanda, **después de la T2 de B** (de una en una) y solo cuando Julio diga «te toca». Antes se vuelve a medir el contexto de producción: la T2 cambia los movimientos del banco.

**Lo que viene detrás (aviso de D, 16/10):** la tanda de D (20261117T0100, `conta_motivos_para_validar`) va después de esta. Con ella, la validación y el freno llaman a `conta_cargos_de_pedidos`, de la 0100. Así que **la vuelta atrás de la 0100 no va sola**: primero se deshace la de D. Escrito en `supabase/produccion/vuelta-atras.txt`, y la `.down.sql` de la 0100 para, sin tocar nada, si `conta_motivos_para_validar` existe.

**Deuda, para cuando acabe la construcción (Julio, 16/10):** la correspondencia local → grupo analítico de Diez está escrita en código (`supabase/functions/_shared/diezAnalitica.ts`, `CORRESPONDENCIA_LLORENTE29`). Folvy es multiempresa: tiene que ser un dato por empresa, con su pantalla en Ajustes para verlo y cambiarlo. Pendiente: proponer diseño y tanda.

Después: un PR suelto con los dos textos de recibidas. Uno es la línea «a Diez irá cuando Cegid active los documentos»; el otro, el PDF de las recibidas en «Pendientes de adjuntar en Diez». Hasta entonces, el PDF de una recibida se adjunta en Diez a mano. Y el agente «libro» con «no lo paga», después de la tanda.

### Para A: la vara de medir de la promoción por pedido (la liquidación de Uber)

- **Dónde:** `public.sale.discount_amount`, por pedido. Viene de HubRise (`discounts[].price_off`): en los 526 pedidos del 01 al 15/10 es igual, céntimo a céntimo, a la suma de `price_off`. La lee también `conta_cargos_de_pedidos(cuenta, pedidos)`, columna `descuento`.
- **Signo:** positivo, o nulo si el pedido no lleva (0 negativos de 526).
- **IVA:** **dentro**. Lo que resta el asiento en la 70009001 es su base, `descuento × 100 / 110`, al céntimo, pedido a pedido.
- **Solo Uber:** `sale.channel_id` = el canal Uber de la cuenta (slug `uber`), con `account_id` (regla 9), marcas propias, `status = 'closed'`, `is_active`.
- **Días:** en Europe/Madrid, como el asiento del día: `sold_at >= (dia::timestamp at time zone 'Europe/Madrid')` y `< ((dia + 1)::timestamp at time zone 'Europe/Madrid')`.
- **IVA de cada pedido:** el de las ventas de la empresa (10 %), el mismo del asiento del día. La cuota de la promoción es el descuento menos su base.
- **Identidad comprobada (526 de 526):** `total = artículos − descuento + cargos`.
