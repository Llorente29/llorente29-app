# Respuesta 5 al R23 · para la sesión X (29/11/2026, 20:15)

**Va antes de emitir noviembre.** Hazlo después de la respuesta 4 o dentro del mismo PR, como quede más limpio.

## Qué pasa

`conta_qbo_emitir` exige que la ficha de cada cliente tenga NIF, calle, código postal y ciudad (`customer_fiscal.fiscal_city`). Medido hoy en producción, para los 187 clientes de noviembre de QBO INTEGRITY:

| Dato | Clientes que lo tienen |
|---|---:|
| Ficha | 187 |
| Calle | 171 |
| Código postal | 140 |
| Ciudad | **4** |
| Provincia | 4 |

Si se pulsa «Emitir» así, se paran casi todas las facturas.

La causa: la lectura de Bitrix24 trae la calle, el código postal, la población y la provincia por separado (`conta-bitrix-leer/mapa.ts`, `mapa.direcciones`), pero `textoDeDireccion` lo junta todo en `fiscal_street`. En las facturas se ve así: «CL HERNANDO DEL SOTO 24, CP28770», sin ciudad.

## Lo que haces

1. **Guardar cada parte de la dirección en su campo** (`fiscal_street`, `fiscal_postal_code`, `fiscal_city` y `fiscal_province`), sacada de Bitrix24 campo a campo, en la lectura de cada noche.
   - Rellena los clientes de QBO INTEGRITY y de Anny Zerpa que ya están en Sumied.
   - Hazlo con una tanda, con su ensayo: cuántas fichas cambian y cuántas siguen sin ciudad después.
2. **Si Bitrix24 no trae la población, pero sí el código postal:** propón la ciudad a partir del código postal. Se ve en pantalla como «propuesta» y no se emite con ella hasta que una persona la confirma. No la inventes.
3. **En la factura y en el PDF:** calle, código postal y ciudad (y la provincia si la hay), cada uno en su sitio.
4. **El paso de emitir enseña, antes de pulsar,** cuántas facturas se pararían por falta de dirección y de qué clientes, con un enlace a cada ficha para completarla. Nunca deja una factura «fuera» sin decirlo.

## Pruebas

- **Unitarias:** cómo se separa una dirección de Bitrix24 con todas sus partes, sin población y sin código postal.
- **El ensayo en producción** con el recuento de antes y después.
- **e2e:** el aviso de «faltan direcciones» en el paso de emitir.

## Al terminar

En verde, termina el turno y di en una línea el commit, si lleva tanda y cuántos clientes de noviembre quedan sin ciudad.
