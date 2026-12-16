-- supabase/migrations/20261216T1300_d1y8vs_c0_fiscal_del_cobro.sql
--
-- C0 (Julio, 16/12: «las tarifas de Anny en base sin IVA») · LO FISCAL DEL COBRO, en un solo sitio. Con una empresa cuyas
-- tarifas van sin IVA (conta_gestoria_ajustes.precios_con_iva = false), el precio de cada servicio es su base, y lo que se
-- cobra de cada línea es base + IVA − la retención de profesionales de la ficha del cliente (customer_fiscal → withholding_rate
-- 'profesional' 15 % o 'profesional_inicio' 7 %), solo si la empresa es una persona física (company.entity_kind =
-- 'self_employed') y el servicio la lleva. El cálculo está en el código (_shared/tarifa/precio.ts · reciboDelMes); aquí solo
-- se lee lo que necesita.
--
-- SOLO AÑADE:
--   · conta_servicio.sin_retencion (admite nulos; null o false = lleva la retención del cliente): la vigilancia o la reventa
--     de software no la llevan (RET1).
--   · _conta_fiscal_del_cobro(cuenta): interna (servidor: comprobación de cada noche, cobro, pestaña de Bitrix24).
--   · conta_fiscal_del_cobro(cuenta): la de la pantalla, con la comprobación de la cuenta (fuera de la cuenta, vacío).
-- No cambia ninguna fila al aplicarse: mientras ninguna empresa tenga precios_con_iva = false, nada cambia en lo que se
-- calcula (el paso de las cuotas de la autónoma a base va en otra tanda, con «autorizo»). Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261216T1300_d1y8vs_c0_fiscal_del_cobro.down.sql.

alter table public.conta_servicio add column if not exists sin_retencion boolean;
comment on column public.conta_servicio.sin_retencion is
  'C0 · true: este servicio nunca lleva la retención de profesionales del cliente (vigilancia, reventa de software). Null o false: la lleva si el cliente la tiene en su ficha.';

create or replace function public._conta_fiscal_del_cobro(p_cuenta uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'empresas', coalesce((select jsonb_agg(jsonb_build_object(
        'company_id', c.id,
        'precios_con_iva', coalesce(a.precios_con_iva, true),
        'iva_pct', coalesce(a.iva_pct, 21),
        'retiene_por_cliente', c.entity_kind = 'self_employed') order by c.id)
      from public.company c left join public.conta_gestoria_ajustes a on a.company_id = c.id
     where c.account_id = p_cuenta), '[]'::jsonb),
    'retienen', coalesce((select jsonb_agg(jsonb_build_object('party_id', f.party_id, 'pct', w.rate) order by f.party_id)
      from public.customer_fiscal f join public.withholding_rate w on w.id = f.withholding_rate_id
     where f.account_id = p_cuenta and w.code in ('profesional', 'profesional_inicio')), '[]'::jsonb),
    'servicios_sin_retencion', coalesce((select jsonb_agg(s.id order by s.id)
      from public.conta_servicio s where s.account_id = p_cuenta and s.sin_retencion), '[]'::jsonb))
$$;
revoke all on function public._conta_fiscal_del_cobro(uuid) from public, anon, authenticated;
grant execute on function public._conta_fiscal_del_cobro(uuid) to service_role;

create or replace function public.conta_fiscal_del_cobro(p_cuenta uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when public.belongs_to_account(p_cuenta) then public._conta_fiscal_del_cobro(p_cuenta) else '{}'::jsonb end
$$;
revoke all on function public.conta_fiscal_del_cobro(uuid) from public, anon;
grant execute on function public.conta_fiscal_del_cobro(uuid) to authenticated, service_role;
