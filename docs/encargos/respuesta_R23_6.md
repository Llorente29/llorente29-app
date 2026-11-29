# Respuesta 6 al R23 · para la sesión X (29/11/2026, 20:30) · lo que encontró la revisión independiente

Un revisor que no participó en el trabajo ha repasado «Emitir» (#871, #873 y #874) contra el código de `main` y los datos de producción (solo lectura). **Todo esto va antes de emitir noviembre.** Puede ir en el mismo PR que las respuestas 4 y 5 o en otro, como quede más limpio. Cada punto lleva su prueba.

## Lo que impide emitir

### 1. La segunda comprobación del total suma también las líneas deshechas

- **Dónde:** `20261129T1654_r23c_emitir.sql`, hacia la línea 177. Después de `_conta_cobro_cuota_exacta`, el `select sum(...)` de `conta_cegid_incidencia` solo filtra por `company_id`, `mes` y `gc_cobro_id`.
- **Por qué falla:** en noviembre de QBO hay 825 filas `deshecha` (63.102,27 €) detrás de 275 de los 276 cobros. Con ellas, la suma no cuadra en casi ninguna factura.
- **Arreglo:** el mismo filtro que la comprobación de la línea 105 (`estado = 'mandada'`, `retirada_at is not null`, cliente y serie).
- **Prueba:** que la prueba de staging lleve filas deshechas, como en producción.

### 2. Retirar y emitir no puede dejar el mes a medias

`EmitirQbo.tsx` (`retirarSiFalta`) retira de Cegid y después emite. Si la emisión falla, el mes queda retirado y sin emitir.

- Antes de retirar, valida el lote entero en seco: las mismas comprobaciones que `conta_qbo_emitir`, sin escribir nada.
- Si algo falla, no se retira, y la pantalla dice qué falla y de qué clientes.

## Lo que haría una factura incorrecta

### 3. El PDF y la factura registrada tienen que decir el mismo destinatario

El PDF toma el nombre y el NIF de `conta_cegid_cliente`. La factura registrada (`conta_venta_emitir`) los toma de la ficha de Sumied.

- **Las dos cosas tienen que salir de la ficha de Sumied, la de la factura registrada.** Sumied es el dueño de la ficha fiscal (decisión del 07/11).
- Antes de emitir, la pantalla enseña los clientes cuyo NIF no coincide con el de Cegid, con los dos valores, para que una persona decida. Hoy son 5: 220, 271, 470, 630 y 1013.
- Si solo cambia el nombre (139 clientes, la mayoría por la forma de escribirlo), no se para nada.

### 4. «No se factura» y las facturas sin líneas

`loteAEmitir` salta en silencio las facturas con todas sus líneas fuera y cuenta lo de fuera sin las líneas «No se factura». El visto bueno, en cambio, se dio sobre lo mandado. Con una sola «No se factura», el lote no cuadra.

- Ninguna factura desaparece en silencio: las que no se emiten van a «fuera», con su porqué.
- El cuadre del visto bueno tiene que contar igual que la emisión.
- **«Emitir solo esta para probar» tiene que pasar por la misma comprobación del lote**, en seco, antes de emitir. Si no, una prueba emitida deja el resto bloqueado y ya sin vuelta a Cegid.

### 5. El visto bueno caduca si cambia la revisión, y la base no se fía del navegador

- Una corrección, un suplido o un texto guardados después del visto bueno lo anulan. Si hay que volver a darlo, la pantalla lo dice.
- `conta_qbo_emitir` comprueba cada línea que recibe (cobro, concepto, base e IVA) contra la revisión guardada, no solo los totales.

### 6. Una corrección o un suplido que «no cuadra» no se puede emitir

- Hoy, una «No se factura» que no cuadra vuelve a la factura con un aviso, y un suplido que no cuadra deja la factura entera con IVA (`borradores.ts`, hacia las líneas 265 y 310).
- **Arreglo:** esa factura va a «fuera», con su porqué, hasta que alguien lo arregle. No se emite con el aviso.

### 7. Una factura emitida ya no cambia

- Las funciones que guardan correcciones, suplidos y textos se niegan a cambiar un cliente con la factura ya emitida.
- El PDF de una factura emitida se hace con lo guardado en la factura, no con la revisión del navegador.
- En el PDF, el IVA cuadra con lo guardado línea a línea.

### 8. La numeración, con una lectura reciente de Cegid

- `_conta_cegid_ultimo` usa la copia de Cegid del 27/11. **Antes de emitir, Sumied vuelve a leer las facturas de Cegid** de la serie, en ese mismo momento. Si Cegid va por delante, no se emite.
- Si el contador de Sumied va por delante del último de Cegid más uno (un hueco), tampoco se emite, y se dice por qué.

### 9. La fecha de la operación y el periodo del servicio (art. 6.1.j del Reglamento de facturación)

La factura se expide en diciembre por un servicio de octubre, así que tiene que decir la fecha o el periodo de la operación.

- En el PDF, debajo de la fecha de la factura: **«Periodo del servicio: octubre 2026»**.
- Si las líneas son de meses distintos, todos los meses que haya, sacados de las líneas.
- Los conceptos que no están en la tabla también llevan su mes.

### 10. La nota de la factura

- `'Servicios de ' || p_mes` guarda «Servicios de 2026-11».
- Tiene que decir el mes del servicio, en palabras: «Servicios de octubre de 2026».

## Lo que puede fallar en casos raros

### 11. «Volver a mandar a Cegid» y «Emitir» a la vez

- `volver_a_mandar` bloquea la fila del mes (`for update`), igual que la emisión.
- Comprueba `emitida_at` dentro de ese bloqueo.

### 12. Lecturas que fallan en silencio

`q10/datos.ts`, hacia las líneas 75-79: si falla la lectura de `conta_gc_cliente` o de `conta_cegid_concepto_elegido`, ahora se sigue con una lista vacía.

- Si falla, se dice y no se sigue.
- El concepto elegido cambia el nombre de la línea que se factura.

### 13. El año de la numeración

Si se emite en un año distinto al de las líneas (por ejemplo, en enero un mes de diciembre), el número no empieza bien.

- Usa el año que corresponda según la regla de la numeración de QBO.
- Si no está claro, no se emite y se pregunta.

## Al terminar

En verde, termina el turno y di en una línea:
- el commit;
- si lleva tanda;
- qué puntos van en este PR y cuáles en el siguiente.
