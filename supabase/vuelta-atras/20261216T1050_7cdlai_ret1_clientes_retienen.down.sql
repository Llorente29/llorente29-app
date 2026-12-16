-- supabase/vuelta-atras/20261216T1050_7cdlai_ret1_clientes_retienen.down.sql
--
-- RET1 · Vuelta atrás de la 1050: quita la retención de profesionales de la ficha de los clientes de la autónoma que cumplen lo
-- mismo que la 1050 (antes de ella, ninguno la tenía). Nada más cambia.
update public.customer_fiscal f
   set withholding_rate_id = null
  from public.conta_cobro_cliente cc
  join public.party p on p.id = cc.party_id and p.account_id = cc.account_id
 where cc.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and cc.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
   and f.party_id = cc.party_id and f.account_id = cc.account_id
   and f.withholding_rate_id = (select id from public.withholding_rate where is_system and code = 'profesional' and rate = 15)
   and regexp_replace(coalesce(p.tax_id, ''), '[^A-Za-z0-9]', '', 'g') <> ''
   and (upper(left(regexp_replace(p.tax_id, '[^A-Za-z0-9]', '', 'g'), 1)) in ('A','B','C','D','E','F','G','H','J','U','V','W')
        or f.entity_kind = 'self_employed'
        or exists (select 1 from public.conta_cegid_factura g
                    where g.company_id = cc.company_id and g.ejercicio = 2026 and g.cliente = cc.codigo_cliente and coalesce(g.retencion, 0) <> 0));
