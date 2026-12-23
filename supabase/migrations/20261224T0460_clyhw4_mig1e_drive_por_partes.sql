-- supabase/migrations/20261224T0460_clyhw4_mig1e_drive_por_partes.sql
-- cambia: public.conta_drive_por_buscar(integer) · prueba: supabase/staging/sql/20261224_clyhw4_mig1e_drive_por_partes_prueba.sql
-- cambia: public.conta_drive_conexion · prueba: supabase/staging/sql/20261224_clyhw4_mig1e_drive_por_partes_prueba.sql
--
-- MIG1e (Julio, 23/12, sí a lanzar la lectura de Drive) · Las carpetas de los clientes se empiezan a leer por partes: primero tres empresas. Se mira cómo
-- salen (lecturas, marcas, repetidas y coste) y entonces se abre al resto poniendo «leer_solo» a null.
--
-- AÑADE una columna y la pone a 3 en los despachos conectados. CAMBIA una función, con su respaldo y la misma firma. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261224T0460_clyhw4_mig1e_drive_por_partes.down.sql

alter table public.conta_drive_conexion add column if not exists leer_solo integer check (leer_solo >= 0);
comment on column public.conta_drive_conexion.leer_solo is 'Cuántas empresas leen solas su carpeta de Drive, como mucho. Sin poner: todas.';
update public.conta_drive_conexion set leer_solo = 3 where estado = 'conectada' and leer_solo is null;

select public._respaldar_funcion('public.conta_drive_por_buscar(integer)', '20261224T0460_clyhw4_mig1e_drive_por_partes');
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
  nombres as materialized (
    select p.account_id, public._conta_a_punto_palabras(p.name) k, count(*) n from public.party p
     where p.archived_at is null and p.account_id in (select account_id from toca) group by 1, 2)
  select t.company_id, t.account_id, t.carpeta_madre_id, t.party, coalesce(p.name, t.legal_name), coalesce(p.tax_id, public.party_nif(t.tax_id)),
         (select k.folder_id from public.conta_drive_cliente k where k.account_id = t.account_id and k.party_id = t.party and k.activa),
         coalesce((select n.n > 1 from nombres n where n.account_id = t.account_id and n.k = public._conta_a_punto_palabras(coalesce(p.name, t.legal_name))), false)
    from toca t left join public.party p on p.id = t.party and p.account_id = t.account_id
$$;
