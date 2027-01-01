-- supabase/migrations/20270101T1000_fw01mj_lec4_cliente_con_empresa.sql
--
-- LEC4 · Las cartas de los clientes que tienen su contabilidad en Sumied se quedaban sin cliente. Para no colgarle una carta al propio despacho
-- (sale como apoderado), se saltaba cualquier NIF que fuera de una empresa de la cuenta, y ahí están también las empresas de los clientes.
--   1. Ahora solo se salta el NIF de las empresas con las que factura el despacho. Si no se sabe cuáles son, como antes: ninguna de la cuenta.
--   2. conta_cyn_correo_casar: en cada pasada, las cartas sin cliente cuyo NIF ya leído tiene ficha encuentran la suya, sin volver a leer el PDF.
--
-- Solo pone el cliente si nadie lo ha puesto. No cambia plazos, no envía nada y no avisa a nadie. Nada en el camino del pedido.
-- cambia: public._conta_msnotifica_cliente(uuid,text[]) · prueba: supabase/staging/sql/20270101_lec4_cliente_con_empresa_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20270101T1000_fw01mj_lec4_cliente_con_empresa.down.sql

select public._respaldar_funcion('public._conta_msnotifica_cliente(uuid, text[])', '20270101T1000_fw01mj_lec4_cliente_con_empresa');

create or replace function public._conta_msnotifica_cliente(p_cuenta uuid, p_nifs text[]) returns uuid
language sql stable security definer set search_path = public as $$
  with suyas as materialized (select public._conta_despacho_empresas_que_facturan(p_cuenta) ids), x as (
    select c.party_id, c.gestoria from public._conta_cyn_clientes(p_cuenta) c
     where public.conta_nif_normal(c.nif) = any (select public._conta_cyn_nif(n) from unnest(p_nifs) n)
       and not exists (select 1 from public.company e, suyas s where e.account_id = p_cuenta and public.conta_nif_normal(e.tax_id) = public.conta_nif_normal(c.nif)
                          and (cardinality(s.ids) = 0 or e.id = any (s.ids))))
  select case when count(*) filter (where gestoria) = 1 then (min(party_id::text) filter (where gestoria))::uuid when count(*) = 1 then min(party_id::text)::uuid end from x
$$;

-- Las cartas sin cliente que ya tienen leído un NIF con ficha: se les pone. Devuelve cuántas.
create or replace function public.conta_cyn_correo_casar(p_cuenta uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare x record; v integer := 0;
begin
  if auth.uid() is not null then raise exception 'Solo el servidor repasa lo que recoge del correo.' using errcode = '42501'; end if;
  for x in select n.id, n.propuesta ->> 'nif' nif from public.conta_cyn_notificacion n
            where n.account_id = p_cuenta and n.origen = 'correo' and n.estado = 'sin_abrir' and n.party_id is null and n.propuesta ->> 'nif' is not null
              and public._conta_msnotifica_cliente(p_cuenta, array[n.propuesta ->> 'nif']) is not null loop
    if public.conta_cyn_correo_poner_cliente(x.id, x.nif, null) then v := v + 1; end if;
  end loop;
  return v;
end $$;
revoke all on function public.conta_cyn_correo_casar(uuid) from public, anon, authenticated;
grant execute on function public.conta_cyn_correo_casar(uuid) to service_role;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
