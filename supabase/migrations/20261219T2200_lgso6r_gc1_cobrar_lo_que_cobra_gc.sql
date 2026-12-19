-- supabase/migrations/20261219T2200_lgso6r_gc1_cobrar_lo_que_cobra_gc.sql
-- cambia: public.conta_lista_clientes(uuid) · prueba: supabase/staging/sql/20261219_gc1_lista_sin_ficha_prueba.sql
--
-- GC1 (19/12) · COBRAR A TODO CLIENTE QUE COBRA GOCARDLESS. Regla de Julio (19/12): GoCardless manda en cliente, concepto e importe.
-- La lista de clientes (de la que leen Clientes, Revisar el cobro y la nota de cargo) partía de la ficha del CRM
-- (conta_gestoria_cliente): un cliente con cobro, cuota o GoCardless en una empresa pero sin esa ficha no salía en ningún sitio, y
-- no se le cobraba (MME Structural Services en Anny: 190,80 € al mes en GoCardless). Ahora sale, sin situación; lo demás, igual.
-- Misma firma y mismas columnas: CREATE OR REPLACE (regla 2: no cambia parámetros). Medido en producción el 19/12: 7 clientes
-- entran (1 de Anny, 6 de QBO). La situación del CRM ya no deja fuera a quien GoCardless cobra: eso va en el código
-- (_shared/cobro/recibo.ts · gocardlessLoCobra), no aquí.
-- Vuelta atrás: supabase/vuelta-atras/20261219T2200_lgso6r_gc1_cobrar_lo_que_cobra_gc.down.sql

select public._respaldar_funcion('public.conta_lista_clientes(uuid)', '20261219T2200_lgso6r_gc1_cobrar_lo_que_cobra_gc');

create or replace function public.conta_lista_clientes(p_cuenta uuid)
returns table (
  cuenta_id uuid, cliente_id uuid, empresa_id uuid, empresa text, cliente text, nif text, situacion text, crm text, tipo_ficha text,
  ficha_en_el_crm text, leido_del_crm timestamptz, telefonos jsonb, correos jsonb, forma_de_cobro text, cliente_en_gocardless text, mandato text,
  gocardless_al_mes numeric, suscripciones_activas bigint, proximo_cobro_fecha date, ultimo_cobro_fecha date, ultimo_cargo_estado text,
  pendientes bigint, trabajadores text[])
language sql stable security definer set search_path = public as $$
  with permiso as (
    -- La única comprobación: si quien llama no es de la cuenta, «cuenta» sale vacía y no hay ninguna fila.
    select p_cuenta as cuenta where public.belongs_to_account(p_cuenta)
  ), vinculo as (
    select c.account_id, c.party_id, c.emisor_segun_crm as company_id from public.conta_gestoria_cliente c
     where c.account_id = (select cuenta from permiso) and c.emisor_segun_crm is not null
    union select l.account_id, l.party_id, l.company_id from public.conta_linea l where l.account_id = (select cuenta from permiso)
    union select x.account_id, x.party_id, x.company_id from public.conta_cliente_paquete x where x.account_id = (select cuenta from permiso)
    union select k.account_id, k.party_id, k.company_id from public.conta_cobro_cliente k where k.account_id = (select cuenta from permiso)
    union select g.account_id, g.party_id, g.company_id from public.conta_gc_cliente g where g.account_id = (select cuenta from permiso) and g.party_id is not null
  ), fila as (
    select c.account_id, c.party_id, v.company_id
      from public.conta_gestoria_cliente c join vinculo v on v.party_id = c.party_id and v.account_id = c.account_id
     where c.account_id = (select cuenta from permiso)
    union all
    select c.account_id, c.party_id, null::uuid from public.conta_gestoria_cliente c
     where c.account_id = (select cuenta from permiso)
       and not exists (select 1 from vinculo v where v.party_id = c.party_id and v.account_id = c.account_id)
    union all
    -- GC1 (19/12/2026) · Regla de Julio, «GoCardless manda»: un cliente con cobro, cuota o GoCardless en una empresa y SIN ficha
    -- del CRM (conta_gestoria_cliente) sale también, sin situación. Antes no salía en ninguna lista ni en el cobro (MME en Anny).
    select v.account_id, v.party_id, v.company_id from vinculo v
     where v.company_id is not null
       and not exists (select 1 from public.conta_gestoria_cliente c where c.party_id = v.party_id and c.account_id = v.account_id)
  ), mandato as (
    select distinct on (m.company_id, m.gc_cliente_id) m.company_id, m.gc_cliente_id, m.estado from public.conta_gc_mandato m
     where m.account_id = (select cuenta from permiso)
     order by m.company_id, m.gc_cliente_id, m.creado desc nulls last
  ), suscripciones as (
    select s.company_id, s.gc_cliente_id, sum(s.al_mes) as al_mes, count(*) as activas, min(s.proximo_cobro_fecha) as proximo_cobro_fecha
      from public.conta_gc_suscripcion s
     where s.account_id = (select cuenta from permiso) and s.estado = 'active'
     group by s.company_id, s.gc_cliente_id
  ), cargo as (
    select m.company_id, m.gc_cliente_id, b.fecha, b.estado, b.gc_id
      from public.conta_gc_cobro b join public.conta_gc_mandato m on m.company_id = b.company_id and m.gc_id = b.mandato_gc_id
     where b.account_id = (select cuenta from permiso) and m.account_id = (select cuenta from permiso)
  ), ultimo_cobro as (
    select distinct on (k.company_id, k.gc_cliente_id) k.company_id, k.gc_cliente_id, k.fecha from cargo k
     where k.estado in ('paid_out', 'confirmed') order by k.company_id, k.gc_cliente_id, k.fecha desc
  ), ultimo_cargo as (
    -- Dos cargos del mismo día (en QBO, 10 clientes de GoCardless): la vista elegía uno cualquiera. Aquí, fijo: el cobrado, y si no, el gc_id mayor.
    select distinct on (k.company_id, k.gc_cliente_id) k.company_id, k.gc_cliente_id, k.estado from cargo k
     order by k.company_id, k.gc_cliente_id, k.fecha desc, (k.estado in ('paid_out', 'confirmed')) desc, k.gc_id desc
  ), diferencias as (
    select d.party_id, d.company_id, count(*) as n from public.conta_gestoria_diferencia d
     where d.account_id = (select cuenta from permiso) and d.vigente
     group by d.party_id, d.company_id
  ), trabajadores as (
    select l.party_id, l.company_id, array_agg(distinct l.empleado_nombre) as nombres from public.conta_linea l
     where l.account_id = (select cuenta from permiso) and l.empleado_nombre is not null
       and (l.hasta is null or l.hasta >= date_trunc('month', current_date)::date)
     group by l.party_id, l.company_id
  )
  select f.account_id, f.party_id, f.company_id, coalesce(e.trade_name, e.legal_name), p.name, p.tax_id, c.situacion, c.crm, c.tipo_ficha,
         c.id_externo, c.leido_at, c.ficha -> 'telefonos', c.ficha -> 'correos', cc.forma_cobro, cc.gc_cliente_id, md.estado,
         su.al_mes, coalesce(su.activas, 0), su.proximo_cobro_fecha, uc.fecha, ug.estado,
         coalesce(dn.n, 0) + coalesce(de.n, 0), t.nombres
    from fila f
    left join public.conta_gestoria_cliente c on c.party_id = f.party_id and c.account_id = f.account_id
    join public.party p on p.id = f.party_id and p.account_id = f.account_id
    left join public.company e on e.id = f.company_id and e.account_id = f.account_id
    left join public.conta_cobro_cliente cc on cc.party_id = f.party_id and cc.company_id = f.company_id and cc.account_id = f.account_id
    left join mandato md on md.company_id = f.company_id and md.gc_cliente_id = cc.gc_cliente_id
    left join suscripciones su on su.company_id = f.company_id and su.gc_cliente_id = cc.gc_cliente_id
    left join ultimo_cobro uc on uc.company_id = f.company_id and uc.gc_cliente_id = cc.gc_cliente_id
    left join ultimo_cargo ug on ug.company_id = f.company_id and ug.gc_cliente_id = cc.gc_cliente_id
    left join diferencias dn on dn.party_id = f.party_id and dn.company_id is null
    left join diferencias de on de.party_id = f.party_id and de.company_id = f.company_id
    left join trabajadores t on t.party_id = f.party_id and t.company_id = f.company_id
   where p.archived_at is null
$$;

revoke all on function public.conta_lista_clientes(uuid) from public, anon;
grant execute on function public.conta_lista_clientes(uuid) to authenticated, service_role;
