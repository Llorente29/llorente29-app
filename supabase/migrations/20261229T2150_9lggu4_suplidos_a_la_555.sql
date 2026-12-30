-- supabase/migrations/20261229T2150_9lggu4_suplidos_a_la_555.sql
--
-- LOS SUPLIDOS DE UNA FACTURA, A LA 555 DEL CLIENTE (Julio, 29/12: «vamos a usar en lo que queda de año la 555»). El suplido que se cobra por adelantado ya iba a la 555
-- de su cliente (_conta_qbo_cuenta_555), y el que se factura iba a la 521: la misma gestión, en dos cuentas que no se compensaban. Ahora las dos van a la misma.
--   · _conta_qbo_cuentas_suplido_de (nueva): las 555 del cliente, por su nombre. En la ficha de cliente, detrás del nombre de la sociedad va a veces el de la persona
--     entre paréntesis; en la cuenta, no. Se compara sin el paréntesis. Medido en QBO: de 29 cuentas, 14 encuentran a su cliente (antes 7) y ninguna a dos.
--   · _conta_qbo_cuenta_suplido y conta_qbo_cuentas_suplido (la pantalla) la usan. Si el cliente no tiene ninguna, se abre desde la base de Parámetros, como las otras.
--     La genérica 55500000 no se usa nunca.
-- No cambia el total, el IVA ni el PDF de ninguna factura, ni ninguna ya emitida. Nada se envía a nadie. Nada en el camino del pedido. _conta_qbo_cuentas_521 ya no la usa nadie.
--
-- cambia: public._conta_qbo_cuenta_suplido · prueba: supabase/staging/sql/20261229_9lggu4_suplidos_a_la_555_prueba.sql
-- cambia: public.conta_qbo_cuentas_suplido · prueba: supabase/staging/sql/20261229_9lggu4_suplidos_a_la_555_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261229T2150_9lggu4_suplidos_a_la_555.down.sql

select public._respaldar_funcion('public._conta_qbo_cuenta_suplido(uuid, uuid, bigint, uuid, boolean, text)', '20261229T2150_9lggu4_suplidos_a_la_555');
select public._respaldar_funcion('public.conta_qbo_cuentas_suplido(uuid, integer[])', '20261229T2150_9lggu4_suplidos_a_la_555');

-- El nombre con el que se llama a su cuenta de suplidos: el de la ficha, sin lo que lleve entre paréntesis detrás.
create or replace function public._conta_suplido_nombre(p_nombre text) returns text
language sql immutable set search_path to 'public' as $$
  select nullif(btrim(regexp_replace(coalesce(p_nombre, ''), '\s*\(.*$', '')), '')
$$;

create or replace function public._conta_qbo_cuentas_suplido_de(p_company uuid, p_party uuid)
returns table (id uuid, code text, name text, saldo_cent bigint)
language sql stable security definer set search_path to 'public' as $$
  select a.id, a.code, a.name,
         coalesce((select round(sum(l.debit - l.credit) * 100)::bigint from public.journal_line l join public.journal_entry e on e.id = l.entry_id
                    where l.company_account_id = a.id and e.status = 'validado'), 0)
    from public.company_account a, public.party p
   where p.id = p_party and a.company_id = p_company and a.code like '555%' and a.code <> rpad('555', length(a.code), '0') and a.status = 'activa'
     and public.compras_nombre_norm(public._conta_suplido_nombre(p.name)) is not null
     and ' ' || coalesce(public.compras_nombre_norm(a.name), '') || ' ' like '% ' || public.compras_nombre_norm(public._conta_suplido_nombre(p.name)) || ' %'
   order by a.code
$$;
revoke all on function public._conta_suplido_nombre(text) from public, anon, authenticated;
revoke all on function public._conta_qbo_cuentas_suplido_de(uuid, uuid) from public, anon, authenticated;
grant execute on function public._conta_suplido_nombre(text) to service_role;
grant execute on function public._conta_qbo_cuentas_suplido_de(uuid, uuid) to service_role;

create or replace function public._conta_qbo_cuenta_suplido(p_company uuid, p_party uuid, p_cent bigint, p_elegida uuid, p_crear boolean, p_quien text)
 returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare v_id uuid; v_n int; v_cuadran int; v_nombre text; v_lista text; v_r jsonb;
begin
  select name into v_nombre from public.party where id = p_party;
  if p_elegida is not null then
    select id into v_id from public.company_account where id = p_elegida and company_id = p_company and code like '555%' and code <> rpad('555', length(code), '0') and status = 'activa';
    if v_id is null then raise exception 'La cuenta elegida para el suplido de % no es una 555 activa de esta empresa.', v_nombre using errcode = '23514'; end if;
    return v_id;
  end if;
  select count(*), count(*) filter (where saldo_cent = p_cent) into v_n, v_cuadran from public._conta_qbo_cuentas_suplido_de(p_company, p_party);
  if v_n = 1 then select id into v_id from public._conta_qbo_cuentas_suplido_de(p_company, p_party); return v_id; end if;
  if v_n > 1 then
    if v_cuadran = 1 then select id into v_id from public._conta_qbo_cuentas_suplido_de(p_company, p_party) where saldo_cent = p_cent; return v_id; end if;
    select string_agg(code || ' (' || public._conta_qbo_eur(saldo_cent) || ' €)', ', ' order by code) into v_lista from public._conta_qbo_cuentas_suplido_de(p_company, p_party);
    raise exception 'El suplido de % € de % puede ir a % : elige la cuenta en pantalla.', public._conta_qbo_eur(p_cent), v_nombre, v_lista using errcode = '23514';
  end if;
  if not p_crear then return null; end if;
  v_r := public._conta_suplido_cuenta_nueva(p_company, 'Suplidos ' || public._conta_suplido_nombre(v_nombre), p_quien);
  return (v_r->>'id')::uuid;
end $function$;

create or replace function public.conta_qbo_cuentas_suplido(p_company uuid, p_clientes integer[])
 returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  return jsonb_build_object(
    'siguiente', public.company_account_siguiente(p_company, '555', coalesce((select length(code) from public.company_account where company_id = p_company limit 1), 8)),
    'clientes', coalesce((select jsonb_agg(jsonb_build_object('cliente', c.codigo_cliente, 'nombre', p.name,
        'cuentas', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'code', x.code, 'name', x.name, 'saldo_cent', x.saldo_cent) order by x.code)
                               from public._conta_qbo_cuentas_suplido_de(p_company, p.id) x), '[]'::jsonb)) order by c.codigo_cliente)
      from public.conta_cobro_cliente c join public.party p on p.id = c.party_id and p.account_id = v_cuenta
     where c.company_id = p_company and c.codigo_cliente = any (p_clientes)), '[]'::jsonb));
end $function$;
