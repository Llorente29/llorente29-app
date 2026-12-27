-- Vuelta atrás del ABO3: las tres funciones, de su respaldo, y la vista de Pagos con su texto de antes (pg_get_viewdef del 27/12). No cambia ninguna fila.
-- sin prueba con datos: restaura del respaldo y _restaurar_funcion comprueba la huella.
select public._restaurar_funcion('public.bank_facturas_para_casar(uuid)', '20261227T0430_lm4x5w_abo3_abonos_restan_en_pagos');
select public._restaurar_funcion('public.bank_facturas_recibidas_pendientes(uuid)', '20261227T0430_lm4x5w_abo3_abonos_restan_en_pagos');
select public._restaurar_funcion('public.conta_recibidas_poner_vencimiento(uuid,jsonb)', '20261227T0430_lm4x5w_abo3_abonos_restan_en_pagos');
create or replace view public.conta_recibida_pago with (security_invoker = true) as
 WITH p AS (
         SELECT si.id,
            si.account_id,
            si.company_id,
            si.status,
            COALESCE(si.grand_total, 0::numeric) AS total,
            si.due_date,
            (COALESCE(( SELECT sum(x.amount) AS sum
                   FROM public.supplier_invoice_payment x
                  WHERE x.invoice_id = si.id), 0::numeric) +
                CASE
                    WHEN si.source = 'traida'::text AND si.import_pending IS NOT NULL THEN GREATEST(COALESCE(si.grand_total, 0::numeric) - si.import_pending, 0::numeric)
                    ELSE 0::numeric
                END)::numeric(14,2) AS pagado
           FROM public.supplier_invoice si
        )
 SELECT id AS invoice_id,
    account_id,
    company_id,
    total,
    pagado,
    GREATEST(total - pagado, 0::numeric)::numeric(14,2) AS pendiente,
    due_date AS vence,
        CASE
            WHEN status = 'pagada'::text THEN 'pagada'::text
            WHEN status <> 'aprobada'::text THEN status
            WHEN (total - pagado) < 0.005 THEN 'pagada'::text
            WHEN due_date IS NOT NULL AND due_date < public.conta_hoy() THEN 'vencida'::text
            WHEN pagado > 0::numeric THEN 'pagada_parte'::text
            WHEN due_date IS NULL THEN 'sin_vencimiento'::text
            WHEN due_date <= (public.conta_hoy() + 7) THEN 'vence_semana'::text
            ELSE 'por_pagar'::text
        END AS estado,
        CASE
            WHEN status = 'aprobada'::text AND due_date IS NOT NULL AND due_date < public.conta_hoy() AND (total - pagado) >= 0.005 THEN public.conta_hoy() - due_date
            ELSE NULL::integer
        END AS dias_vencida
   FROM p;
