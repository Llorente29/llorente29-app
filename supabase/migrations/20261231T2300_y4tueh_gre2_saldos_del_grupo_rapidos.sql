-- cambia: public.conta_saldos_cuentas(uuid,date,date,boolean) · prueba: supabase/staging/sql/20261231_y4tueh_gre2_saldos_del_grupo_rapidos_prueba.sql
-- cambia: public._conta_grupo_entre(uuid,uuid,date,date) · prueba: supabase/staging/sql/20261231_y4tueh_gre2_saldos_del_grupo_rapidos_prueba.sql
--
-- supabase/migrations/20261231T2300_y4tueh_gre2_saldos_del_grupo_rapidos.sql
--
-- GRE2 · LOS INFORMES DEL GRUPO, SIN CORTES. El 31/12 el Balance de un grupo tardó más de 5 s tres veces y una se cortó a los 8 (error 500). Las dos funciones que
-- leen los apuntes de una empresa buscaban sus asientos solo por fecha: recorrían los de TODAS las empresas del ejercicio (139.917 asientos para quedarse con los
-- 2.273 de la que se pedía). Ahora se buscan primero por empresa y fecha, con el índice que ya existe (idx_journal_entry_empresa_fecha).
--   1. conta_saldos_cuentas: la usan también el Balance, la cuenta de resultados y Sumas y saldos de una empresa.
--   2. _conta_grupo_entre: lo que las empresas del grupo tienen entre ellas.
-- Las cifras no cambian: un apunte es siempre de la misma empresa que su asiento (lo exige trg_journal_line_coherente).
--
-- Antes de dar el cambio por bueno compara, en la misma transacción, la de antes y la nueva en todas las empresas y ejercicios: con una sola diferencia, falla entera.
--
-- Misma firma, mismos permisos y con su respaldo. No escribe en ninguna fila. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261231T2300_y4tueh_gre2_saldos_del_grupo_rapidos.down.sql

select public._respaldar_funcion('public.conta_saldos_cuentas(uuid,date,date,boolean)', '20261231T2300_y4tueh_gre2_saldos_del_grupo_rapidos');
select public._respaldar_funcion('public._conta_grupo_entre(uuid,uuid,date,date)', '20261231T2300_y4tueh_gre2_saldos_del_grupo_rapidos');

-- 0 · Las de antes, aparte, para comparar al final (solo en esta transacción) ───────────────────────────────────────────────
do $$ begin
  execute replace(pg_get_functiondef('public.conta_saldos_cuentas(uuid,date,date,boolean)'::regprocedure), 'FUNCTION public.conta_saldos_cuentas(', 'FUNCTION pg_temp.gre2_saldos_antes(');
  execute replace(pg_get_functiondef('public._conta_grupo_entre(uuid,uuid,date,date)'::regprocedure), 'FUNCTION public._conta_grupo_entre(', 'FUNCTION pg_temp.gre2_entre_antes(');
end $$;

-- 1 y 2 · Las dos funciones ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_saldos_cuentas(p_company uuid, p_desde date, p_hasta date, p_por_local boolean default false)
returns table (company_account_id uuid, code text, name text, template_code text, location_id uuid, brand_id uuid,
               inicial_debe numeric, inicial_haber numeric,
               apertura_debe numeric, apertura_haber numeric,
               periodo_debe numeric, periodo_haber numeric,
               regularizacion_debe numeric, regularizacion_haber numeric,
               cierre_debe numeric, cierre_haber numeric)
language sql stable security invoker set search_path = public as $$
  with ej as (
    select starts_on from public.fiscal_year where company_id = p_company and p_hasta between starts_on and ends_on limit 1
  ), cierre as (
    select c.regularization_entry_id r, c.closing_entry_id c, c.opening_entry_id o
      from public.fiscal_year_closing c where c.company_id = p_company
  ), l as (
    select l.*, case
             when l.source_type = 'opening' or l.entry_id in (select o from cierre) then 'apertura'
             when l.entry_id in (select r from cierre where r is not null) then 'regularizacion'
             when l.entry_id in (select c from cierre where c is not null) then 'cierre'
             when l.source_type = 'closing' then 'cierre'
             else 'normal' end as clase
      from public.journal_ledger l
     where l.company_id = p_company
       and l.entry_date between coalesce((select starts_on from ej), p_desde) and p_hasta
       -- Los asientos, primero por la empresa: sin esto se recorrían los de todas las empresas en esas fechas.
       and l.entry_id in (select x.id from public.journal_entry x where x.company_id = p_company and x.entry_date between coalesce((select starts_on from ej), p_desde) and p_hasta)
  )
  select l.company_account_id, l.account_code, l.account_name, l.template_code,
         case when p_por_local then l.location_id end, case when p_por_local then l.brand_id end,
         coalesce(sum(l.debit)  filter (where l.entry_date < p_desde and l.clase = 'normal'), 0),
         coalesce(sum(l.credit) filter (where l.entry_date < p_desde and l.clase = 'normal'), 0),
         coalesce(sum(l.debit)  filter (where l.clase = 'apertura'), 0),
         coalesce(sum(l.credit) filter (where l.clase = 'apertura'), 0),
         coalesce(sum(l.debit)  filter (where l.entry_date >= p_desde and l.clase = 'normal'), 0),
         coalesce(sum(l.credit) filter (where l.entry_date >= p_desde and l.clase = 'normal'), 0),
         coalesce(sum(l.debit)  filter (where l.clase = 'regularizacion'), 0),
         coalesce(sum(l.credit) filter (where l.clase = 'regularizacion'), 0),
         coalesce(sum(l.debit)  filter (where l.clase = 'cierre'), 0),
         coalesce(sum(l.credit) filter (where l.clase = 'cierre'), 0)
    from l
   group by 1, 2, 3, 4, 5, 6
   order by 2
$$;

create or replace function public._conta_grupo_entre(p_grupo uuid, p_company uuid, p_desde date, p_hasta date)
returns table (con uuid, code text, name text, template_code text, inicial_debe numeric, inicial_haber numeric, apertura_debe numeric, apertura_haber numeric,
               periodo_debe numeric, periodo_haber numeric, regularizacion_debe numeric, regularizacion_haber numeric, mezclados bigint)
language sql stable security definer set search_path = public as $$
  with otras as (
    -- Un N.I.F., una empresa: si dos fichas de Sumied lo comparten, la primera.
    select distinct on (public._conta_nif_clave(c.tax_id)) public._conta_nif_clave(c.tax_id) nif, c.id
      from public.conta_grupo_empresas_miembro m join public.company c on c.id = m.company_id
     where m.grupo_id = p_grupo and c.id <> p_company and public._conta_nif_clave(c.tax_id) is not null
       and public._conta_nif_clave(c.tax_id) is distinct from (select public._conta_nif_clave(y.tax_id) from public.company y where y.id = p_company)
     order by public._conta_nif_clave(c.tax_id), c.created_at, c.id
  ), cuenta_nif as (
    -- De quién es cada subcuenta: solo si todas sus fichas son del mismo N.I.F. (una «clientes varios» no es de nadie).
    select k.company_account_id, min(n.nif) nif
      from public.company_account_link k
      cross join lateral (
        select public._conta_nif_clave(p.tax_id) nif from public.party p where k.entity = 'customer' and p.account_id = k.account_id and p.id::text = k.entity_id
        union all
        select public._conta_nif_clave(s.tax_id) from public.supplier s where k.entity = 'supplier' and s.account_id = k.account_id and s.id::text = k.entity_id) n
     where k.company_id = p_company and k.entity in ('customer', 'supplier')
     group by k.company_account_id having count(distinct coalesce(n.nif, '')) = 1
  ), ej as (
    select starts_on from public.fiscal_year where company_id = p_company and p_hasta between starts_on and ends_on limit 1
  ), cierre as (
    select c.regularization_entry_id r, c.closing_entry_id c, c.opening_entry_id o from public.fiscal_year_closing c where c.company_id = p_company
  ), l as materialized (
    select g.entry_id, g.entry_date, g.account_code, g.account_name, g.template_code, g.debit, g.credit,
           case when g.source_type = 'opening' or g.entry_id in (select o from cierre) then 'apertura'
                when g.entry_id in (select r from cierre where r is not null) then 'regularizacion'
                when g.entry_id in (select c from cierre where c is not null) or g.source_type = 'closing' then 'cierre'
                else 'normal' end as clase,
           -- El tercero de la línea manda; si no lo dice, el dueño de su subcuenta; y si tampoco, el del asiento.
           case when g.account_code ~ '^4[0134]' then coalesce(
             (select public._conta_nif_clave(p.tax_id) from public.journal_line j join public.party p on p.id = j.party_id where j.id = g.line_id),
             n.nif, (select public._conta_nif_clave(p.tax_id) from public.party p where p.id = g.party_id)) end as nif
      from public.journal_ledger g left join cuenta_nif n on n.company_account_id = g.company_account_id
     where g.company_id = p_company and g.entry_date between coalesce((select starts_on from ej), p_desde) and p_hasta
       -- Los asientos, primero por la empresa: sin esto se recorrían los de todas las empresas en esas fechas.
       and g.entry_id in (select x.id from public.journal_entry x where x.company_id = p_company and x.entry_date between coalesce((select starts_on from ej), p_desde) and p_hasta)
  ), t as (
    select l.*, o.id as con from l left join otras o on o.nif = l.nif
  ), asiento as (
    -- Las facturas entre ellas: con una del grupo y sin banco (la comisión de un cobro no es entre ellas).
    select entry_id, min(con::text)::uuid con, count(distinct con) = 1 and count(*) filter (where account_code ~ '^4[0134]' and con is null) = 0 as limpio
      from t where clase = 'normal' group by entry_id
    having count(con) > 0 and count(*) filter (where account_code ~ '^57') = 0 and count(*) filter (where account_code ~ '^[67]') > 0
  ), suyas as (
    select t.con, t.account_code, t.account_name, t.template_code, t.clase, t.entry_date, t.debit, t.credit from t where t.con is not null and t.clase <> 'cierre'
    union all
    select a.con, t.account_code, t.account_name, t.template_code, t.clase, t.entry_date, t.debit, t.credit
      from t join asiento a on a.entry_id = t.entry_id and a.limpio where t.account_code ~ '^[67]'
  )
  select s.con, s.account_code, s.account_name, s.template_code,
         coalesce(sum(s.debit) filter (where s.clase = 'normal' and s.entry_date < p_desde), 0), coalesce(sum(s.credit) filter (where s.clase = 'normal' and s.entry_date < p_desde), 0),
         coalesce(sum(s.debit) filter (where s.clase = 'apertura'), 0), coalesce(sum(s.credit) filter (where s.clase = 'apertura'), 0),
         coalesce(sum(s.debit) filter (where s.clase = 'normal' and s.entry_date >= p_desde), 0), coalesce(sum(s.credit) filter (where s.clase = 'normal' and s.entry_date >= p_desde), 0),
         coalesce(sum(s.debit) filter (where s.clase = 'regularizacion'), 0), coalesce(sum(s.credit) filter (where s.clase = 'regularizacion'), 0),
         (select count(*) from asiento where not limpio)
    from suyas s group by 1, 2, 3, 4
  union all
  -- Sin nada que quitar, pero con asientos mezclados: también se dice.
  select null, null, null, null, 0, 0, 0, 0, 0, 0, 0, 0, (select count(*) from asiento where not limpio)
   where not exists (select 1 from suyas) and exists (select 1 from asiento where not limpio)
$$;

-- 3 · Las mismas cifras, al céntimo, o no entra: cada empresa y ejercicio con asientos, y cada empresa de cada grupo, la de antes y la nueva en la misma lectura.
set local statement_timeout = '14min';
do $$
declare f record; n int; ejercicios int := 0;
begin
  for f in select y.company_id, y.starts_on, y.ends_on from public.fiscal_year y
            where exists (select 1 from public.journal_entry e where e.company_id = y.company_id and e.entry_date between y.starts_on and y.ends_on) loop
    with a as materialized (select * from pg_temp.gre2_saldos_antes(f.company_id, f.ends_on - 91, f.ends_on, true)),
         b as materialized (select * from public.conta_saldos_cuentas(f.company_id, f.ends_on - 91, f.ends_on, true))
    select count(*) into n from ((select * from a except all select * from b) union all (select * from b except all select * from a)) x;
    if n <> 0 then raise exception 'GRE2: % saldos distintos en una empresa (% a %). No se cambia nada.', n, f.starts_on, f.ends_on; end if;
    ejercicios := ejercicios + 1;
  end loop;
  for f in select m.grupo_id, m.company_id, y.starts_on, y.ends_on from public.conta_grupo_empresas_miembro m join public.fiscal_year y on y.company_id = m.company_id loop
    with a as materialized (select * from pg_temp.gre2_entre_antes(f.grupo_id, f.company_id, f.ends_on - 91, f.ends_on)),
         b as materialized (select * from public._conta_grupo_entre(f.grupo_id, f.company_id, f.ends_on - 91, f.ends_on))
    select count(*) into n from ((select * from a except all select * from b) union all (select * from b except all select * from a)) x;
    if n <> 0 then raise exception 'GRE2: % saldos entre empresas distintos (% a %). No se cambia nada.', n, f.starts_on, f.ends_on; end if;
  end loop;
  raise notice 'GRE2: % ejercicios comparados, iguales.', ejercicios;
end $$;
drop function pg_temp.gre2_saldos_antes(uuid, date, date, boolean);
drop function pg_temp.gre2_entre_antes(uuid, uuid, date, date);
reset statement_timeout;

notify pgrst, 'reload schema';
