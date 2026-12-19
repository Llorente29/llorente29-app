-- supabase/migrations/20261219T2305_qziz2q_anny_enero_como_gocardless.sql
--
-- Anny · cada cuota de enero de 2027 cobra EXACTAMENTE lo que cobra hoy su suscripción de GoCardless (Julio, regla del 19/12 21:17:
-- «lo que dice GoCardless es la cifra a cobrar»; OK a esta tanda 19/12 21:39). Medido 19/12 en producción: Sumied cobraría 6.406,94 € frente a
-- 6.065,40 € de GoCardless, porque la lectura nocturna escribió el 17/12 el importe cobrado (con IVA y retención) como precio en base (C0b);
-- ya está arreglada (#1413). Aquí, en la empresa de Anny (dc43e21d…), sobre sus cuotas vivas en enero atadas a una suscripción ACTIVA:
--   1. El servicio «Servicios de facturacion Mensual» (solo lo usa Alamo Home Europe SL) pasa a «sin retención»: GoCardless cobra 242,00 €, que con
--      el 15 % no sale al céntimo con ninguna base (228,30 → 241,99; 228,31 → 242,01); sin retención, 200,00 + 21 % = 242,00, como siempre.
--   2. El precio propio de cada cuota pasa a ser la base que, con el IVA de la empresa y la retención de su ficha, da al céntimo el importe de
--      GoCardless: b + round(21 %·b) − round(ret %·b) = importe (la misma cuenta que conta-cobro, _shared/tarifa/precio.ts). Las anuales, su
--      importe anual.
-- Lo de antes se guarda entero en conta_igualgc_respaldo para la vuelta atrás. Nada va a clientes; no toca GoCardless, recibos ni facturas.
--
-- LA GUARDA: si alguna cuota no sale al céntimo, o el servicio de Alamo lo usa otra ficha, para sin cambiar nada; y al final comprueba cuota a
-- cuota que lo que cobra Sumied es lo que cobra GoCardless.
--
-- cambia: public.conta_linea, public.conta_servicio · prueba: supabase/staging/sql/20261219_igualgc_anny_prueba.sql
create table if not exists public.conta_igualgc_respaldo (tabla text not null, clave uuid not null, fila jsonb not null, guardado_at timestamptz not null default now());
alter table public.conta_igualgc_respaldo enable row level security;
revoke all on table public.conta_igualgc_respaldo from public, anon, authenticated;

do $$
declare
  v_anny constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_n int;
begin
  if not exists (select 1 from public.company where id = v_anny) then raise notice 'igualgc: esta base no tiene a Anny; no se cambia nada.'; return; end if;
  if exists (select 1 from public.conta_igualgc_respaldo) then raise notice 'igualgc: ya aplicada; no se repite.'; return; end if;

  -- 1 · El servicio de facturación de Alamo, sin retención (solo si nadie más lo usa).
  select count(distinct x.party_id) into v_n
    from public.conta_linea x join public.conta_servicio s on s.id = x.servicio_id
   where x.company_id = v_anny and s.nombre = 'Servicios de facturacion Mensual';
  if v_n <> 1 then raise exception 'igualgc: el servicio «Servicios de facturacion Mensual» lo usan % fichas, no 1.', v_n; end if;
  insert into public.conta_igualgc_respaldo (tabla, clave, fila)
  select distinct 'conta_servicio', s.id, to_jsonb(s)
    from public.conta_linea x join public.conta_servicio s on s.id = x.servicio_id
   where x.company_id = v_anny and s.nombre = 'Servicios de facturacion Mensual' and not coalesce(s.sin_retencion, false);
  update public.conta_servicio s set sin_retencion = true
   where s.id in (select clave from public.conta_igualgc_respaldo where tabla = 'conta_servicio');

  -- 2 · La base exacta de cada cuota.
  create temporary table igualgc on commit drop as
  with l as (
    select x.id, x.party_id, coalesce(s.sin_retencion, false) as sinret, round(su.importe * 100) as t
      from public.conta_linea x
      join public.conta_gc_suscripcion su on su.company_id = x.company_id and su.gc_id = x.suscripcion_gc_id and su.estado = 'active'
      left join public.conta_servicio s on s.id = x.servicio_id
     where x.company_id = v_anny and (x.hasta is null or x.hasta >= date '2027-01-01') and (x.baja_el is null or x.baja_el >= date '2027-01-01')
  ), r as (
    select f.party_id, w.rate from public.customer_fiscal f join public.withholding_rate w on w.id = f.withholding_rate_id
     where w.code in ('profesional', 'profesional_inicio')
  ), k as (
    select l.*, case when not l.sinret and r.rate is not null then r.rate else 0 end as ret from l left join r on r.party_id = l.party_id
  )
  select k.id, k.t, k.ret,
         (select min(b) from generate_series((k.t * 100 / (121 - k.ret))::int - 5, (k.t * 100 / (121 - k.ret))::int + 5) b
           where b + round(b * 0.21) - round(b * k.ret / 100) = k.t) as base_cent
    from k;
  select count(*) into v_n from igualgc where base_cent is null;
  if v_n > 0 then raise exception 'igualgc: % cuotas no salen al céntimo con ninguna base; no se cambia nada.', v_n; end if;

  insert into public.conta_igualgc_respaldo (tabla, clave, fila)
  select 'conta_linea', x.id, to_jsonb(x) from public.conta_linea x join igualgc g on g.id = x.id
   where x.importe_propio is distinct from g.base_cent / 100.0;
  update public.conta_linea x
     set importe_propio = g.base_cent / 100.0, updated_at = now(), updated_by_name = 'Igual a GoCardless (Julio, 19/12)'
    from igualgc g where g.id = x.id and x.importe_propio is distinct from g.base_cent / 100.0;

  -- 3 · La comprobación, cuota a cuota, con el precio que lee el cobro (conta_linea_al_mes; las anuales, su importe anual).
  select count(*) into v_n
    from igualgc g join public.conta_linea x on x.id = g.id
   cross join lateral (select case when x.periodo = 'anio' then x.importe_propio else public.conta_linea_al_mes(x.id, date '2027-01-01') end as b) p
   where round(p.b * 100) + round(p.b * 21) - round(p.b * g.ret) <> g.t;
  if v_n > 0 then raise exception 'igualgc: después del cambio, % cuotas no cobran lo de GoCardless; no se cambia nada.', v_n; end if;
end $$;
