-- cambia: public.conta_saldos_cuentas(uuid,date,date,boolean) · prueba: supabase/staging/sql/20270102_5ifkx2_sal3_saldos_que_vienen_prueba.sql
-- cambia: public._conta_grupo_entre(uuid,uuid,date,date) · prueba: supabase/staging/sql/20270102_5ifkx2_sal3_saldos_que_vienen_prueba.sql
-- cambia: public.conta_saldo_bancos(uuid,date) · prueba: supabase/staging/sql/20270102_5ifkx2_sal3_saldos_que_vienen_prueba.sql
-- cambia: public.bank_saldos_cuentas(uuid,date,text[]) · prueba: supabase/staging/sql/20270102_5ifkx2_sal3_saldos_que_vienen_prueba.sql
-- cambia: public.bank_saldo_diario(uuid,date,text) · prueba: supabase/staging/sql/20270102_5ifkx2_sal3_saldos_que_vienen_prueba.sql
-- cambia: public._bank_mes_estado(uuid,date) · prueba: supabase/staging/sql/20270102_5ifkx2_sal3_saldos_que_vienen_prueba.sql
-- cambia: public.conta_informe_cliente(uuid,date,text) · prueba: supabase/staging/sql/20270102_5ifkx2_sal3_saldos_que_vienen_prueba.sql
-- cambia: public._conta_informe_apuntes(uuid,date,date) · prueba: supabase/staging/sql/20270102_5ifkx2_sal3_saldos_que_vienen_prueba.sql
-- cambia: public.conta_cierre_enlazar(uuid,uuid,uuid,uuid) · prueba: supabase/staging/sql/20270102_5ifkx2_sal3_saldos_que_vienen_prueba.sql
--
-- supabase/migrations/20270102T0730_5ifkx2_sal3_saldos_que_vienen.sql
--
-- SAL3 · LOS SALDOS QUE VIENEN DEL AÑO ANTERIOR. Medido en producción el 2/01/2027: los saldos de cada cuenta se suman desde el primer día del ejercicio, y lo de
-- antes solo entraba por el asiento de apertura, que no existe hasta que se cierra el año. El 1 de enero, con 2026 abierto, todo salía a 0: Sumas y saldos,
-- Balance, lo que te deben y debes, el saldo del banco en contabilidad y los informes. Y al revés: las cuentas del banco suman desde siempre sin el asiento de cierre,
-- y al cerrar el año en Sumied habrían contado dos veces (lo de 2026 y su apertura).
--
-- Una sola vara para todos:
--   1. _conta_arranque: desde qué día hay que sumar para tener el saldo a una fecha. El primer día de su ejercicio si ese ejercicio tiene su apertura validada (la de
--      Sumied o la que llegue de Cegid); si no, el del ejercicio anterior, y así hacia atrás. Solo para los ejercicios que empiezan en 2027 o después: lo de 2026 y
--      antes se queda exactamente como está. Si 2026 llegó sin su apertura y 2025 tiene saldos, 2027 los lleva también, como ya hacían el extracto y el banco.
--   2. _conta_asientos_de_cierre: qué asientos son de apertura, de regularización y de cierre, y los que los anulan. El cierre nunca entra en un saldo que se arrastra.
--   3. conta_saldos_que_vienen: el saldo con el que empieza cada cuenta mientras no hay apertura. Gastos e ingresos, a la 129, como hará el cierre. NO escribe ningún
--      asiento: en cuanto se valida la apertura, esta función no da nada y manda ella. Por eso no puede contar dos veces.
--   4. Las que dan saldos las usan. Cada una, con la misma firma, los mismos permisos y su respaldo.
--   5. No se prepara el cierre de un ejercicio si el anterior sigue sin cerrar: su cierre saldría con saldos que no están en ningún asiento suyo.
--
-- Antes de darlo por bueno compara en la misma transacción, en todas las empresas: lo de 2026 y antes, idéntico al céntimo; cada cuenta empieza 2027 como acabó 2026.
-- No escribe en ninguna fila. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20270102T0730_5ifkx2_sal3_saldos_que_vienen.down.sql

create or replace function pg_temp.sal3_cambiar(p_firma text, p_de text, p_a text) returns void language plpgsql as $$
declare v_def text; v_n int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if v_def is null then raise exception 'SAL3: % no existe: no se toca.', p_firma; end if;
  if strpos(v_def, p_a) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_de, ''))) / length(p_de);
  if v_n <> 1 then raise exception 'SAL3: % no es la medida (% veces lo que se cambia, y era 1): no se toca.', p_firma, v_n; end if;
  perform public._respaldar_funcion(p_firma, '20270102T0730_5ifkx2_sal3_saldos_que_vienen');
  execute replace(v_def, p_de, p_a);
end $$;

select public._respaldar_funcion('public.conta_saldos_cuentas(uuid,date,date,boolean)', '20270102T0730_5ifkx2_sal3_saldos_que_vienen');
select public._respaldar_funcion('public._conta_grupo_entre(uuid,uuid,date,date)', '20270102T0730_5ifkx2_sal3_saldos_que_vienen');

-- 0 · Las de antes, aparte, para comparar al final (solo en esta transacción) ───────────────────────────────────────────────
do $$ begin
  execute replace(pg_get_functiondef('public.conta_saldos_cuentas(uuid,date,date,boolean)'::regprocedure), 'FUNCTION public.conta_saldos_cuentas(', 'FUNCTION pg_temp.sal3_saldos_antes(');
  execute replace(pg_get_functiondef('public._conta_grupo_entre(uuid,uuid,date,date)'::regprocedure), 'FUNCTION public._conta_grupo_entre(', 'FUNCTION pg_temp.sal3_entre_antes(');
  execute replace(pg_get_functiondef('public.bank_saldos_cuentas(uuid,date,text[])'::regprocedure), 'FUNCTION public.bank_saldos_cuentas(', 'FUNCTION pg_temp.sal3_bancos_antes(');
end $$;

-- 1 · Los asientos de apertura, regularización y cierre ───────────────────────────────────────────────────────────────────
create or replace function public._conta_asientos_de_cierre(p_company uuid)
returns table (entry_id uuid, clase text, traido boolean)
language sql stable security invoker set search_path = public as $$
  with c as (
    select f.regularization_entry_id r, f.closing_entry_id c, f.opening_entry_id o from public.fiscal_year_closing f where f.company_id = p_company
  ), b as (
    select e.id,
           -- Una apertura anulada (al reabrir) no cuenta, ni su contraasiento, que lleva la fecha del día en que se reabre: si no, los meses de en medio la sumaban.
           case when e.source_type = 'opening' and e.status = 'anulado' then 'anulada'
                when e.source_type = 'opening' or e.id in (select o from c where o is not null) then 'apertura'
                when e.id in (select r from c where r is not null) then 'regularizacion'
                else 'cierre' end as clase,
           e.source_type = 'migrated' as traido
      from public.journal_entry e
     where e.company_id = p_company
       and (e.source_type in ('opening', 'closing') or e.id in (select unnest(array[r, c, o]) from c)
            -- El cierre que llega de Cegid: «Cierre del ejercicio», el último día de un ejercicio y sin gastos ni ingresos. Los ajustes de fin de año que se
            -- llaman parecido («CIERRE 3112-CLIENTES», «CIERRE EJERCICIO 2025») no lo son.
            or (e.source_type = 'migrated' and e.concept ~* '^\s*((asiento\s+de\s+)?cierre\s+del\s+ejercicio|asiento\s+de\s+cierre)'
                and exists (select 1 from public.fiscal_year y where y.company_id = p_company and y.ends_on = e.entry_date)
                and not exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id
                                 where l.entry_id = e.id and coalesce(a.template_code, a.code) ~ '^[67]')))
  )
  select b.id, b.clase, b.traido from b
  union all
  -- El contraasiento de uno de ellos (al reabrir un ejercicio) es de su misma clase: los dos juntos no dejan nada.
  select v.id, b.clase, b.traido from b join public.journal_entry v on v.company_id = p_company and v.reverses_entry_id = b.id
$$;

-- 2 · Desde qué día se suma ───────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_arranque(p_company uuid, p_fecha date)
returns date language plpgsql stable security invoker set search_path = public as $$
declare v_ini date; v_fin date; v_antes record;
begin
  select y.starts_on, y.ends_on into v_ini, v_fin from public.fiscal_year y where y.company_id = p_company and p_fecha between y.starts_on and y.ends_on limit 1;
  -- Solo para los ejercicios desde 2027: lo anterior se enseña como está hoy, igual que llegó de Cegid.
  if v_ini is null or v_ini < date '2027-01-01' then return v_ini; end if;
  loop
    -- Con su apertura validada no hace falta mirar atrás. La de Cegid llega como un asiento más del primer día del ejercicio.
    exit when exists (
      select 1 from public.journal_entry e
       where e.company_id = p_company and e.status = 'validado' and e.entry_date between v_ini and v_fin and e.reverses_entry_id is null
         and (e.source_type = 'opening'
              or e.id in (select f.opening_entry_id from public.fiscal_year_closing f where f.company_id = p_company and f.opening_entry_id is not null)
              or (e.entry_date = v_ini and (
                    e.concept ~* '^\s*(asiento\s+(de\s+)?)?(apertura|saldos?\s+iniciales)(\s+(del?\s+)?(ejercicio|a[ñn]o|al?\M|\d).*)?\s*$|apertura\s*$'
                    -- Con otro nombre («Apertura contable», «Asiento inicial»), si además lleva el capital o los resultados (grupo 1) y ningún gasto ni ingreso.
                    or (e.concept ~* '^\s*(asiento\s+(de\s+)?)?(apertura|saldos?\s+iniciales|inicial)\M'
                        and exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = e.id and a.code like '1%')
                        and not exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = e.id and a.code ~ '^[67]'))))));
    select y.starts_on, y.ends_on into v_antes from public.fiscal_year y where y.company_id = p_company and y.ends_on < v_ini order by y.ends_on desc limit 1;
    exit when v_antes.starts_on is null;
    v_ini := v_antes.starts_on; v_fin := v_antes.ends_on;
  end loop;
  return v_ini;
end $$;

-- 3 · El saldo con el que empieza cada cuenta mientras no hay apertura ───────────────────────────────────────────────────────
create or replace function public.conta_saldos_que_vienen(p_company uuid, p_fecha date, p_por_local boolean default false, p_cuenta text default null)
returns table (company_account_id uuid, code text, name text, template_code text, location_id uuid, brand_id uuid, comun boolean, debe numeric, haber numeric, desde date, hasta date)
language sql stable security invoker set search_path = public as $$
  with r as materialized (
    -- Sin nada que traer (ya hay apertura, o no hay ejercicio anterior) no queda fila, y no se lee ni un apunte.
    select x.d as desde, y.starts_on - 1 as hasta
      from public.fiscal_year y cross join lateral (select public._conta_arranque(p_company, p_fecha) as d) x
     where y.company_id = p_company and p_fecha between y.starts_on and y.ends_on and x.d < y.starts_on
  ), res as (
    -- La 129 de apunte: la misma que usa el cierre.
    select a.id, a.code, a.name, a.template_code from public.company_account a
     where a.company_id = p_company and a.code like '129%'
       and not exists (select 1 from public.company_account h where h.company_id = p_company and h.code like a.code || '_%')
     order by a.code limit 1
  ), fuera as materialized (
    select k.entry_id from public._conta_asientos_de_cierre(p_company) k where k.clase in ('cierre', 'anulada') and exists (select 1 from r)
  ), l as (
    select g.company_account_id, g.account_code, g.account_name, g.template_code, g.location_id, g.brand_id, g.is_common, g.debit - g.credit as saldo,
           coalesce(g.template_code, g.account_code) ~ '^[67]' and exists (select 1 from res) as al_resultado
      from public.journal_ledger g
     where g.company_id = p_company and g.entry_date between (select r.desde from r) and (select r.hasta from r)
       and g.entry_id in (select x.id from public.journal_entry x where x.company_id = p_company and x.entry_date between (select r.desde from r) and (select r.hasta from r))
       and g.entry_id not in (select f.entry_id from fuera f)
       and (p_cuenta is null or g.account_code like p_cuenta || '%'
            or (coalesce(g.template_code, g.account_code) ~ '^[67]' and (select res.code from res) like p_cuenta || '%'))
  ), s as (
    select case when l.al_resultado then (select res.id from res) else l.company_account_id end as id,
           case when l.al_resultado then (select res.code from res) else l.account_code end as code,
           case when l.al_resultado then (select res.name from res) else l.account_name end as name,
           case when l.al_resultado then (select res.template_code from res) else l.template_code end as tc,
           case when p_por_local and not l.al_resultado then l.location_id end as loc, case when p_por_local and not l.al_resultado then l.brand_id end as marca,
           p_por_local and not l.al_resultado and coalesce(l.is_common, false) as comun, sum(l.saldo) as saldo
      from l group by 1, 2, 3, 4, 5, 6, 7
  )
  select s.id, s.code, s.name, s.tc, s.loc, s.marca, s.comun, greatest(s.saldo, 0), greatest(-s.saldo, 0), r.desde, r.hasta
    from s, r where s.saldo <> 0 and (p_cuenta is null or s.code like p_cuenta || '%')
$$;

-- Lo mismo para las cuentas del banco, que suman los apuntes de una cuenta de una vez: desde qué día, y qué asientos no cuentan (los de cierre, la apertura anulada y, mientras los saldos
-- vienen sumados, la apertura que aún está propuesta).
create or replace function public._conta_que_se_suma(p_company uuid, p_fecha date)
returns table (desde date, fuera uuid[])
language sql stable security invoker set search_path = public as $$
  select coalesce(x.d, '-infinity'::date),
         coalesce((select array_agg(k.entry_id) from public._conta_asientos_de_cierre(p_company) k
                    where k.clase = 'anulada' or (k.clase = 'cierre' and (x.d is not null or not k.traido))
                       or (k.clase = 'apertura' and x.vienen and exists (select 1 from public.journal_entry e where e.id = k.entry_id and e.status = 'propuesto'))), '{}'::uuid[])
    from (select case when y.starts_on >= date '2027-01-01' then public._conta_arranque(p_company, p_fecha) end as d,
                 coalesce(y.starts_on >= date '2027-01-01' and public._conta_arranque(p_company, p_fecha) < y.starts_on, false) as vienen
            from (select 1) u left join public.fiscal_year y on y.company_id = p_company and p_fecha between y.starts_on and y.ends_on limit 1) x
$$;

revoke all on function public._conta_asientos_de_cierre(uuid) from public, anon;
revoke all on function public._conta_arranque(uuid, date) from public, anon;
revoke all on function public.conta_saldos_que_vienen(uuid, date, boolean, text) from public, anon;
revoke all on function public._conta_que_se_suma(uuid, date) from public, anon;
grant execute on function public._conta_asientos_de_cierre(uuid) to authenticated, service_role;
grant execute on function public._conta_arranque(uuid, date) to authenticated, service_role;
grant execute on function public.conta_saldos_que_vienen(uuid, date, boolean, text) to authenticated, service_role;
grant execute on function public._conta_que_se_suma(uuid, date) to authenticated, service_role;

-- 4 · Las que dan saldos ──────────────────────────────────────────────────────────────────────────────────────────────────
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
  ), k as materialized (
    select entry_id, clase from public._conta_asientos_de_cierre(p_company) where not traido
  ), l as (
    select g.company_account_id, g.account_code, g.account_name, g.template_code, g.location_id, g.brand_id, g.entry_date, g.debit, g.credit, coalesce(k.clase, 'normal') as clase
      from public.journal_ledger g left join k on k.entry_id = g.entry_id
     where g.company_id = p_company
       and g.entry_date between coalesce((select starts_on from ej), p_desde) and p_hasta
       -- Los asientos, primero por la empresa: sin esto se recorrían los de todas las empresas en esas fechas.
       and g.entry_id in (select x.id from public.journal_entry x where x.company_id = p_company and x.entry_date between coalesce((select starts_on from ej), p_desde) and p_hasta)
       and k.clase is distinct from 'anulada'
    union all
    -- SAL3 · Con el año anterior sin cerrar, sus saldos hacen de apertura.
    select v.company_account_id, v.code, v.name, v.template_code, v.location_id, v.brand_id, v.hasta, v.debe, v.haber, 'apertura'
      from public.conta_saldos_que_vienen(p_company, p_hasta, p_por_local) v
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
    -- SAL3 · Con el año anterior sin cerrar se suma también lo suyo (arranque), como apertura.
    select f.starts_on, public._conta_arranque(p_company, p_hasta) as arranque from public.fiscal_year f where f.company_id = p_company and p_hasta between f.starts_on and f.ends_on limit 1
  ), cierre as materialized (
    select entry_id, clase, traido from public._conta_asientos_de_cierre(p_company)
  ), l as materialized (
    select g.entry_id, g.entry_date, g.account_code, g.account_name, g.template_code, g.debit, g.credit,
           coalesce(g.entry_date < (select starts_on from ej), false) as previo,
           case when k.clase is null or (k.traido and g.entry_date >= coalesce((select starts_on from ej), p_desde)) then 'normal' else k.clase end as clase,
           -- El tercero de la línea manda; si no lo dice, el dueño de su subcuenta; y si tampoco, el del asiento.
           case when g.account_code ~ '^4[0134]' then coalesce(
             (select public._conta_nif_clave(p.tax_id) from public.journal_line j join public.party p on p.id = j.party_id where j.id = g.line_id),
             n.nif, (select public._conta_nif_clave(p.tax_id) from public.party p where p.id = g.party_id)) end as nif
      from public.journal_ledger g left join cuenta_nif n on n.company_account_id = g.company_account_id left join cierre k on k.entry_id = g.entry_id
     where g.company_id = p_company and g.entry_date between coalesce((select arranque from ej), p_desde) and p_hasta
       -- Los asientos, primero por la empresa: sin esto se recorrían los de todas las empresas en esas fechas.
       and g.entry_id in (select x.id from public.journal_entry x where x.company_id = p_company and x.entry_date between coalesce((select arranque from ej), p_desde) and p_hasta)
  ), t as (
    select l.*, o.id as con from l left join otras o on o.nif = l.nif
  ), asiento as (
    -- Las facturas entre ellas: con una del grupo y sin banco (la comisión de un cobro no es entre ellas).
    select entry_id, min(con::text)::uuid con, count(distinct con) = 1 and count(*) filter (where account_code ~ '^4[0134]' and con is null) = 0 as limpio
      from t where clase = 'normal' and not previo group by entry_id
    having count(con) > 0 and count(*) filter (where account_code ~ '^57') = 0 and count(*) filter (where account_code ~ '^[67]') > 0
  ), suyas as (
    -- De lo que viene del año anterior, solo lo que se deben: sus ventas y compras ya son resultado, como tras la apertura.
    select t.con, t.account_code, t.account_name, t.template_code, t.clase, t.entry_date, t.debit, t.credit
      from t where t.con is not null and not t.previo and t.clase not in ('cierre', 'anulada')
    union all
    select t.con, t.account_code, t.account_name, t.template_code, 'apertura', max(t.entry_date), greatest(sum(t.debit - t.credit), 0), greatest(sum(t.credit - t.debit), 0)
      from t where t.con is not null and t.previo and t.clase not in ('cierre', 'anulada') and t.account_code ~ '^4[0134]'
     group by 1, 2, 3, 4 having sum(t.debit - t.credit) <> 0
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

-- Lo propuesto del banco: la apertura propuesta no se suma a unos saldos que ya la llevan.
select pg_temp.sal3_cambiar('public.conta_saldo_bancos(uuid,date)',
  'and e.entry_date <= p_hasta and e.source_type <> ''closing''), 0), 2) end,',
  'and e.entry_date <= p_hasta and e.source_type <> ''closing'' and e.id <> all ((select q.fuera from public._conta_que_se_suma(p_company, p_hasta) q)::uuid[])), 0), 2) end,');
select pg_temp.sal3_cambiar('public.bank_saldos_cuentas(uuid,date,text[])',
  'and je.entry_date <= p_hasta and je.source_type not in (''closing'')))',
  'and je.entry_date <= p_hasta and je.source_type not in (''closing'')
          and je.entry_date >= (select q.desde from public._conta_que_se_suma(p_company, p_hasta) q) and je.id <> all ((select q.fuera from public._conta_que_se_suma(p_company, p_hasta) q)::uuid[])))');
select pg_temp.sal3_cambiar('public.bank_saldo_diario(uuid,date,text)',
  'and je.entry_date <= p_hasta and je.source_type <> ''closing''',
  'and je.entry_date <= p_hasta and je.source_type <> ''closing''
     and je.entry_date >= (select q.desde from public._conta_que_se_suma(p_company, p_hasta) q) and je.id <> all ((select q.fuera from public._conta_que_se_suma(p_company, p_hasta) q)::uuid[])');
select pg_temp.sal3_cambiar('public._bank_mes_estado(uuid,date)',
  'and je.entry_date <= v_hasta and je.source_type <> ''closing'';',
  'and je.entry_date <= v_hasta and je.source_type <> ''closing''
     and je.entry_date >= (select q.desde from public._conta_que_se_suma(v_t.company_id, v_hasta) q) and je.id <> all ((select q.fuera from public._conta_que_se_suma(v_t.company_id, v_hasta) q)::uuid[]);');

-- En staging, esa función resta además lo que había la víspera del corte del banco (en producción aún no): cada suma, a su día y con la misma vara.
do $$ begin
  if strpos(pg_get_functiondef('public._bank_mes_estado(uuid,date)'::regprocedure), 'and je.entry_date <= v_vispera and je.source_type <> ''closing''') > 0 then
    perform pg_temp.sal3_cambiar('public._bank_mes_estado(uuid,date)',
      'and je.entry_date <= v_vispera and je.source_type <> ''closing''',
      'and je.entry_date <= v_vispera and je.source_type <> ''closing''
       and je.entry_date >= (select q.desde from public._conta_que_se_suma(v_t.company_id, v_vispera) q) and je.id <> all ((select q.fuera from public._conta_que_se_suma(v_t.company_id, v_vispera) q)::uuid[])');
  end if;
end $$;

-- El informe mensual del cliente: su Balance empieza con lo que viene del año anterior (el de la columna de al lado, también).
select pg_temp.sal3_cambiar('public.conta_informe_cliente(uuid,date,text)',
  'into v_base from public._conta_informe_apuntes(p_company, v_lee_desde, v_hasta) x;',
  'into v_base from public._conta_informe_apuntes(p_company, v_lee_desde, v_hasta) x;
  select v_base || coalesce(jsonb_agg(jsonb_build_object(''company_account_id'', v.company_account_id, ''code'', v.code, ''name'', v.name, ''tc'', coalesce(v.template_code, v.code),
                                                         ''mes'', f.ini, ''clase'', ''apertura'', ''is_common'', false, ''debe'', v.debe, ''haber'', v.haber)), ''[]'') into v_base
    from (values (v_ini, v_hasta), (v_ini_aa, v_hasta_aa)) f(ini, fecha) cross join lateral public.conta_saldos_que_vienen(p_company, f.fecha) v;   -- SAL3');
-- Y el contraasiento de un cierre reabierto es de la clase de lo que anula, también en el informe: antes salía como un movimiento más.
select pg_temp.sal3_cambiar('public._conta_informe_apuntes(uuid,date,date)',
  'from e left join fin f on f.entry_id = e.id',
  'from e left join fin f on f.entry_id = e.id left join public._conta_asientos_de_cierre(p_company) rv on rv.entry_id = e.id');
select pg_temp.sal3_cambiar('public._conta_informe_apuntes(uuid,date,date)',
  '           case
             when e.id in (select o from c where o is not null)',
  '           case
             when rv.clase = ''anulada'' then ''cierre''   -- SAL3: fuera del Balance, como el cierre
             when rv.clase is not null and e.source_type = ''reversal'' then rv.clase
             when e.id in (select o from c where o is not null)');

-- 5 · Un ejercicio no se cierra con el anterior abierto ───────────────────────────────────────────────────────────────────────
select pg_temp.sal3_cambiar('public.conta_cierre_enlazar(uuid,uuid,uuid,uuid)',
  'if exists (select 1 from public.journal_entry e where e.id in (p_regularizacion, p_cierre)',
  'if exists (select 1 from public.conta_saldos_que_vienen(v_y.company_id, v_y.ends_on)) then   -- SAL3
    raise exception ''Antes de cerrar % hay que cerrar el ejercicio anterior: sus saldos aún vienen sumados, sin su asiento de apertura.'', v_y.code using errcode = ''23514'';
  end if;
  if exists (select 1 from public.journal_entry e where e.id in (p_regularizacion, p_cierre)');

-- 6 · O cuadra todo, o no entra ─────────────────────────────────────────────────────────────────────────────────────────────
set local statement_timeout = '14min';
do $$
declare f record; n int; ejercicios int := 0; empresas int := 0; d numeric;
begin
  -- a · Lo de 2026 y antes, idéntico: los saldos, lo de entre empresas de un grupo y las cuentas de los bancos.
  for f in select y.company_id, y.starts_on, y.ends_on from public.fiscal_year y
            where y.starts_on < '2027-01-01' and exists (select 1 from public.journal_entry e where e.company_id = y.company_id and e.entry_date between y.starts_on and y.ends_on) loop
    with a as materialized (select * from pg_temp.sal3_saldos_antes(f.company_id, f.ends_on - 91, f.ends_on, true)),
         b as materialized (select * from public.conta_saldos_cuentas(f.company_id, f.ends_on - 91, f.ends_on, true))
    select count(*) into n from ((select * from a except all select * from b) union all (select * from b except all select * from a)) x;
    if n <> 0 then raise exception 'SAL3: % saldos distintos en una empresa (% a %). No se cambia nada.', n, f.starts_on, f.ends_on; end if;
    ejercicios := ejercicios + 1;
  end loop;
  for f in select m.grupo_id, m.company_id, y.starts_on, y.ends_on from public.conta_grupo_empresas_miembro m join public.fiscal_year y on y.company_id = m.company_id where y.starts_on < '2027-01-01' loop
    with a as materialized (select * from pg_temp.sal3_entre_antes(f.grupo_id, f.company_id, f.ends_on - 91, f.ends_on)),
         b as materialized (select * from public._conta_grupo_entre(f.grupo_id, f.company_id, f.ends_on - 91, f.ends_on))
    select count(*) into n from ((select * from a except all select * from b) union all (select * from b except all select * from a)) x;
    if n <> 0 then raise exception 'SAL3: % saldos entre empresas distintos (% a %). No se cambia nada.', n, f.starts_on, f.ends_on; end if;
  end loop;
  for f in select distinct t.company_id, h.hasta from public.treasury_account t, (values (date '2026-10-31'), (date '2026-12-31')) h(hasta) where t.kind = 'bank' and t.company_id is not null loop
    select count(*) into n from ((select cuenta, saldo from pg_temp.sal3_bancos_antes(f.company_id, f.hasta, '{57,55,40,41,43}') except all select cuenta, saldo from public.bank_saldos_cuentas(f.company_id, f.hasta, '{57,55,40,41,43}'))
                       union all (select cuenta, saldo from public.bank_saldos_cuentas(f.company_id, f.hasta, '{57,55,40,41,43}') except all select cuenta, saldo from pg_temp.sal3_bancos_antes(f.company_id, f.hasta, '{57,55,40,41,43}'))) x;
    if n <> 0 then raise exception 'SAL3: % saldos del banco distintos a %. No se cambia nada.', n, f.hasta; end if;
  end loop;
  -- b · Cada cuenta de balance empieza 2027 con lo que tenía al acabar 2026, el resultado va a la 129 y todo suma 0.
  for f in select y.company_id, a.starts_on, a.ends_on from public.fiscal_year y join public.fiscal_year a on a.company_id = y.company_id and a.ends_on = date '2026-12-31'
            where y.starts_on = '2027-01-01' and public._conta_arranque(y.company_id, '2027-01-01') < y.starts_on
              -- Las que tienen 2025 sin pasar a 2026 llevan a 2027 más de lo que enseña 2026: esas, en c.
              and not exists (select 1 from public.journal_entry e where e.company_id = y.company_id and e.status in ('validado', 'anulado')
                                and e.entry_date >= public._conta_arranque(y.company_id, '2027-01-01') and e.entry_date < a.starts_on) loop
    with antes as (
      select code, sum(saldo) saldo from (
        select case when coalesce(template_code, code) ~ '^[67]' and exists (select 1 from public.company_account r where r.company_id = f.company_id and r.code like '129%') then '129' when code like '129%' then '129' else code end as code,
               inicial_debe - inicial_haber + apertura_debe - apertura_haber + periodo_debe - periodo_haber + regularizacion_debe - regularizacion_haber as saldo
          from public.conta_saldos_cuentas(f.company_id, f.starts_on, f.ends_on)
        union all   -- el cierre que ya haya llegado de Cegid no cuenta
        select case when g.account_code like '129%' then '129' else g.account_code end, g.credit - g.debit from public.journal_ledger g
         where g.company_id = f.company_id and g.entry_date between f.starts_on and f.ends_on and g.entry_id in (select entry_id from public._conta_asientos_de_cierre(f.company_id) where traido and clase = 'cierre')) q
       group by 1 having sum(saldo) <> 0
    ), ahora as (
      select code, sum(saldo) saldo from (select case when code like '129%' then '129' else code end as code, apertura_debe - apertura_haber as saldo
                                            from public.conta_saldos_cuentas(f.company_id, '2027-01-01', '2027-01-01')) q group by 1 having sum(saldo) <> 0)
    select count(*) filter (where coalesce(a.saldo, 0) <> coalesce(b.saldo, 0)), sum(coalesce(b.saldo, 0)) into n, d from antes a full join ahora b using (code);
    if n <> 0 then raise exception 'SAL3: % cuentas no empiezan 2027 como acabaron 2026 en una empresa. No se cambia nada.', n; end if;
    -- Lo que no cuadraba ya en 2026 (un asiento descuadrado traído de Cegid) no lo arregla ni lo esconde esto.
    if coalesce(d, 0) <> coalesce((select sum(debit - credit) from public.journal_ledger g where g.company_id = f.company_id and g.entry_date between f.starts_on and f.ends_on), 0) then
      raise exception 'SAL3: los saldos que vienen de 2026 suman % en una empresa. No se cambia nada.', d; end if;
    empresas := empresas + 1;
  end loop;
  -- c · En todas, lo que viene suma lo mismo que los apuntes de donde sale (0 si cuadran).
  for f in select y.company_id, public._conta_arranque(y.company_id, y.starts_on) as desde from public.fiscal_year y where y.starts_on = '2027-01-01' loop
    continue when f.desde >= '2027-01-01';
    select (select coalesce(sum(debe - haber), 0) from public.conta_saldos_que_vienen(f.company_id, '2027-01-01'))
           - (select coalesce(sum(debit - credit), 0) from public.journal_ledger g where g.company_id = f.company_id and g.entry_date between f.desde and '2026-12-31'
                 and g.entry_id not in (select k.entry_id from public._conta_asientos_de_cierre(f.company_id) k where k.clase = 'cierre')) into d;
    if d <> 0 then raise exception 'SAL3: lo que viene del año anterior no suma como sus apuntes en una empresa (%). No se cambia nada.', d; end if;
  end loop;
  raise notice 'SAL3: % ejercicios hasta 2026, iguales; % empresas empiezan 2027 con sus saldos.', ejercicios, empresas;
end $$;
drop function pg_temp.sal3_saldos_antes(uuid, date, date, boolean);
drop function pg_temp.sal3_entre_antes(uuid, uuid, date, date);
drop function pg_temp.sal3_bancos_antes(uuid, date, text[]);
reset statement_timeout;

notify pgrst, 'reload schema';
