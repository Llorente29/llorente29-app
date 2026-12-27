-- supabase/migrations/20261227T0430_lm4x5w_abo3_abonos_restan_en_pagos.sql
-- cambia: public.conta_recibida_pago · prueba: supabase/staging/sql/20261227_lm4x5w_abo3_abonos_restan_en_pagos_prueba.sql
-- cambia: public.bank_facturas_para_casar · prueba: supabase/staging/sql/20261227_lm4x5w_abo3_abonos_restan_en_pagos_prueba.sql
-- cambia: public.bank_facturas_recibidas_pendientes · prueba: supabase/staging/sql/20261227_lm4x5w_abo3_abonos_restan_en_pagos_prueba.sql
-- cambia: public.conta_recibidas_poner_vencimiento · prueba: supabase/staging/sql/20261227_lm4x5w_abo3_abonos_restan_en_pagos_prueba.sql
--
-- ABO3 · LOS ABONOS DE PROVEEDOR DE LOS AUTÓNOMOS RESTAN EN PAGOS (27/12). El abono traído de ERP10 en estimación se guarda en positivo con su clase
-- («credit_note»). Los libros y los impuestos ya le dan la vuelta (ABO1, ABO2); la vista de Pagos lo leía como una factura más que pagar.
-- Desde esta, su total y su pendiente salen en negativo y su estado es «a_favor»: resta de lo que se debe y no se puede pagar (remesas, pagos por el
-- banco y «ya la he pagado» piden un pendiente mayor que cero). Tampoco se ofrece para casar con un cargo ni se le pone vencimiento.
--
-- MEDIDO en producción el 27/12: 343 abonos de 48 autónomos, 45.067,75 €; ninguna sociedad (allí van en negativo y no cambian). Ninguno casado con el
-- banco, en una remesa ni en un pago mandado. Lo pendiente de esas empresas pasa de 2.512.197,33 a 2.422.061,83 €.
--
-- CAMBIA en caliente: la vista conta_recibida_pago (mismas columnas) y tres funciones (misma firma, regla 2), por sustitución de texto medido y con
-- respaldo. DATOS: ninguno. Ni facturas, ni asientos, ni pagos. Nada en el camino del pedido.
-- Se puede pasar dos veces. Vuelta atrás: supabase/vuelta-atras/20261227T0430_lm4x5w_abo3_abonos_restan_en_pagos.down.sql

create or replace view public.conta_recibida_pago with (security_invoker = true) as
  with s as (
    select si.id, si.account_id, si.company_id, si.status, si.source, si.import_pending, si.due_date, coalesce(si.grand_total, 0::numeric) as importe,
           (si.doc_kind is not distinct from 'credit_note' and coalesce(si.grand_total, 0::numeric) > 0::numeric) as a_favor  -- ABO3
      from public.supplier_invoice si
  ), p as (
    select s.id, s.account_id, s.company_id, s.status, s.due_date, s.a_favor,
           case when s.a_favor then -s.importe else s.importe end as total,
           (coalesce((select sum(x.amount) from public.supplier_invoice_payment x where x.invoice_id = s.id), 0::numeric)
            + case when s.source = 'traida' and s.import_pending is not null
                   then greatest(s.importe - s.import_pending, 0::numeric) * case when s.a_favor then -1 else 1 end
                   else 0::numeric end)::numeric(14,2) as pagado
      from s
  )
  select id as invoice_id, account_id, company_id, total, pagado,
         (case when a_favor then least(total - pagado, 0::numeric) else greatest(total - pagado, 0::numeric) end)::numeric(14,2) as pendiente,
         due_date as vence,
         case
           when status = 'pagada' then 'pagada'::text
           when status <> 'aprobada' then status
           when a_favor and (total - pagado) <= -0.005 then 'a_favor'::text
           when (total - pagado) < 0.005 then 'pagada'::text
           when due_date is not null and due_date < public.conta_hoy() then 'vencida'::text
           when pagado > 0::numeric then 'pagada_parte'::text
           when due_date is null then 'sin_vencimiento'::text
           when due_date <= (public.conta_hoy() + 7) then 'vence_semana'::text
           else 'por_pagar'::text
         end as estado,
         case when status = 'aprobada' and due_date is not null and due_date < public.conta_hoy() and (total - pagado) >= 0.005
              then public.conta_hoy() - due_date else null::integer end as dias_vencida
    from p;

create or replace function pg_temp.abo3_cambiar(p_firma text, p_antes text, p_despues text, p_veces int) returns void language plpgsql as $$
declare v_def text; v_n int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if v_def is null then raise exception 'ABO3: no está %.', p_firma; end if;
  if strpos(v_def, 'ABO3') > 0 then return; end if;   -- ya pasó
  v_n := (length(v_def) - length(replace(v_def, p_antes, ''))) / length(p_antes);
  if v_n <> p_veces then raise exception 'ABO3: % no es la medida («%» sale % veces, y eran %): no se toca.', p_firma, p_antes, v_n, p_veces; end if;
  perform public._respaldar_funcion(p_firma, '20261227T0430_lm4x5w_abo3_abonos_restan_en_pagos');
  execute replace(v_def, p_antes, p_despues);
end $$;

select pg_temp.abo3_cambiar('public.bank_facturas_para_casar(uuid)', 'coalesce(si.grand_total, 0) > 0',
  'coalesce(si.grand_total, 0) > 0 and si.doc_kind is distinct from ''credit_note'' /* ABO3: un abono no se paga */', 1);
select pg_temp.abo3_cambiar('public.bank_facturas_recibidas_pendientes(uuid)', 'coalesce(si.grand_total, 0) > 0',
  'coalesce(si.grand_total, 0) > 0 and si.doc_kind is distinct from ''credit_note'' /* ABO3: un abono no se paga */', 1);
select pg_temp.abo3_cambiar('public.conta_recibidas_poner_vencimiento(uuid,jsonb)', 'si.status = ''aprobada'' and si.due_date is null',
  'si.status = ''aprobada'' and si.due_date is null and not (si.doc_kind is not distinct from ''credit_note'' and coalesce(si.grand_total, 0) > 0) /* ABO3 */', 2);
