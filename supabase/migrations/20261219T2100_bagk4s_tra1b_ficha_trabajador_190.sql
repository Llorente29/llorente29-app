-- supabase/migrations/20261219T2100_bagk4s_tra1b_ficha_trabajador_190.sql
-- cambia: public.conta_impuesto_190_calcular(uuid,integer) · prueba: supabase/staging/sql/20261219_tra1b_trabajador_190_prueba.sql
-- cambia: public.conta_impuesto_190_fichero(uuid,uuid) · prueba: supabase/staging/sql/20261219_tra1b_trabajador_190_prueba.sql
--
-- TRA1b (19/12) · FICHA POR TRABAJADOR DEL AUTÓNOMO Y 190 CLAVE A POR PERSONA (por encima de ERP10, que solo da agregados).
-- AÑADE dos tablas (conta_estimacion_trabajador: NIF, nombre, año de nacimiento, provincia, situación familiar y contrato;
-- conta_estimacion_trabajador_mes: lo percibido, retenido y cotizado por persona y mes) y cuatro funciones para teclearlas.
-- No toca conta_estimacion_personal: el 111 y el 130 siguen saliendo del agregado. El 190 de un autónomo en estimación suma ahora
-- una línea clave A por persona (integra = su base de retención, la que va al 111 [02]; gastos = su cotización a la Seguridad Social,
-- art. 19.2 LIRPF) y lo que el 111 declara sin repartir entre personas queda «sin trabajador» y lo marca payroll_190, como hoy.
-- Para las demás empresas no cambia nada. El fichero pasa también la situación familiar y el contrato.
-- Vuelta atrás: supabase/vuelta-atras/20261219T2100_bagk4s_tra1b_ficha_trabajador_190.down.sql

select public._respaldar_funcion('public.conta_impuesto_190_calcular(uuid,integer)', '20261219T2100_bagk4s_tra1b_ficha_trabajador_190');
select public._respaldar_funcion('public.conta_impuesto_190_fichero(uuid,uuid)', '20261219T2100_bagk4s_tra1b_ficha_trabajador_190');

create table if not exists public.conta_estimacion_trabajador (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  nif text not null check (nif ~ '^([0-9]{8}[A-Z]|[XYZ][0-9]{7}[A-Z])$'),
  nombre text not null check (length(btrim(nombre)) between 2 and 120),
  anio_nacimiento integer not null check (anio_nacimiento between 1900 and 2100),
  provincia text not null default '' check (provincia = '' or provincia ~ '^(0[1-9]|[1-4][0-9]|5[0-3]|98)$'),
  situacion_familiar text not null default '3' check (situacion_familiar in ('1', '3')),
  contrato text not null default '1' check (contrato in ('1', '2', '3', '4')),
  creado_en timestamptz not null default now(),
  creado_por_nombre text,
  unique (company_id, nif)
);
comment on table public.conta_estimacion_trabajador is
  'TRA1b · La ficha de cada trabajador de un autónomo en estimación (ERP10 no la guarda): NIF, nombre, año de nacimiento, provincia, situación familiar (1, 2 o 3) y contrato (1 a 4 del 190). Con sus líneas por mes sale el 190 clave A por persona.';
create table if not exists public.conta_estimacion_trabajador_mes (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  trabajador_id uuid not null references public.conta_estimacion_trabajador(id) on delete cascade,
  ejercicio integer not null check (ejercicio between 2000 and 2100),
  mes smallint not null check (mes between 1 and 12),
  bruto numeric(14, 2) not null default 0 check (bruto >= 0),
  retencion numeric(14, 2) not null default 0 check (retencion >= 0 and retencion <= bruto),
  cotizacion numeric(14, 2) not null default 0 check (cotizacion >= 0),
  creado_en timestamptz not null default now(),
  unique (trabajador_id, ejercicio, mes)
);
comment on table public.conta_estimacion_trabajador_mes is
  'TRA1b · Lo percibido (base de la retención, la del 111 [02]), retenido y cotizado por el trabajador, por persona y mes. Solo alimenta el 190; el 111 y el 130 siguen del libro de personal.';
alter table public.conta_estimacion_trabajador enable row level security;
alter table public.conta_estimacion_trabajador_mes enable row level security;
drop policy if exists conta_estimacion_trabajador_leer on public.conta_estimacion_trabajador;
create policy conta_estimacion_trabajador_leer on public.conta_estimacion_trabajador for select to authenticated using (public.conta_impuesto_puede_ver(company_id));
drop policy if exists conta_estimacion_trabajador_mes_leer on public.conta_estimacion_trabajador_mes;
create policy conta_estimacion_trabajador_mes_leer on public.conta_estimacion_trabajador_mes for select to authenticated using (public.conta_impuesto_puede_ver(company_id));
revoke all on public.conta_estimacion_trabajador, public.conta_estimacion_trabajador_mes from anon, authenticated;
grant select on public.conta_estimacion_trabajador, public.conta_estimacion_trabajador_mes to authenticated;
grant all on public.conta_estimacion_trabajador, public.conta_estimacion_trabajador_mes to service_role;
create index if not exists conta_estimacion_trabajador_mes_ej on public.conta_estimacion_trabajador_mes (company_id, ejercicio);

-- Un 190 ya presentado (o con asiento) cierra el año.
create or replace function public._conta_190_abierto(p_company uuid, p_year integer)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if exists (select 1 from public.tax_return t where t.company_id = p_company and t.form_code = '190' and t.fiscal_year = p_year
               and t.status not in ('pending', 'draft', 'reviewed')) then
    raise exception 'El 190 de % ya está presentado: no se cambian sus trabajadores.', p_year using errcode = '22023';
  end if;
end $$;
revoke all on function public._conta_190_abierto(uuid, integer) from public, anon, authenticated;

create or replace function public.conta_estimacion_trabajador_guardar(p_company uuid, p_ficha jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_id uuid := nullif(p_ficha->>'id', '')::uuid;
  v_nif text := regexp_replace(upper(coalesce(p_ficha->>'nif', '')), '[^0-9A-Z]', '', 'g');
  v_nom text := btrim(coalesce(p_ficha->>'nombre', ''));
  v_anio integer := nullif(p_ficha->>'anio_nacimiento', '')::integer;
  v_prov text := coalesce(nullif(btrim(p_ficha->>'provincia'), ''), '');
  v_sit text := coalesce(nullif(p_ficha->>'situacion_familiar', ''), '3');
  v_con text := coalesce(nullif(p_ficha->>'contrato', ''), '1');
begin
  if length(v_nom) < 2 then raise exception 'Pon el nombre del trabajador (apellidos y nombre).' using errcode = '22023'; end if;
  if v_nif !~ '^([0-9]{8}[A-Z]|[XYZ][0-9]{7}[A-Z])$' or not public._verifactu_nif_es_valido(v_nif) then raise exception 'El NIF «%» no es válido: un trabajador lleva DNI o NIE.', v_nif using errcode = '22023'; end if;
  if v_anio is null or v_anio < 1900 or v_anio > extract(year from now())::int then raise exception 'Pon el año de nacimiento.' using errcode = '22023'; end if;
  if v_prov = '' then raise exception 'Pon la provincia del trabajador (dos cifras).' using errcode = '22023'; end if;
  if v_prov !~ '^(0[1-9]|[1-4][0-9]|5[0-3]|98)$' then raise exception 'La provincia son dos cifras (01 a 53, o 98).' using errcode = '22023'; end if;
  if v_sit not in ('1', '3') then raise exception 'La situación familiar es 1 o 3 (la 2 pide el NIF del cónyuge, que Sumied aún no guarda).' using errcode = '22023'; end if;
  if v_con not in ('1', '2', '3', '4') then raise exception 'El contrato es 1, 2, 3 o 4.' using errcode = '22023'; end if;
  if v_id is null then
    if exists (select 1 from public.conta_estimacion_trabajador where company_id = p_company and nif = v_nif) then
      raise exception 'Ya hay un trabajador con el NIF %.', v_nif using errcode = '22023';
    end if;
    insert into public.conta_estimacion_trabajador (account_id, company_id, nif, nombre, anio_nacimiento, provincia, situacion_familiar, contrato, creado_por_nombre)
    values (v_account, p_company, v_nif, v_nom, v_anio, v_prov, v_sit, v_con, public.conta_nombre_actor()) returning id into v_id;
  else
    if not exists (select 1 from public.conta_estimacion_trabajador where id = v_id and company_id = p_company and account_id = v_account) then
      raise exception 'Ese trabajador no es de esta empresa.' using errcode = 'P0002';
    end if;
    if exists (select 1 from public.conta_estimacion_trabajador where company_id = p_company and nif = v_nif and id <> v_id) then
      raise exception 'Ya hay otro trabajador con el NIF %.', v_nif using errcode = '22023';
    end if;
    perform public._conta_190_abierto(p_company, y.ejercicio) from (select distinct ejercicio from public.conta_estimacion_trabajador_mes where trabajador_id = v_id) y;
    update public.conta_estimacion_trabajador set nif = v_nif, nombre = v_nom, anio_nacimiento = v_anio, provincia = v_prov, situacion_familiar = v_sit, contrato = v_con
     where id = v_id;
  end if;
  return jsonb_build_object('id', v_id, 'texto', format('Guardado: %s (%s), nacido en %s.', v_nom, v_nif, v_anio));
end $$;
comment on function public.conta_estimacion_trabajador_guardar(uuid, jsonb) is 'TRA1b · Da de alta (sin id) o cambia la ficha de un trabajador del autónomo. No cambia a quien está en un 190 ya presentado. Devuelve la frase.';

create or replace function public.conta_estimacion_trabajador_borrar(p_company uuid, p_trabajador uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_account uuid := public._conta_estimacion_empresa(p_company); v_nom text;
begin
  select nombre into v_nom from public.conta_estimacion_trabajador where id = p_trabajador and company_id = p_company and account_id = v_account;
  if v_nom is null then raise exception 'Ese trabajador no es de esta empresa.' using errcode = 'P0002'; end if;
  perform public._conta_190_abierto(p_company, y.ejercicio) from (select distinct ejercicio from public.conta_estimacion_trabajador_mes where trabajador_id = p_trabajador) y;
  delete from public.conta_estimacion_trabajador where id = p_trabajador;
  return jsonb_build_object('texto', format('Borrado %s con todas sus líneas.', v_nom));
end $$;
comment on function public.conta_estimacion_trabajador_borrar(uuid, uuid) is 'TRA1b · Borra al trabajador y sus líneas (no si su año está en un 190 presentado). Devuelve la frase.';

-- Guarda de golpe los meses de un año de un trabajador: p_meses = [{mes, bruto, retencion, cotizacion}]. Un mes a cero se quita.
create or replace function public.conta_estimacion_trabajador_meses_guardar(p_company uuid, p_trabajador uuid, p_ejercicio integer, p_meses jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  x jsonb; v_mes smallint; v_b numeric; v_r numeric; v_c numeric; v_n int := 0; v_tb numeric; v_tr numeric; v_ab numeric; v_ar numeric;
begin
  if not exists (select 1 from public.conta_estimacion_trabajador where id = p_trabajador and company_id = p_company and account_id = v_account) then
    raise exception 'Ese trabajador no es de esta empresa.' using errcode = 'P0002';
  end if;
  if p_ejercicio is null or p_ejercicio not between 2025 and 2100 then raise exception 'El 190 por persona es del 2025 en adelante.' using errcode = '22023'; end if;
  if jsonb_typeof(p_meses) <> 'array' then raise exception 'Faltan los meses.' using errcode = '22023'; end if;
  perform public._conta_190_abierto(p_company, p_ejercicio);
  for x in select * from jsonb_array_elements(p_meses) loop
    v_mes := (x->>'mes')::smallint;
    v_b := coalesce(nullif(x->>'bruto', '')::numeric, 0); v_r := coalesce(nullif(x->>'retencion', '')::numeric, 0); v_c := coalesce(nullif(x->>'cotizacion', '')::numeric, 0);
    if v_mes is null or v_mes not between 1 and 12 then raise exception 'Mes no válido.' using errcode = '22023'; end if;
    if v_b < 0 or v_r < 0 or v_c < 0 or v_b <> round(v_b, 2) or v_r <> round(v_r, 2) or v_c <> round(v_c, 2) or v_b > 99999999 then
      raise exception 'Mes %: los importes van de 0 en adelante, con dos decimales como mucho.', v_mes using errcode = '22023'; end if;
    if v_r > v_b then raise exception 'Mes %: la retención no puede ser mayor que lo percibido.', v_mes using errcode = '22023'; end if;
    if v_b = 0 and v_r = 0 and v_c = 0 then
      delete from public.conta_estimacion_trabajador_mes where trabajador_id = p_trabajador and ejercicio = p_ejercicio and mes = v_mes;
    else
      insert into public.conta_estimacion_trabajador_mes (account_id, company_id, trabajador_id, ejercicio, mes, bruto, retencion, cotizacion)
      values (v_account, p_company, p_trabajador, p_ejercicio, v_mes, v_b, v_r, v_c)
      on conflict (trabajador_id, ejercicio, mes) do update set bruto = excluded.bruto, retencion = excluded.retencion, cotizacion = excluded.cotizacion;
      v_n := v_n + 1;
    end if;
  end loop;
  -- Lo repartido del año entre todas las personas, frente a lo que el libro de personal declara en el 111.
  select coalesce(sum(bruto), 0), coalesce(sum(retencion), 0) into v_tb, v_tr from public.conta_estimacion_trabajador_mes where company_id = p_company and ejercicio = p_ejercicio;
  select coalesce(sum(base_irpf), 0), coalesce(sum(cuota_irpf), 0) into v_ab, v_ar from public.conta_estimacion_personal where company_id = p_company and ejercicio = p_ejercicio;
  return jsonb_build_object('repartido_base', v_tb, 'repartido_retencion', v_tr, 'libro_base', v_ab, 'libro_retencion', v_ar,
    'texto', format('Guardado: %s mes(es) del %s. Repartido entre personas: base %s € y retención %s € de los %s € y %s € del libro de personal.',
      v_n, p_ejercicio, replace(v_tb::text, '.', ','), replace(v_tr::text, '.', ','), replace(v_ab::text, '.', ','), replace(v_ar::text, '.', ',')));
end $$;
comment on function public.conta_estimacion_trabajador_meses_guardar(uuid, uuid, integer, jsonb) is 'TRA1b · Guarda los meses de un año de un trabajador (percibido, retenido, cotizado). Dice cuánto del libro de personal queda repartido. No en un 190 presentado.';

revoke all on function public.conta_estimacion_trabajador_guardar(uuid, jsonb), public.conta_estimacion_trabajador_borrar(uuid, uuid), public.conta_estimacion_trabajador_meses_guardar(uuid, uuid, integer, jsonb) from public, anon;
grant execute on function public.conta_estimacion_trabajador_guardar(uuid, jsonb), public.conta_estimacion_trabajador_borrar(uuid, uuid), public.conta_estimacion_trabajador_meses_guardar(uuid, uuid, integer, jsonb) to authenticated, service_role;

-- TRA1b
create or replace function public.conta_impuesto_190_calcular(p_company uuid, p_year integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c public.company; o public.tax_obligation; r public.tax_return; v_plazo record; v_quien text := public.conta_impuesto_quien();
  v_cad111 text; v_pers text[]; v_per text; v_d jsonb; v_asientos jsonb := '[]'; v_sin_modelo jsonb := '[]';
  v_lineas jsonb; v_trim jsonb := '[]'; v_n int; v_base numeric; v_ret numeric; v_det jsonb;
  v_nom_base numeric := 0; v_nom_ret numeric := 0; v_sin_ret_base numeric := 0; v_sin_ret_asientos jsonb := '[]'; v_l05 numeric := 0; v_l05_asientos jsonb := '[]'; v_det_a jsonb; v_det_l jsonb; v_pay_base numeric := 0; v_pay_ret numeric := 0; v_una_empresa boolean;
  v_dif text; v_falta_111 text; v_box jsonb;
  e text := 'FM999G999G990D00';
begin
  select * into c from public.company where id = p_company;
  if c.id is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if auth.uid() is not null and not public.conta_impuesto_puede_gestionar(p_company) then
    raise exception 'Solo un administrador o un encargado de la empresa, o su asesoría con su consentimiento, calcula sus impuestos.' using errcode = '42501';
  end if;
  if p_year is null or p_year < 2025 or p_year > extract(year from now())::int then
    raise exception 'El 190 de «%» no se puede calcular: el diseño del fichero es del 2025 en adelante, y el año tiene que haber empezado.', p_year using errcode = '22023';
  end if;
  select * into o from public.tax_obligation where company_id = p_company and form_code = '190' and valid_to is null and active;
  if o.id is null then raise exception 'Esta empresa no presenta el 190 (no está en sus modelos).' using errcode = 'P0002'; end if;

  select * into r from public.tax_return where company_id = p_company and form_code = '190' and fiscal_year = p_year and period = '0A' and sequence = 1 for update;
  if r.id is not null and r.status not in ('pending', 'draft', 'reviewed') then
    raise exception 'El 190 de % ya está «%»: no se recalcula.', p_year, public.conta_impuesto_estado_texto(r.status) using errcode = '22023';
  end if;
  if r.id is null then
    select * into v_plazo from public.conta_impuesto_plazo_si_hay('190', o.cadence, p_year, '0A');
    insert into public.tax_return (account_id, company_id, obligation_id, form_code, fiscal_year, cadence, period, due_date,
                                   due_date_direct_debit, due_provisional, alert_on, status)
    values (c.account_id, p_company, o.id, '190', p_year, o.cadence, '0A', v_plazo.presentacion, null, v_plazo.provisional,
            v_plazo.presentacion, 'draft')
    returning * into r;
  elsif r.status <> 'draft' then
    update public.tax_return set status = 'draft' where id = r.id returning * into r;
  end if;

  -- Los periodos del 111 del año: los de su obligación (trimestres o meses).
  select coalesce(public.conta_impuesto_cadencia_de(p_company, '111'), 'quarterly') into v_cad111;
  v_pers := case when v_cad111 = 'monthly' then array['01','02','03','04','05','06','07','08','09','10','11','12'] else array['1T','2T','3T','4T'] end;
  foreach v_per in array v_pers loop
    v_d := public.conta_impuesto_retenciones_diario(p_company, p_year, v_per);
    v_asientos := v_asientos || coalesce((select jsonb_agg(a || jsonb_build_object('periodo', v_per)) from jsonb_array_elements(v_d->'asientos') a
                                           where a->>'tipo' in ('111_nomina', '111_profesional')), '[]');
    v_sin_modelo := v_sin_modelo || coalesce((select jsonb_agg(a) from jsonb_array_elements(v_d->'asientos') a where a->>'tipo' = 'sin_modelo'), '[]');
    v_trim := v_trim || jsonb_build_array(jsonb_build_object('periodo', v_per,
      'base', (v_d#>>'{sumas,111_nomina,base}')::numeric + (v_d#>>'{sumas,111_profesional,base}')::numeric,
      'retenido', (v_d#>>'{sumas,111_nomina,retenido}')::numeric + (v_d#>>'{sumas,111_profesional,retenido}')::numeric));
  end loop;

  -- ── Los perceptores ──
  -- Profesionales: por perceptor (el tercero de la 4751 o la subcuenta del proveedor), con su ficha.
  with a as (
    select x->>'perceptor' as perceptor, max(x->>'perceptor_nombre') as cuenta_nombre,
           sum((x->>'base')::numeric) as base, sum((x->>'retenido')::numeric) as retenido,
           jsonb_agg(jsonb_build_object('asiento', x->>'asiento', 'fecha', x->>'fecha', 'serie', x->>'serie', 'numero', coalesce(x->>'numero', x->>'factura'),
                                        'retenido', (x->>'retenido')::numeric, 'periodo', x->>'periodo') order by x->>'fecha') as asientos
      from jsonb_array_elements(v_asientos) x where x->>'tipo' = '111_profesional'
     group by 1
  ), f as (
    select a.*, s.id as proveedor, coalesce(nullif(s.tax_id, ''), nullif(p.tax_id, ''), case when a.perceptor ~ '^[A-Z0-9]{5,}$' then a.perceptor end) as nif,
           coalesce(nullif(s.legal_name, ''), nullif(s.name, ''), nullif(p.name, ''), a.cuenta_nombre) as nombre,
           case when coalesce(nullif(upper(s.country_code), ''), 'ES') = 'ES' and regexp_replace(coalesce(s.fiscal_postal_code, ''), '\D', '', 'g') ~ '^\d{5}$'
                then left(regexp_replace(s.fiscal_postal_code, '\D', '', 'g'), 2) end as provincia
      from a
      left join public.party p on p.account_id = c.account_id and p.id::text = a.perceptor
      -- Un enlace por subcuenta (el más antiguo, si hubiera dos): una línea por perceptor.
      left join lateral (select l.entity_id from public.company_account_link l
                          where l.account_id = c.account_id and l.company_id = p_company and l.company_account_id::text = a.perceptor
                            and l.entity = 'supplier' and l.role = 'principal' order by l.created_at, l.id limit 1) l on true
      left join lateral (select pr.supplier_id from public.party_role pr where pr.account_id = c.account_id and pr.party_id = p.id and pr.supplier_id is not null limit 1) pr on true
      -- RET2c · Desde los libros el perceptor es el NIF del proveedor: su ficha, por esa clave de NIF.
      left join lateral (select s2.id from public.supplier s2
                          where s2.account_id = c.account_id and a.perceptor ~ '^[A-Z0-9]{5,}$' and public._conta_nif_clave(s2.tax_id) = a.perceptor
                          order by (s2.archived_at is not null), s2.created_at, s2.id limit 1) sn on true
      left join public.supplier s on s.account_id = c.account_id and s.id::text = coalesce(l.entity_id, pr.supplier_id::text, sn.id::text)
     where abs(a.retenido) >= 0.005 or abs(a.base) >= 0.005
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'origen', case when f.perceptor ~ '^[A-Z0-9]{5,}$' then 'libros' else 'diario' end, 'clave', 'G',
           'subclave', case when f.base > 0 and abs(f.retenido / f.base - 0.07) < 0.0005 then '03' else '01' end,
           'perceptor', f.perceptor, 'proveedor', f.proveedor, 'nif', f.nif, 'nombre', f.nombre, 'provincia', f.provincia,
           'nif_valido', f.nif is not null and public._verifactu_nif_es_valido(f.nif),
           'integra', round(f.base, 2), 'retenciones', round(f.retenido, 2), 'asientos', f.asientos) order by f.nombre), '[]')
    into v_lineas
    from f;

  -- Nóminas: lo del diario, y lo de las nóminas por trabajador del año (si la cuenta tiene una sola empresa).
  select coalesce(sum((x->>'base')::numeric), 0), coalesce(sum((x->>'retenido')::numeric), 0) into v_nom_base, v_nom_ret
    from jsonb_array_elements(v_asientos) x where x->>'tipo' = '111_nomina';
  -- Y las nóminas SIN retención (mueven la 640 y no la 4751): también van en el 190, con
  -- retenciones cero. Sin la regularización (la que salda la 640 contra el grupo 1), sin
  -- apertura ni cierre. Un asiento anulado y su contraasiento se compensan.
  -- (S02, 29/10: lo enseñó el 190 de 2023 de Foodint, una nómina de 546,00 € sin retención.)
  select coalesce(sum(q.n640), 0),
         coalesce(jsonb_agg(jsonb_build_object('asiento', q.id, 'fecha', q.entry_date, 'serie', q.series, 'numero', q.number,
                                               'retenido', 0, 'base', round(q.n640, 2), 'sin_retencion', true) order by q.entry_date), '[]')
    into v_sin_ret_base, v_sin_ret_asientos
    from (select je.id, je.entry_date, je.series, je.number, sum(l.debit - l.credit) filter (where ca.code like '640%') as n640
            from public.journal_entry je
            join public.journal_line l on l.entry_id = je.id
            join public.company_account ca on ca.id = l.company_account_id
           where je.account_id = c.account_id and je.company_id = p_company and je.status in ('validado', 'anulado')
             and je.entry_date between make_date(p_year, 1, 1) and make_date(p_year, 12, 31)
             and coalesce(je.source_type, '') not in ('opening', 'closing')
           group by je.id, je.entry_date, je.series, je.number
          having bool_or(ca.code like '640%') and not bool_or(ca.code like '4751%') and not bool_or(ca.code ~ '^(10|11|12)')) q
   where abs(q.n640) >= 0.005;
  v_nom_base := v_nom_base + v_sin_ret_base;
  select count(*) = 1 into v_una_empresa from public.company where account_id = c.account_id;
  if v_una_empresa then
    with n as (
      select pc.employee_id, sum(pc.gross) as bruto, sum(pc.irpf) as irpf, sum(coalesce(pc.employee_ss, 0)) as cotizaciones, count(*) as nominas
        from public.payroll_cost pc
       where pc.account_id = c.account_id and pc.period_year = p_year and pc.irpf is not null and pc.gross is not null
       group by 1
    )
    select coalesce(v_lineas || coalesce(jsonb_agg(jsonb_build_object(
             'origen', 'nominas', 'clave', 'A', 'subclave', null, 'perceptor', em.id, 'nif', nullif(em.dni, ''), 'nombre', em.name,
             'provincia', null, 'nif_valido', nullif(em.dni, '') is not null and public._verifactu_nif_es_valido(em.dni),
             'anio_nacimiento', extract(year from em.birth_date)::int, 'nominas', n.nominas,
             -- Los «gastos deducibles» del 190 (art. 19.2 LIRPF): las cotizaciones a cargo del trabajador.
             'gastos', round(n.cotizaciones, 2),
             'integra', round(n.bruto, 2), 'retenciones', round(n.irpf, 2)) order by em.name), '[]'), v_lineas),
           coalesce(sum(n.bruto), 0), coalesce(sum(n.irpf), 0)
      into v_lineas, v_pay_base, v_pay_ret
      from n join public.employees em on em.id = n.employee_id and em.account_id = c.account_id;
  end if;

  -- TRA1b · Un autónomo en estimación: sus trabajadores (ficha y líneas del año) llevan clave A por persona, como las nóminas de Sumied.
  -- Lo que el libro de personal declara en el 111 y no está repartido entre personas queda «sin trabajador» (lo comprueba payroll_190).
  if public._conta_303_estimacion(p_company) and v_pay_base = 0 and v_pay_ret = 0 then
    -- (solo si las nóminas de Sumied no han puesto ya a las personas: una persona no entra por dos fuentes)
    select v_lineas || coalesce(jsonb_agg(jsonb_build_object(
             'origen', 'trabajadores', 'clave', 'A', 'subclave', null, 'perceptor', t.id, 'nif', nullif(t.nif, ''), 'nombre', t.nombre,
             'provincia', nullif(t.provincia, ''), 'nif_valido', nullif(t.nif, '') is not null and public._verifactu_nif_es_valido(t.nif),
             'anio_nacimiento', t.anio_nacimiento, 'situacion_familiar', t.situacion_familiar, 'contrato', t.contrato, 'meses', t.meses,
             'gastos', round(t.cotizacion, 2), 'integra', round(t.bruto, 2), 'retenciones', round(t.retencion, 2)) order by t.nombre), '[]'),
           v_pay_base + coalesce(sum(t.bruto), 0), v_pay_ret + coalesce(sum(t.retencion), 0)
      into v_lineas, v_pay_base, v_pay_ret
      from (select tr.*, sum(m.bruto) as bruto, sum(m.retencion) as retencion, sum(m.cotizacion) as cotizacion, count(*) as meses
              from public.conta_estimacion_trabajador tr
              join public.conta_estimacion_trabajador_mes m on m.trabajador_id = tr.id and m.ejercicio = p_year
             where tr.company_id = p_company and tr.account_id = c.account_id
             group by tr.id) t;
  end if;
  if abs(v_nom_ret - v_pay_ret) >= 0.005 or abs(v_nom_base - v_pay_base) >= 0.005 then
    v_lineas := v_lineas || jsonb_build_array(jsonb_build_object(
      'origen', 'diario', 'clave', 'A', 'subclave', null, 'perceptor', null, 'nif', null, 'nombre', null, 'provincia', null, 'nif_valido', false,
      'sin_trabajador', true, 'integra', round(v_nom_base - v_pay_base, 2), 'retenciones', round(v_nom_ret - v_pay_ret, 2),
      'asientos', coalesce((select jsonb_agg(jsonb_build_object('asiento', x->>'asiento', 'fecha', x->>'fecha', 'serie', x->>'serie', 'numero', coalesce(x->>'numero', x->>'factura'),
                                                                 'retenido', (x->>'retenido')::numeric, 'periodo', x->>'periodo') order by x->>'fecha')
                              from jsonb_array_elements(v_asientos) x where x->>'tipo' = '111_nomina'), '[]') || v_sin_ret_asientos));
  end if;

  -- Las indemnizaciones exentas (la 641): clave L, subclave 05 del anexo («indemnizaciones por
  -- despido o cese del trabajador que estén exentas», art. 7.e LIRPF). Sin retención. Del diario
  -- no se sabe de quién son: van «sin trabajador» hasta que entren las nóminas de cada persona.
  -- (S02, 29/10: la L.05 de los 190 presentados de Foodint es la 641 al céntimo: 717,68 en
  -- 2024; 897,78 + 870,43 en 2025.)
  select coalesce(sum(q.n641), 0),
         coalesce(jsonb_agg(jsonb_build_object('asiento', q.id, 'fecha', q.entry_date, 'serie', q.series, 'numero', q.number,
                                               'retenido', 0, 'base', round(q.n641, 2)) order by q.entry_date), '[]')
    into v_l05, v_l05_asientos
    from (select je.id, je.entry_date, je.series, je.number, sum(l.debit - l.credit) filter (where ca.code like '641%') as n641
            from public.journal_entry je
            join public.journal_line l on l.entry_id = je.id
            join public.company_account ca on ca.id = l.company_account_id
           where je.account_id = c.account_id and je.company_id = p_company and je.status in ('validado', 'anulado')
             and je.entry_date between make_date(p_year, 1, 1) and make_date(p_year, 12, 31)
             and coalesce(je.source_type, '') not in ('opening', 'closing')
           group by je.id, je.entry_date, je.series, je.number
          having bool_or(ca.code like '641%') and not bool_or(ca.code ~ '^(10|11|12)')) q
   where abs(q.n641) >= 0.005;
  if abs(v_l05) >= 0.005 then
    v_lineas := v_lineas || jsonb_build_array(jsonb_build_object(
      'origen', 'diario', 'clave', 'L', 'subclave', '05', 'perceptor', null, 'nif', null, 'nombre', null, 'provincia', null, 'nif_valido', false,
      'sin_trabajador', true, 'integra', round(v_l05, 2), 'retenciones', 0, 'asientos', v_l05_asientos));
  end if;

  -- Las líneas: cada perceptor y clave, con su foto.
  delete from public.tax_return_line where tax_return_id = r.id;
  insert into public.tax_return_line (tax_return_id, account_id, company_id, boxes, frozen)
  select r.id, c.account_id, p_company, array['01', '02', '03'], l from jsonb_array_elements(v_lineas) l;

  -- Las casillas: los totales del registro de declarante.
  select count(*) filter (where not coalesce((l->>'sin_trabajador')::boolean, false)),
         coalesce(sum((l->>'integra')::numeric), 0), coalesce(sum((l->>'retenciones')::numeric), 0)
    into v_n, v_base, v_ret from jsonb_array_elements(v_lineas) l;
  delete from public.tax_return_box where tax_return_id = r.id and origin = 'calculated';
  insert into public.tax_return_box (tax_return_id, account_id, company_id, box, value, source)
  values (r.id, c.account_id, p_company, '01', v_n, jsonb_build_object('de', 'los perceptores con su clave (un registro de perceptor cada uno)')),
         (r.id, c.account_id, p_company, '02', round(v_base, 2), jsonb_build_object('de', 'la suma de lo pagado a esos perceptores en el año')),
         (r.id, c.account_id, p_company, '03', round(v_ret, 2), jsonb_build_object('de', 'la suma de lo retenido en la 4751, de los 111 del año'))
  on conflict (tax_return_id, box) do nothing;

  -- Informativo: no se paga.
  update public.tax_return set result_kind = case when jsonb_array_length(v_lineas) = 0 then 'no_activity' else 'zero' end, amount = 0,
         calculated_at = now(), updated_at = now() where id = r.id;

  -- ── Lo comprobado (se rehace entero) ──
  delete from public.tax_return_check where tax_return_id = r.id;

  -- a) Que sume los 111 del año, periodo a periodo: lo que el 111 declaró ([02]+[08] y [03]+[09]) contra el diario.
  with t as (
    select x->>'periodo' as periodo, (x->>'base')::numeric as base, (x->>'retenido')::numeric as retenido,
           d.id as decl, d.status,
           (select coalesce(sum(b.value), 0) from public.tax_return_box b where b.tax_return_id = d.id and b.box in ('02', '08')) as base111,
           (select coalesce(sum(b.value), 0) from public.tax_return_box b where b.tax_return_id = d.id and b.box in ('03', '09')) as ret111
      from jsonb_array_elements(v_trim) x
      left join public.tax_return d on d.company_id = p_company and d.form_code = '111' and d.fiscal_year = p_year and d.period = x->>'periodo' and d.sequence = 1
  )
  select string_agg(t.periodo || ': ' || concat_ws(' y ',
                      case when abs(t.ret111 - t.retenido) >= 0.005 then 'lo retenido, ' || translate(to_char(t.ret111, e), ',.', '.,') || ' € en el 111 y ' ||
                                                                          translate(to_char(t.retenido, e), ',.', '.,') || ' € en el diario' end,
                      case when abs(t.base111 - t.base) >= 0.005 then 'la base, ' || translate(to_char(t.base111, e), ',.', '.,') || ' € en el 111 y ' ||
                                                                       translate(to_char(t.base, e), ',.', '.,') || ' € en el diario' end), '; ' order by t.periodo)
           filter (where t.decl is not null and (abs(t.ret111 - t.retenido) >= 0.005 or abs(t.base111 - t.base) >= 0.005)),
         string_agg(t.periodo, ', ' order by t.periodo) filter (where t.decl is null and (t.retenido <> 0 or t.base <> 0)),
         jsonb_agg(jsonb_build_object('periodo', t.periodo, 'declaracion', t.decl, 'estado', t.status, 'base_111', t.base111, 'retenido_111', t.ret111,
                                      'base_diario', t.base, 'retenido_diario', t.retenido) order by t.periodo),
         coalesce(sum(t.ret111), 0)
    into v_dif, v_falta_111, v_det, v_base
    from t;
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'sum_111_vs_190', case when v_dif is null and v_falta_111 is null then 'ok' else 'warning' end,
          case when v_dif is null and v_falta_111 is null
               then 'El 190 suma lo mismo que los 111 del año: ' || translate(to_char(v_ret, e), ',.', '.,') || ' € retenidos.'
               else concat_ws(' ',
                      case when v_dif is not null then 'No casa con los 111 del año: ' || v_dif || '.' end,
                      case when v_falta_111 is not null then 'Hay retenciones en el diario y no hay 111 en Sumied de: ' || v_falta_111 || '.' end) end,
          jsonb_build_object('periodos', v_det, 'retenido_190', round(v_ret, 2), 'retenido_111', round(v_base, 2)));
  -- (El 190 lleva lo que dice el diario; lo que el 111 presentó distinto se explica aquí y se da por bueno con su motivo.)

  -- b) NIF que falta o no vale.
  select coalesce(jsonb_agg(l), '[]'), count(*) into v_det, v_n from jsonb_array_elements(v_lineas) l
   where not coalesce((l->>'sin_trabajador')::boolean, false) and not coalesce((l->>'nif_valido')::boolean, false);
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'payees_190_nif', case when v_n > 0 then 'error' else 'ok' end,
          case when v_n = 0 then 'Cada perceptor tiene un NIF que vale.'
               when v_n = 1 then '1 perceptor sin NIF o con un NIF que no vale: ' || coalesce((select l->>'nombre' from jsonb_array_elements(v_det) l limit 1), 'uno sin ficha de proveedor') || '. Corrígelo en su ficha.'
               else v_n || ' perceptores sin NIF o con un NIF que no vale. Corrígelo en su ficha.' end,
          jsonb_build_object('perceptores', v_det));

  -- c) Perceptor sin provincia (el anexo la pide: la de su domicilio).
  select coalesce(jsonb_agg(l), '[]'), count(*) into v_det, v_n from jsonb_array_elements(v_lineas) l
   where not coalesce((l->>'sin_trabajador')::boolean, false) and coalesce(l->>'provincia', '') = '';
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'payees_190_province', case when v_n > 0 then 'error' else 'ok' end,
          case when v_n = 0 then 'Cada perceptor tiene su provincia.'
               else concat_ws(' ',
                 case (select count(*) from jsonb_array_elements(v_det) l where l->>'clave' = 'G')
                   when 0 then null
                   when 1 then '1 proveedor sin provincia (sin código postal español en su ficha): ' || coalesce((select l->>'nombre' from jsonb_array_elements(v_det) l where l->>'clave' = 'G' limit 1), 'uno sin ficha de proveedor') || '.'
                   else (select count(*) from jsonb_array_elements(v_det) l where l->>'clave' = 'G') || ' proveedores sin provincia (sin código postal español en su ficha).' end,
                 case (select count(*) from jsonb_array_elements(v_det) l where l->>'clave' = 'A')
                   when 0 then null
                   when 1 then '1 trabajador sin provincia: Sumied no guarda el domicilio de los trabajadores, y el 190 lo pide.'
                   else (select count(*) from jsonb_array_elements(v_det) l where l->>'clave' = 'A') || ' trabajadores sin provincia: Sumied no guarda el domicilio de los trabajadores, y el 190 lo pide.' end) end,
          jsonb_build_object('perceptores', v_det));

  -- d) Nóminas sin trabajador.
  select coalesce(jsonb_agg(l), '[]') into v_det from jsonb_array_elements(v_lineas) l where coalesce((l->>'sin_trabajador')::boolean, false);
  select l into v_det_a from jsonb_array_elements(v_det) l where l->>'clave' = 'A' limit 1;
  select l into v_det_l from jsonb_array_elements(v_det) l where l->>'clave' = 'L' limit 1;
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'payroll_190', case when jsonb_array_length(v_det) > 0 then 'error' else 'ok' end,
          case when jsonb_array_length(v_det) = 0 then 'Las nóminas del año van por trabajador.'
               else concat_ws(' ',
                 case when v_det_a is not null then
                    'Las nóminas del diario pagan ' || translate(to_char(v_nom_base, e), ',.', '.,') || ' € (' ||
                    translate(to_char(v_nom_ret, e), ',.', '.,') || ' € retenidos) y las nóminas por trabajador de Sumied, ' ||
                    translate(to_char(v_pay_base, e), ',.', '.,') || ' € (' || translate(to_char(v_pay_ret, e), ',.', '.,') ||
                    ' €): el 190 lleva una línea por persona, y quedan ' ||
                    translate(to_char(v_nom_base - v_pay_base, e), ',.', '.,') || ' € pagados y ' ||
                    translate(to_char(v_nom_ret - v_pay_ret, e), ',.', '.,') || ' € retenidos sin trabajador (' ||
                    jsonb_array_length(v_det_a->'asientos') || case when jsonb_array_length(v_det_a->'asientos') = 1 then ' asiento' else ' asientos' end || ' de nómina).' end,
                 case when v_det_l is not null then
                    'Las indemnizaciones exentas (la 641, clave L.05) suman ' || translate(to_char(v_l05, e), ',.', '.,') ||
                    ' € y tampoco se sabe de quién son (' || jsonb_array_length(v_det_l->'asientos') ||
                    case when jsonb_array_length(v_det_l->'asientos') = 1 then ' asiento).' else ' asientos).' end end,
                 case when not v_una_empresa then 'La cuenta tiene más de una empresa: sus nóminas no se pueden repartir.' end) end,
          jsonb_build_object('diario', jsonb_build_object('base', v_nom_base, 'retenido', v_nom_ret, 'sin_retencion', v_sin_ret_base, 'indemnizaciones_l05', v_l05),
                             'nominas', jsonb_build_object('base', v_pay_base, 'retenido', v_pay_ret), 'lineas', v_det));

  -- e) Asientos con retención sin modelo en el año.
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'withholding_unclassified', case when jsonb_array_length(v_sin_modelo) > 0 then 'error' else 'ok' end,
          case when jsonb_array_length(v_sin_modelo) = 0 then 'Cada asiento con retención del año tiene su modelo.'
               when jsonb_array_length(v_sin_modelo) = 1 then '1 asiento del año mueve la 4751 sin gasto ni nómina: Sumied no sabe si va en el 190. Ábrelo en el diario.'
               else jsonb_array_length(v_sin_modelo) || ' asientos del año mueven la 4751 sin gasto ni nómina: Sumied no sabe si van en el 190. Ábrelos en el diario.' end,
          jsonb_build_object('asientos', v_sin_modelo));

  insert into public.tax_return_event (tax_return_id, account_id, company_id, by_user, by_name, kind, message, detail)
  values (r.id, c.account_id, p_company, auth.uid(), v_quien, 'calculation',
          v_quien || ' calculó el 190 de ' || p_year || ' desde los 111 del año: ' || translate(to_char(v_ret, e), ',.', '.,') || ' € retenidos.',
          jsonb_build_object('periodos', v_trim));

  select jsonb_object_agg(box, value) into v_box from public.tax_return_box where tax_return_id = r.id and value is not null;
  return jsonb_build_object('declaracion', r.id, 'modelo', '190', 'ejercicio', p_year,
                            'perceptores', (select count(*) from public.tax_return_line where tax_return_id = r.id),
                            'casillas', coalesce(v_box, '{}'),
                            'errores', (select count(*) from public.tax_return_check where tax_return_id = r.id and result = 'error'),
                            'avisos', (select count(*) from public.tax_return_check where tax_return_id = r.id and result = 'warning'),
                            'quien', v_quien);
end $$;

-- TRA1b
create or replace function public.conta_impuesto_190_fichero(p_return uuid, p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r public.tax_return; c public.company; v_n int; v_quien text;
begin
  select * into r from public.tax_return where id = p_return and form_code = '190';
  if r.id is null then raise exception 'Ese 190 no está.' using errcode = 'P0002'; end if;
  select count(*) into v_n from public.tax_return_check where tax_return_id = r.id and result = 'error' and check_key <> 'file_layout';
  if v_n > 0 then
    raise exception 'Este 190 tiene % que resolver en «Lo comprobado»: sin eso no se prepara el fichero.',
      case when v_n = 1 then 'una cosa' else v_n || ' cosas' end using errcode = '22023';
  end if;
  select count(*) into v_n from public.tax_return_check where tax_return_id = r.id and result = 'warning' and accepted_at is null;
  if v_n > 0 then
    raise exception 'Antes, mira % de «Lo comprobado» y dalo por bueno si lo está: con un aviso sin mirar no se prepara el fichero.',
      case when v_n = 1 then 'el aviso' else 'los ' || v_n || ' avisos' end using errcode = '22023';
  end if;
  if r.result_kind is null then raise exception 'Este 190 no está calculado todavía: no se prepara el fichero.' using errcode = '22023'; end if;
  select * into c from public.company where id = r.company_id;
  v_quien := coalesce(public.conta_impuesto_nombre_de(p_user), c.legal_name);
  return jsonb_build_object(
    'ejercicio', r.fiscal_year, 'nif', c.tax_id, 'nombre', c.legal_name,
    'contacto', jsonb_build_object('telefono', coalesce(c.phone, ''), 'nombre', v_quien, 'correo', coalesce(c.email, '')),
    -- El número identificativo: 190, el año y la secuencia de la declaración (13 cifras).
    'numero', '190' || r.fiscal_year || lpad(r.sequence::text, 6, '0'),
    'perceptores', (select coalesce(jsonb_agg(jsonb_build_object(
                       'nif', l.frozen->>'nif', 'nombre', l.frozen->>'nombre', 'provincia', l.frozen->>'provincia',
                       'clave', l.frozen->>'clave', 'subclave', l.frozen->>'subclave',
                       'integra', (l.frozen->>'integra')::numeric, 'retenciones', (l.frozen->>'retenciones')::numeric,
                       'anio_nacimiento', (l.frozen->>'anio_nacimiento')::int, 'gastos', (l.frozen->>'gastos')::numeric,
                       'situacion_familiar', l.frozen->>'situacion_familiar', 'contrato', l.frozen->>'contrato') order by l.frozen->>'clave', l.frozen->>'nombre'), '[]')
                      from public.tax_return_line l where l.tax_return_id = r.id and not coalesce((l.frozen->>'sin_trabajador')::boolean, false)));
end $$;

revoke all on function public.conta_impuesto_190_fichero(uuid, uuid) from public, anon, authenticated;
grant execute on function public.conta_impuesto_190_fichero(uuid, uuid) to service_role;
revoke all on function public.conta_impuesto_190_calcular(uuid, integer) from public, anon;
grant execute on function public.conta_impuesto_190_calcular(uuid, integer) to authenticated, service_role;
