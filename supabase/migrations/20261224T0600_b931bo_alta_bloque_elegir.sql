-- supabase/migrations/20261224T0600_b931bo_alta_bloque_elegir.sql
-- cambia: public.conta_alta_bloque_crear · prueba: supabase/staging/sql/20261224_b931bo_alta_bloque_elegir_prueba.sql
--
-- Julio, 23/12: quién entra en Sumied lo elige él. El alta en bloque de autónomos:
--   1 · «Para mirar después»: un código del semáforo se puede apartar y devolver (dos columnas nuevas y una función).
--   2 · La pantalla puede saber cuántas facturas emitidas por el despacho (conta_emisor_a_clientes, EMC1) esperan a cada código.
--   3 · Los elegidos se dan de alta por este orden: más facturas esperando primero, y al final los que no se mueven este año.
-- No cambia quién puede entrar: los de módulos siguen fuera. Vuelta atrás: supabase/vuelta-atras/20261224T0600_b931bo_alta_bloque_elegir.down.sql
alter table public.conta_semaforo_autonomo add column if not exists aplazado_en timestamptz;
alter table public.conta_semaforo_autonomo add column if not exists aplazado_por uuid;

-- Cuántas facturas emitidas por el despacho esperan a cada código, por su ficha de cliente o por su N.I.F.
create or replace function public._conta_alta_bloque_esperando(p_despacho uuid)
returns table (codigo text, n integer) language sql stable security definer set search_path = public as $$
  with f as materialized (
    select i.id, i.party_id, public._conta_nif_clave(i.customer ->> 'nif') as nif
      from public.conta_emisor_a_clientes m
      join public.customer_invoice i on i.company_id = m.company_id and i.account_id = m.account_id and i.status = 'emitida' and i.issue_date between m.desde and m.hasta
     where m.account_id = p_despacho
  ), d as materialized (
    select regexp_replace(e.codigo, '^0+', '') as codigo, e.party_id, public._conta_nif_clave(coalesce(nullif(e.erp10 ->> 'nif', ''), p.tax_id)) as nif
      from public.conta_despacho_empresa e left join public.party p on p.id = e.party_id
     where e.account_id = p_despacho
  )
  select x.codigo, count(distinct x.id)::integer
    from (select d.codigo, f.id from d join f on f.party_id = d.party_id
          union all
          select d.codigo, f.id from d join f on f.nif = d.nif) x
   group by x.codigo
$$;
revoke all on function public._conta_alta_bloque_esperando(uuid) from public, anon, authenticated;
grant execute on function public._conta_alta_bloque_esperando(uuid) to service_role;

create or replace function public.conta_alta_bloque_esperando(p_despacho uuid)
returns table (codigo text, n integer) language plpgsql stable security definer set search_path = public as $$
begin
  perform public._conta_alta_bloque_admin(p_despacho);
  return query select e.codigo, e.n from public._conta_alta_bloque_esperando(p_despacho) e;
end $$;
comment on function public.conta_alta_bloque_esperando(uuid) is
  'Facturas emitidas por el despacho que esperan a cada código de ERP10 (pasan a los gastos del cliente al abrirse su empresa). Solo administradores.';
revoke all on function public.conta_alta_bloque_esperando(uuid) from public, anon;
grant execute on function public.conta_alta_bloque_esperando(uuid) to authenticated;

create or replace function public.conta_alta_bloque_aplazar(p_despacho uuid, p_codigo text, p_aplazar boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cod text := public._conta_semaforo_codigo(p_codigo);
begin
  perform public._conta_alta_bloque_admin(p_despacho);
  update public.conta_semaforo_autonomo
     set aplazado_en = case when p_aplazar then now() end, aplazado_por = case when p_aplazar then auth.uid() end
   where account_id = p_despacho and codigo = v_cod;
  if not found then raise exception 'El % no está en el semáforo.', coalesce(p_codigo, '?') using errcode = '22023'; end if;
  return jsonb_build_object('texto', format(case when p_aplazar then 'El %s queda «Para mirar después».' else 'El %s vuelve a la lista para elegir.' end, v_cod));
end $$;
comment on function public.conta_alta_bloque_aplazar(uuid, text, boolean) is
  'Aparta un código del semáforo a «Para mirar después» del alta en bloque, o lo devuelve. Solo administradores. No da de alta ni borra nada.';
revoke all on function public.conta_alta_bloque_aplazar(uuid, text, boolean) from public, anon;
grant execute on function public.conta_alta_bloque_aplazar(uuid, text, boolean) to authenticated;

do $$
declare
  v_firma constant text := 'public.conta_alta_bloque_crear(uuid,jsonb,text)'; v_def text := pg_get_functiondef(to_regprocedure(v_firma)); c text[];
begin
  if strpos(v_def, '_conta_alta_bloque_esperando') > 0 then return; end if;   -- ya pasó
  perform public._respaldar_funcion(v_firma, '20261224T0600_b931bo_alta_bloque_elegir');
  foreach c slice 1 in array array[
    ['-- Orden: de menos a más movimientos y después por código (los pequeños destapan pronto un fallo de sistema).',
     '-- Orden: más facturas del despacho esperando primero y al final los que no se mueven este año; dentro, de menos a más movimientos y por código.'],
    ['row_number() over (order by x.mov, x.codigo::bigint)', 'row_number() over (order by x.facturas desc, x.mov = 0, x.mov, x.codigo::bigint)'],
    ['coalesce(nullif(s.lectura #>> ''{actividad,movimientos}'', '''')::integer, 0) as mov',
     'coalesce(nullif(s.lectura #>> ''{actividad,movimientos}'', '''')::integer, 0) as mov, coalesce(w.n, 0) as facturas'],
    ['join public.conta_semaforo_autonomo s on s.account_id = p_despacho and s.codigo = public._conta_semaforo_codigo(e.value ->> ''codigo'')',
     'join public.conta_semaforo_autonomo s on s.account_id = p_despacho and s.codigo = public._conta_semaforo_codigo(e.value ->> ''codigo'')
        left join public._conta_alta_bloque_esperando(p_despacho) w on w.codigo = s.codigo']
  ] loop
    if (length(v_def) - length(replace(v_def, c[1], ''))) / length(c[1]) <> 1 then raise exception 'conta_alta_bloque_crear no es la medida (%): no se toca.', left(c[1], 60); end if;
    v_def := replace(v_def, c[1], c[2]);
  end loop;
  execute v_def;
end $$;
