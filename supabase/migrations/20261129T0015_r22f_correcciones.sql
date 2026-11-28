-- supabase/migrations/20261129T0015_r22f_correcciones.sql
--
-- R22f · PR 1 · «Corregir» en cada línea de las facturas de QBO (Julio, 28/11: «hay que darle un sistema que no dependa
-- de su memoria ni de sus apuntes»). En «Revisar las N facturas», «Corregir» sustituye a «Hay un error»: cada línea se
-- corrige y la factura cambia al momento (lo pinta la pantalla, src/modules/conta/gestoria/r22/correcciones.ts). Aquí,
-- solo lo que hace falta guardar y no existía:
--
--   1 · conta_factura_correccion (AÑADE): una fila por corrección de una línea (empresa, mes, cliente de Cegid, serie y
--       la clave de la línea, que es el cobro mandado: conta_cegid_incidencia.gc_cobro_id), con su tipo y lo corregido
--       (datos), quién y cuándo. Una viva por línea y tipo; corregir otra vez deshace la anterior, que queda guardada
--       (deshecho_*), y «Deshacer» la deshace sin borrarla. Los tipos:
--         · servicio: el servicio (concepto de Cegid con nombre propio), el mes del servicio y/o los trabajadores de una
--           línea de la gestión laboral (nombre e importe; la suma, la base de la línea al céntimo);
--         · no_se_factura: ya_facturado (con la factura en la que ya está) o no_es_cliente (con qué es);
--         · cliente: a quién se factura. Lo usa el PR 2; la función de hoy aún no lo acepta.
--   2 · conta_factura_correccion_guardar: guarda una corrección. Solo quien puede en la gestoría
--       (_conta_gestoria_puede), y solo sobre una línea mandada viva de ese cliente y esa serie.
--   3 · conta_factura_correccion_deshacer: «Deshacer».
--
-- Solo añade (una tabla y dos funciones nuevas; se puede pasar dos veces). No toca la revisión, el visto bueno, los
-- suplidos, lo mandado a Cegid ni las facturas. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261129T0015_r22f_correcciones.down.sql

-- 1 · Las correcciones de cada línea
create table if not exists public.conta_factura_correccion (
  id               uuid primary key default gen_random_uuid(),
  account_id       uuid not null references public.accounts(id) on delete cascade,
  company_id       uuid not null references public.company(id) on delete cascade,
  mes              date not null check (mes = date_trunc('month', mes)::date),
  cliente          int not null check (cliente > 0),
  serie            text not null check (serie ~ '^[0-9A-Z]{1,5}$'),
  clave            text not null check (length(clave) between 1 and 200),
  tipo             text not null check (tipo in ('servicio', 'no_se_factura', 'cliente')),
  datos            jsonb not null check (jsonb_typeof(datos) = 'object'),
  quien            text,
  quien_id         uuid,
  at               timestamptz not null default now(),
  deshecho_por     text,
  deshecho_por_id  uuid,
  deshecho_at      timestamptz
);
create unique index if not exists conta_factura_correccion_viva on public.conta_factura_correccion (company_id, mes, serie, cliente, clave, tipo) where deshecho_at is null;
create index if not exists conta_factura_correccion_empresa on public.conta_factura_correccion (company_id, mes);
comment on table public.conta_factura_correccion is
  'R22f · Lo corregido en cada línea de las facturas de QBO, en «Revisar las N facturas» («Corregir»): el servicio o el mes (y los trabajadores de la laboral), o que no se factura (ya facturado o no es de un cliente), quién y cuándo. La línea es el cobro mandado (conta_cegid_incidencia.gc_cobro_id). Una viva por línea y tipo; la anterior queda deshecha.';
alter table public.conta_factura_correccion enable row level security;
drop policy if exists conta_factura_correccion_leer on public.conta_factura_correccion;
create policy conta_factura_correccion_leer on public.conta_factura_correccion for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_factura_correccion from anon;
grant select on public.conta_factura_correccion to authenticated;
grant all on public.conta_factura_correccion to service_role;

-- 2 · Guardar una corrección
create or replace function public.conta_factura_correccion_guardar(p_company uuid, p_mes date, p_serie text, p_cliente int, p_clave text, p_tipo text, p_datos jsonb)
returns jsonb language plpgsql security definer set search_path = public as $guardar$
declare
  v_cuenta uuid := public._conta_gestoria_puede(p_company);
  v_s text := nullif(upper(trim(coalesce(p_serie, ''))), '');
  v_k text := nullif(trim(coalesce(p_clave, '')), '');
  v_base numeric;
  v_d jsonb := '{}'::jsonb;
  v_concepto text; v_mesv text; v_t jsonb; v_suma numeric := 0; v_n int := 0; v_nombre text; v_imp numeric;
  v_motivo text; v_factura text; v_frase text;
  v_id uuid;
  v_dicho text;
begin
  if p_mes is null or p_mes <> date_trunc('month', p_mes)::date then raise exception 'El mes va como el día 1 del mes.' using errcode = '22023'; end if;
  if v_s is null or v_s !~ '^[0-9A-Z]{1,5}$' then raise exception 'Falta la serie.' using errcode = '22023'; end if;
  if coalesce(p_cliente, 0) <= 0 then raise exception 'Falta el cliente de la factura.' using errcode = '22023'; end if;
  if v_k is null then raise exception 'Falta la línea de la factura.' using errcode = '22023'; end if;
  if p_tipo is null or p_tipo not in ('servicio', 'no_se_factura') then raise exception 'Esa corrección no existe.' using errcode = '22023'; end if;
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then raise exception 'Falta lo corregido.' using errcode = '22023'; end if;
  -- La línea: el cobro mandado vivo de ese cliente y esa serie, del mes de la factura.
  select i.base into v_base from public.conta_cegid_incidencia i
   where i.company_id = p_company and i.gc_cobro_id = v_k and i.cliente = p_cliente and upper(trim(i.serie)) = v_s
     and i.mes = to_char(p_mes, 'YYYY-MM') and i.estado in ('mandando', 'mandada', 'facturada');
  if not found then raise exception 'Esa línea no está entre lo mandado del cliente % en la serie % de este mes.', p_cliente, v_s using errcode = 'P0002'; end if;

  if p_tipo = 'servicio' then
    v_concepto := nullif(trim(coalesce(p_datos->>'concepto', '')), '');
    v_mesv := nullif(trim(coalesce(p_datos->>'mes', '')), '');
    if v_concepto is not null then
      if v_concepto !~ '^[0-9]{1,6}$' then raise exception 'El servicio no es un concepto de Cegid.' using errcode = '22023'; end if;
      v_d := v_d || jsonb_build_object('concepto', v_concepto);
    end if;
    if v_mesv is not null then
      if v_mesv !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes del servicio va como AAAA-MM.' using errcode = '22023'; end if;
      if to_date(v_mesv || '-01', 'YYYY-MM-DD') > p_mes or to_date(v_mesv || '-01', 'YYYY-MM-DD') < (p_mes - interval '24 months')::date then
        raise exception 'El mes del servicio tiene que ser de los dos años de antes de la factura, como mucho el de la factura.' using errcode = '22023';
      end if;
      v_d := v_d || jsonb_build_object('mes', v_mesv);
    end if;
    if p_datos ? 'trabajadores' and jsonb_typeof(p_datos->'trabajadores') = 'array' and jsonb_array_length(p_datos->'trabajadores') > 0 then
      for v_t in select * from jsonb_array_elements(p_datos->'trabajadores') loop
        v_nombre := nullif(regexp_replace(trim(coalesce(v_t->>'nombre', '')), '\s+', ' ', 'g'), '');
        if v_nombre is null then raise exception 'Escribe el nombre de cada trabajador.' using errcode = '22023'; end if;
        if length(v_nombre) > 80 then raise exception 'El nombre de un trabajador es demasiado largo: como mucho 80 letras.' using errcode = '22023'; end if;
        begin v_imp := (v_t->>'importe')::numeric; exception when others then v_imp := null; end;
        if v_imp is null or v_imp <= 0 or v_imp <> round(v_imp, 2) then raise exception 'El importe de % va en euros, de más de 0 y con dos decimales.', v_nombre using errcode = '22023'; end if;
        v_suma := v_suma + v_imp; v_n := v_n + 1;
        if v_n > 50 then raise exception 'Como mucho 50 trabajadores en una línea.' using errcode = '22023'; end if;
      end loop;
      if v_base is null or v_suma <> v_base then
        raise exception 'Los trabajadores suman %, y la línea es de % (sin IVA): tienen que sumar lo mismo.', public._conta_gestoria_euros(v_suma), public._conta_gestoria_euros(coalesce(v_base, 0)) using errcode = '22023';
      end if;
      v_d := v_d || jsonb_build_object('trabajadores', (select jsonb_agg(jsonb_build_object('nombre', regexp_replace(trim(x->>'nombre'), '\s+', ' ', 'g'), 'importe', round((x->>'importe')::numeric, 2)))
        from jsonb_array_elements(p_datos->'trabajadores') x));
    end if;
    if v_d = '{}'::jsonb then raise exception 'No has cambiado nada: elige el servicio, el mes o los trabajadores.' using errcode = '22023'; end if;
    v_dicho := format('Apuntada la corrección de la línea en la factura del cliente %s.', p_cliente);
  else
    v_motivo := p_datos->>'motivo';
    if v_motivo = 'ya_facturado' then
      v_factura := nullif(trim(coalesce(p_datos->>'factura', '')), '');
      if v_factura is null then raise exception 'Escribe en qué factura está ya (por ejemplo 2026/1/0412).' using errcode = '22023'; end if;
      if length(v_factura) > 30 then raise exception 'El número de la factura es demasiado largo: como mucho 30 letras.' using errcode = '22023'; end if;
      v_d := jsonb_build_object('motivo', v_motivo, 'factura', v_factura);
      v_dicho := format('Apuntado: la línea no se factura, ya está en la %s. Sale de la factura del cliente %s.', v_factura, p_cliente);
    elsif v_motivo = 'no_es_cliente' then
      v_frase := nullif(regexp_replace(trim(coalesce(p_datos->>'frase', '')), '\s+', ' ', 'g'), '');
      if v_frase is null then raise exception 'Escribe en una frase qué es este cobro.' using errcode = '22023'; end if;
      if length(v_frase) > 200 then raise exception 'La frase es demasiado larga: como mucho 200 letras.' using errcode = '22023'; end if;
      v_d := jsonb_build_object('motivo', v_motivo, 'frase', v_frase);
      v_dicho := format('Apuntado: la línea no se factura, no es de un cliente («%s»). Sale de la factura del cliente %s.', v_frase, p_cliente);
    else
      raise exception 'Di por qué no se factura: ya estaba facturado o no es de un cliente.' using errcode = '22023';
    end if;
  end if;

  update public.conta_factura_correccion set deshecho_por = public.conta_nombre_actor(), deshecho_por_id = auth.uid(), deshecho_at = now()
   where company_id = p_company and mes = p_mes and serie = v_s and cliente = p_cliente and clave = v_k and tipo = p_tipo and deshecho_at is null;
  insert into public.conta_factura_correccion (account_id, company_id, mes, cliente, serie, clave, tipo, datos, quien, quien_id)
  values (v_cuenta, p_company, p_mes, p_cliente, v_s, v_k, p_tipo, v_d, public.conta_nombre_actor(), auth.uid())
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'frase', v_dicho);
end $guardar$;
comment on function public.conta_factura_correccion_guardar(uuid, date, text, int, text, text, jsonb) is
  'R22f · «Corregir» una línea de una factura de QBO: el servicio o el mes (y los trabajadores de la laboral, que suman la base al céntimo), o que no se factura (ya facturado, con la factura; o no es de un cliente, con qué es). Una viva por línea y tipo; la anterior queda deshecha. Solo quien puede en la gestoría.';

-- 3 · «Deshacer»
create or replace function public.conta_factura_correccion_deshacer(p_company uuid, p_mes date, p_serie text, p_cliente int, p_clave text, p_tipo text)
returns jsonb language plpgsql security definer set search_path = public as $deshacer$
declare
  v_s text := nullif(upper(trim(coalesce(p_serie, ''))), '');
  v_k text := nullif(trim(coalesce(p_clave, '')), '');
  v_n int;
begin
  perform public._conta_gestoria_puede(p_company);
  if p_mes is null or p_mes <> date_trunc('month', p_mes)::date then raise exception 'El mes va como el día 1 del mes.' using errcode = '22023'; end if;
  if v_s is null or v_k is null or coalesce(p_cliente, 0) <= 0 then raise exception 'Faltan la serie, el cliente o la línea.' using errcode = '22023'; end if;
  if p_tipo is null or p_tipo not in ('servicio', 'no_se_factura', 'cliente') then raise exception 'Esa corrección no existe.' using errcode = '22023'; end if;
  update public.conta_factura_correccion set deshecho_por = public.conta_nombre_actor(), deshecho_por_id = auth.uid(), deshecho_at = now()
   where company_id = p_company and mes = p_mes and serie = v_s and cliente = p_cliente and clave = v_k and tipo = p_tipo and deshecho_at is null;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'Esa línea no tiene esa corrección.' using errcode = 'P0002'; end if;
  return jsonb_build_object('frase', case p_tipo
    when 'no_se_factura' then format('Deshecho: la línea vuelve a la factura del cliente %s.', p_cliente)
    else format('Deshecha la corrección: la línea vuelve a salir como viene en la factura del cliente %s.', p_cliente) end);
end $deshacer$;
comment on function public.conta_factura_correccion_deshacer(uuid, date, text, int, text, text) is
  'R22f · «Deshacer» una corrección de una línea de una factura de QBO: queda deshecha (no se borra). Solo quien puede en la gestoría.';

revoke all on function public.conta_factura_correccion_guardar(uuid, date, text, int, text, text, jsonb) from public, anon;
revoke all on function public.conta_factura_correccion_deshacer(uuid, date, text, int, text, text) from public, anon;
grant execute on function public.conta_factura_correccion_guardar(uuid, date, text, int, text, text, jsonb) to authenticated;
grant execute on function public.conta_factura_correccion_deshacer(uuid, date, text, int, text, text) to authenticated;
