-- scripts/conta/produccion/cuentas/qf3-qbo-enero.sql
--
-- QBO · QF3, enero de 2027 igual que GoCardless en seis clientes · LO QUE CUENTA LA TANDA (2015), antes y después. SOLO LEE.
-- Cada medida es lo que FALTA: después, 0. Sin QBO (staging), 0 antes y después. Los seis clientes salen de las cuotas y suscripciones de la tanda.
--   1. Cuotas mensuales vivas en enero atadas a una suscripción que no está activa o no cobrarían al céntimo lo de GoCardless (medido 21/12: 6 → 0).
--   2. Suscripciones mensuales activas de sus clientes de GoCardless sin cuota viva en enero (medido 21/12: 2 → 0).
--   3. Anny (2030): clientes del CRM con GoCardless activo cuya cuota está en OTRA ficha (medido 21/12: 1 → 0).
with cli as (
  select distinct x.party_id from public.conta_linea x
   where x.id in ('219ba960-6f8b-4fd0-9c52-a49644740555', 'b4312f31-7ac7-4991-9986-004a7e669a3b', 'b9b2aca5-94f6-4859-8843-cdc3c99553b7',
                  'af6084ca-f86a-4e4a-a2e9-5bbc630824f4', 'b92e23a4-be91-433f-8a60-89ad3cef26f3', '9423c361-dd7b-478c-a151-298a72419e32')
  union
  select gc.party_id from public.conta_gc_suscripcion su join public.conta_gc_cliente gc on gc.company_id = su.company_id and gc.gc_id = su.gc_cliente_id
   where su.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and su.gc_id in ('SB01MA4YBWC12KY5XWGHBT21SZXE', 'SB01M350QDV8YXKV384BB321AJSZ')
), vivas as (
  select x.* from public.conta_linea x
   where x.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and x.party_id in (select party_id from cli) and x.tipo = 'cuota' and x.periodo = 'mes'
     and x.desde <= date '2027-01-31' and (x.hasta is null or x.hasta >= date '2027-01-01') and (x.baja_el is null or x.baja_el >= date '2027-01-01')
)
select clave, valor from (
  -- quieta: las cuotas de QBO de estos clientes no cambian hasta el cobro del 4/01 salvo a mano, y la lectura nocturna ya iguala en la misma vara
  select 1 o, 'Cuotas de QBO de los 6 clientes que no cobran en enero lo de GoCardless' clave,
         (select count(*) from vivas x join public.conta_gc_suscripcion su on su.company_id = x.company_id and su.gc_id = x.suscripcion_gc_id
           where su.estado <> 'active' or public.conta_linea_al_mes(x.id, date '2027-01-01') is distinct from su.importe)::text valor
  union all
  -- quieta: igual que la 1
  select 2, 'Suscripciones activas de los 6 clientes sin cuota en enero',
         (select count(*) from public.conta_gc_suscripcion su join public.conta_gc_cliente gc on gc.company_id = su.company_id and gc.gc_id = su.gc_cliente_id
           where su.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and su.estado = 'active' and su.intervalo = 'monthly' and gc.party_id in (select party_id from cli)
             and not exists (select 1 from vivas x where x.suscripcion_gc_id = su.gc_id))::text
  union all
  -- quieta: las fichas de Anny no se juntan ni se separan solas; el cobro de enero aún no ha empezado
  select 3, 'Anny: clientes del CRM cobrados por GoCardless cuya cuota está en otra ficha',
         (select count(*) from public.conta_cobro_cliente cc
            join public.conta_gestoria_cliente g on g.party_id = cc.party_id
            join public.conta_gc_cliente gc on gc.company_id = cc.company_id and gc.gc_id = cc.gc_cliente_id
           where cc.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and gc.party_id is not null and gc.party_id <> cc.party_id
             and exists (select 1 from public.conta_gc_suscripcion su where su.company_id = cc.company_id and su.gc_cliente_id = cc.gc_cliente_id and su.estado = 'active'))::text
) x order by o;
