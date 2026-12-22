-- supabase/migrations/20261222T1800_alm1_parte_clientes.sql
--
-- ALM1 · EL PARTE DE CLIENTES DE ALMA (Julio, 22/12: «hay que hacer todo el trabajo del despacho»). Lo que hay que completar o atender en las
-- fichas, para aprobarlo en lotes. Hacerlo va por las funciones de siempre (conta_crm_cliente_responsable_aceptar, conta_crm_mandar_mensaje,
-- conta_crm_cliente_tarea). SOLO LEE, con la sesión de la persona (SECURITY INVOKER: sus permisos).
--   propuestas · quién lleva a cada cliente, pendiente de aceptar.  sin_responsable · activos que no lleva nadie y sin propuesta.
--   incompletas · activos a los que les falta NIF, correo, teléfono o dirección fiscal, con el correo del CRM al que pedírselo, si hay.
--   callados · activos cuyo último contacto del CRM (correo, WhatsApp o llamada) tiene más de 90 días; los de solo renta no cuentan, y de quien
--   no tiene ningún contacto apuntado solo se dice cuántos son: no sabemos si se ha hablado con ellos por otro lado.
--   duplicados · fichas que parecen la misma: se deciden en su pantalla.  en_marcha · clientes con su tarea de Alma abierta («Clientes · …»):
--   lo suyo no se repite.  subiendo · los que aún se suben de ERP10.
-- Solo AÑADE una función. Nada en el camino del pedido. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261222T1800_alm1_parte_clientes.down.sql

create or replace function public.conta_crm_agente_clientes_base(p_cuenta uuid) returns jsonb
-- Sin JIT: con 500 clientes, compilar la consulta tarda más que hacerla.
language plpgsql stable security invoker set search_path = public set jit = off as $$
declare v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  if not public.belongs_to_account(p_cuenta) then raise exception 'Ese despacho no es tuyo.' using errcode = '42501'; end if;
  return (
    with activos as materialized (
      select p.id, btrim(p.name) nombre, nullif(btrim(p.tax_id), '') nif, e.cobro_al_mes, e.solo_renta, q.user_id para, public._conta_crm_persona_nombre(p_cuenta, q.user_id) para_nombre
        from public.party p join public.conta_crm_cliente_estado e on e.party_id = p.id and e.account_id = p_cuenta
        left join lateral public.conta_crm_responsable_de(p_cuenta, p.id, 'general') q on true
       where p.account_id = p_cuenta and p.archived_at is null and e.estado = 'activo'
    ), tareas as materialized (
      select t.party_id, t.titulo from public.conta_crm_tarea t
       where t.account_id = p_cuenta and t.party_id is not null and t.archivado_at is null and t.hecha_at is null and t.estado not in ('hecha', 'cancelada') and t.titulo like 'Clientes · %'
    ), fichas as materialized (
      select g.id, g.party_id, lower(btrim(g.correo)) correo from public.conta_crm_registro g where g.account_id = p_cuenta and g.party_id is not null and g.externo_borrado_at is null
    ), charlas as materialized (
      select c.registro_id, coalesce(f.party_id, c.cliente_party_id) party_id, c.canal, c.contacto, greatest(c.ultima_entrada_at, c.ultima_salida_at) cuando
        from public.conta_crm_canal_conversacion c left join fichas f on f.id = c.registro_id where c.account_id = p_cuenta
    ), contactos as materialized (
      select x.party_id, max(x.cuando) ultimo from (
        select party_id, cuando from charlas
        union all select f.party_id, a.at from public.conta_crm_actividad a join fichas f on f.id = a.registro_id where a.account_id = p_cuenta and a.tipo in ('wa_entrada', 'wa_salida', 'correo_entrada', 'correo_salida', 'llamada')
        union all select n.party_id, n.creado_at from public.conta_crm_cliente_nota n where n.account_id = p_cuenta and n.tipo = 'llamada') x
       where x.party_id is not null and x.cuando is not null group by 1
    ), destinos as materialized (
      -- El mismo sitio al que escribe la ficha: la última conversación de correo o, sin ella, el correo de su ficha del CRM.
      select distinct on (f.party_id) f.party_id, f.id registro_id, coalesce(c.contacto, f.correo) para
        from fichas f left join charlas c on c.registro_id = f.id and c.canal = 'correo'
       where coalesce(c.contacto, f.correo) ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' order by f.party_id, c.cuando desc nulls last, f.id
    ), faltas as (
      select a.*, d.registro_id, d.para correo_para,
             array_remove(array[case when a.nif is null then 'nif' end,
                                case when nullif(btrim(f.email), '') is null and d.para is null then 'correo' end,
                                case when nullif(btrim(f.phone), '') is null and not exists (select 1 from charlas c where c.party_id = a.id and c.canal = 'whatsapp') then 'telefono' end,
                                case when nullif(btrim(f.fiscal_street), '') is null or nullif(btrim(f.fiscal_postal_code), '') is null or nullif(btrim(f.fiscal_city), '') is null then 'direccion' end], null) faltan
        from activos a left join public.customer_fiscal f on f.account_id = p_cuenta and f.party_id = a.id left join destinos d on d.party_id = a.id
    ), subida as (
      select upper(regexp_replace(i.nif, '[^A-Za-z0-9]', '', 'g')) nif, bool_or(i.estado = 'importada') hecha, (array_agg(i.estado order by i.creado_en desc))[1] ultima
        from public.conta_erp10_empresa_importada i where i.account_id = p_cuenta and nullif(btrim(i.nif), '') is not null group by 1
    )
    select jsonb_build_object(
      'activos', (select count(*) from activos),
      'propuestas', coalesce((
        select jsonb_agg(jsonb_build_object('id', r.id, 'party_id', p.id, 'cliente', p.name, 'area', r.area, 'para', r.user_id, 'para_nombre', public._conta_crm_persona_nombre(p_cuenta, r.user_id)) order by p.name, r.area)
          from public.conta_crm_cliente_responsable r join public.party p on p.id = r.party_id and p.account_id = p_cuenta and p.archived_at is null
         where r.account_id = p_cuenta and r.estado = 'propuesta' and r.user_id is not null), '[]'),
      'sin_responsable', coalesce((
        select jsonb_agg(jsonb_build_object('party_id', a.id, 'cliente', a.nombre) order by a.nombre) from activos a
         where a.para is null and not exists (select 1 from public.conta_crm_cliente_responsable r where r.account_id = p_cuenta and r.party_id = a.id and r.area = 'general' and r.estado = 'propuesta' and r.user_id is not null)), '[]'),
      'incompletas', coalesce((
        select jsonb_agg(jsonb_build_object('party_id', x.id, 'cliente', x.nombre, 'faltan', to_jsonb(x.faltan), 'registro_id', x.registro_id, 'correo', x.correo_para, 'para', x.para, 'para_nombre', x.para_nombre) order by x.cobro_al_mes desc nulls last, x.nombre)
          from faltas x where cardinality(x.faltan) > 0 and not exists (select 1 from tareas t where t.party_id = x.id and t.titulo like 'Clientes · Completar%')), '[]'),
      'callados', coalesce((
        select jsonb_agg(jsonb_build_object('party_id', a.id, 'cliente', a.nombre, 'ultimo', (c.ultimo at time zone 'Europe/Madrid')::date, 'para', a.para, 'para_nombre', a.para_nombre) order by a.cobro_al_mes desc nulls last, a.nombre)
          from activos a join contactos c on c.party_id = a.id
         where not coalesce(a.solo_renta, false) and (c.ultimo at time zone 'Europe/Madrid')::date < v_hoy - 90
           and not exists (select 1 from tareas t where t.party_id = a.id and t.titulo like 'Clientes · Hablar%')), '[]'),
      'sin_contactos', (select count(*) from activos a where not exists (select 1 from contactos c where c.party_id = a.id)),
      'duplicados', coalesce((
        select jsonb_agg(jsonb_build_object('id', d.id, 'a', a.name, 'b', b.name, 'seguro', d.clase = 'confirmar') order by d.clase, a.name)
          from public.conta_crm_duplicado d join public.party a on a.id = d.a_party and a.account_id = p_cuenta join public.party b on b.id = d.b_party and b.account_id = p_cuenta
         where d.account_id = p_cuenta and d.estado = 'abierta' and d.ya_no_at is null and d.clase in ('confirmar', 'revisar') and a.id <> b.id and a.archived_at is null and b.archived_at is null), '[]'),
      'en_marcha', (select count(distinct t.party_id) from tareas t),
      'subiendo', coalesce((
        select jsonb_agg(p.id) from public.party p join subida s on s.nif = upper(regexp_replace(p.tax_id, '[^A-Za-z0-9]', '', 'g'))
         where p.account_id = p_cuenta and (s.ultima = 'importando' or not s.hecha)), '[]')));
end $$;
comment on function public.conta_crm_agente_clientes_base(uuid) is 'ALM1 · Para el parte de clientes de Alma: fichas incompletas, sin responsable, con propuesta por aceptar, sin contacto y repetidas. Solo lee, con los permisos de quien mira.';
revoke all on function public.conta_crm_agente_clientes_base(uuid) from public, anon;
grant execute on function public.conta_crm_agente_clientes_base(uuid) to authenticated;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
