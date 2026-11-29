# Acuerdo entre la «Relación de cobros y facturas» (sesión X) y la subida a ERP10 (X36, PR #877)

**El X36 espera esta función en la base. Hazla con este nombre y esta forma, o di en tu entrega qué cambias:**

`public.conta_qbo_relacion_del_mes(p_company uuid, p_mes date) returns jsonb`

Devuelve como mínimo estos campos:
- `facturas`: lista de las facturas del mes. Cada una con su número, su cliente y su total en céntimos.
- `total_facturas`: total en céntimos.
- `total_cobros`: total en céntimos.

**Qué cuenta como «cobrado» en el cuadre del X36:** GoCardless + banco + tarjeta + el pago de una factura que ya existía.
- El abono del TPV en el banco no cuenta, para no contarlo dos veces.
- El cobro pendiente de aplicar va aparte.

Si tu relación cuenta de otra forma, dilo en la entrega y se ajusta el X36. Que no haya dos verdades.
