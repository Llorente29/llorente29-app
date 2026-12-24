-- supabase/migrations/20261224T0740_clyhw4_mig1g_buscar_rapido.sql
-- cambia: public.conta_drive_por_buscar(integer) · prueba: supabase/staging/sql/20261224_clyhw4_mig1g_buscar_rapido_prueba.sql
--
-- MIG1g · La lectura de Drive no buscaba carpetas nuevas (24/12): con todas las empresas, la consulta que dice cuáles tocan tardaba más de lo que la base
-- deja (1,2 s por cada 10) y fallaba en cada vuelta. Da lo mismo que antes, en una fracción del tiempo.
-- CAMBIA una función, con su respaldo y la misma firma. No escribe en ninguna fila. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261224T0740_clyhw4_mig1g_buscar_rapido.down.sql

select public._respaldar_funcion('public.conta_drive_por_buscar(integer)', '20261224T0740_clyhw4_mig1g_buscar_rapido');
create or replace function public.conta_drive_por_buscar(p_limite integer default 100)
returns table (company_id uuid, account_id uuid, madre text, party_id uuid, nombre text, nif text, apuntada text, homonimo boolean)
language sql stable security definer set search_path = public as $$
  with toca as (
    select a.company_id, a.account_id, x.carpeta_madre_id, c.legal_name, c.tax_id,
           (select d.party_id from public.conta_despacho_empresa d where d.account_id = a.account_id and d.company_id = a.company_id and d.party_id is not null limit 1) party
      from public.conta_cliente_a_punto a
      join public.company c on c.id = a.company_id and c.is_active
      join public.conta_drive_conexion x on x.account_id = a.account_id and x.estado = 'conectada' and x.carpeta_madre_id is not null
     where a.drive in ('por_buscar', 'sin_carpeta', 'dudosa') and (a.drive_mirado_en is null or a.drive_mirado_en < now() - interval '20 hours')
       and public.cuenta_puede_salir(a.account_id)
       -- MIG1e · Mientras el despacho tenga puesto «leer_solo», únicamente tantas empresas: con carpeta de cliente apuntada, y primero las que más papeles tienen.
       and (x.leer_solo is null or a.company_id in (
         select b.company_id from public.conta_cliente_a_punto b
           join public.company cb on cb.id = b.company_id and cb.is_active
           join public.conta_despacho_empresa d on d.account_id = b.account_id and d.company_id = b.company_id
           join public.conta_drive_cliente k on k.account_id = b.account_id and k.party_id = d.party_id and k.activa
          where b.account_id = a.account_id and b.drive in ('por_buscar', 'sin_carpeta', 'dudosa')
          group by b.company_id
          order by (select count(*) from public.conta_drive_guardado g where g.account_id = a.account_id
                     and g.party_id in (select d2.party_id from public.conta_despacho_empresa d2 where d2.account_id = a.account_id and d2.company_id = b.company_id)) desc, b.company_id
          limit greatest(0, x.leer_solo - (select count(distinct y.company_id) from public.conta_drive_carpeta y where y.account_id = a.account_id and y.automatica))::int))
     order by a.drive_mirado_en nulls first, a.company_id limit greatest(1, least(coalesce(p_limite, 100), 500))),
  -- MIG1g · El nombre de cada una, en palabras, una sola vez: calcularlo dentro del recuento lo repetía por cada ficha del despacho, y con 100 empresas no acababa.
  suyas as materialized (
    select t.*, coalesce(p.name, t.legal_name) nombre, coalesce(p.tax_id, public.party_nif(t.tax_id)) nif, public._conta_a_punto_palabras(coalesce(p.name, t.legal_name)) k
      from toca t left join public.party p on p.id = t.party and p.account_id = t.account_id),
  nombres as materialized (
    select p.account_id, public._conta_a_punto_palabras(p.name) k, count(*) n from public.party p
     where p.archived_at is null and p.account_id in (select account_id from toca) group by 1, 2)
  select s.company_id, s.account_id, s.carpeta_madre_id, s.party, s.nombre, s.nif,
         (select k.folder_id from public.conta_drive_cliente k where k.account_id = s.account_id and k.party_id = s.party and k.activa),
         coalesce(n.n > 1, false)
    from suyas s left join nombres n on n.account_id = s.account_id and n.k = s.k
$$;
