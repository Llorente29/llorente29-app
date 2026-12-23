-- supabase/migrations/20261224T0600_e3x0ma_ren3_mesa_de_rentas.sql
--
-- cambia: public.conta_renta_pasar_libros(uuid,uuid,integer,jsonb) · prueba: supabase/staging/sql/20261224_ren3_mesa_de_rentas_prueba.sql
-- cambia: public.conta_renta_declaracion · prueba: supabase/staging/sql/20261224_ren3_mesa_de_rentas_prueba.sql
-- cambia: public.conta_renta_persona · prueba: supabase/staging/sql/20261224_ren3_mesa_de_rentas_prueba.sql
-- cambia: public.conta_renta_dato · prueba: supabase/staging/sql/20261224_ren3_mesa_de_rentas_prueba.sql
-- cambia: public.conta_renta_dato_cambio · prueba: supabase/staging/sql/20261224_ren3_mesa_de_rentas_prueba.sql
-- cambia: public.conta_renta_inmueble · prueba: supabase/staging/sql/20261224_ren3_mesa_de_rentas_prueba.sql
-- cambia: public.conta_renta_valor_operacion · prueba: supabase/staging/sql/20261224_ren3_mesa_de_rentas_prueba.sql
-- cambia: public.conta_renta_arrastre · prueba: supabase/staging/sql/20261224_ren3_mesa_de_rentas_prueba.sql
-- cambia: public.conta_renta_calculo · prueba: supabase/staging/sql/20261224_ren3_mesa_de_rentas_prueba.sql
-- cambia: public.conta_renta_caso_prueba · prueba: supabase/staging/sql/20261224_ren3_mesa_de_rentas_prueba.sql
--
-- REN3 · LA MESA DE RENTAS (Julio, 23/12: «Todas en Sumied, Renta WEB de apoyo»; plan de Renta para abril de 2027, entrega 1).
--   1. QUIÉN ENTRA: el administrador del CRM y quien tenga el área «Renta» en Equipo. Una política restrictiva en cada tabla conta_renta_*
--      de cuenta, que se suma a las que ya hay (cuenta y permisos de ERP10). Nadie más lee ni escribe una renta.
--   2. ABRIR: conta_renta_abrir, de uno o de muchos clientes. Cada declaración nace con su declarante y su ficha del CRM en el embudo «Renta»
--      (tipo de ficha «renta», del módulo). La lleva quien tenga el área Renta de ese cliente; si no hay nadie, queda sin responsable.
--      En bloque no avisa a nadie ni reparte por colas (origen «importacion»). Repetirlo no abre otra. conta_renta_quitar lo deshace.
--   3. LEER: conta_renta_lista, conta_renta_candidatos, conta_renta_ejercicios y conta_renta_puedo.
--   4. LA FAMILIA: conta_renta_familia_guardar. EL PASO: conta_renta_mover; «Presentada» pide fecha y resultado y sella el estado fiscal.
--   5. conta_renta_pasar_libros (REN2) sigue valiendo para quien lleva los libros: pasa a «security definer» con sus comprobaciones escritas.
-- En la ficha del CRM no se guarda ningún importe ni dato fiscal: solo el nombre, el ejercicio y el paso.
-- No cambia ninguna fila. Nada en el camino del pedido; no toca facturación ni cobros. No manda nada a ningún cliente.
-- Vuelta atrás: supabase/vuelta-atras/20261224T0600_e3x0ma_ren3_mesa_de_rentas.down.sql

select public._respaldar_funcion('public.conta_renta_pasar_libros(uuid,uuid,integer,jsonb)', '20261224T0600_e3x0ma_ren3_mesa_de_rentas');

-- ── 1 · Quién entra ──
create or replace function public._conta_renta_cuentas() returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(a.id), '{}'::uuid[])
    from unnest(public.current_user_account_ids()) a(id)
   where auth.uid() is not null and public._acc_lee_tabla('conta_renta_declaracion')
     and (public._conta_crm_admin_de(a.id)
          or exists (select 1 from public.conta_crm_persona p
                       join public.conta_crm_persona_area x on x.persona_id = p.id and x.account_id = p.account_id and x.area = 'renta'
                      where p.account_id = a.id and p.user_id = auth.uid() and p.baja_at is null))
$$;
comment on function public._conta_renta_cuentas() is 'REN3 · Las cuentas en las que quien llama lleva Renta: administrador del CRM o área «Renta» en Equipo.';

create or replace function public.conta_renta_puedo(p_cuenta uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(p_cuenta = any (public._conta_renta_cuentas()), false)
$$;

drop policy if exists renta_quien on public.conta_renta_declaracion;
create policy renta_quien on public.conta_renta_declaracion as restrictive for all to authenticated
  using (account_id = any ((select public._conta_renta_cuentas())::uuid[])) with check (account_id = any ((select public._conta_renta_cuentas())::uuid[]));
drop policy if exists renta_quien on public.conta_renta_persona;
create policy renta_quien on public.conta_renta_persona as restrictive for all to authenticated
  using (account_id = any ((select public._conta_renta_cuentas())::uuid[])) with check (account_id = any ((select public._conta_renta_cuentas())::uuid[]));
drop policy if exists renta_quien on public.conta_renta_dato;
create policy renta_quien on public.conta_renta_dato as restrictive for all to authenticated
  using (account_id = any ((select public._conta_renta_cuentas())::uuid[])) with check (account_id = any ((select public._conta_renta_cuentas())::uuid[]));
drop policy if exists renta_quien on public.conta_renta_dato_cambio;
create policy renta_quien on public.conta_renta_dato_cambio as restrictive for all to authenticated
  using (account_id = any ((select public._conta_renta_cuentas())::uuid[])) with check (account_id = any ((select public._conta_renta_cuentas())::uuid[]));
drop policy if exists renta_quien on public.conta_renta_inmueble;
create policy renta_quien on public.conta_renta_inmueble as restrictive for all to authenticated
  using (account_id = any ((select public._conta_renta_cuentas())::uuid[])) with check (account_id = any ((select public._conta_renta_cuentas())::uuid[]));
drop policy if exists renta_quien on public.conta_renta_valor_operacion;
create policy renta_quien on public.conta_renta_valor_operacion as restrictive for all to authenticated
  using (account_id = any ((select public._conta_renta_cuentas())::uuid[])) with check (account_id = any ((select public._conta_renta_cuentas())::uuid[]));
drop policy if exists renta_quien on public.conta_renta_arrastre;
create policy renta_quien on public.conta_renta_arrastre as restrictive for all to authenticated
  using (account_id = any ((select public._conta_renta_cuentas())::uuid[])) with check (account_id = any ((select public._conta_renta_cuentas())::uuid[]));
drop policy if exists renta_quien on public.conta_renta_calculo;
create policy renta_quien on public.conta_renta_calculo as restrictive for all to authenticated
  using (account_id = any ((select public._conta_renta_cuentas())::uuid[])) with check (account_id = any ((select public._conta_renta_cuentas())::uuid[]));
drop policy if exists renta_quien on public.conta_renta_caso_prueba;
create policy renta_quien on public.conta_renta_caso_prueba as restrictive for all to authenticated
  using (account_id = any ((select public._conta_renta_cuentas())::uuid[])) with check (account_id = any ((select public._conta_renta_cuentas())::uuid[]));

create or replace function public._conta_renta_exigir(p_cuenta uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.conta_renta_puedo(p_cuenta) then
    raise exception 'RENTA · no llevas Renta en este despacho. Te lo puede dar un administrador en CRM › Equipo, con el área «Renta».' using errcode = '42501';
  end if;
end $$;

-- ── 2 · Abrir ──
-- El declarante y la ficha del CRM de una declaración, si le faltan. Crea el embudo de Renta de la cuenta la primera vez.
create or replace function public._conta_renta_montar(p_declaracion uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  d public.conta_renta_declaracion; v_nombre text; v_nif text; v_obj uuid; v_emb uuid; v_paso uuid; v_quien uuid; v_reg uuid; v_antes text;
begin
  select * into d from public.conta_renta_declaracion where id = p_declaracion for update;
  if d.id is null then return; end if;
  select nullif(btrim(p.name), ''), p.tax_id into v_nombre, v_nif from public.party p where p.id = d.titular_party_id and p.account_id = d.account_id;
  if not exists (select 1 from public.conta_renta_persona x where x.declaracion_id = d.id and x.papel = 'declarante') then
    insert into public.conta_renta_persona (account_id, declaracion_id, papel, party_id, nombre) values (d.account_id, d.id, 'declarante', d.titular_party_id, left(v_nombre, 200));
  end if;
  if d.crm_registro_id is not null then
    -- Si alguien quitó la ficha desde el CRM, vuelve: una renta abierta no se queda sin sitio en la mesa.
    update public.conta_crm_registro set archivado_at = null where id = d.crm_registro_id and archivado_at is not null;
    return;
  end if;

  insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural, modulo, icono)
  values (d.account_id, 'renta', 'Renta', 'Rentas', 'renta', 'file-text') on conflict (account_id, clave) do nothing;
  select o.id into v_obj from public.conta_crm_objeto o where o.account_id = d.account_id and o.clave = 'renta';
  insert into public.conta_crm_embudo (account_id, objeto_id, clave, nombre) values (d.account_id, v_obj, 'renta', 'Renta')
  on conflict (objeto_id, clave) do nothing returning id into v_emb;
  if v_emb is not null then
    insert into public.conta_crm_paso (account_id, embudo_id, clave, nombre, orden, dias_max, cierre) values
      (d.account_id, v_emb, 'por_pedir', 'Por pedir', 10, 15, null),
      (d.account_id, v_emb, 'pedidos', 'Papeles pedidos', 20, 10, null),
      (d.account_id, v_emb, 'preparar', 'En preparación', 30, 7, null),
      (d.account_id, v_emb, 'aprobar', 'Por aprobar el cliente', 40, 5, null),
      (d.account_id, v_emb, 'presentar', 'Por presentar', 50, 3, null),
      (d.account_id, v_emb, 'presentada', 'Presentada', 60, null, 'ganado'),
      (d.account_id, v_emb, 'no_se_hace', 'No la hacemos', 70, null, 'perdido');
  else
    select e.id into v_emb from public.conta_crm_embudo e where e.objeto_id = v_obj and e.clave = 'renta';
  end if;
  select s.id into v_paso from public.conta_crm_paso s
   where s.embudo_id = v_emb and s.archivado_at is null and (s.clave = 'presentada') = (d.estado in ('presentada', 'rectificada'))
   order by s.orden limit 1;
  select r.user_id into v_quien from public.conta_crm_cliente_responsable r
   where r.account_id = d.account_id and r.party_id = d.titular_party_id and r.area = 'renta' and r.estado = 'vigente' limit 1;
  v_antes := current_setting('conta_crm.origen', true);
  perform set_config('conta_crm.origen', 'modulo', true);
  insert into public.conta_crm_registro (account_id, objeto_id, embudo_id, paso_id, titulo, nif, origen, responsable_id, party_id, datos)
  values (d.account_id, v_obj, v_emb, v_paso, left(coalesce(v_nombre, 'Sin nombre'), 180) || ' · Renta ' || d.ejercicio, v_nif, 'importacion', v_quien, d.titular_party_id,
          jsonb_build_object('ejercicio', d.ejercicio)) returning id into v_reg;
  perform set_config('conta_crm.origen', coalesce(v_antes, ''), true);
  update public.conta_renta_declaracion set crm_registro_id = v_reg where id = d.id;
end $$;

-- Una sociedad no hace la renta: las letras de las personas jurídicas y entidades.
create or replace function public._conta_renta_es_sociedad(p_nif text) returns boolean
language sql immutable set search_path = public as $$
  select coalesce(upper(regexp_replace(p_nif, '[^0-9A-Za-z]', '', 'g')) ~ '^(ES)?[ABCDEFGHJNPQRSUVW][0-9]{7}[0-9A-J]$', false)
$$;

create or replace function public.conta_renta_abrir(p_cuenta uuid, p_ejercicio integer, p_clientes uuid[]) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  c uuid; v_nif text; v_nombre text; v_id uuid; v_abiertas uuid[] := '{}'; v_estaban integer := 0; v_no jsonb := '[]'::jsonb;
begin
  perform public._conta_renta_exigir(p_cuenta);
  if p_ejercicio is null or p_ejercicio not between 2020 and extract(year from now() at time zone 'Europe/Madrid')::integer then
    raise exception 'RENTA · ese ejercicio no se puede abrir.' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_clientes), 0) = 0 then raise exception 'RENTA · elige al menos un cliente.' using errcode = '22023'; end if;
  if cardinality(p_clientes) > 1000 then raise exception 'RENTA · como mucho 1.000 de una vez.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('ren3:' || p_cuenta::text, 0));
  for c in select distinct x from unnest(p_clientes) x where x is not null loop
    select p.name, p.tax_id into v_nombre, v_nif from public.party p where p.id = c and p.account_id = p_cuenta;
    if not found then raise exception 'RENTA · uno de los clientes no es de este despacho.' using errcode = '42501'; end if;
    if public._conta_renta_es_sociedad(v_nif) then
      v_no := v_no || jsonb_build_object('cliente', c, 'nombre', v_nombre, 'porque', 'es una sociedad'); continue;
    end if;
    select d.id into v_id from public.conta_renta_declaracion d where d.account_id = p_cuenta and d.titular_party_id = c and d.ejercicio = p_ejercicio
     order by d.creado_at desc limit 1;
    if v_id is not null then
      v_estaban := v_estaban + 1;
    else
      insert into public.conta_renta_declaracion (account_id, ejercicio, titular_party_id) values (p_cuenta, p_ejercicio, c) returning id into v_id;
      v_abiertas := v_abiertas || v_id;
    end if;
    perform public._conta_renta_montar(v_id);
  end loop;
  return jsonb_build_object('abiertas', to_jsonb(v_abiertas), 'ya_estaban', v_estaban, 'no', v_no);
end $$;

-- Quita rentas abiertas por error: solo si nadie ha metido nada en ellas. Su ficha del CRM se archiva (se recupera 30 días).
create or replace function public.conta_renta_quitar(p_cuenta uuid, p_declaraciones uuid[]) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare d record; v_n integer := 0;
begin
  perform public._conta_renta_exigir(p_cuenta);
  for d in select x.id, x.estado, x.crm_registro_id, coalesce(p.name, 'sin nombre') nombre from public.conta_renta_declaracion x
             left join public.party p on p.id = x.titular_party_id and p.account_id = x.account_id
            where x.account_id = p_cuenta and x.id = any (p_declaraciones) for update of x loop
    if d.estado in ('presentada', 'rectificada') or exists (select 1 from public.conta_renta_dato z where z.declaracion_id = d.id)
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

-- ── 3 · Leer ──
create or replace function public.conta_renta_lista(p_cuenta uuid, p_ejercicio integer)
returns table (id uuid, estado text, modalidad text, titular_party_id uuid, quien text, conyuge text, hijos integer, mayores integer, comunidad text,
               registro_id uuid, paso_id uuid, paso_desde timestamptz, responsable_id uuid, datos integer, resultado_cents bigint, calculado_at timestamptz,
               presentada_at timestamptz, justificante text, creado_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform public._conta_renta_exigir(p_cuenta);
  return query
    select d.id, d.estado, d.modalidad, d.titular_party_id, coalesce(nullif(btrim(t.nombre), ''), nullif(btrim(p.name), '')), nullif(btrim(y.nombre), ''),
           coalesce(f.hijos, 0), coalesce(f.mayores, 0), t.datos ->> 'comunidad',
           r.id, r.paso_id, r.paso_desde, r.responsable_id, coalesce(n.datos, 0), d.resultado_cents, k.calculado_at, d.presentada_at, d.justificante, d.creado_at
      from public.conta_renta_declaracion d
      left join public.party p on p.id = d.titular_party_id and p.account_id = d.account_id
      left join public.conta_crm_registro r on r.id = d.crm_registro_id and r.archivado_at is null
      left join lateral (select x.nombre, x.datos from public.conta_renta_persona x where x.declaracion_id = d.id and x.papel = 'declarante' order by x.orden, x.creado_at limit 1) t on true
      left join lateral (select x.nombre from public.conta_renta_persona x where x.declaracion_id = d.id and x.papel = 'conyuge' order by x.orden, x.creado_at limit 1) y on true
      left join lateral (select count(*) filter (where x.papel = 'descendiente')::integer hijos, count(*) filter (where x.papel = 'ascendiente')::integer mayores
                           from public.conta_renta_persona x where x.declaracion_id = d.id) f on true
      left join lateral (select count(*)::integer datos from public.conta_renta_dato x where x.declaracion_id = d.id) n on true
      left join lateral (select max(x.calculado_at) calculado_at from public.conta_renta_calculo x where x.declaracion_id = d.id) k on true
     where d.account_id = p_cuenta and d.ejercicio = p_ejercicio
     order by d.creado_at, d.id;
end $$;

create or replace function public.conta_renta_ejercicios(p_cuenta uuid) returns table (ejercicio integer, n integer)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform public._conta_renta_exigir(p_cuenta);
  return query select d.ejercicio, count(*)::integer from public.conta_renta_declaracion d where d.account_id = p_cuenta group by d.ejercicio order by d.ejercicio desc;
end $$;

-- Las personas del despacho a las que se les puede abrir la renta: todas las que son clientes (o socios y administradores con ficha) y no son
-- una sociedad, con lo que ayuda a elegir. «renta_erp10» es la marca de ERP10; «el_ano_antes», que se le abrió la del ejercicio anterior.
create or replace function public.conta_renta_candidatos(p_cuenta uuid, p_ejercicio integer)
returns table (cliente uuid, nombre text, nif text, activo boolean, solo_renta boolean, renta_erp10 boolean, autonomo boolean, socio boolean, el_ano_antes boolean,
               responsable_id uuid, abierta boolean)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform public._conta_renta_exigir(p_cuenta);
  return query
    with emp as (select e.party_id, bool_or(coalesce(e.erp10 ->> 'renta', '') = 'true') renta, bool_or(e.company_id is not null) empresa
                   from public.conta_despacho_empresa e where e.account_id = p_cuenta and e.party_id is not null group by 1),
    soc as (select distinct r.con_party party_id from public.conta_crm_relacion r
             where r.account_id = p_cuenta and r.con_party is not null and r.estado = 'confirmada' and r.borrado_at is null
               and r.papel in ('administrador', 'socio', 'admin_socio', 'conyuge', 'familiar')),
    est as (select s.party_id, s.estado, s.solo_renta from public.conta_crm_cliente_estado s where s.account_id = p_cuenta)
    select p.id, btrim(p.name), p.tax_id, coalesce(est.estado = 'activo', false), coalesce(est.solo_renta, false), coalesce(emp.renta, false),
           coalesce(emp.empresa, false), soc.party_id is not null,
           exists (select 1 from public.conta_renta_declaracion d where d.account_id = p_cuenta and d.titular_party_id = p.id and d.ejercicio = p_ejercicio - 1),
           (select r.user_id from public.conta_crm_cliente_responsable r where r.account_id = p_cuenta and r.party_id = p.id and r.area = 'renta' and r.estado = 'vigente' limit 1),
           exists (select 1 from public.conta_renta_declaracion d where d.account_id = p_cuenta and d.titular_party_id = p.id and d.ejercicio = p_ejercicio)
      from public.party p
      left join est on est.party_id = p.id left join emp on emp.party_id = p.id left join soc on soc.party_id = p.id
     where p.account_id = p_cuenta and p.archived_at is null and nullif(btrim(p.name), '') is not null
       and (est.party_id is not null or emp.party_id is not null or soc.party_id is not null)
       and not public._conta_renta_es_sociedad(p.tax_id)
     order by 2, 1;
end $$;

-- ── 4 · La familia y el paso ──
-- p_personas = [{"id"?, "papel", "nombre", "nacimiento"?, "fallecimiento"?, "discapacidad"?, "datos"?}]: la unidad familiar entera. Lo que no viene, se quita.
create or replace function public.conta_renta_familia_guardar(p_declaracion uuid, p_modalidad text, p_personas jsonb) returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  d public.conta_renta_declaracion; x jsonb; v_id uuid; v_ids uuid[] := '{}'; i integer := 0; v_nac date; v_fin date; v_dis integer; n integer;
begin
  select * into d from public.conta_renta_declaracion where id = p_declaracion for update;
  if d.id is null or not public.conta_renta_puedo(d.account_id) then raise exception 'RENTA · esta declaración no existe o no es de este despacho.' using errcode = '42501'; end if;
  if d.estado in ('presentada', 'rectificada') then raise exception 'RENTA · ya está presentada: no se cambia.' using errcode = '22023'; end if;
  if p_modalidad not in ('individual', 'conjunta') or p_modalidad is null then raise exception 'RENTA · elige individual o conjunta.' using errcode = '22023'; end if;
  if p_personas is null or jsonb_typeof(p_personas) <> 'array' or jsonb_array_length(p_personas) > 30 then raise exception 'RENTA · la familia no llega bien.' using errcode = '22023'; end if;
  if (select count(*) from jsonb_array_elements(p_personas) e where e ->> 'papel' = 'declarante') <> 1 then raise exception 'RENTA · tiene que haber un declarante, y solo uno.' using errcode = '22023'; end if;
  if (select count(*) from jsonb_array_elements(p_personas) e where e ->> 'papel' = 'conyuge') > 1 then raise exception 'RENTA · solo puede haber un cónyuge.' using errcode = '22023'; end if;
  if p_modalidad = 'conjunta' and not exists (select 1 from jsonb_array_elements(p_personas) e where e ->> 'papel' in ('conyuge', 'descendiente')) then
    raise exception 'RENTA · para la conjunta hace falta el cónyuge o un hijo.' using errcode = '22023';
  end if;
  for x in select e from jsonb_array_elements(p_personas) e loop
    i := i + 1;
    if coalesce(x ->> 'papel', '') not in ('declarante', 'conyuge', 'descendiente', 'ascendiente') then raise exception 'RENTA · falta decir quién es cada persona.' using errcode = '22023'; end if;
    if nullif(btrim(x ->> 'nombre'), '') is null then raise exception 'RENTA · a una persona de la familia le falta el nombre.' using errcode = '22023'; end if;
    v_nac := nullif(x ->> 'nacimiento', '')::date; v_fin := nullif(x ->> 'fallecimiento', '')::date; v_dis := nullif(x ->> 'discapacidad', '')::integer;
    if v_nac is not null and (v_nac < date '1900-01-01' or v_nac > make_date(d.ejercicio, 12, 31)) then
      raise exception 'RENTA · la fecha de nacimiento de % no vale para la renta de %.', btrim(x ->> 'nombre'), d.ejercicio using errcode = '22023';
    end if;
    if v_fin is not null and (v_fin < v_nac or v_fin < make_date(d.ejercicio, 1, 1)) then
      raise exception 'RENTA · la fecha de fallecimiento de % no vale para la renta de %.', btrim(x ->> 'nombre'), d.ejercicio using errcode = '22023';
    end if;
    v_id := nullif(x ->> 'id', '')::uuid;
    if v_id is null then
      insert into public.conta_renta_persona (account_id, declaracion_id, papel, party_id, nombre, fecha_nacimiento, fecha_fallecimiento, discapacidad, datos, orden)
      values (d.account_id, d.id, x ->> 'papel', case when x ->> 'papel' = 'declarante' then d.titular_party_id end, left(btrim(x ->> 'nombre'), 200), v_nac, v_fin, v_dis,
              coalesce(x -> 'datos', '{}'::jsonb), i) returning id into v_id;
    else
      update public.conta_renta_persona set papel = x ->> 'papel', nombre = left(btrim(x ->> 'nombre'), 200), fecha_nacimiento = v_nac, fecha_fallecimiento = v_fin,
             discapacidad = v_dis, datos = datos || coalesce(x -> 'datos', '{}'::jsonb), orden = i
       where id = v_id and declaracion_id = d.id and ((papel = 'declarante') = (x ->> 'papel' = 'declarante'));
      get diagnostics n = row_count;
      if n = 0 then raise exception 'RENTA · otra persona acaba de cambiar esta familia. Ábrela otra vez y repite el cambio.' using errcode = '40001'; end if;
    end if;
    v_ids := v_ids || v_id;
  end loop;
  if exists (select 1 from public.conta_renta_persona q where q.declaracion_id = d.id and not (q.id = any (v_ids))
               and (exists (select 1 from public.conta_renta_dato z where z.persona_id = q.id) or exists (select 1 from public.conta_renta_calculo z where z.persona_id = q.id))) then
    raise exception 'RENTA · una de las personas que quitas ya tiene datos en esta renta. Quita antes sus datos.' using errcode = '22023';
  end if;
  delete from public.conta_renta_persona q where q.declaracion_id = d.id and not (q.id = any (v_ids));
  update public.conta_renta_declaracion set modalidad = p_modalidad, estado = case when estado in ('calculada', 'revisada') then 'datos_completos' else estado end where id = d.id;
end $$;

-- El paso de la mesa. A «Presentada» se entra con el día y el resultado, y sella el estado fiscal; al salir de ella, se quita el sello.
create or replace function public.conta_renta_mover(p_declaracion uuid, p_paso uuid, p_dia date default null, p_resultado_cents bigint default null, p_justificante text default null)
returns void language plpgsql volatile security definer set search_path = public as $$
declare d public.conta_renta_declaracion; v_clave text; v_emb uuid;
begin
  select * into d from public.conta_renta_declaracion where id = p_declaracion for update;
  if d.id is null or not public.conta_renta_puedo(d.account_id) then raise exception 'RENTA · esta declaración no existe o no es de este despacho.' using errcode = '42501'; end if;
  perform public._conta_renta_montar(d.id);
  select * into d from public.conta_renta_declaracion where id = p_declaracion;
  select s.clave, s.embudo_id into v_clave, v_emb from public.conta_crm_paso s join public.conta_crm_registro r on r.id = d.crm_registro_id and r.embudo_id = s.embudo_id
   where s.id = p_paso and s.archivado_at is null;
  if v_clave is null then raise exception 'RENTA · ese paso no es del embudo de Renta.' using errcode = '22023'; end if;
  if v_clave = 'presentada' then
    if p_dia is null or p_resultado_cents is null then raise exception 'RENTA · para darla por presentada hacen falta el día y el resultado.' using errcode = '22023'; end if;
    if p_dia > (now() at time zone 'Europe/Madrid')::date or p_dia <= make_date(d.ejercicio, 12, 31) then
      raise exception 'RENTA · el día de presentación no vale para la renta de %.', d.ejercicio using errcode = '22023';
    end if;
    update public.conta_renta_declaracion set estado = 'presentada', resultado_cents = p_resultado_cents, justificante = nullif(btrim(p_justificante), ''),
           presentada_at = (p_dia + time '12:00') at time zone 'Europe/Madrid' where id = d.id;
  elsif d.estado in ('presentada', 'rectificada') then
    update public.conta_renta_declaracion set resultado_cents = null, justificante = null, presentada_at = null,
           estado = case when exists (select 1 from public.conta_renta_calculo z where z.declaracion_id = d.id) then 'revisada' else 'borrador' end where id = d.id;
  end if;
  update public.conta_crm_registro set paso_id = p_paso where id = d.crm_registro_id and paso_id is distinct from p_paso;
end $$;

-- Quién la lleva. Quien lleva Renta puede cambiarlo aunque su papel en el CRM sea menor.
create or replace function public.conta_renta_responsable(p_declaracion uuid, p_quien uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
declare d public.conta_renta_declaracion;
begin
  select * into d from public.conta_renta_declaracion where id = p_declaracion;
  if d.id is null or not public.conta_renta_puedo(d.account_id) then raise exception 'RENTA · esta declaración no existe o no es de este despacho.' using errcode = '42501'; end if;
  if p_quien is not null and not public._conta_crm_usuario_activo(d.account_id, p_quien) then raise exception 'RENTA · esa persona no está activa en el despacho.' using errcode = '22023'; end if;
  perform public._conta_renta_montar(d.id);
  select * into d from public.conta_renta_declaracion where id = p_declaracion;
  update public.conta_crm_registro set responsable_id = p_quien where id = d.crm_registro_id;
end $$;

-- ── 5 · Los libros de un autónomo, a su declaración (REN2), también para quien no lleva Renta ──
create or replace function public.conta_renta_pasar_libros(p_cuenta uuid, p_company uuid, p_ejercicio integer, p_actividades jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_party uuid; v_decl uuid; v_estado text; v_creada boolean := false;
  v_act jsonb; v_cas record; v_n integer := 0; v_borrados integer; v_ref text;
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
                            'actividades', jsonb_array_length(p_actividades));
end $$;

revoke all on function public._conta_renta_montar(uuid), public._conta_renta_exigir(uuid), public._conta_renta_es_sociedad(text) from public, anon, authenticated;
revoke all on function public._conta_renta_cuentas(), public.conta_renta_puedo(uuid), public.conta_renta_abrir(uuid, integer, uuid[]), public.conta_renta_quitar(uuid, uuid[]),
  public.conta_renta_lista(uuid, integer), public.conta_renta_ejercicios(uuid), public.conta_renta_candidatos(uuid, integer),
  public.conta_renta_familia_guardar(uuid, text, jsonb), public.conta_renta_mover(uuid, uuid, date, bigint, text), public.conta_renta_responsable(uuid, uuid) from public, anon;
grant execute on function public._conta_renta_cuentas(), public.conta_renta_puedo(uuid), public.conta_renta_abrir(uuid, integer, uuid[]), public.conta_renta_quitar(uuid, uuid[]),
  public.conta_renta_lista(uuid, integer), public.conta_renta_ejercicios(uuid), public.conta_renta_candidatos(uuid, integer),
  public.conta_renta_familia_guardar(uuid, text, jsonb), public.conta_renta_mover(uuid, uuid, date, bigint, text), public.conta_renta_responsable(uuid, uuid) to authenticated, service_role;
