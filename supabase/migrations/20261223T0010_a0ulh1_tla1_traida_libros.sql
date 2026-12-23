-- supabase/migrations/20261223T0010_a0ulh1_tla1_traida_libros.sql
--
-- TLA1 (Julio, 22/12: «CEGID y SUMIED tienen que tener los mismos datos constantemente») · Lo que se mete en los libros de un AUTÓNOMO en
-- ERP10 entra SOLO en Sumied: emitidas, recibidas, otros ingresos, otros gastos y bienes de inversión, sin pulsar «Traer de ERP10». Es la pareja de
-- la ESP6 (20261222T2330), que lo hace con las sociedades.
--
-- Cada cinco minutos, de 7:00 a 23:55 de Madrid, la función conta-erp10-traer-libros mira unos cuantos autónomos, de uno en uno: a cada libro le
-- pregunta cuántos documentos tiene y cuál es el último; solo si ha cambiado (o hace un día que no se lee entero) lo lee. SOLO LEE de ERP10.
-- Por la noche no: es la hora del alta en bloque y del cuadre. Y si la base va cargada de conexiones, esa vuelta se salta.
--
-- Contra los duplicados y contra tocar lo presentado:
--   · un documento nuevo tiene que verse dos veces, con ocho minutos de por medio, y entra de uno en uno por el mismo camino que el botón
--     (conta_estimacion_traer_erp10 y sus hermanas), que ya reconoce por su clave de ERP10, por su número o por su vínculo lo que Sumied tiene;
--   · después se mira dónde ha caído, y si no está bien se deshace: casado con uno de otra fecha, de un trimestre cerrado o que ya es otro de ERP10
--     (_conta_traida_libros_mal_casado), o dado por nuevo cuando Sumied tiene uno que se le parece (_conta_traida_libros_parecido);
--   · nada entra en un trimestre presentado, o con el plazo pasado (_conta_traida_libros_presentado). 2025 y lo anterior ni se mira.
-- Lo que no puede entrar solo queda apartado, con su porqué y su importe: en Ajustes › Salida a ERP10 y en un correo. El botón sigue igual.
-- Lo que ya está en Sumied no se cambia ni se borra.
--
-- Un interruptor para todos los autónomos del despacho, con tres posiciones: apagado, mirar (lee y prueba qué entraría, sin escribir en los libros) y
-- encendido. Nace en «mirar». El que se dé de alta después entra en la rueda solo.
--
-- AÑADE tres tablas, sus funciones y dos crons. No cambia ninguna función ni toca filas que existan. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261223T0010_a0ulh1_tla1_traida_libros.down.sql (lo ya traído se queda).
-- Prueba (rollback): supabase/staging/sql/20261223_a0ulh1_tla1_traida_libros_prueba.sql

-- ── 1 · Las tablas ──────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_erp10_traida_libros_cuenta (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  modo text not null default 'apagado' check (modo in ('apagado', 'mirar', 'encendido')),
  cambiado_por uuid,
  cambiado_por_nombre text,
  cambiado_en timestamptz not null default now()
);
comment on table public.conta_erp10_traida_libros_cuenta is 'TLA1 · El interruptor de «lo que se mete en ERP10 entra solo» para todos los autónomos de un despacho.';

create table if not exists public.conta_erp10_traida_libros (
  company_id uuid primary key references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  reservada_en timestamptz,
  ultima_en timestamptz,
  ultima_bien_en timestamptz,
  -- La última vez que se leyeron los cinco libros enteros.
  entera_en timestamptz,
  -- «emitida|2026» → «58/633»: cuántos documentos y el número del último, cuando se leyó y no quedó nada esperando.
  firmas jsonb not null default '{}'::jsonb,
  -- «recibida|2026» → 2: documentos que ERP10 tiene y no se pueden leer (sin número, sin fecha o sin precio).
  sin_leer jsonb not null default '{}'::jsonb,
  -- Seguidas sin poder: cada una dobla la espera. Se suma al reservar y se borra al acabar bien (una función cortada también cuenta).
  fallos integer not null default 0,
  error text
);
create index if not exists conta_erp10_traida_libros_cuenta_idx on public.conta_erp10_traida_libros (account_id);
comment on table public.conta_erp10_traida_libros is 'TLA1 · Cómo va la traída sola de cada autónomo.';

create table if not exists public.conta_erp10_traida_libros_doc (
  company_id uuid not null references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  -- «recibida|2026|1|17»: libro, ejercicio, actividad y número de ERP10. Un bien: «bien|0|0|<código>».
  clave text not null,
  tipo text not null check (tipo in ('emitida', 'recibida', 'otro_ingreso', 'otro_gasto', 'bien')),
  fecha date,
  numero text not null,
  factura text,
  tercero text,
  importe numeric(14, 2) not null default 0,
  estado text not null default 'espera' check (estado in ('espera', 'retenido', 'entrado', 'resuelto', 'descartado')),
  motivo text,
  primero_en timestamptz not null default now(),
  visto_en timestamptz not null default now(),
  -- En «mirar»: se ha probado y entraría.
  probado_en timestamptz,
  retenido_en timestamptz,
  mirado_en timestamptz,
  avisado_en timestamptz,
  entrado_en timestamptz,
  -- «No hace falta»: alguien lo ha mirado.
  descartado_por_nombre text,
  primary key (company_id, clave)
);
create index if not exists conta_erp10_traida_libros_doc_cuenta on public.conta_erp10_traida_libros_doc (account_id);
create index if not exists conta_erp10_traida_libros_doc_abiertos on public.conta_erp10_traida_libros_doc (company_id) where estado in ('espera', 'retenido');
comment on table public.conta_erp10_traida_libros_doc is 'TLA1 · Cada documento de los libros de ERP10 que Sumied no conocía: si entró solo, si espera o por qué no puede entrar.';

alter table public.conta_erp10_traida_libros_cuenta enable row level security;
alter table public.conta_erp10_traida_libros enable row level security;
alter table public.conta_erp10_traida_libros_doc enable row level security;
revoke all on table public.conta_erp10_traida_libros_cuenta, public.conta_erp10_traida_libros, public.conta_erp10_traida_libros_doc from public, anon, authenticated;
grant select, insert, update, delete on table public.conta_erp10_traida_libros_cuenta, public.conta_erp10_traida_libros, public.conta_erp10_traida_libros_doc to service_role;

-- ── 2 · A quién se mira ─────────────────────────────────────────────────────────────────────────────────────────────────
-- Los autónomos en estimación directa con su código de ERP10, ya dados de alta: con la salida encendida o en prueba, y sin un alta a medias.
create or replace function public._conta_traida_libros_vivas()
returns table (company_id uuid, account_id uuid, modo text, cada interval)
language sql
stable security definer
set search_path = public
as $$
  select s.company_id, s.account_id, i.modo,
         -- Cada cuánto: el que ya sale a ERP10 (se trabaja a diario), 10 minutos; el que tiene movimiento este año, media hora; los demás, seis horas.
         case when not coalesce(c.is_active, true) then interval '6 hours' when s.encendida then interval '10 minutes'
              when exists (select 1 from public.conta_estimacion_erp10 k where k.company_id = s.company_id and k.ejercicio >= extract(year from now() at time zone 'Europe/Madrid')::int) then interval '30 minutes'
              else interval '6 hours' end
    from public.conta_erp10_salida_empresa s
    join public.conta_erp10_traida_libros_cuenta i on i.account_id = s.account_id and i.modo <> 'apagado'
    join public.company c on c.id = s.company_id
    join public.company_tax_profile p on p.company_id = s.company_id and p.tax_regime in ('directa_normal', 'directa_simplificada')
   where (s.encendida or s.en_prueba_item is not null) and not coalesce(s.es_pruebas, false) and nullif(btrim(s.codigo_erp10), '') is not null
     and public.cuenta_puede_salir(s.account_id)
     -- Su última alta en bloque, si la tuvo: una de antes que falló y se repitió ya no cuenta.
     and coalesce((select x.estado from public.conta_alta_bloque_item x where x.company_id = s.company_id or x.id = s.en_prueba_item order by x.creado_en desc, x.id = s.en_prueba_item desc limit 1), '') not in ('pendiente', 'en_curso', 'fallo')
$$;

-- ¿A quién le toca? El que tiene algo esperando, a los ocho minutos; si no, cada cual a su ritmo, y el que falla, cada vez más tarde.
create or replace function public._conta_traida_libros_toca()
returns table (company_id uuid, account_id uuid, modo text, vence timestamptz)
language sql
stable security definer
set search_path = public
as $$
  select v.company_id, v.account_id, v.modo, q.vence
    from public._conta_traida_libros_vivas() v
    left join public.conta_erp10_traida_libros t on t.company_id = v.company_id
   cross join lateral (select greatest(t.ultima_en, t.reservada_en)
       + case when coalesce(t.fallos, 0) = 0 and exists (select 1 from public.conta_erp10_traida_libros_doc d where d.company_id = v.company_id and d.estado = 'espera' and (v.modo = 'encendido' or d.probado_en is null))
              then interval '8 minutes' else least(v.cada * power(2, least(coalesce(t.fallos, 0), 5)), interval '12 hours') end as vence) q
   where q.vence is null or q.vence <= now()
$$;

-- El primer ejercicio que se mira: el de hoy o, hasta el 30/01, el anterior; nunca antes de 2026. Lo mismo que ejerciciosQueSeMiran (erp10TraerLibros.ts).
create or replace function public._conta_traida_libros_desde()
returns integer
language sql
stable
set search_path = public
as $$
  select greatest(2026, extract(year from h)::int - case when to_char(h, 'MM-DD') <= '01-30' then 1 else 0 end) from (select (now() at time zone 'Europe/Madrid')::date as h) x
$$;

-- ¿Sumied ya tiene ese documento de ERP10? Por su clave: traído, o salido de aquí.
create or replace function public._conta_traida_libros_esta(p_company uuid, p_clave text)
returns boolean
language sql
stable security definer
set search_path = public
as $$
  select case when split_part(p_clave, '|', 1) = 'bien'
    then exists (select 1 from public.conta_estimacion_bien b where b.company_id = p_company and b.codigo = split_part(p_clave, '|', 4)::int
                   -- El que salió de Sumied no tiene vínculo: vale si ya se comprobó que es el mismo (conta_erp10_traida_libros_meter).
                   and (b.origen = 'erp10' or exists (select 1 from public.conta_erp10_traida_libros_doc d where d.company_id = p_company and d.clave = p_clave and d.estado = 'resuelto' and d.importe = b.precio and d.fecha = b.fecha_funcionamiento)))
    else exists (select 1 from public.conta_estimacion_erp10 k where k.company_id = p_company and k.tipo = split_part(p_clave, '|', 1)
                    and k.ejercicio = split_part(p_clave, '|', 2)::int and k.actividad = split_part(p_clave, '|', 3)::int and k.numero = split_part(p_clave, '|', 4)::int)
      or exists (select 1 from public.conta_erp10_vinculo v where v.company_id = p_company and v.modo = 'estimacion' and v.estado = 'vinculado' and v.clase = split_part(p_clave, '|', 1)
                    and v.ejercicio = split_part(p_clave, '|', 2)::int and v.actividad = split_part(p_clave, '|', 3)::int and v.numero = split_part(p_clave, '|', 4)::int) end
$$;

-- ── 3 · ¿Es de un trimestre presentado? ─────────────────────────────────────────────────────────────────────────────────
-- Lo que Sumied sabe presentado (303, 111, 115 o 130); y si no sabe nada (se presentó con ERP10), el que ya tiene el plazo pasado. Null: se puede.
create or replace function public._conta_traida_libros_presentado(p_company uuid, p_fecha date, p_hoy date default null)
returns text
language plpgsql
stable security definer
set search_path = public
as $$
declare
  v_hoy date := coalesce(p_hoy, (now() at time zone 'Europe/Madrid')::date);
  v_anio int := extract(year from p_fecha)::int; v_t int := extract(quarter from p_fecha)::int; v_r jsonb;
begin
  if v_anio < 2026 then return format('Es de %s, y lo de ese año no se toca.', v_anio); end if;
  v_r := public.conta_iva_presentado(p_company, p_fecha);
  if v_r is not null then return format('El 303 del %s de %s ya está presentado.', v_r->>'periodo', v_r->>'ejercicio'); end if;
  if exists (select 1 from public.conta_modelo_fraccionado m where m.company_id = p_company and m.modelo = '130' and m.ejercicio = v_anio and m.trimestre = v_t and m.estado = 'presentado') then
    return format('El 130 del %sT de %s ya está presentado.', v_t, v_anio);
  end if;
  v_r := public._conta_retenciones_presentado(p_company, p_fecha);
  if v_r is not null then return format('El %s del %s de %s ya está presentado.', v_r->>'modelo', v_r->>'periodo', v_r->>'ejercicio'); end if;
  -- Reabierto para corregirlo: se puede.
  if exists (select 1 from public.vat_reopening o where o.company_id = p_company and o.fiscal_year = v_anio and o.period = v_t || 'T' and o.closed_at is null) then return null; end if;
  if v_hoy > (case v_t when 1 then make_date(v_anio, 4, 20) when 2 then make_date(v_anio, 7, 20) when 3 then make_date(v_anio, 10, 20) else make_date(v_anio + 1, 1, 30) end) then
    return format('Es del %sT de %s, que ya tiene el plazo pasado.', v_t, v_anio);
  end if;
  return null;
end $$;

-- ── 4 · Lo que el camino del botón no reconocería, o reconocería mal ────────────────────────────────────────────────────
-- Las claves de ERP10 que ya tiene un documento de Sumied: traída, o unida al salir de aquí.
create or replace function public._conta_traida_libros_claves(p_company uuid, p_doc_id uuid)
returns table (clave text, ejercicio integer, numero integer)
language sql
stable security definer
set search_path = public
as $$
  select format('%s|%s|%s|%s', k.tipo, k.ejercicio, k.actividad, k.numero), k.ejercicio, k.numero from public.conta_estimacion_erp10 k where k.company_id = p_company and k.documento_id = p_doc_id
  union
  select format('%s|%s|%s|%s', v.clase, v.ejercicio, v.actividad, v.numero), v.ejercicio, v.numero from public.conta_erp10_vinculo v
   where v.company_id = p_company and v.doc_id = p_doc_id and v.modo = 'estimacion' and v.estado = 'vinculado'
$$;

-- El botón ha CASADO el documento de ERP10 con uno que ya estaba: ¿es de verdad el mismo? El botón no mira la fecha ni si ese ya es otro de ERP10.
create or replace function public._conta_traida_libros_mal_casado(p_company uuid, p_clave text, p_fecha date, p_doc_id uuid)
returns text
language plpgsql
stable security definer
set search_path = public
as $$
declare v_fecha date; v_n int; v_motivo text;
begin
  select c.numero into v_n from public._conta_traida_libros_claves(p_company, p_doc_id) c where c.clave <> p_clave limit 1;
  if found then return format('Es igual que la n.º %s de ERP10, que Sumied ya tiene: o allí está dos veces, o le han cambiado el número.', v_n); end if;
  v_fecha := coalesce((select i.invoice_date from public.supplier_invoice i where i.id = p_doc_id), (select ci.issue_date from public.customer_invoice ci where ci.id = p_doc_id),
                      (select x.fecha from public.conta_estimacion_emitida x where x.id = p_doc_id), (select m.fecha from public.conta_otro_movimiento m where m.id = p_doc_id));
  if v_fecha is null then return 'Sumied tiene una con el mismo número y el mismo total, sin fecha: hay que mirar si es la misma.'; end if;
  if extract(year from v_fecha) <> extract(year from p_fecha) or abs(v_fecha - p_fecha) > 31 then
    return format('Sumied tiene una con el mismo número y el mismo total, pero del %s: hay que mirar si es la misma.', to_char(v_fecha, 'DD/MM/YYYY'));
  end if;
  v_motivo := public._conta_traida_libros_presentado(p_company, v_fecha);
  return case when v_motivo is not null then format('En Sumied tiene fecha del %s. %s', to_char(v_fecha, 'DD/MM/YYYY'), v_motivo) end;
end $$;

-- El botón lo ha dado por NUEVO (p_doc_id, el que acaba de crear): ¿no estaría ya? p_doc, en la forma corta del botón (euros). p_vistos: las claves que ERP10 tiene
-- ahora en ese libro; el que ya es otro documento vivo de ERP10 no cuenta (dos iguales allí son dos). Null: no se parece a nada. Un bien se mira antes de meterlo.
create or replace function public._conta_traida_libros_parecido(p_company uuid, p_clave text, p_doc jsonb, p_vistos text[], p_doc_id uuid default null)
returns text
language plpgsql
stable security definer
set search_path = public
as $$
declare
  v_tipo text := split_part(p_clave, '|', 1); v_ej int := split_part(p_clave, '|', 2)::int;
  v_fecha date := nullif(p_doc->>'fecha', '')::date;
  v_num text := public.conta_clave_numero(p_doc->>'factura'); v_nif text := public._conta_nif_clave(p_doc->>'nif');
  v_total bigint := round(coalesce(nullif(p_doc->>'total', ''), nullif(p_doc->>'importe', ''), '0')::numeric * 100);
  v_vistos text[] := coalesce(p_vistos, '{}');
  v_r record;
  c_renumerado constant text := 'Es igual que la n.º %s de ERP10, que Sumied ya tiene y ERP10 ya no da: parece que allí le han cambiado el número.';
begin
  if v_tipo = 'emitida' then
    if v_num is not null then
      select ci.number_text, ci.total, ci.issue_date into v_r
        from public.customer_invoice ci
       where ci.company_id = p_company and ci.status <> 'borrador' and extract(year from ci.issue_date)::int in (v_ej, extract(year from v_fecha)::int)
         and v_num in (public.conta_clave_numero(ci.number_text), public.conta_clave_numero(ci.series_code || ci.number::text), public.conta_clave_numero(ci.fiscal_year::text || ci.series_code || ci.number::text))
         and not exists (select 1 from public._conta_traida_libros_claves(p_company, ci.id) c where c.clave = any (v_vistos))
       limit 1;
      if found then return format('Sumied ya tiene la factura emitida %s, del %s, de %s €.', v_r.number_text, to_char(v_r.issue_date, 'DD/MM/YYYY'), v_r.total); end if;
    end if;
    select x.numero into v_r from public.conta_estimacion_emitida x
     where x.company_id = p_company and x.id is distinct from p_doc_id and x.ejercicio = v_ej and round(x.total * 100) = v_total and public.conta_clave_numero(x.factura) is not distinct from v_num
       and (v_num is not null or (x.fecha = v_fecha and public._conta_nif_clave(x.cliente_nif) is not distinct from v_nif))
       and not (format('emitida|%s|%s|%s', x.ejercicio, x.actividad_erp10, x.numero) = any (v_vistos)) limit 1;
    if found then return format(c_renumerado, v_r.numero); end if;

  elsif v_tipo = 'recibida' then
    select q.* into v_r from (
      select i.invoice_number, i.invoice_date, i.grand_total, otra.numero as otra, coalesce(i.invoice_date, i.created_at::date) as dia, abs(coalesce(i.invoice_date, i.created_at::date) - v_fecha) as dias,
             -- ERP10 guarda las 20 últimas letras del número.
             coalesce(n.num = v_num or (length(v_num) >= 12 and right(n.num, length(v_num)) = v_num), false) as mismo_num,
             round(abs(i.grand_total) * 100) = abs(v_total) as mismo_total,
             v_nif is not null and n.nifs <> '{}' as con_nif
        from public.supplier_invoice i left join public.supplier s on s.id = i.supplier_id and s.account_id = i.account_id
       cross join lateral (select public.conta_clave_numero(i.invoice_number) as num,
                                  array_remove(array[public._conta_nif_clave(s.tax_id), public._conta_nif_clave(i.issuer_tax_id), public._conta_nif_clave(i.reading->'factura'->'proveedor'->>'nif')], null) as nifs) n
        left join lateral (select c.numero from public._conta_traida_libros_claves(p_company, i.id) c limit 1) otra on true
       where i.company_id = p_company and i.id is distinct from p_doc_id and i.status not in ('anulada', 'descartada') and i.discarded_at is null
         and (v_nif is null or n.nifs = '{}' or v_nif = any (n.nifs))
         -- La que ya es otra de ERP10, y allí sigue (o es de otro ejercicio, que no está en lo leído), es otra.
         and not exists (select 1 from public._conta_traida_libros_claves(p_company, i.id) c where c.clave = any (v_vistos) or c.ejercicio <> v_ej)) q
     where (q.mismo_num and ((q.con_nif and (extract(year from q.dia) = extract(year from v_fecha) or q.dias <= 31)) or (coalesce(q.mismo_total, true) and q.dias < 200) or q.dias <= 5))
        or (coalesce(q.mismo_total, q.invoice_number is null or v_num is null) and (q.dias = 0 or (q.con_nif and q.dias <= 5)))
     order by q.mismo_num desc, q.mismo_total desc nulls last, q.dias limit 1;
    if found then
      if v_r.otra is not null and v_r.mismo_total then return format(c_renumerado, v_r.otra); end if;
      return format('Se parece a la factura recibida %s, del %s, %s, que Sumied ya tiene.', coalesce(v_r.invoice_number, 'sin número'), coalesce(to_char(v_r.invoice_date, 'DD/MM/YYYY'), 'día sin poner'), coalesce('de ' || v_r.grand_total || ' €', 'sin total'));
    end if;

  elsif v_tipo in ('otro_ingreso', 'otro_gasto') then
    select m.numero, otra.numero as otra, exists (select 1 from public.conta_otro_movimiento_linea l where l.movimiento_id = m.id and l.grupo = p_doc->>'grupo') as mismo_grupo into v_r
      from public.conta_otro_movimiento m
      left join lateral (select c.numero from public._conta_traida_libros_claves(p_company, m.id) c limit 1) otra on true
     where m.company_id = p_company and m.id is distinct from p_doc_id and m.tipo = (case v_tipo when 'otro_gasto' then 'gasto' else 'ingreso' end) and m.fecha = v_fecha and v_total <> 0
       and round((select coalesce(sum(l.importe), 0) from public.conta_otro_movimiento_linea l where l.movimiento_id = m.id) * 100) = v_total
       and not exists (select 1 from public._conta_traida_libros_claves(p_company, m.id) c where c.clave = any (v_vistos))
     order by 3 desc limit 1;
    if found then
      if v_r.otra is null then return format('Se parece al n.º %s que se apuntó a mano en Sumied, el mismo día y por el mismo importe.', v_r.numero); end if;
      if v_r.mismo_grupo then return format(c_renumerado, v_r.otra); end if;
    end if;

  else
    select b.codigo, b.descripcion into v_r from public.conta_estimacion_bien b
     where b.company_id = p_company and b.origen <> 'erp10'
       and (b.codigo = (p_doc->>'codigo')::int or (b.precio = (p_doc->>'precio')::numeric and b.fecha_funcionamiento = nullif(p_doc->>'fecha_funcionamiento', '')::date)) limit 1;
    if found then return format('Se parece al bien %s que se apuntó en Sumied: «%s».', v_r.codigo, left(v_r.descripcion, 80)); end if;
    select b.codigo into v_r from public.conta_estimacion_bien b
     where b.company_id = p_company and b.origen = 'erp10' and b.precio = (p_doc->>'precio')::numeric and b.fecha_funcionamiento = nullif(p_doc->>'fecha_funcionamiento', '')::date
       and b.descripcion = p_doc->>'descripcion' and not (format('bien|0|0|%s', b.codigo) = any (v_vistos)) limit 1;
    if found then return format(c_renumerado, v_r.codigo); end if;
  end if;
  return null;
end $$;

-- ── 5 · Una pasada: reservar, conocidas, vistos, meter y acabar ─────────────────────────────────────────────────────────
create or replace function public.conta_erp10_traida_libros_reservar()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_c uuid; v_cuenta uuid; v_modo text; v public.conta_erp10_traida_libros;
begin
  perform pg_advisory_xact_lock(hashtext('conta_erp10_traida_libros_reservar'));
  select x.company_id, x.account_id, x.modo into v_c, v_cuenta, v_modo from public._conta_traida_libros_toca() x order by x.vence nulls first, x.company_id limit 1;
  if v_c is null then return null; end if;
  insert into public.conta_erp10_traida_libros as t (company_id, account_id, reservada_en, fallos) values (v_c, v_cuenta, now(), 1)
  on conflict (company_id) do update set reservada_en = now(), fallos = t.fallos + 1, account_id = excluded.account_id
  returning * into v;
  return jsonb_build_object('company_id', v_c, 'account_id', v_cuenta, 'modo', v_modo, 'firmas', v.firmas,
    -- Entera: una vez al día; con algo apartado, cada seis horas, por si alguien lo ha arreglado.
    'entera', v.entera_en is null or v.entera_en < now() - interval '24 hours'
              or (v.entera_en < now() - interval '6 hours' and exists (select 1 from public.conta_erp10_traida_libros_doc d where d.company_id = v_c and d.estado = 'retenido' and (d.tipo = 'bien' or split_part(d.clave, '|', 2)::int >= public._conta_traida_libros_desde()))));
end $$;

-- De unas claves de ERP10, las que Sumied no conoce.
create or replace function public.conta_erp10_traida_libros_faltan(p_company uuid, p_claves text[])
returns jsonb
language sql
stable security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(c), '[]'::jsonb) from unnest(p_claves) c where not public._conta_traida_libros_esta(p_company, c)
$$;

-- Lo que ERP10 tiene y Sumied no conoce, apuntado. Devuelve las claves que ya pueden probar a entrar.
create or replace function public.conta_erp10_traida_libros_vistos(p_company uuid, p_docs jsonb, p_limite integer default 40)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_cuenta uuid; v_modo text;
begin
  select v.account_id, v.modo into v_cuenta, v_modo from public._conta_traida_libros_vivas() v where v.company_id = p_company;
  if v_cuenta is null then raise exception 'La traída sola de ese autónomo está apagada.' using errcode = '23514'; end if;
  insert into public.conta_erp10_traida_libros_doc as d (company_id, account_id, clave, tipo, fecha, numero, factura, tercero, importe)
  select p_company, v_cuenta, x->>'clave', split_part(x->>'clave', '|', 1), nullif(x->>'fecha', '')::date, split_part(x->>'clave', '|', 4), nullif(x->>'factura', ''), left(nullif(x->>'tercero', ''), 160),
         coalesce(nullif(x->>'importe', '')::numeric, 0)
    from jsonb_array_elements(p_docs) x where not public._conta_traida_libros_esta(p_company, x->>'clave')
  on conflict (company_id, clave) do update set visto_en = now(), fecha = excluded.fecha, factura = excluded.factura, tercero = excluded.tercero, importe = excluded.importe,
    -- Entró o dejó de faltar, y vuelve a faltar: empieza de nuevo. También si en ERP10 lo están cambiando.
    primero_en = case when d.estado in ('entrado', 'resuelto') or (d.estado = 'espera' and (d.fecha, d.importe, d.factura) is distinct from (excluded.fecha, excluded.importe, excluded.factura)) then now() else d.primero_en end,
    probado_en = case when d.estado = 'espera' and (d.fecha, d.importe, d.factura) is not distinct from (excluded.fecha, excluded.importe, excluded.factura) then d.probado_en end,
    avisado_en = case when d.estado in ('entrado', 'resuelto') then null else d.avisado_en end,
    mirado_en = case when d.estado in ('entrado', 'resuelto') then null else d.mirado_en end,
    motivo = case when d.estado in ('entrado', 'resuelto') then null else d.motivo end,
    retenido_en = case when d.estado in ('entrado', 'resuelto') then null else d.retenido_en end,
    estado = case when d.estado in ('entrado', 'resuelto') then 'espera' else d.estado end
  where d.estado <> 'descartado';
  return coalesce((select jsonb_agg(q.clave) from (
      select d.clave from public.conta_erp10_traida_libros_doc d
       where d.company_id = p_company and d.primero_en < now() - interval '8 minutes' and d.clave in (select x->>'clave' from jsonb_array_elements(p_docs) x)
         and ((d.estado = 'espera' and (v_modo = 'encendido' or d.probado_en is null)) or (d.estado = 'retenido' and (d.mirado_en is null or d.mirado_en < now() - interval '3 hours')))
         -- Una emitida, no mientras Sumied está mandando las suyas a ERP10: puede ser justo esa.
         and not (d.tipo = 'emitida' and exists (select 1 from public.conta_erp10_libro_cola q2 where q2.company_id = p_company and q2.estado = 'enviando' and q2.cambiado_en > now() - interval '30 minutes'))
       order by (d.estado = 'espera') desc, d.fecha, d.clave limit greatest(1, least(coalesce(p_limite, 40), 100))) q), '[]'::jsonb);
end $$;

-- Un documento, entero o nada, por el camino del botón. En «mirar» se hace igual y se deshace.
create or replace function public.conta_erp10_traida_libros_meter(p_company uuid, p_clave text, p_doc jsonb, p_actividades jsonb, p_vistos text[])
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_doc public.conta_erp10_traida_libros_doc; v_modo text; v_tipo text := split_part(p_clave, '|', 1); v_estado text; v_motivo text; v_r jsonb := '{}'::jsonb; v_x jsonb;
  v_k record; v_con text; v_ensayo boolean; v_lista jsonb := jsonb_build_array(p_doc); c_quien constant text := 'Sumied (traída sola de ERP10)';
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Solo la función de la traída sola mete lo de ERP10.' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('conta_traer:' || p_company::text, 0));
  select v.modo into v_modo from public._conta_traida_libros_vivas() v where v.company_id = p_company;
  if v_modo is null then raise exception 'La traída sola de ese autónomo está apagada.' using errcode = '23514'; end if;
  v_ensayo := v_modo <> 'encendido';
  select * into v_doc from public.conta_erp10_traida_libros_doc where company_id = p_company and clave = p_clave for update;
  if v_doc.company_id is null or v_doc.estado not in ('espera', 'retenido') or v_doc.primero_en > now() - interval '8 minutes' then
    raise exception 'Ese documento no está esperando para entrar.' using errcode = '23514';
  end if;
  if p_clave is distinct from (case v_tipo when 'bien' then format('bien|0|0|%s', p_doc->>'codigo') else format('%s|%s|%s|%s', v_tipo, p_doc->>'ejercicio', p_doc->>'actividad', p_doc->>'numero') end) then
    raise exception 'Lo leído de ERP10 no es el documento %.', p_clave using errcode = '22023';
  end if;

  if public._conta_traida_libros_esta(p_company, p_clave)
     -- El bien que salió de Sumied con ese código, igual: es el mismo.
     or (v_tipo = 'bien' and exists (select 1 from public.conta_estimacion_bien b where b.company_id = p_company and b.codigo = (p_doc->>'codigo')::int and b.precio = v_doc.importe and b.fecha_funcionamiento = v_doc.fecha)) then
    v_estado := 'resuelto';
  else
    -- Un bien no se deduce ni se amortiza hasta su puesta en marcha: es su fecha. Sin fecha no se sabe de qué trimestre es.
    v_motivo := case when v_doc.fecha is null then 'En ERP10 no tiene fecha.'
                     when v_doc.entrado_en is not null then format('Entró solo el %s y ya no está en Sumied: alguien lo ha quitado.', to_char(v_doc.entrado_en at time zone 'Europe/Madrid', 'DD/MM/YYYY'))
                     when v_doc.fecha > (now() at time zone 'Europe/Madrid')::date + 366 then format('Tiene fecha del %s.', to_char(v_doc.fecha, 'DD/MM/YYYY'))
                     else coalesce(public._conta_traida_libros_presentado(p_company, v_doc.fecha), case when v_tipo = 'bien' then public._conta_traida_libros_parecido(p_company, p_clave, p_doc, p_vistos) end) end;
    v_estado := 'retenido';
    if v_motivo is null then
      -- El pase de los libros (ALT7b): solo para el servicio, solo esta empresa y solo en esta transacción.
      perform set_config('sumied.alta_bloque_empresa', p_company::text, true);
      -- Se mete de verdad y se mira dónde ha caído. En «mirar» (TLA01), o si no está bien (TLA02), se deshace entero.
      begin
        if v_tipo in ('recibida', 'otro_gasto') then
          v_r := public.conta_estimacion_traer_erp10(p_company, case v_tipo when 'recibida' then v_lista else '[]'::jsonb end, case v_tipo when 'otro_gasto' then v_lista else '[]'::jsonb end, p_actividades, false, c_quien);
        elsif v_tipo in ('emitida', 'otro_ingreso') then
          v_r := public.conta_estimacion_traer_erp10_ingresos(p_company, case v_tipo when 'emitida' then v_lista else '[]'::jsonb end, case v_tipo when 'otro_ingreso' then v_lista else '[]'::jsonb end, p_actividades, false, c_quien);
        else
          v_r := public.conta_importar_empresa_erp10_bienes(p_company, v_lista, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb);
          update public.conta_estimacion_bien set creado_por_nombre = coalesce(creado_por_nombre, c_quien), cambiado_por_nombre = coalesce(cambiado_por_nombre, c_quien)
           where company_id = p_company and origen = 'erp10' and codigo = (p_doc->>'codigo')::int;
        end if;
        if not public._conta_traida_libros_esta(p_company, p_clave) then
          raise exception '%', coalesce(left(v_r->'avisos'->>-1, 300), 'No se ha podido meter.') using errcode = 'TLA02';
        end if;
        if v_tipo <> 'bien' then
          select k.documento_id, k.como into v_k from public.conta_estimacion_erp10 k
           where k.company_id = p_company and k.tipo = v_tipo and k.ejercicio = (p_doc->>'ejercicio')::int and k.actividad = (p_doc->>'actividad')::int and k.numero = (p_doc->>'numero')::int;
          v_motivo := case when v_k.como = 'nueva' then public._conta_traida_libros_parecido(p_company, p_clave, p_doc, p_vistos, v_k.documento_id)
                           else public._conta_traida_libros_mal_casado(p_company, p_clave, v_doc.fecha, v_k.documento_id) end;
          if v_motivo is not null then raise exception '%', v_motivo using errcode = 'TLA02'; end if;
        end if;
        if v_ensayo then raise exception 'Solo se mira.' using errcode = 'TLA01'; end if;
        v_estado := 'entrado';
      exception
        when sqlstate 'TLA01' then v_estado := 'espera';
        when sqlstate 'TLA02' then v_motivo := left(sqlerrm, 300);
        -- De un momento: se vuelve a intentar.
        when deadlock_detected or serialization_failure or lock_not_available or insufficient_resources then raise;
        when others then
          -- Lo que la base dice con sus palabras, tal cual; un error de Postgres, sin su texto (en inglés, y puede llevar datos).
          get stacked diagnostics v_con = constraint_name;
          v_motivo := case when v_con = 'ux_supplier_account_nif_clave' then 'Su proveedor está archivado en Sumied: hay que recuperarlo para que entre.'
                           when coalesce(v_con, '') = '' and sqlstate in ('23514', 'P0001', '23505', '22023') then left(sqlerrm, 300)
                           else format('La base no lo admite (%s).', coalesce(nullif(v_con, ''), sqlstate)) end;
      end;
      perform set_config('sumied.alta_bloque_empresa', '', true);
    end if;
  end if;
  update public.conta_erp10_traida_libros_doc set estado = v_estado, motivo = v_motivo, mirado_en = now(),
         probado_en = case when v_estado = 'espera' then now() end, entrado_en = case when v_estado = 'entrado' then now() else entrado_en end,
         retenido_en = case when v_estado = 'retenido' then coalesce(retenido_en, now()) end
   where company_id = p_company and clave = p_clave;
  return jsonb_build_object('estado', v_estado, 'motivo', v_motivo);
end $$;

-- Acaba la pasada. p_leidos: los libros leídos enteros («emitida|2026», «bien|0»). p_abiertas: lo que en ellos falta en Sumied. p_firmas: la de cada uno.
create or replace function public.conta_erp10_traida_libros_acabar(p_company uuid, p_error text default null, p_leidos text[] default '{}', p_abiertas text[] default '{}', p_firmas jsonb default '{}'::jsonb, p_entera boolean default false, p_sin_leer jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_modo text; v_firmas jsonb := coalesce(p_firmas, '{}'::jsonb); v_l text;
begin
  select v.modo into v_modo from public._conta_traida_libros_vivas() v where v.company_id = p_company;
  -- Lo que ya no falta: entró con el botón, o ERP10 ya no lo tiene.
  update public.conta_erp10_traida_libros_doc d set estado = 'resuelto', motivo = null, retenido_en = null, probado_en = null
   where d.company_id = p_company and d.estado in ('espera', 'retenido')
     and (public._conta_traida_libros_esta(p_company, d.clave)
          or ((split_part(d.clave, '|', 1) || '|' || split_part(d.clave, '|', 2)) = any (coalesce(p_leidos, '{}')) and not (d.clave = any (coalesce(p_abiertas, '{}')))));
  -- Lo que esperaba de un ejercicio que ya no se mira (pasado el 30/01): se dice, no se queda esperando.
  update public.conta_erp10_traida_libros_doc d set estado = 'retenido', retenido_en = now(), motivo = format('Es de %s, que ya tiene el plazo pasado.', split_part(d.clave, '|', 2))
   where d.company_id = p_company and d.estado = 'espera' and d.tipo <> 'bien' and split_part(d.clave, '|', 2)::int < public._conta_traida_libros_desde();
  -- Un libro con algo esperando no guarda su firma: se vuelve a leer en la pasada siguiente.
  foreach v_l in array coalesce(p_leidos, '{}') loop
    if exists (select 1 from public.conta_erp10_traida_libros_doc d where d.company_id = p_company and d.estado = 'espera' and (v_modo = 'encendido' or d.probado_en is null)
                  and split_part(d.clave, '|', 1) || '|' || split_part(d.clave, '|', 2) = v_l) then
      v_firmas := v_firmas || jsonb_build_object(v_l, null);
    end if;
  end loop;
  update public.conta_erp10_traida_libros t set reservada_en = null, ultima_en = now(), error = left(p_error, 300),
         ultima_bien_en = case when p_error is null then now() else t.ultima_bien_en end,
         fallos = case when p_error is null then 0 else t.fallos end,
         entera_en = case when p_error is null and p_entera then now() else t.entera_en end,
         firmas = jsonb_strip_nulls(t.firmas || v_firmas), sin_leer = t.sin_leer || coalesce(p_sin_leer, '{}'::jsonb)
   where t.company_id = p_company;
end $$;

do $$
declare f text;
begin
  foreach f in array array['_conta_traida_libros_vivas()', '_conta_traida_libros_toca()', '_conta_traida_libros_esta(uuid, text)', '_conta_traida_libros_presentado(uuid, date, date)',
    '_conta_traida_libros_parecido(uuid, text, jsonb, text[], uuid)', '_conta_traida_libros_claves(uuid, uuid)', '_conta_traida_libros_mal_casado(uuid, text, date, uuid)', '_conta_traida_libros_desde()', 'conta_erp10_traida_libros_reservar()', 'conta_erp10_traida_libros_faltan(uuid, text[])', 'conta_erp10_traida_libros_vistos(uuid, jsonb, integer)',
    'conta_erp10_traida_libros_meter(uuid, text, jsonb, jsonb, text[])', 'conta_erp10_traida_libros_acabar(uuid, text, text[], text[], jsonb, boolean, jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

-- ── 6 · Verla y encenderla ──────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_erp10_traida_libros_ver(p_company uuid)
returns jsonb
language plpgsql
stable security definer
set search_path = public
as $$
declare v_c public.company; t public.conta_erp10_traida_libros; v_modo text;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into t from public.conta_erp10_traida_libros where company_id = p_company;
  select i.modo into v_modo from public.conta_erp10_traida_libros_cuenta i where i.account_id = v_c.account_id;
  return jsonb_build_object('encendida', coalesce(v_modo, 'apagado') = 'encendido', 'modo', coalesce(v_modo, 'apagado'),
    -- ¿Es un autónomo de los que se miran? Con el interruptor apagado no se sabe por la rueda: lo dice su régimen.
    'autonomo', exists (select 1 from public.company_tax_profile p where p.company_id = p_company and p.tax_regime in ('directa_normal', 'directa_simplificada')),
    -- Con el interruptor puesto, ¿a este se le mira? (sale a ERP10 o está en prueba, y sin el alta a medias).
    'se_mira', exists (select 1 from public._conta_traida_libros_vivas() v where v.company_id = p_company),
    'cuantos', (select count(*) from public.conta_erp10_salida_empresa s join public.company_tax_profile p on p.company_id = s.company_id and p.tax_regime in ('directa_normal', 'directa_simplificada')
                 where s.account_id = v_c.account_id and (s.encendida or s.en_prueba_item is not null) and not coalesce(s.es_pruebas, false)),
    'ultima_en', t.ultima_en, 'ultima_bien_en', t.ultima_bien_en, 'error', t.error,
    'entrados', (select count(*) from public.conta_erp10_traida_libros_doc d where d.company_id = p_company and d.estado = 'entrado'),
    -- En «mirar», los que se han probado y entrarían.
    'esperan', (select count(*) from public.conta_erp10_traida_libros_doc d where d.company_id = p_company and d.estado = 'espera' and (v_modo = 'encendido' or d.probado_en is not null)),
    'sin_leer', (select coalesce(sum(x.value::int), 0) from jsonb_each_text(coalesce(t.sin_leer, '{}'::jsonb)) x),
    'retenidos', coalesce((select jsonb_agg(jsonb_build_object('clave', d.clave, 'fecha', d.fecha, 'numero', d.numero, 'que', d.tipo, 'factura', d.factura, 'tercero', d.tercero, 'importe', d.importe, 'motivo', d.motivo)
                                            order by d.fecha nulls last, d.clave)
                             from public.conta_erp10_traida_libros_doc d where d.company_id = p_company and d.estado = 'retenido' and not public._conta_traida_libros_esta(p_company, d.clave)), '[]'::jsonb));
end $$;
revoke all on function public.conta_erp10_traida_libros_ver(uuid) from public, anon;
grant execute on function public.conta_erp10_traida_libros_ver(uuid) to authenticated, service_role;

create or replace function public.conta_erp10_traida_libros_poner(p_company uuid, p_modo text, p_quien_nombre text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_c public.company; v_quien text; v_n int;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_c.account_id) then raise exception 'Solo un administrador de la cuenta cambia lo que entra de ERP10.' using errcode = '42501'; end if;
  if p_modo is null or p_modo not in ('apagado', 'mirar', 'encendido') then raise exception 'Falta si se enciende o se apaga.' using errcode = '22023'; end if;
  v_quien := nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '');
  insert into public.conta_erp10_traida_libros_cuenta (account_id, modo, cambiado_por, cambiado_por_nombre) values (v_c.account_id, p_modo, auth.uid(), v_quien)
  on conflict (account_id) do update set modo = excluded.modo, cambiado_por = excluded.cambiado_por, cambiado_por_nombre = excluded.cambiado_por_nombre, cambiado_en = now();
  -- Lo que en «mirar» esperaba, entra en la primera vuelta: los libros se vuelven a leer.
  if p_modo = 'encendido' then update public.conta_erp10_traida_libros set firmas = '{}'::jsonb, ultima_bien_en = now() where account_id = v_c.account_id; end if;
  select count(*) into v_n from public._conta_traida_libros_vivas() v where v.account_id = v_c.account_id;
  return jsonb_build_object('modo', p_modo, 'texto', case p_modo
    when 'encendido' then format('Encendido para los %s autónomos del despacho: lo que se meta en ERP10 entra solo en Sumied, normalmente en una o dos horas.', v_n)
    when 'mirar' then 'Sumied mira ERP10 y dice qué entraría, sin meter nada.'
    else 'Apagado para todos los autónomos del despacho: lo que se meta en ERP10 solo entra con «Traer de ERP10».' end);
end $$;
revoke all on function public.conta_erp10_traida_libros_poner(uuid, text, text) from public, anon;
grant execute on function public.conta_erp10_traida_libros_poner(uuid, text, text) to authenticated, service_role;

-- «No hace falta»: alguien lo ha mirado y no tiene que entrar. No se vuelve a probar ni sale en el correo.
create or replace function public.conta_erp10_traida_libros_descartar(p_company uuid, p_clave text, p_quien_nombre text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_c public.company; v_d public.conta_erp10_traida_libros_doc;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_c.account_id) then raise exception 'Solo un administrador de la cuenta decide qué no entra de ERP10.' using errcode = '42501'; end if;
  update public.conta_erp10_traida_libros_doc set estado = 'descartado', descartado_por_nombre = nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '')
   where company_id = p_company and clave = p_clave and estado = 'retenido' returning * into v_d;
  if v_d.company_id is null then raise exception 'Ese documento ya no está en la lista.' using errcode = 'P0002'; end if;
  return jsonb_build_object('texto', format('El n.º %s de ERP10 no entrará solo, y no se vuelve a avisar.', v_d.numero));
end $$;
revoke all on function public.conta_erp10_traida_libros_descartar(uuid, text, text) from public, anon;
grant execute on function public.conta_erp10_traida_libros_descartar(uuid, text, text) to authenticated, service_role;

-- ── 7 · El correo: lo que no puede entrar solo, y si ERP10 no se deja leer. Dos veces al día, y solo si hay algo nuevo que decir ──
create or replace function public.conta_erp10_traida_libros_avisar()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r record; v_d record; v_msg text := ''; v_id bigint; v_n int; v_total numeric; v_nuevos int; v_caidas int; v_total_vivas int; v_k int;
  v_hora text := to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM-DD-HH24');
  c_euros constant text := 'FM999,999,990.00';
begin
  perform pg_advisory_xact_lock(hashtext('conta_erp10_traida_libros_avisar'));
  -- De día se le mira al menos cada seis horas; si lleva dos días sin poder, algo pasa.
  select count(*) filter (where t.ultima_bien_en < now() - interval '48 hours' or (t.ultima_bien_en is null and t.ultima_en is not null and i.cambiado_en < now() - interval '48 hours')), count(*) into v_caidas, v_total_vivas
    from public._conta_traida_libros_vivas() v join public.conta_erp10_traida_libros_cuenta i on i.account_id = v.account_id left join public.conta_erp10_traida_libros t on t.company_id = v.company_id
   where v.modo = 'encendido';
  if v_caidas > 0 then
    select string_agg(format('  • %s: %s', coalesce(c.trade_name, c.legal_name), coalesce(t.error, 'no contesta')), E'\n' order by coalesce(c.trade_name, c.legal_name)) into v_msg
      from (select v.company_id from public._conta_traida_libros_vivas() v join public.conta_erp10_traida_libros_cuenta i on i.account_id = v.account_id join public.conta_erp10_traida_libros x on x.company_id = v.company_id
             where v.modo = 'encendido' and (x.ultima_bien_en < now() - interval '48 hours' or (x.ultima_bien_en is null and x.ultima_en is not null and i.cambiado_en < now() - interval '48 hours'))
             order by v.company_id limit 20) q
      join public.company c on c.id = q.company_id join public.conta_erp10_traida_libros t on t.company_id = q.company_id;
    perform public.encolar_alerta('erp10_traida_libros_parada', format('ERP10 no deja leer a %s de %s autónomos desde hace dos días', v_caidas, v_total_vivas),
      E'Lo que se mete en ERP10 de estos autónomos no está entrando solo en Sumied:\n\n' || v_msg || case when v_caidas > 20 then format(E'\n  • y %s más', v_caidas - 20) else '' end || E'\n\nSumied lo sigue intentando.',
      'erp10_traida_libros_parada', interval '71 hours', null, null, null, 'critico');
    v_msg := '';
  end if;

  select count(*), coalesce(sum(d.importe), 0), count(*) filter (where d.avisado_en is null) into v_n, v_total, v_nuevos
    from public.conta_erp10_traida_libros_doc d join public._conta_traida_libros_vivas() v on v.company_id = d.company_id and v.modo = 'encendido'
   where d.estado = 'retenido' and d.retenido_en < now() - interval '1 hour' and not public._conta_traida_libros_esta(d.company_id, d.clave);
  if v_nuevos = 0 then return jsonb_build_object('enviado', false, 'documentos', v_n, 'paradas', v_caidas); end if;
  for v_r in
    select d.company_id, coalesce(c.trade_name, c.legal_name) as empresa, count(*) as n, sum(d.importe) as t
      from public.conta_erp10_traida_libros_doc d join public._conta_traida_libros_vivas() v on v.company_id = d.company_id and v.modo = 'encendido' join public.company c on c.id = d.company_id
     where d.estado = 'retenido' and d.retenido_en < now() - interval '1 hour' and not public._conta_traida_libros_esta(d.company_id, d.clave)
     group by 1, 2 order by 2, 1
  loop
    v_msg := v_msg || format(E'%s: %s por %s €\n', v_r.empresa, case when v_r.n = 1 then '1 documento' else v_r.n || ' documentos' end, translate(to_char(v_r.t, c_euros), ',.', '.,'));
    -- Agrupado por su porqué: de un trimestre cerrado pueden ser muchos.
    for v_d in
      select d.motivo, count(*) as n, sum(d.importe) as t, string_agg(d.numero, ', ' order by d.fecha, d.clave) as numeros
        from public.conta_erp10_traida_libros_doc d
       where d.company_id = v_r.company_id and d.estado = 'retenido' and d.retenido_en < now() - interval '1 hour' and not public._conta_traida_libros_esta(d.company_id, d.clave)
       group by d.motivo order by 2 desc, 1
    loop
      v_msg := v_msg || format(E'  • %s €, n.º %s de ERP10. %s\n', translate(to_char(v_d.t, c_euros), ',.', '.,'), case when length(v_d.numeros) > 80 then left(v_d.numeros, 77) || '…' else v_d.numeros end, coalesce(v_d.motivo, 'No se ha podido meter.'));
    end loop;
  end loop;
  v_id := public.encolar_alerta('erp10_libros_sin_entrar',
    format('%s de ERP10 de autónomos sin entrar en Sumied (%s €)', case when v_n = 1 then '1 documento' else v_n || ' documentos' end, translate(to_char(v_total, c_euros), ',.', '.,')),
    E'Están en ERP10 y Sumied no los ha metido solo, para no contarlos dos veces ni tocar un trimestre presentado:\n\n' || v_msg
      || E'\nSe miran en cada autónomo, en Ajustes › Salida a ERP10. El que no tenga que entrar se quita allí con «No hace falta».'
      || E'\nOjo con el botón «Traer de ERP10»: no deja elegir y mete todo lo que falte, también lo de esta lista.',
    'erp10_libros_sin_entrar-' || v_hora, interval '50 minutes', null, null, null, 'critico');
  if v_id is not null then
    update public.conta_erp10_traida_libros_doc d set avisado_en = now()
      from public._conta_traida_libros_vivas() v
     where v.company_id = d.company_id and v.modo = 'encendido' and d.estado = 'retenido' and d.avisado_en is null and d.retenido_en < now() - interval '1 hour';
  end if;
  return jsonb_build_object('enviado', v_id is not null, 'documentos', v_n, 'importe', v_total, 'nuevos', v_nuevos, 'paradas', v_caidas);
end $$;
revoke all on function public.conta_erp10_traida_libros_avisar() from public, anon, authenticated;
grant execute on function public.conta_erp10_traida_libros_avisar() to service_role;

-- ── 8 · Despertarla ─────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_erp10_traida_libros_despertar()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_secreto text; v_hora time := (now() at time zone 'Europe/Madrid')::time;
begin
  -- De noche, no: el alta en bloque (00:00–02:45) y el cuadre (03:00–06:55) leen de ERP10.
  if v_hora < time '07:00' or v_hora >= time '23:56' then return; end if;
  if not exists (select 1 from public._conta_traida_libros_toca()) then return; end if;
  -- Con la base cargada (el mismo tope que el alta en bloque de día), esta vuelta se deja: la siguiente es en cinco minutos.
  if (select count(*) from pg_stat_activity where backend_type = 'client backend') > 0.6 * current_setting('max_connections')::int then return; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-erp10-traer-libros.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-erp10-traer-libros',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto), body := '{}'::jsonb, timeout_milliseconds := 150000);
end $$;
revoke all on function public.conta_erp10_traida_libros_despertar() from public, anon, authenticated;
grant execute on function public.conta_erp10_traida_libros_despertar() to service_role;

-- Los despachos con autónomos en ERP10 empiezan mirando, sin meter nada.
insert into public.conta_erp10_traida_libros_cuenta (account_id, modo, cambiado_por_nombre)
select distinct s.account_id, 'mirar', 'Sumied'
  from public.conta_erp10_salida_empresa s join public.company_tax_profile p on p.company_id = s.company_id and p.tax_regime in ('directa_normal', 'directa_simplificada')
 where not coalesce(s.es_pruebas, false)
on conflict (account_id) do nothing;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and to_regclass('vault.secrets') is not null then
    if exists (select 1 from vault.secrets where name = 'cron_secret') then
      if exists (select 1 from cron.job where jobname = 'conta-erp10-traer-libros') then perform cron.unschedule('conta-erp10-traer-libros'); end if;
      perform cron.schedule('conta-erp10-traer-libros', '1-56/5 5-22 * * *', $cron$select public.conta_erp10_traida_libros_despertar()$cron$);
      if exists (select 1 from cron.job where jobname = 'conta-erp10-traer-libros-avisar') then perform cron.unschedule('conta-erp10-traer-libros-avisar'); end if;
      perform cron.schedule('conta-erp10-traer-libros-avisar', '40 8,15 * * *', $cron$select public.conta_erp10_traida_libros_avisar()$cron$);
    end if;
  end if;
end $$;
