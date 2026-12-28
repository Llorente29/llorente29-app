-- LABORAL · LAB3g · las nóminas anteriores de cada persona, leídas de la conexión con el laboral de Cegid: importes y PDF, en su ficha.
-- cambia: lab_ficha_nominas · prueba: supabase/staging/sql/20261228_4y92tj_nominas_cegid_prueba.sql
-- cambia: lab_ficha · prueba: supabase/staging/sql/20261228_4y92tj_nominas_cegid_prueba.sql
-- cambia: _nom_anio · prueba: supabase/staging/sql/20261228_4y92tj_nominas_cegid_prueba.sql
--
--   · Cuatro tablas: el interruptor y las horas de cada despacho (nace apagado), cómo va cada empresa, cómo va cada mes y las nóminas. Sin permiso directo para
--     nadie: se leen por la ficha, con su permiso (_lab_ficha_puede). El PDF, en un almacén privado sin política: solo lo abre el servidor (conta-laboral-nominas).
--   · Una nómina se guarda solo si su NIF es de una persona de esa empresa en Sumied. Se casan por empresa y NIF, como las del paquete de Cegid.
--   · Un mes se guarda entero o no se guarda. Al volver a leerlo se queda como está en Cegid; si cambia un importe, su PDF se vuelve a pedir.
--   · Las tres lecturas que había (la ficha, su última nómina y lo cobrado en el año para la retención) cuentan también con estas. Un mes que está en un paquete
--     y en la conexión sale de UN solo sitio: el último leído, con todos sus recibos. No se suma dos veces.
--   · No toca ninguna fila que ya exista ni crea personas. De Cegid solo se lee. Nada en el camino del pedido. Folvy, igual: solo donde haya conexión y se encienda.
-- Vuelta atrás: supabase/vuelta-atras/20261228T1300_4y92tj_nominas_anteriores_cegid.down.sql
set local lock_timeout = '10s';
do $$ begin
  if to_regprocedure('public._nom_anio(uuid,uuid,integer,integer,uuid[])') is null then raise exception 'LAB3g necesita antes NOM3b.'; end if;
end $$;
select public._respaldar_funcion('public.lab_ficha_nominas(uuid)', '20261228T1300');
select public._respaldar_funcion('public.lab_ficha(uuid)', '20261228T1300');
select public._respaldar_funcion('public._nom_anio(uuid,uuid,integer,integer,uuid[])', '20261228T1300');

-- ── 1 · Las tablas ──
create table if not exists public.lab_nomina_cegid_ajuste (
  account_id uuid primary key references public.accounts (id) on delete cascade,
  encendida boolean not null default false,
  desde time not null default '22:00',
  hasta time not null default '23:55',
  cambiado_en timestamptz not null default now(),
  check (desde < hasta)
);
comment on table public.lab_nomina_cegid_ajuste is 'LAB3g · Si se leen solas las nóminas de Cegid de un despacho y a qué horas de Madrid. Nace apagado.';

create table if not exists public.lab_nomina_cegid_empresa (
  company_id uuid primary key references public.company (id) on delete cascade,
  account_id uuid not null references public.accounts (id) on delete cascade,
  indice_en timestamptz,
  trabajadores int,
  reservada_en timestamptz,
  intentos int not null default 0,
  fallo text,
  fallo_en timestamptz
);
create index if not exists lab_nomina_cegid_empresa_cuenta on public.lab_nomina_cegid_empresa (account_id);
comment on table public.lab_nomina_cegid_empresa is 'LAB3g · Cómo va la lectura de las nóminas de Cegid de cada empresa: cuándo se miró qué meses tiene, si se está leyendo y su último fallo (sin datos de nadie).';

create table if not exists public.lab_nomina_cegid_mes (
  company_id uuid not null references public.company (id) on delete cascade,
  anio smallint not null check (anio between 1980 and 2100),
  mes smallint not null check (mes between 1 and 12),
  account_id uuid not null references public.accounts (id) on delete cascade,
  en_cegid int not null,
  leidas int, guardadas int, sin_persona int, sin_nif int,
  leido_en timestamptz,
  no_esta_desde date,
  pendiente boolean not null default true,
  intentos int not null default 0,
  fallo text,
  primary key (company_id, anio, mes)
);
create index if not exists lab_nomina_cegid_mes_cuenta on public.lab_nomina_cegid_mes (account_id);
create index if not exists lab_nomina_cegid_mes_pendiente on public.lab_nomina_cegid_mes (company_id) where pendiente;
comment on table public.lab_nomina_cegid_mes is 'LAB3g · Cada mes con nóminas en Cegid: cuántas dice que hay, cuántas ha dado y qué se hizo con ellas. leidas = guardadas + sin_persona + sin_nif.';

create table if not exists public.lab_nomina_cegid (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  company_id uuid not null references public.company (id) on delete cascade,
  anio smallint not null, mes smallint not null check (mes between 1 and 12),
  trabajador int not null, contrato int not null, recibo smallint not null,
  liquidacion boolean not null default false,
  nif text not null,
  desde date, hasta date,
  devengado numeric(12, 2), deducciones numeric(12, 2), liquido numeric(12, 2), prorrata_pagas numeric(12, 2),
  ss_empresa numeric(12, 2), ss_trabajador numeric(12, 2), base_irpf numeric(12, 2), pct_irpf numeric(6, 2), irpf numeric(12, 2),
  leida_en timestamptz not null default now(),
  pdf_ruta text, pdf_en timestamptz, pdf_bytes int, pdf_intentos smallint not null default 0, pdf_intento_en timestamptz, pdf_fallo text,
  unique (company_id, anio, mes, trabajador, recibo)
);
create index if not exists lab_nomina_cegid_quien on public.lab_nomina_cegid (company_id, nif);
create index if not exists lab_nomina_cegid_cuenta on public.lab_nomina_cegid (account_id);
create index if not exists lab_nomina_cegid_sin_pdf on public.lab_nomina_cegid (company_id) where pdf_en is null;
comment on table public.lab_nomina_cegid is 'LAB3g · Las nóminas hechas en Cegid, como las da su conexión. No son las que calcula Sumied (nom_recibo). Un importe nulo es que Cegid no lo dio. De la persona, su NIF: se casa por empresa y NIF.';

do $$
declare t text;
begin
  foreach t in array array['lab_nomina_cegid_ajuste', 'lab_nomina_cegid_empresa', 'lab_nomina_cegid_mes', 'lab_nomina_cegid'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- El almacén privado, sin ninguna política: ni con sesión se lee o se escribe; solo el servidor. (La base local no tiene storage.)
do $$
begin
  if to_regclass('storage.buckets') is null then return; end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('laboral-nominas', 'laboral-nominas', false, 10485760, array['application/pdf']) on conflict (id) do nothing;
end $$;

-- ── 2 · Las nóminas de la conexión, con los nombres de columna del paquete: así las tres lecturas las tratan igual ──
-- El lote es el identificador de la empresa: no puede coincidir con el de un paquete.
-- Si Cegid no da lo retenido o lo cotizado, la base va sin valor: así ese mes le falta a la retención, en vez de contar como cero.
create or replace function public._lab_nominas_cegid_filas(p_company uuid, p_nif text default null)
returns table (lote uuid, company_id uuid, subido_at timestamptz, fila_n int, d jsonb, nif text, anio int, mes int)
language sql stable set search_path = public as $$
  select n.company_id, n.company_id, max(n.leida_en) over (partition by n.anio, n.mes), n.recibo::int,
         jsonb_build_object('trabajador', n.trabajador, 'nif', n.nif, 'anio', n.anio, 'mes', n.mes, 'recibo', n.recibo,
           'Días', n.hasta - n.desde + 1, 'Devengado', n.devengado, 'S.S.Trab.', n.ss_trabajador, 'Base I.R.P.F.', case when n.irpf is not null and n.ss_trabajador is not null then n.base_irpf end, 'Retención', n.irpf,
           'Líquido', n.liquido, 'Coste', n.devengado + n.ss_empresa, 'id', n.id, 'pdf', n.pdf_en is not null, 'liquidacion', n.liquidacion),
         n.nif, n.anio::int, n.mes::int
    from public.lab_nomina_cegid n where n.company_id = p_company and (p_nif is null or n.nif = p_nif)
$$;
revoke all on function public._lab_nominas_cegid_filas(uuid, text) from public, anon, authenticated;
grant execute on function public._lab_nominas_cegid_filas(uuid, text) to service_role;

create or replace function public.lab_ficha_nominas(p_employee_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  e public.employees; v_lote uuid; v_nif text;
begin
  e := public._lab_ficha_puede(p_employee_id);
  select lote_id into v_lote from public.lab_persona where employee_id = e.id and account_id = e.account_id;
  v_nif := public._lab_nif(e.dni);
  return jsonb_build_object(
    'nominas', (
      with todas as (
        select f.datos as d, f.fila_n, l.id as lote, l.subido_at
          from public.lab_import_fila f
          join public.lab_import_lote l on l.id = f.lote_id and l.account_id = f.account_id
         where f.account_id = e.account_id and f.hoja = 'nominas' and f.estado in ('ok', 'aviso')
           and l.estado not in ('deshecho', 'descartado') and l.resumen ? 'volcado'
           and (l.id = v_lote or l.company_id = e.company_id)
           and v_nif is not null and public._lab_nif(f.datos ->> 'nif') = v_nif
           and public._lab_num(f.datos ->> 'anio') is not null and public._lab_num(f.datos ->> 'mes') between 1 and 12
        union all
        -- LAB3g: y las leídas por la conexión.
        select c.d, c.fila_n, c.lote, c.subido_at from public._lab_nominas_cegid_filas(e.company_id, v_nif) c where v_nif is not null
      ), filas as (
        select public._lab_num(t.d ->> 'anio')::int as anio, public._lab_num(t.d ->> 'mes')::int as mes,
               coalesce(public._lab_num(t.d ->> 'recibo'), 1)::int as recibo,
               coalesce(public._lab_cod(t.d ->> 'trabajador'), '') as codigo,
               -- En un paquete, vacío es cero. En la conexión (con «id»), que Cegid no lo ha dado: se enseña sin valor.
               coalesce(public._lab_num(t.d ->> 'S.S.Trab.'), case when not t.d ? 'id' then 0 end) as ss,
               coalesce(public._lab_num(t.d ->> 'Retención'), case when not t.d ? 'id' then 0 end) as irpf, t.*
          from todas t
      ), mandan as (
        select distinct on (anio, mes) anio, mes, lote from filas order by anio, mes, subido_at desc, lote
      )
      select coalesce(jsonb_agg(jsonb_build_object(
               'anio', x.anio, 'mes', x.mes, 'recibo', x.recibo, 'codigo', x.codigo,
               'dias', public._lab_num(x.d ->> 'Días'), 'devengado', public._lab_num(x.d ->> 'Devengado'),
               'base', public._lab_num(x.d ->> 'Base C.C.'), 'ss', x.ss, 'irpf', x.irpf,
               'otros', public._lab_num(x.d ->> 'Devengado') - x.ss - x.irpf - public._lab_num(x.d ->> 'Líquido'),
               'liquido', public._lab_num(x.d ->> 'Líquido'), 'coste', public._lab_num(x.d ->> 'Coste'),
               'id', x.d ->> 'id', 'pdf', coalesce((x.d ->> 'pdf')::boolean, false), 'liquidacion', coalesce((x.d ->> 'liquidacion')::boolean, false))
             order by x.anio, x.mes, x.codigo, x.recibo), '[]')
        from (
          select distinct on (f.anio, f.mes, f.codigo, f.recibo) f.*
            from filas f join mandan m on m.anio = f.anio and m.mes = f.mes and m.lote = f.lote
           order by f.anio, f.mes, f.codigo, f.recibo, f.fila_n desc
        ) x),
    'contratos', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', k.id, 'numero', k.numero, 'desde', k.fecha_alta, 'hasta', coalesce(k.fecha_baja, k.fecha_fin_prevista),
               'baja', k.fecha_baja, 'tipo', public._lab_cat('contrato', k.clave),
               'categoria', (select coalesce((select t.categoria_nombre from public.lab_convenio_tabla t
                                               where t.account_id = k.account_id and t.convenio_codigo = c.convenio_codigo and t.categoria = c.categoria limit 1),
                                             c.categoria, c.puesto)
                               from public.lab_contrato_condicion c where c.contrato_id = k.id order by c.vigente_desde desc limit 1))
             order by k.fecha_alta desc nulls last, k.numero desc), '[]')
        from public.lab_contrato k where k.employee_id = e.id and k.account_id = e.account_id));
end $$;

-- Dónde está el PDF de una nómina: solo si es de esa persona y quien pregunta puede ver su ficha de Laboral. La función del servidor lo pregunta con la sesión de quien pulsa.
create or replace function public.lab_nomina_cegid_pdf(p_employee_id uuid, p_nomina uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e public.employees; n public.lab_nomina_cegid;
begin
  e := public._lab_ficha_puede(p_employee_id);
  select * into n from public.lab_nomina_cegid x
   where x.id = p_nomina and x.account_id = e.account_id and x.company_id = e.company_id and x.nif = public._lab_nif(e.dni) and x.pdf_en is not null;
  if n.id is null then raise exception 'NO_HAY_PDF' using errcode = 'P0002'; end if;
  return jsonb_build_object('ruta', n.pdf_ruta, 'nombre', format('nomina-%s-%s.pdf', n.anio, lpad(n.mes::text, 2, '0')));
end $$;
revoke all on function public.lab_nomina_cegid_pdf(uuid, uuid) from public, anon;
grant execute on function public.lab_nomina_cegid_pdf(uuid, uuid) to authenticated, service_role;

-- ── 3 · Las otras dos lecturas: solo el trozo que se nombra, sobre lo que hay puesto ──
do $parches$
declare p record; v_def text; v_n int;
begin
  for p in select * from (values
      ('public._nom_anio(uuid,uuid,integer,integer,uuid[])',
       $t$  ), hojas as materialized (
    select l.id as lote, l.company_id, l.subido_at, f.fila_n, f.datos as d, public._lab_nif(f.datos ->> 'nif') as nif, public._lab_num(f.datos ->> 'anio')::int as anio, public._lab_num(f.datos ->> 'mes')::int as mes
      from public.lab_import_lote l join public.lab_import_fila f on f.lote_id = l.id and f.account_id = l.account_id
     where l.account_id = p_account and l.estado not in ('deshecho', 'descartado') and l.resumen ? 'volcado' and f.hoja = 'nominas' and f.estado in ('ok', 'aviso')
       and public._lab_num(f.datos ->> 'anio') in (p_anio - 1, p_anio) and public._lab_num(f.datos ->> 'mes') between 1 and 12
  ), suyas as (
$t$,
       $t$  ), paquetes as materialized (
    select l.id as lote, l.company_id, l.subido_at, f.fila_n, f.datos as d, public._lab_nif(f.datos ->> 'nif') as nif, public._lab_num(f.datos ->> 'anio')::int as anio, public._lab_num(f.datos ->> 'mes')::int as mes
      from public.lab_import_lote l join public.lab_import_fila f on f.lote_id = l.id and f.account_id = l.account_id
     where l.account_id = p_account and l.estado not in ('deshecho', 'descartado') and l.resumen ? 'volcado' and f.hoja = 'nominas' and f.estado in ('ok', 'aviso')
       and public._lab_num(f.datos ->> 'anio') in (p_anio - 1, p_anio) and public._lab_num(f.datos ->> 'mes') between 1 and 12
  ), hojas as materialized (
    -- LAB3g: las de los paquetes y las leídas por la conexión. Un mes que está en los dos sitios sale del último leído (manda), salvo que en la conexión
    -- tenga un recibo sin nada que tribute: ella no dice qué parte es exenta (una indemnización) y el paquete sí.
    select p.* from paquetes p
    union all
    select c.lote, c.company_id, c.subido_at, c.fila_n, c.d, c.nif, c.anio, c.mes
      from (select x.*, bool_and(coalesce(public._lab_num(x.d ->> 'Base I.R.P.F.'), 0) <> 0 or coalesce(public._lab_num(x.d ->> 'Devengado'), 0) = 0) over (partition by x.nif, x.anio, x.mes) as entera
              from public._lab_nominas_cegid_filas(p_company) x where x.anio in (p_anio - 1, p_anio)) c
     where c.entera or not exists (select 1 from paquetes p where p.company_id = p_company and (p.nif, p.anio, p.mes) = (c.nif, c.anio, c.mes))
  ), suyas as (
$t$),
      ('public.lab_ficha(uuid)',
       $t$      from public.lab_import_fila n
      join public.lab_import_lote l on l.id = n.lote_id and l.account_id = n.account_id
     where n.account_id = e.account_id and n.hoja = 'nominas' and n.estado in ('ok', 'aviso')
       and l.estado not in ('deshecho', 'descartado') and l.resumen ? 'volcado'
       and (l.id = lp.lote_id or l.company_id = e.company_id)
       and public._lab_nif(n.datos ->> 'nif') = public._lab_nif(e.dni)
       and public._lab_num(n.datos ->> 'anio') is not null and public._lab_num(n.datos ->> 'mes') between 1 and 12
     order by public._lab_num(n.datos ->> 'anio') desc, public._lab_num(n.datos ->> 'mes') desc, l.subido_at desc, l.id,
$t$,
       $t$      from (select f.datos, f.fila_n, l.subido_at, l.id as lote
              from public.lab_import_fila f
              join public.lab_import_lote l on l.id = f.lote_id and l.account_id = f.account_id
             where f.account_id = e.account_id and f.hoja = 'nominas' and f.estado in ('ok', 'aviso')
               and l.estado not in ('deshecho', 'descartado') and l.resumen ? 'volcado'
               and (l.id = lp.lote_id or l.company_id = e.company_id)
               and public._lab_nif(f.datos ->> 'nif') = public._lab_nif(e.dni)
               and public._lab_num(f.datos ->> 'anio') is not null and public._lab_num(f.datos ->> 'mes') between 1 and 12
            union all
            -- LAB3g: y las leídas por la conexión.
            select c.d, c.fila_n, c.subido_at, c.lote from public._lab_nominas_cegid_filas(e.company_id, public._lab_nif(e.dni)) c) n
     order by public._lab_num(n.datos ->> 'anio') desc, public._lab_num(n.datos ->> 'mes') desc, n.subido_at desc, n.lote,
$t$)
    ) as t(firma, viejo, nuevo)
  loop
    v_def := pg_get_functiondef(p.firma::regprocedure);
    -- Pasada dos veces, la segunda no hace nada.
    continue when position(p.nuevo in v_def) > 0;
    v_n := (length(v_def) - length(replace(v_def, p.viejo, ''))) / length(p.viejo);
    if v_n <> 1 then raise exception 'LAB3g: % tiene % veces el trozo que se cambia y se esperaba una: no se toca nada.', p.firma, v_n using errcode = 'P0001'; end if;
    execute replace(v_def, p.viejo, p.nuevo);
  end loop;
end $parches$;

-- ── 4 · La cola: una empresa cada vez, solo para el servidor ──
-- Las que toca leer: empresas abiertas en Sumied con alguien en ellas, de un despacho con la conexión puesta, encendido y en sus horas (con p_ya, a cualquiera).
-- Primero las que no han fallado y nunca se han mirado. La que falla espera: 20 minutos, una hora y después días. Con cuatro fallos en media hora, el despacho para: es Cegid.
create or replace function public._lab_nominas_cegid_cola(p_ya boolean default false)
returns table (company_id uuid, account_id uuid, codigo text, indice boolean)
language sql stable security definer set search_path = public as $$
  select d.company_id, d.account_id, btrim(d.codigo), (x.indice_en is null or x.indice_en < now() - interval '7 days')
    from public.conta_despacho_empresa d
    join public.lab_nomina_cegid_ajuste a on a.account_id = d.account_id and a.encendida
         and (p_ya or ((now() at time zone 'Europe/Madrid')::time >= a.desde and (now() at time zone 'Europe/Madrid')::time < a.hasta))
    left join public.lab_nomina_cegid_empresa x on x.company_id = d.company_id
   where d.company_id is not null and btrim(d.codigo) ~ '^[0-9]{1,9}$'
     and exists (select 1 from public.account_connector ac join public.connector c on c.id = ac.connector_id
                  where ac.account_id = d.account_id and ac.scope = 'account' and c.code = 'erp10_laboral')
     and (select count(*) from public.lab_nomina_cegid_empresa z where z.account_id = d.account_id and z.fallo_en > now() - interval '30 minutes') < 4
     and exists (select 1 from public.employees e where e.account_id = d.account_id and e.company_id = d.company_id and public._lab_nif(e.dni) is not null)
     and (x.reservada_en is null or x.reservada_en < now() - interval '4 minutes')
     and (x.fallo_en is null or x.fallo_en < now() - case when x.intentos <= 1 then interval '20 minutes' when x.intentos = 2 then interval '1 hour' else least(x.intentos - 2, 7) * interval '23 hours' end)
     and (x.indice_en is null or x.indice_en < now() - interval '7 days'
          or exists (select 1 from public.lab_nomina_cegid_mes m where m.company_id = d.company_id and m.pendiente and m.intentos < 5)
          or exists (select 1 from public.lab_nomina_cegid n where n.company_id = d.company_id and n.pdf_en is null and (n.pdf_intentos < 3 or n.pdf_intento_en < now() - interval '7 days')))
   order by coalesce(x.intentos, 0), x.indice_en is not null, x.indice_en, d.company_id
$$;

create or replace function public._lab_nominas_cegid_tomar(p_ya boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c record;
begin
  perform pg_advisory_xact_lock(hashtext('lab_nominas_cegid'));
  if exists (select 1 from public.lab_nomina_cegid_empresa where reservada_en > now() - interval '4 minutes') then return null; end if;
  select * into c from public._lab_nominas_cegid_cola(p_ya) limit 1;
  if c.company_id is null then return null; end if;
  -- El intento se apunta al empezar: si la vuelta muere sin soltar el turno, esta empresa espera y pasan las demás. Al acabar bien se borra.
  insert into public.lab_nomina_cegid_empresa as x (company_id, account_id, reservada_en, intentos, fallo, fallo_en) values (c.company_id, c.account_id, now(), 1, 'La lectura no llegó a acabar.', now())
  on conflict (company_id) do update set reservada_en = now(), account_id = excluded.account_id, intentos = x.intentos + 1, fallo = excluded.fallo, fallo_en = now();
  return to_jsonb(c);
end $$;

-- Qué meses tiene en Cegid. Quedan por leer los nuevos, los que han cambiado de número, los dos últimos (se corrigen) y
-- los que tenían a alguien que no estaba en Sumied, si desde entonces ha entrado o cambiado alguien en esa empresa.
create or replace function public._lab_nominas_cegid_indice(p_company uuid, p_trabajadores int, p_meses jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_n int; v_corte int := to_char((now() at time zone 'Europe/Madrid') - interval '1 month', 'YYYYMM')::int;
begin
  select x.account_id into strict v_cuenta from public.lab_nomina_cegid_empresa x where x.company_id = p_company;
  -- Una lista vacía donde ya había nóminas es un fallo de Cegid, no que se hayan borrado todas.
  if jsonb_array_length(p_meses) = 0 and exists (select 1 from public.lab_nomina_cegid_mes m where m.company_id = p_company and m.guardadas > 0) then
    raise exception 'LAB3g: Cegid no da ningún mes de una empresa que tenía.' using errcode = 'P0001';
  end if;
  insert into public.lab_nomina_cegid_mes as m (company_id, anio, mes, account_id, en_cegid)
  select p_company, (j ->> 'anio')::smallint, (j ->> 'mes')::smallint, v_cuenta, (j ->> 'nominas')::int from jsonb_array_elements(p_meses) j
  on conflict (company_id, anio, mes) do update set
    pendiente = m.pendiente or m.en_cegid <> excluded.en_cegid or m.anio * 100 + m.mes >= v_corte
      or (coalesce(m.sin_persona, 0) + coalesce(m.sin_nif, 0) > 0 and (
            exists (select 1 from public.employees e where e.account_id = v_cuenta and e.company_id = p_company and greatest(e.created_at, e.updated_at) > m.leido_en)
            or exists (select 1 from public.lab_persona p where p.account_id = v_cuenta and p.company_id = p_company and p.updated_at > m.leido_en))),
    en_cegid = excluded.en_cegid, intentos = 0, fallo = null, no_esta_desde = null;
  -- Un mes que ya no sale en la lista solo se vuelve a leer, para vaciarlo, si otro día tampoco salía.
  update public.lab_nomina_cegid_mes m set no_esta_desde = coalesce(m.no_esta_desde, current_date), pendiente = coalesce(m.no_esta_desde < current_date, false),
         en_cegid = case when m.no_esta_desde < current_date then 0 else m.en_cegid end, intentos = 0
   where m.company_id = p_company and coalesce(m.leidas, 0) > 0
     and not exists (select 1 from jsonb_array_elements(p_meses) j where (j ->> 'anio')::int = m.anio and (j ->> 'mes')::int = m.mes);
  update public.lab_nomina_cegid_empresa set indice_en = now(), trabajadores = p_trabajadores where company_id = p_company;
  select count(*) into v_n from public.lab_nomina_cegid_mes where company_id = p_company and pendiente;
  return v_n;
end $$;

create or replace function public._lab_nominas_cegid_falta(p_company uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'meses', coalesce((select jsonb_agg(jsonb_build_object('anio', m.anio, 'mes', m.mes, 'nominas', m.en_cegid) order by m.intentos, m.anio desc, m.mes desc)
                         from public.lab_nomina_cegid_mes m where m.company_id = p_company and m.pendiente and m.intentos < 5), '[]'),
    'pdf', coalesce((select jsonb_agg(to_jsonb(x) order by x.pdf_intentos, x.anio desc, x.mes desc, x.trabajador, x.contrato) from (
                       select n.anio, n.mes, n.trabajador, n.contrato, min(n.pdf_intentos) as pdf_intentos from public.lab_nomina_cegid n
                        where n.company_id = p_company and n.pdf_en is null and (n.pdf_intentos < 3 or n.pdf_intento_en < now() - interval '7 days')
                        group by n.anio, n.mes, n.trabajador, n.contrato
                        order by min(n.pdf_intentos), n.anio desc, n.mes desc, n.trabajador, n.contrato limit 300) x), '[]'))
$$;

-- Un mes entero. Devuelve lo hecho y los PDF que ya no son de ninguna nómina, para que el servidor los quite del almacén.
create or replace function public._lab_nominas_cegid_guardar(p_company uuid, p_anio int, p_mes int, p_filas jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_leidas int; v_guardadas int; v_sin_nif int; v_antes text[]; v_borrar jsonb;
begin
  select x.account_id into strict v_cuenta from public.lab_nomina_cegid_empresa x where x.company_id = p_company;
  select array_agg(distinct pdf_ruta) into v_antes from public.lab_nomina_cegid where company_id = p_company and anio = p_anio and mes = p_mes and pdf_ruta is not null;
  create temp table if not exists _lab_nomina_leida (like public.lab_nomina_cegid) on commit drop;
  truncate _lab_nomina_leida;
  insert into _lab_nomina_leida (id, account_id, company_id, anio, mes, trabajador, contrato, recibo, liquidacion, nif, desde, hasta,
    devengado, deducciones, liquido, prorrata_pagas, ss_empresa, ss_trabajador, base_irpf, pct_irpf, irpf, leida_en, pdf_intentos)
  select gen_random_uuid(), v_cuenta, p_company, p_anio, p_mes, r.trabajador, r.contrato, r.recibo, r.liquidacion, coalesce(public._lab_nif(r.nif), ''), r.desde, r.hasta,
         r.devengado, r.deducciones, r.liquido, r.prorrata_pagas, r.ss_empresa, r.ss_trabajador, r.base_irpf, r.pct_irpf, r.irpf, now(), 0
    from jsonb_to_recordset(p_filas) r (trabajador int, contrato int, recibo smallint, liquidacion boolean, nif text, desde date, hasta date, devengado numeric, deducciones numeric,
      liquido numeric, prorrata_pagas numeric, ss_empresa numeric, ss_trabajador numeric, base_irpf numeric, pct_irpf numeric, irpf numeric);
  get diagnostics v_leidas = row_count;
  -- Si Cegid no da el NIF, el de quien tiene ese código en esa empresa (es único). Si lo da y es otro, no se adivina.
  if v_leidas < (select m.en_cegid from public.lab_nomina_cegid_mes m where m.company_id = p_company and m.anio = p_anio and m.mes = p_mes) then
    raise exception 'LAB3g: han llegado menos nóminas de las que Cegid dice que tiene ese mes. No se guarda.' using errcode = 'P0001';
  end if;
  update _lab_nomina_leida l set nif = public._lab_nif(e.dni)
    from public.lab_persona p join public.employees e on e.id = p.employee_id
   where l.nif = '' and e.account_id = v_cuenta and e.company_id = p_company and public._lab_cod(p.codigo_cegid) = public._lab_cod(l.trabajador::text) and public._lab_nif(e.dni) is not null;
  select count(*) into v_sin_nif from _lab_nomina_leida where nif = '';
  -- Se quitan las que ya no están en Cegid; no las de quien ha cambiado de empresa en Sumied.
  delete from public.lab_nomina_cegid n where n.company_id = p_company and n.anio = p_anio and n.mes = p_mes
     and not exists (select 1 from _lab_nomina_leida l where l.trabajador = n.trabajador and l.recibo = n.recibo);
  -- Solo entran las de quien está en esa empresa en Sumied.
  delete from _lab_nomina_leida l where not exists (select 1 from public.employees e where e.account_id = v_cuenta and e.company_id = p_company and public._lab_nif(e.dni) = l.nif);
  insert into public.lab_nomina_cegid as n select * from _lab_nomina_leida
  on conflict (company_id, anio, mes, trabajador, recibo) do update set
    -- Si es otra cosa, el PDF que hay ya no es el suyo.
    (pdf_ruta, pdf_en, pdf_bytes, pdf_intentos, pdf_fallo) = (select n.pdf_ruta, n.pdf_en, n.pdf_bytes, n.pdf_intentos, n.pdf_fallo
       where (n.contrato, n.liquidacion, n.nif, n.desde, n.hasta, n.devengado, n.deducciones, n.liquido, n.ss_empresa, n.ss_trabajador, n.base_irpf, n.irpf) is not distinct from
             (excluded.contrato, excluded.liquidacion, excluded.nif, excluded.desde, excluded.hasta, excluded.devengado, excluded.deducciones, excluded.liquido, excluded.ss_empresa, excluded.ss_trabajador, excluded.base_irpf, excluded.irpf)
       union all select null, null, null, 0, null limit 1),
    contrato = excluded.contrato, liquidacion = excluded.liquidacion, nif = excluded.nif, desde = excluded.desde, hasta = excluded.hasta, devengado = excluded.devengado,
    deducciones = excluded.deducciones, liquido = excluded.liquido, prorrata_pagas = excluded.prorrata_pagas, ss_empresa = excluded.ss_empresa, ss_trabajador = excluded.ss_trabajador,
    base_irpf = excluded.base_irpf, pct_irpf = excluded.pct_irpf, irpf = excluded.irpf, leida_en = excluded.leida_en;
  select count(*) into v_guardadas from _lab_nomina_leida;
  update public.lab_nomina_cegid_mes set leidas = v_leidas, guardadas = v_guardadas, sin_nif = v_sin_nif, sin_persona = v_leidas - v_guardadas - v_sin_nif,
         leido_en = now(), pendiente = false, intentos = 0, fallo = null
   where company_id = p_company and anio = p_anio and mes = p_mes;
  if not found then raise exception 'LAB3g: ese mes no está en la cola.'; end if;
  select coalesce(jsonb_agg(a), '[]') into v_borrar from unnest(v_antes) a
   where not exists (select 1 from public.lab_nomina_cegid n where n.company_id = p_company and n.anio = p_anio and n.mes = p_mes and n.pdf_ruta = a);
  return jsonb_build_object('leidas', v_leidas, 'guardadas', v_guardadas, 'sin_nif', v_sin_nif, 'sin_persona', v_leidas - v_guardadas - v_sin_nif, 'borrar', v_borrar);
end $$;

create or replace function public._lab_nominas_cegid_mes_fallo(p_company uuid, p_anio int, p_mes int, p_fallo text) returns void
language sql security definer set search_path = public as $$
  update public.lab_nomina_cegid_mes set intentos = intentos + 1, fallo = left(p_fallo, 300) where company_id = p_company and anio = p_anio and mes = p_mes
$$;

-- El PDF es de la persona, el contrato y el mes: si ese mes tiene dos recibos (la nómina y la liquidación), Cegid da uno para los dos.
create or replace function public._lab_nominas_cegid_pdf(p_company uuid, p_anio int, p_mes int, p_trabajador int, p_contrato int, p_ruta text, p_bytes int, p_fallo text) returns void
language sql security definer set search_path = public as $$
  update public.lab_nomina_cegid set
    pdf_ruta = case when p_fallo is null then p_ruta else pdf_ruta end, pdf_en = case when p_fallo is null then now() end,
    pdf_bytes = case when p_fallo is null then p_bytes end, pdf_intentos = pdf_intentos + 1, pdf_intento_en = now(), pdf_fallo = left(p_fallo, 300)
   where company_id = p_company and anio = p_anio and mes = p_mes and trabajador = p_trabajador and contrato = p_contrato and pdf_en is null
$$;

create or replace function public._lab_nominas_cegid_soltar(p_company uuid, p_fallo text default null) returns void
language sql security definer set search_path = public as $$
  update public.lab_nomina_cegid_empresa set reservada_en = null, fallo = left(p_fallo, 300), fallo_en = case when p_fallo is not null then now() end,
         intentos = case when p_fallo is null then 0 else intentos end
   where company_id = p_company
$$;

-- Con p_ya, a cualquier hora (la primera empresa, o repetir). Dice si ha llamado.
create or replace function public._lab_nominas_cegid_despertar(p_ya boolean default false) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_secreto text;
begin
  if exists (select 1 from public.lab_nomina_cegid_empresa where reservada_en > now() - interval '4 minutes') then return false; end if;
  if not exists (select 1 from public._lab_nominas_cegid_cola(p_ya)) then return false; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-laboral-nominas.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-laboral-nominas',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto), body := jsonb_build_object('accion', 'leer', 'ya', p_ya), timeout_milliseconds := 150000);
  return true;
end $$;

revoke all on function public._lab_nominas_cegid_cola(boolean), public._lab_nominas_cegid_tomar(boolean), public._lab_nominas_cegid_indice(uuid, int, jsonb), public._lab_nominas_cegid_falta(uuid),
  public._lab_nominas_cegid_guardar(uuid, int, int, jsonb), public._lab_nominas_cegid_mes_fallo(uuid, int, int, text),
  public._lab_nominas_cegid_pdf(uuid, int, int, int, int, text, int, text), public._lab_nominas_cegid_soltar(uuid, text), public._lab_nominas_cegid_despertar(boolean) from public, anon, authenticated;
grant execute on function public._lab_nominas_cegid_cola(boolean), public._lab_nominas_cegid_tomar(boolean), public._lab_nominas_cegid_indice(uuid, int, jsonb), public._lab_nominas_cegid_falta(uuid),
  public._lab_nominas_cegid_guardar(uuid, int, int, jsonb), public._lab_nominas_cegid_mes_fallo(uuid, int, int, text),
  public._lab_nominas_cegid_pdf(uuid, int, int, int, int, text, int, text), public._lab_nominas_cegid_soltar(uuid, text), public._lab_nominas_cegid_despertar(boolean) to service_role;

-- Cada tres minutos; fuera de las horas del despacho, o apagado, no hace nada.
do $$
begin
  if to_regclass('cron.job') is not null and to_regclass('vault.secrets') is not null then
    if exists (select 1 from vault.secrets where name = 'cron_secret') then
      if exists (select 1 from cron.job where jobname = 'conta-laboral-nominas') then perform cron.unschedule('conta-laboral-nominas'); end if;
      perform cron.schedule('conta-laboral-nominas', '*/3 * * * *', $cron$select public._lab_nominas_cegid_despertar()$cron$);
    end if;
  end if;
end $$;

-- Los permisos: lo nuevo, clasificado.
do $$
declare t text;
begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
  if to_regprocedure('public._acc_politica_poner(text)') is not null then
    for t in select r.recurso from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia
       and r.recurso in ('lab_nomina_cegid_ajuste', 'lab_nomina_cegid_empresa', 'lab_nomina_cegid_mes', 'lab_nomina_cegid') loop
      perform public._acc_politica_poner(t);
    end loop;
  end if;
end $$;
