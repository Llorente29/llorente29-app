-- supabase/migrations/20261219T2330_crmf4_nif_cegid.sql
--
-- Ficha v4 con datos reales (V4, 19/12) · El NIF de un cliente se casa con DiezREC EN LA BASE, con una sola normalización
-- para la app y para la medición (scripts/conta/despacho/ficha/medir_ficha.sql). Antes la app pedía .in('nif', [limpio, crudo])
-- y dejaba fuera «B-12.345.678» (DiezREC guarda el NIF como lo teclearon).
--
-- SOLO AÑADE: una función inmutable que normaliza y dos de lectura (security invoker: la RLS de las tablas sigue mandando),
-- con account_id obligatorio (regla 9). No toca filas ni tablas. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261219T2330_crmf4_nif_cegid.down.sql

create or replace function public.conta_nif_normal(p_nif text)
returns text language sql immutable parallel safe set search_path = public as $$
  select nullif(upper(regexp_replace(coalesce(p_nif, ''), '[^A-Za-z0-9]', '', 'g')), '')
$$;
comment on function public.conta_nif_normal(text) is 'Ficha v4 (V4) · El NIF sin puntos, guiones ni espacios y en mayúsculas: la única vara para casar NIF entre fuentes.';

create or replace function public.conta_cegid_facturas_por_nif(p_cuenta uuid, p_nif text)
returns setof public.conta_cegid_factura language sql stable security invoker set search_path = public as $$
  select f.* from public.conta_cegid_factura f
   where f.account_id = p_cuenta
     and length(public.conta_nif_normal(p_nif)) >= 8
     and public.conta_nif_normal(f.nif) = public.conta_nif_normal(p_nif)
$$;
comment on function public.conta_cegid_facturas_por_nif(uuid, text) is 'Ficha v4 (V4) · Las facturas de DiezREC de un NIF, casado con conta_nif_normal. Solo lee, con la RLS de quien llama.';

create or replace function public.conta_cegid_clientes_por_nif(p_cuenta uuid, p_nif text)
returns setof public.conta_cegid_cliente language sql stable security invoker set search_path = public as $$
  select c.* from public.conta_cegid_cliente c
   where c.account_id = p_cuenta
     and length(public.conta_nif_normal(p_nif)) >= 8
     and public.conta_nif_normal(c.nif) = public.conta_nif_normal(p_nif)
$$;
comment on function public.conta_cegid_clientes_por_nif(uuid, text) is 'Ficha v4 (V4) · Las fichas de cliente de DiezREC de un NIF, casado con conta_nif_normal. Solo lee, con la RLS de quien llama.';

revoke all on function public.conta_nif_normal(text) from public, anon;
revoke all on function public.conta_cegid_facturas_por_nif(uuid, text) from public, anon;
revoke all on function public.conta_cegid_clientes_por_nif(uuid, text) from public, anon;
grant execute on function public.conta_nif_normal(text) to authenticated, service_role;
grant execute on function public.conta_cegid_facturas_por_nif(uuid, text) to authenticated, service_role;
grant execute on function public.conta_cegid_clientes_por_nif(uuid, text) to authenticated, service_role;
