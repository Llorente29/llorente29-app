-- supabase/migrations/20261218T2000_fd15_renta_ficha.sql
--
-- FD15 (18/12) · La sección «Renta» de la ficha del cliente (§4.12) lee por UNA función del módulo Renta.
-- SOLO AÑADE (analizador: «añadir»): una función de lectura nueva, security invoker (manda la RLS del módulo Renta: quien
-- no tiene Renta no ve filas). No cambia tabla, función ni fila. Se puede pasar dos veces (create or replace de una
-- función nueva, sin parámetros añadidos a otra). Nada en el camino del pedido; no toca facturación ni cobros.
--
-- conta_renta_ficha_cliente(p_cuenta, p_party): una fila por declaración y persona de este cliente:
--   · las del propio cliente (titular_party_id = p_party), y
--   · si es una empresa, las de sus socios y administradores (conta_crm_relacion confirmada, papel administrador, socio o
--     admin_socio, con ficha propia: con_party es «ES papel DE party_id»).
-- Siempre filtrada por account_id (regla 9). Las fechas de presentación se dan como instante; el front las pasa a Madrid.
create or replace function public.conta_renta_ficha_cliente(p_cuenta uuid, p_party uuid)
returns table (declaracion_id uuid, ejercicio integer, estado text, modalidad text, resultado_cents bigint, presentada_at timestamptz,
               cambiado_at timestamptz, titular_party_id uuid, quien text, papel text)
language sql stable security invoker set search_path = public as $$
  with quienes as (
    select p_party as party_id, null::text as papel
    union all
    select r.con_party, r.papel
      from public.conta_crm_relacion r
     where r.account_id = p_cuenta and r.party_id = p_party and r.con_party is not null
       and r.estado = 'confirmada' and r.borrado_at is null and r.papel in ('administrador', 'socio', 'admin_socio'))
  select d.id, d.ejercicio, d.estado, d.modalidad, d.resultado_cents, d.presentada_at, d.cambiado_at, d.titular_party_id,
         coalesce(nullif(btrim(p.name), ''), 'Sin nombre'), q.papel
    from quienes q
    join public.conta_renta_declaracion d on d.account_id = p_cuenta and d.titular_party_id = q.party_id
    left join public.party p on p.id = q.party_id and p.account_id = p_cuenta
   where p_cuenta = any ((select public.current_user_account_ids())::uuid[])
   order by d.ejercicio desc, (q.papel is not null), 9
$$;
revoke all on function public.conta_renta_ficha_cliente(uuid, uuid) from public, anon;
grant execute on function public.conta_renta_ficha_cliente(uuid, uuid) to authenticated, service_role;
comment on function public.conta_renta_ficha_cliente(uuid, uuid) is
  'FD15 · La renta del cliente y la de sus socios y administradores, para la sección «Renta» de la ficha. Solo lectura; manda la RLS.';
