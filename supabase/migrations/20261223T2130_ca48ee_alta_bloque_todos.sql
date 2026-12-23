-- supabase/migrations/20261223T2130_ca48ee_alta_bloque_todos.sql
-- cambia: public.conta_alta_bloque_crear · prueba: supabase/staging/sql/20261223_ca48ee_alta_bloque_todos_prueba.sql
-- cambia: public.conta_alta_bloque_item · prueba: supabase/staging/sql/20261223_ca48ee_alta_bloque_todos_prueba.sql
--
-- Julio, 23/12: «si está en ERP10 tiene que estar en Sumied». El alta en bloque de autónomos:
--   1 · Admite a los que ERP10 lleva en módulos (modalidad «modulos», solo para ellos; el alta de uno ya los admitía desde MODT1).
--   2 · Los da de alta por este orden: primero los que tienen facturas emitidas por el despacho esperando (conta_emisor_a_clientes, EMC1) y al
--       final los que no tienen ningún movimiento en ERP10 este año; dentro de cada grupo, de menos a más movimientos, como hasta ahora.
-- Entran en prueba: a ERP10 no sale nada. Vuelta atrás: supabase/vuelta-atras/20261223T2130_ca48ee_alta_bloque_todos.down.sql
alter table public.conta_alta_bloque_item drop constraint if exists conta_alta_bloque_item_regimen_check;
alter table public.conta_alta_bloque_item add constraint conta_alta_bloque_item_regimen_check check (regimen in ('simplificada', 'normal', 'modulos'));

-- Cuántas facturas emitidas por el despacho esperan a ese código, por su ficha de cliente o por su N.I.F.
create or replace function public._conta_alta_bloque_facturas(p_despacho uuid, p_codigo text)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::integer
    from public.conta_emisor_a_clientes m
    join public.customer_invoice i on i.company_id = m.company_id and i.account_id = m.account_id and i.status = 'emitida' and i.issue_date between m.desde and m.hasta
   where m.account_id = p_despacho
     and exists (select 1 from public.conta_despacho_empresa d left join public.party p on p.id = d.party_id
                  where d.account_id = p_despacho and regexp_replace(d.codigo, '^0+', '') = p_codigo
                    and (d.party_id = i.party_id or public._conta_nif_clave(coalesce(nullif(d.erp10 ->> 'nif', ''), p.tax_id)) = public._conta_nif_clave(i.customer ->> 'nif')))
$$;
comment on function public._conta_alta_bloque_facturas(uuid, text) is
  'Las facturas emitidas por el despacho (las que pasan a los gastos de cada cliente) que tiene un código de ERP10: con ellas, el alta en bloque lo pone primero.';
revoke all on function public._conta_alta_bloque_facturas(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_alta_bloque_facturas(uuid, text) to service_role;

do $$
declare
  v_firma constant text := 'public.conta_alta_bloque_crear(uuid,jsonb,text)'; v_def text := pg_get_functiondef(to_regprocedure(v_firma)); c text[];
begin
  if strpos(v_def, '_conta_alta_bloque_facturas') > 0 then return; end if;   -- ya pasó
  perform public._respaldar_funcion(v_firma, '20261223T2130_ca48ee_alta_bloque_todos');
  foreach c slice 1 in array array[
    ['not in (''simplificada'', ''normal'')', 'not in (''simplificada'', ''normal'', ''modulos'')'],
    ['elsif v_s.tipo_contabilidad is distinct from 1 then v_malos := v_malos || (v_cod || '' (módulos o sin tipo)'');',
     'elsif v_s.tipo_contabilidad is distinct from (case when v_reg = ''modulos'' then 2 else 1 end) then v_malos := v_malos || (v_cod || '' (ERP10 no lo lleva en esa modalidad)'');'],
    ['-- Orden: de menos a más movimientos y después por código (los pequeños destapan pronto un fallo de sistema).',
     '-- Orden: primero los que tienen facturas del despacho esperando y al final los que no se mueven este año; dentro, de menos a más movimientos y por código.'],
    ['row_number() over (order by x.mov, x.codigo::bigint)', 'row_number() over (order by x.facturas = 0, x.mov = 0, x.mov, x.codigo::bigint)'],
    ['coalesce(nullif(s.lectura #>> ''{actividad,movimientos}'', '''')::integer, 0) as mov',
     'coalesce(nullif(s.lectura #>> ''{actividad,movimientos}'', '''')::integer, 0) as mov, public._conta_alta_bloque_facturas(p_despacho, s.codigo) as facturas']
  ] loop
    if (length(v_def) - length(replace(v_def, c[1], ''))) / length(c[1]) <> 1 then raise exception 'conta_alta_bloque_crear no es la medida (%): no se toca.', left(c[1], 60); end if;
    v_def := replace(v_def, c[1], c[2]);
  end loop;
  execute v_def;
end $$;
