-- supabase/migrations/20261224T0900_k3xvyw_ren4_prerentas.sql
--
-- cambia: public.conta_renta_pasar_libros(uuid,uuid,integer,jsonb) · prueba: supabase/staging/sql/20261224_ren4_prerentas_prueba.sql
-- cambia: public.conta_renta_quitar(uuid,uuid[]) · prueba: supabase/staging/sql/20261224_ren4_prerentas_prueba.sql
--
-- REN4 · LAS PRE-RENTAS (Julio, 24/12: «qué opciones tenemos de poder hacer pre rentas calculando o extrayendo los datos de autónomos»).
-- Un botón de la mesa pasa los libros de todos los autónomos en estimación directa a su declaración, calcula y dice qué falta.
--   1. conta_renta_prerenta: el último resultado aproximado de cada declaración. Va aparte de conta_renta_calculo (la historia, que no se
--      cambia) y de resultado_cents (lo presentado): una estimación nunca se confunde con el resultado de verdad.
--   2. conta_renta_pasar_libros (misma firma): admite además un elemento con «pagos», las retenciones (0599) y los pagos del 130 (0604).
--      Quien la llame como hasta ahora obtiene lo mismo que hasta ahora.
--   3. conta_renta_quitar (misma firma): lo que Sumied sacó de los libros no es algo que haya metido una persona; con eso solo, se puede quitar.
--   4. Leer y guardar: conta_renta_prerenta_candidatos, conta_renta_prerentas y conta_renta_prerenta_guardar. Solo quien lleva Renta.
-- No cambia ninguna fila. Nada en el camino del pedido; no toca facturación ni cobros. No manda nada a ningún cliente.
-- Vuelta atrás: supabase/vuelta-atras/20261224T0900_k3xvyw_ren4_prerentas.down.sql

select public._respaldar_funcion('public.conta_renta_pasar_libros(uuid,uuid,integer,jsonb)', '20261224T0900_k3xvyw_ren4_prerentas');
select public._respaldar_funcion('public.conta_renta_quitar(uuid,uuid[])', '20261224T0900_k3xvyw_ren4_prerentas');

-- ── 1 · La tabla ──
create table if not exists public.conta_renta_prerenta (
  declaracion_id uuid primary key references public.conta_renta_declaracion(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  resultado_cents bigint,
  reglas int not null check (reglas between 2020 and 2100),
  detalle jsonb not null default '{}'::jsonb,
  calculado_por uuid default auth.uid(),
  calculado_at timestamptz not null default clock_timestamp()
);
comment on table public.conta_renta_prerenta is 'REN4 · La pre-renta de una declaración: el último resultado aproximado, con qué reglas y qué falta. Nunca es el resultado presentado.';
alter table public.conta_renta_prerenta enable row level security;
drop policy if exists conta_renta_prerenta_cuenta on public.conta_renta_prerenta;
create policy conta_renta_prerenta_cuenta on public.conta_renta_prerenta for all to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[])) with check (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists renta_quien on public.conta_renta_prerenta;
create policy renta_quien on public.conta_renta_prerenta as restrictive for all to authenticated
  using (account_id = any ((select public._conta_renta_cuentas())::uuid[])) with check (account_id = any ((select public._conta_renta_cuentas())::uuid[]));
revoke all on public.conta_renta_prerenta from public, anon, authenticated;
grant select on public.conta_renta_prerenta to authenticated;
grant all on public.conta_renta_prerenta to service_role;

-- ── 2 · Los libros, con las retenciones y los pagos del 130 ──
create or replace function public.conta_renta_pasar_libros(p_cuenta uuid, p_company uuid, p_ejercicio integer, p_actividades jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_party uuid; v_decl uuid; v_estado text; v_creada boolean := false;
  v_act jsonb; v_cas record; v_n integer := 0; v_borrados integer; v_ref text; v_nact integer := 0;
begin
  if p_company is null or p_ejercicio is null or p_ejercicio not between 2020 and 2100 then
    raise exception 'RENTA · faltan la empresa o el ejercicio.' using errcode = '22023';
  end if;
  if p_actividades is null or jsonb_typeof(p_actividades) <> 'array' then
    raise exception 'RENTA · las actividades tienen que ser una lista.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('ren2:' || coalesce(p_cuenta::text, '') || ':' || p_company::text || ':' || p_ejercicio::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('ren3:' || p_cuenta::text, 0));
  select e.account_id, e.party_id into v_cuenta, v_party
    from public.conta_despacho_empresa e where e.account_id = p_cuenta and e.company_id = p_company order by e.creado_en limit 1;
  if v_cuenta is null then
    raise exception 'RENTA · esta empresa no está en la lista del despacho.' using errcode = '42501';
  end if;
  if not (v_cuenta = any ((select public.current_user_account_ids())::uuid[])) then
    raise exception 'RENTA · no tienes acceso a este despacho.' using errcode = '42501';
  end if;
  -- REN3 · Quien lleva los libros pasa sus casillas aunque no lleve Renta: por eso va con los permisos del dueño, y comprueba aquí lo que
  -- antes comprobaba la RLS (los permisos de ERP10: la tabla y la empresa).
  if not public._acc_lee_tabla('conta_renta_declaracion') or not public._acc_empresa_ok(p_company) then
    raise exception 'RENTA · tus permisos no llegan a la Renta de esta empresa.' using errcode = '42501';
  end if;
  if v_party is null then
    raise exception 'RENTA · esta empresa no tiene ficha de cliente: sin ella no hay declaración a la que llevar la Renta.' using errcode = '22023';
  end if;

  select d.id, d.estado into v_decl, v_estado from public.conta_renta_declaracion d
   where d.account_id = v_cuenta and d.titular_party_id = v_party and d.ejercicio = p_ejercicio
   order by d.creado_at desc limit 1;
  if v_decl is null then
    insert into public.conta_renta_declaracion (account_id, ejercicio, titular_party_id, modalidad, estado)
    values (v_cuenta, p_ejercicio, v_party, 'individual', 'borrador') returning id into v_decl;
    v_creada := true;
    perform public._conta_renta_montar(v_decl);
  elsif v_estado in ('presentada', 'rectificada') then
    raise exception 'RENTA · la declaración de % ya está %: no se cambia desde los libros.', p_ejercicio, v_estado using errcode = '22023';
  elsif v_estado in ('calculada', 'revisada') then
    update public.conta_renta_declaracion set estado = 'datos_completos' where id = v_decl;
  end if;

  delete from public.conta_renta_dato
   where declaracion_id = v_decl and account_id = v_cuenta and origen = 'sumied' and origen_ref like 'ren1:' || p_company::text || ':%';
  get diagnostics v_borrados = row_count;

  for v_act in select * from jsonb_array_elements(p_actividades) loop
    -- REN4 · Un elemento con «pagos» no es una actividad: son sus retenciones (0599) y sus pagos del 130 (0604), del titular y no de una actividad.
    if v_act ? 'pagos' then
      for v_cas in select k as casilla, v::numeric as importe from jsonb_each_text(v_act -> 'pagos') as t(k, v) loop
        continue when v_cas.importe = 0;
        if v_cas.casilla not in ('0599', '0604') or v_cas.importe < 0 then
          raise exception 'RENTA · pago a cuenta no válido: %.', v_cas.casilla using errcode = '22023';
        end if;
        insert into public.conta_renta_dato (account_id, declaracion_id, fuente, casilla, importe_cents, detalle, origen, origen_ref)
        values (v_cuenta, v_decl, 'pago_cuenta', v_cas.casilla, round(v_cas.importe)::bigint, jsonb_build_object('ejercicio', p_ejercicio, 'de', v_act -> 'de'),
                'sumied', 'ren1:' || p_company::text || ':pagos');
        v_n := v_n + 1;
      end loop;
      continue;
    end if;
    v_nact := v_nact + 1;
    v_ref := 'ren1:' || p_company::text || ':' || coalesce(nullif(v_act ->> 'actividad_id', ''), 'sin-actividad');
    for v_cas in select k as casilla, v::numeric as importe from jsonb_each_text(coalesce(v_act -> 'casillas', '{}'::jsonb)) as t(k, v) loop
      continue when v_cas.importe = 0;
      if v_cas.casilla !~ '^[0-9]{4}$' then
        raise exception 'RENTA · casilla no válida: %.', v_cas.casilla using errcode = '22023';
      end if;
      insert into public.conta_renta_dato (account_id, declaracion_id, fuente, casilla, importe_cents, detalle, origen, origen_ref)
      values (v_cuenta, v_decl, 'actividad', v_cas.casilla, round(v_cas.importe)::bigint,
              jsonb_build_object('actividad_id', v_act -> 'actividad_id', 'actividad', v_act ->> 'nombre', 'modalidad', v_act ->> 'modalidad', 'ejercicio', p_ejercicio),
              'sumied', v_ref);
      v_n := v_n + 1;
    end loop;
  end loop;
  return jsonb_build_object('declaracion_id', v_decl, 'creada', v_creada, 'casillas', v_n, 'sustituidas', v_borrados,
                            'actividades', v_nact);
end $$;

-- ── 3 · Quitar ──
create or replace function public.conta_renta_quitar(p_cuenta uuid, p_declaraciones uuid[]) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare d record; v_n integer := 0;
begin
  perform public._conta_renta_exigir(p_cuenta);
  for d in select x.id, x.estado, x.crm_registro_id, coalesce(p.name, 'sin nombre') nombre from public.conta_renta_declaracion x
             left join public.party p on p.id = x.titular_party_id and p.account_id = x.account_id
            where x.account_id = p_cuenta and x.id = any (p_declaraciones) for update of x loop
    if d.estado in ('presentada', 'rectificada') or exists (select 1 from public.conta_renta_dato z where z.declaracion_id = d.id and z.origen <> 'sumied')
       or exists (select 1 from public.conta_renta_calculo z where z.declaracion_id = d.id)
       or exists (select 1 from public.conta_renta_persona z where z.declaracion_id = d.id and (z.papel <> 'declarante' or z.fecha_nacimiento is not null)) then
      raise exception 'RENTA · la de % ya tiene datos: no se quita. Si no se va a hacer, pásala a «No la hacemos».', d.nombre using errcode = '22023';
    end if;
    if d.crm_registro_id is not null then
      update public.conta_crm_registro set archivado_at = now() where id = d.crm_registro_id and archivado_at is null;
    end if;
    delete from public.conta_renta_declaracion where id = d.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- ── 4 · Leer y guardar ──
-- Las personas del despacho con una empresa en estimación (directa o módulos): una fila por empresa. Los de módulos salen para decir que no se
-- calculan (regla 7), no para calcularlos. El domicilio sirve para suponer la comunidad si nadie la apuntó: el de la empresa, el de su ficha de
-- cliente y, si no hay, la provincia de la lista de ERP10 (el ensayo del 24/12: de 343 en directa, solo 1 empresa tiene su código postal).
create or replace function public.conta_renta_prerenta_candidatos(p_cuenta uuid, p_ejercicio integer)
returns table (cliente uuid, nombre text, company_id uuid, regimen text, codigo_postal text, provincia text, activo boolean, declaracion_id uuid, estado text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform public._conta_renta_exigir(p_cuenta);
  return query
    select distinct on (btrim(p.name), p.id, c.id) p.id, btrim(p.name), c.id, t.tax_regime, coalesce(nullif(btrim(c.fiscal_postal_code), ''), nullif(btrim(f.fiscal_postal_code), '')),
           coalesce(nullif(btrim(c.fiscal_province), ''), nullif(btrim(f.fiscal_province), ''), nullif(btrim(e.erp10 ->> 'provincia'), '')),
           coalesce(s.estado = 'activo', false), d.id, d.estado
      from public.conta_despacho_empresa e
      join public.party p on p.id = e.party_id and p.account_id = e.account_id
      join public.company c on c.id = e.company_id and c.account_id = e.account_id
      join public.company_tax_profile t on t.company_id = c.id and t.account_id = e.account_id
      left join public.customer_fiscal f on f.party_id = p.id and f.account_id = e.account_id
      left join public.conta_crm_cliente_estado s on s.party_id = p.id and s.account_id = e.account_id
      left join lateral (select x.id, x.estado from public.conta_renta_declaracion x where x.account_id = p_cuenta and x.titular_party_id = p.id and x.ejercicio = p_ejercicio
                          order by x.creado_at desc limit 1) d on true
     where e.account_id = p_cuenta and t.tax_regime in ('directa_normal', 'directa_simplificada', 'objetiva') and p.archived_at is null
       and not public._conta_renta_es_sociedad(p.tax_id) and public._acc_empresa_ok(c.id)
     order by btrim(p.name), p.id, c.id, e.creado_en;
end $$;

-- Las pre-rentas de un ejercicio. «vieja»: la declaración ha cambiado después (la familia, los libros).
create or replace function public.conta_renta_prerentas(p_cuenta uuid, p_ejercicio integer)
returns table (declaracion_id uuid, resultado_cents bigint, reglas integer, detalle jsonb, calculado_at timestamptz, vieja boolean)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform public._conta_renta_exigir(p_cuenta);
  return query
    select r.declaracion_id, r.resultado_cents, r.reglas, r.detalle, r.calculado_at, d.cambiado_at > r.calculado_at
      from public.conta_renta_prerenta r join public.conta_renta_declaracion d on d.id = r.declaracion_id
     where r.account_id = p_cuenta and d.ejercicio = p_ejercicio;
end $$;

-- p_resultado_cents null: no se ha podido calcular; el porqué va en el detalle.
create or replace function public.conta_renta_prerenta_guardar(p_declaracion uuid, p_resultado_cents bigint, p_reglas integer, p_detalle jsonb) returns void
language plpgsql volatile security definer set search_path = public as $$
declare d public.conta_renta_declaracion;
begin
  select * into d from public.conta_renta_declaracion where id = p_declaracion;
  if d.id is null or not public.conta_renta_puedo(d.account_id) then raise exception 'RENTA · esta declaración no existe o no es de este despacho.' using errcode = '42501'; end if;
  if d.estado in ('presentada', 'rectificada') then raise exception 'RENTA · ya está presentada: no necesita pre-renta.' using errcode = '22023'; end if;
  if p_detalle is null or jsonb_typeof(p_detalle) <> 'object' or length(p_detalle::text) > 40000 then raise exception 'RENTA · el detalle de la pre-renta no llega bien.' using errcode = '22023'; end if;
  insert into public.conta_renta_prerenta (declaracion_id, account_id, resultado_cents, reglas, detalle) values (d.id, d.account_id, p_resultado_cents, p_reglas, p_detalle)
  on conflict (declaracion_id) do update set resultado_cents = excluded.resultado_cents, reglas = excluded.reglas, detalle = excluded.detalle,
    calculado_por = auth.uid(), calculado_at = clock_timestamp();
end $$;

revoke all on function public.conta_renta_prerenta_candidatos(uuid, integer), public.conta_renta_prerentas(uuid, integer),
  public.conta_renta_prerenta_guardar(uuid, bigint, integer, jsonb) from public, anon;
grant execute on function public.conta_renta_prerenta_candidatos(uuid, integer), public.conta_renta_prerentas(uuid, integer),
  public.conta_renta_prerenta_guardar(uuid, bigint, integer, jsonb) to authenticated, service_role;

-- Los permisos de ERP10: la tabla y las funciones nuevas, clasificadas.
do $$
begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
  if to_regprocedure('public._acc_politica_poner(text)') is not null
     and exists (select 1 from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia and r.recurso = 'conta_renta_prerenta') then
    perform public._acc_politica_poner('conta_renta_prerenta');
  end if;
end $$;
