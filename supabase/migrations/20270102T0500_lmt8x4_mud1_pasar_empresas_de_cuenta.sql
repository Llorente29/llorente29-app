-- MUD1 · Pasar las empresas de una cuenta de Sumied a la cuenta del despacho que las lleva, con todo lo suyo, y poder deshacerlo.
--
--   · Julio, 2/01/2027: Frango, Piripiri España y Prosperidad son tres empresas independientes de un grupo y están en una cuenta aparte en la que solo entra él. Tienen que
--     estar en la del despacho, cada una con su contabilidad, como cualquier otro cliente. El grupo, solo para los informes conjuntos.
--   · Este fichero SOLO AÑADE: dos tablas de registro y las funciones. No mueve nada: eso lo hace el fichero que llame a la función (0510).
--   · Qué hace _conta_cuenta_pasar: cambia la cuenta de cada fila (la empresa, sus asientos, facturas, bancos, documentos y trabajadores conservan su identificador). Los
--     proveedores y clientes con el mismo N.I.F. que uno de la cuenta de destino pasan a ser ese, sin cambiarle los datos. Apunta cada fila y cómo estaba.
--   · No cambia ningún importe, fecha, número ni subcuenta: lo compara antes y después, y falla entera si algo no es igual.
--   · La huella de cada asiento lleva dentro su tercero. Si cambia el tercero, la cadena se vuelve a encadenar desde ahí con la función de siempre.
--   · Los PDF no se mueven de sitio: quien puede ver la cuenta de destino puede leer la carpeta de la de origen (la política, en la 0510).
--   · La bandeja de documentos exige que la ruta del PDF empiece por su cuenta. Sigue igual para todas, salvo para las que han pasado de cuenta, que además valen con la de origen.
-- cambia: public.document_inbox · prueba: supabase/staging/sql/20270102_lmt8x4_mud1_pasar_empresas_de_cuenta_prueba.sql
-- Solo el servidor. Vuelta atrás: supabase/vuelta-atras/20270102T0500_lmt8x4_mud1_pasar_empresas_de_cuenta.down.sql
set local lock_timeout = '5s';

create table if not exists public.conta_mudanza (
  id uuid primary key default gen_random_uuid(),
  de uuid not null references public.accounts(id),
  a uuid not null references public.accounts(id),
  empresas uuid[] not null,
  ya_estaban text[] not null default '{}',
  resumen jsonb not null default '{}'::jsonb,
  por text not null,
  hecha_en timestamptz not null default now(),
  deshecha_en timestamptz,
  check (de <> a)
);
comment on table public.conta_mudanza is 'MUD1 · Cada vez que las empresas de una cuenta pasan a la de su despacho. Con ella se leen los PDF que siguen en la carpeta de la cuenta de origen.';
create table if not exists public.conta_mudanza_fila (
  mudanza_id uuid not null references public.conta_mudanza(id) on delete cascade,
  n bigint generated always as identity,
  tabla text not null,
  clave jsonb not null,
  antes jsonb not null,
  primary key (mudanza_id, n)
);
comment on table public.conta_mudanza_fila is 'MUD1 · Cada fila cambiada al pasar de cuenta: su clave y lo que valía. Solo para deshacerlo.';
alter table public.conta_mudanza enable row level security;
alter table public.conta_mudanza_fila enable row level security;
revoke all on public.conta_mudanza, public.conta_mudanza_fila from public, anon, authenticated;
grant select on public.conta_mudanza, public.conta_mudanza_fila to service_role;

/* Las columnas de la clave de una tabla. */
create or replace function public._conta_mud_clave(p_tabla text) returns text[] language sql stable set search_path = public as $$
  select array_agg(a.attname::text order by a.attnum) from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey::int2[])
   where i.indrelid = format('public.%I', p_tabla)::regclass and i.indisprimary
$$;

/* Cambia filas y apunta cómo estaban. p_pone: «col = expresión, …» sobre t; p_cols: las columnas que cambian; p_desde: « from … », con sus alias; p_donde: la condición. */
create or replace function public._conta_mud_cambiar(p_mudanza uuid, p_tabla text, p_cols text[], p_pone text, p_desde text, p_donde text) returns bigint
language plpgsql set search_path = public as $$
declare v_pk text[] := public._conta_mud_clave(p_tabla); v_n bigint; v_antes text; v_clave text; v_une text;
begin
  select string_agg(format('%L, t.%I', c, c), ', '), string_agg(format('t.%I = v.%I', c, c), ' and ') into v_clave, v_une from unnest(v_pk) c;
  select string_agg(format('%L, t.%I', c, c), ', ') into v_antes from unnest(p_cols) c;
  if v_pk is null then
    execute format('select count(*) from public.%I t %s where %s', p_tabla, replace(p_desde, 'from ', ', '), p_donde) into v_n;
    if v_n > 0 then raise exception 'MUD1: % tiene % filas que pasar y no tiene clave con la que apuntarlas.', p_tabla, v_n; end if;
    return 0;
  end if;
  -- Primero se apunta lo que vale; después se cambia, lo mismo que se ha apuntado.
  execute format('insert into public.conta_mudanza_fila (mudanza_id, tabla, clave, antes) select %L, %L, jsonb_build_object(%s), jsonb_build_object(%s) from public.%I t %s where %s',
                 p_mudanza, p_tabla, v_clave, v_antes, p_tabla, replace(p_desde, 'from ', ', '), p_donde);
  get diagnostics v_n = row_count;
  if v_n > 0 then execute format('update public.%I t set %s %s where %s', p_tabla, p_pone, p_desde, p_donde); end if;
  return v_n;
end $$;

/* Lo que no puede cambiar al pasar de cuenta, empresa a empresa. */
create or replace function public._conta_mud_foto(p_empresas uuid[]) returns jsonb language plpgsql stable set search_path = public as $$
declare v_e uuid; r jsonb := '{}'::jsonb;
begin
  foreach v_e in array p_empresas loop
    r := r || jsonb_build_object(v_e::text, jsonb_build_object(
      'asientos', (select count(*) from journal_entry where company_id = v_e),
      'asientos_md5', (select md5(coalesce(string_agg(md5((to_jsonb(j) - array['account_id', 'party_id', 'hash', 'prev_hash', 'updated_at'])::text), '' order by j.id), '')) from journal_entry j where j.company_id = v_e),
      'apuntes', (select count(*) from journal_line where company_id = v_e),
      'debe', (select coalesce(sum(debit), 0) from journal_line where company_id = v_e),
      'haber', (select coalesce(sum(credit), 0) from journal_line where company_id = v_e),
      'saldos_md5', (select md5(coalesce(string_agg(x.code || ':' || x.d || ':' || x.h, '|' order by x.code), '')) from (select a.code, sum(l.debit) d, sum(l.credit) h
          from journal_line l join company_account a on a.id = l.company_account_id where l.company_id = v_e group by 1) x),
      'iva_md5', (select md5(coalesce(string_agg(md5((to_jsonb(v) - array['account_id', 'party_id', 'updated_at'])::text), '' order by v.id), '')) from vat_book_entry v where v.company_id = v_e),
      'recibidas_md5', (select md5(coalesce(string_agg(md5((to_jsonb(s) - array['account_id', 'supplier_id', 'updated_at'])::text), '' order by s.id), '')) from supplier_invoice s where s.company_id = v_e),
      'banco_md5', (select md5(coalesce(string_agg(md5((to_jsonb(b) - array['account_id', 'updated_at'])::text), '' order by b.id), '')) from bank_movement b where b.company_id = v_e),
      'filas', public._conta_empresa_filas(v_e) - 'company_tax_presenter'));
  end loop;
  return r;
end $$;

/* Filas de una cuenta que apuntan a una fila de la otra: tiene que dar cero. */
create or replace function public._conta_mud_cruces(p_de uuid, p_a uuid) returns jsonb language plpgsql stable set search_path = public as $$
declare k record; v_n bigint; r jsonb := '{}'::jsonb; v_h boolean; v_p boolean; v_con jsonb := '{}'::jsonb;
begin
  for k in
    select c.conrelid::regclass::text h, c.confrelid::regclass::text p, a.attname::text col, b.attname::text ref
      from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1] join pg_attribute b on b.attrelid = c.confrelid and b.attnum = c.confkey[1]
     where c.contype = 'f' and cardinality(c.conkey) = 1 and c.connamespace = 'public'::regnamespace
       and c.conrelid::regclass::text !~ '(^_|backup|respaldo|merge|mudanza)'
       and exists (select 1 from pg_attribute x where x.attrelid = c.conrelid and x.attname = 'account_id' and not x.attisdropped)
       and exists (select 1 from pg_attribute x where x.attrelid = c.confrelid and x.attname = 'account_id' and not x.attisdropped)
     order by 1, 3
  loop
    -- En la de origen quedan pocas tablas con filas: solo esas se miran.
    if not v_con ? k.h then execute format('select exists (select 1 from %s where account_id = $1)', k.h) into v_h using p_de; v_con := v_con || jsonb_build_object(k.h, v_h); end if;
    if not v_con ? k.p then execute format('select exists (select 1 from %s where account_id = $1)', k.p) into v_p using p_de; v_con := v_con || jsonb_build_object(k.p, v_p); end if;
    v_h := (v_con->>k.h)::boolean; v_p := (v_con->>k.p)::boolean;
    v_n := 0;
    if v_h or v_p then
      execute format('select count(*) from %s h join %s p on p.%I = h.%I where (h.account_id = $1 and p.account_id = $2) or (h.account_id = $2 and p.account_id = $1)', k.h, k.p, k.ref, k.col) into v_n using p_de, p_a;
    end if;
    if v_n > 0 then r := r || jsonb_build_object(k.h || '.' || k.col, v_n); end if;
  end loop;
  return r;
end $$;

create or replace function public._conta_cuenta_pasar(p_de uuid, p_a uuid, p_por text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_m uuid; v_empresas uuid[]; v_ya text[] := '{}'; v_antes jsonb; v_despues jsonb; v_cruces jsonb; v_enlaces jsonb; t record; v_n bigint; v_filas jsonb := '{}'::jsonb; v_e uuid; v_seq bigint; x record;
  -- Lo que es de la cuenta y no de sus empresas: quién entra, sus ajustes, su conexión y lo que Folvy pone al crearla.
  v_queda constant text[] := array['user_profiles', 'feature_flags', 'subscriptions', 'account_discount', 'account_email_log', 'account_gestoria_config', 'conta_acceso', 'conta_acceso_recurso',
    'conta_user_pref', 'conta_crm_canal_leido_desde', 'conta_automatizacion_despacho', 'lab_import_mapeo', 'parte_plataformas', 'vacation_settings', 'kitchen_settings',
    'staff_role', 'appcc_templates', 'appcc_audit_templates', 'course', 'recipe_item', 'recipe_family', 'home_layout', 'home_card_account', 'home_role_default', 'quotas', 'usage_counters',
    'party_merge', 'supplier_merge', 'conta_mudanza'];
begin
  if not exists (select 1 from accounts where id = p_a and tax_advisor_since is not null and deleted_at is null) then raise exception 'MUD1: la cuenta de destino no es de un despacho.'; end if;
  select array_agg(id order by id) into v_empresas from company where account_id = p_de;
  if v_empresas is null then raise exception 'MUD1: esa cuenta no tiene empresas.'; end if;
  if exists (select 1 from unnest(v_empresas) e where not exists (select 1 from conta_despacho_empresa d where d.company_id = e and d.account_id = p_a)) then
    raise exception 'MUD1: ese despacho no lleva todas las empresas de la cuenta.'; end if;
  foreach v_e in array v_empresas loop
    perform pg_advisory_xact_lock(hashtextextended('conta_traer:' || v_e, 0));
    perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || v_e, 0));
    if _conta_cadena_rota(v_e) <> 0 then raise exception 'MUD1: la cadena de huellas de % no cuadra antes de empezar.', v_e; end if;
  end loop;
  v_antes := _conta_mud_foto(v_empresas);
  -- Las tablas en las que el despacho ya tenía filas de estas empresas (su lista, sus lecturas de Cegid): al deshacer, esas son suyas.
  for t in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
             and (select count(*) from pg_attribute z where z.attrelid = c.oid and z.attname in ('account_id', 'company_id') and not z.attisdropped) = 2 order by 1 loop
    execute format('select count(*) from public.%I where company_id = any ($1) and account_id = $2', t.relname) into v_n using v_empresas, p_a;
    if v_n > 0 then v_ya := v_ya || t.relname::text; end if;
  end loop;
  insert into conta_mudanza (de, a, empresas, ya_estaban, por) values (p_de, p_a, v_empresas, v_ya, p_por) returning id into v_m;
  -- Lo que el despacho ya enlazaba con estas empresas (su lista, sus grupos): al deshacer, vuelve a ser así y no es un fallo.
  v_enlaces := _conta_mud_cruces(p_de, p_a);

  -- Los disparadores son para lo que teclea una persona; aquí solo cambia la cuenta. Dura lo que esta función.
  execute 'set local session_replication_role = replica';

  -- 1 · Los terceros con el mismo N.I.F. en las dos cuentas: el de destino es el que queda. El papel de plataforma (Glovo, Just Eat) va a una ficha nueva y sin N.I.F.: si pasase a la
  -- ficha común, cambiaría cómo se contabilizan las facturas de esa plataforma en las demás empresas del despacho.
  create temp table _mud_mapa on commit drop as
    select 'party'::text tipo, a.id viejo, b.id nuevo, case when exists (select 1 from party_role r where r.party_id = a.id and r.role = 'platform') then gen_random_uuid() end plataforma
      from party a join party b on b.account_id = p_a and b.tax_id = a.tax_id where a.account_id = p_de
    union all
    select 'supplier', a.id, b.id, null from supplier a join supplier b on b.account_id = p_a and _conta_nif_clave(b.tax_id) = _conta_nif_clave(a.tax_id) where a.account_id = p_de;
  if exists (select 1 from _mud_mapa group by tipo, viejo having count(*) > 1) then raise exception 'MUD1: un tercero tiene dos fichas con su N.I.F. en el destino.'; end if;

  -- 2 · La misma empresa, repetida y apagada en el destino: cede el N.I.F. (no se borra ni se le toca nada más). Si está activa, no se sigue.
  for x in select b.id, coalesce(b.is_active, true) activa, b.legal_name from company a join company b on b.account_id = p_a and _conta_nif_clave(b.tax_id) = _conta_nif_clave(a.tax_id) where a.account_id = p_de loop
    if x.activa then raise exception 'MUD1: % ya está activa en el destino.', x.legal_name; end if;
    perform _conta_mud_cambiar(v_m, 'company', array['tax_id'], 'tax_id = null', '', format('t.id = %L', x.id));
  end loop;
  insert into party (id, account_id, name, source, created_by_name) select m.plataforma, p_a, p.name || ' (plataforma)', 'migrated', p_por from _mud_mapa m join party p on p.id = m.viejo where m.plataforma is not null;
  insert into conta_mudanza_fila (mudanza_id, tabla, clave, antes) select v_m, 'party', jsonb_build_object('id', plataforma), '{}' from _mud_mapa where plataforma is not null;

  -- Los datos de facturar a un cliente repetido, si el de destino no los tenía. Si los tenía, mandan los suyos.
  insert into conta_mudanza_fila (mudanza_id, tabla, clave, antes) select v_m, 'customer_fiscal', jsonb_build_object('party_id', m.nuevo), '{}' from customer_fiscal c join _mud_mapa m on m.tipo = 'party' and m.viejo = c.party_id
   where c.account_id = p_de and not exists (select 1 from customer_fiscal d where d.party_id = m.nuevo);
  insert into customer_fiscal select (jsonb_populate_record(c, jsonb_build_object('party_id', m.nuevo, 'account_id', p_a))).* from customer_fiscal c join _mud_mapa m on m.tipo = 'party' and m.viejo = c.party_id
   where c.account_id = p_de and not exists (select 1 from customer_fiscal d where d.party_id = m.nuevo);
  -- El permiso para que el despacho presente los impuestos es entre dos cuentas. Dentro de la del despacho no hace falta (ninguna empresa suya lo tiene): se apunta entero y se quita.
  insert into conta_mudanza_fila (mudanza_id, tabla, clave, antes) select v_m, 'company_tax_presenter', jsonb_build_object('company_id', p.company_id), to_jsonb(p) from company_tax_presenter p
   where p.company_id = any (v_empresas) and p.account_id = p_de and p.mode = 'advisor' and p.advisor_account_id = p_a;
  delete from company_tax_presenter p where p.company_id = any (v_empresas) and p.account_id = p_de and p.mode = 'advisor' and p.advisor_account_id = p_a;

  -- Los clientes de estas empresas no son clientes del despacho: «manual» en su cuenta quiere decir «dado de alta por él» (DIR1). Quedan como los de las demás empresas que lleva.
  perform _conta_mud_cambiar(v_m, 'party', array['source'], 'source = ''migrated''', '', format('t.account_id = %L and t.source in (''manual'', ''crm'')', p_de) || ' and not exists (select 1 from _mud_mapa m where m.tipo = ''party'' and m.viejo = t.id)');

  -- 3 · La cuenta de cada fila.
  for t in select c.relname::text r from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relispartition
             and exists (select 1 from pg_attribute z where z.attrelid = c.oid and z.attname = 'account_id' and not z.attisdropped)
             and c.relname !~ '(^_|backup|respaldo)' and not (c.relname = any (v_queda)) order by 1 loop
    v_n := _conta_mud_cambiar(v_m, t.r, array['account_id'], format('account_id = %L', p_a), '', format('t.account_id = %L', p_de) || case t.r
      when 'party' then ' and not exists (select 1 from _mud_mapa m where m.tipo = ''party'' and m.viejo = t.id)'
      when 'supplier' then ' and not exists (select 1 from _mud_mapa m where m.tipo = ''supplier'' and m.viejo = t.id)'
      when 'party_role' then ' and not exists (select 1 from _mud_mapa m where m.tipo = ''party'' and m.viejo = t.party_id and t.role <> ''platform'' and exists (select 1 from party_role q where q.party_id = m.nuevo and q.role = t.role))'
      when 'customer_fiscal' then ' and not exists (select 1 from _mud_mapa m where m.tipo = ''party'' and m.viejo = t.party_id)'
      when 'supplier_contact' then ' and not exists (select 1 from _mud_mapa m where m.tipo = ''supplier'' and m.viejo = t.supplier_id)'
      when 'account_connector' then ' and t.scope <> ''account'''
      else '' end);
    if v_n > 0 then v_filas := v_filas || jsonb_build_object(t.r, v_n); end if;
  end loop;

  -- 4 · Lo que apuntaba a un tercero repetido, al del destino. Los cobros de una plataforma siguen en su ficha de plataforma.
  for t in select c.relname::text r, a.attname::text col, case when a.attname ~ '(supplier|proveedor)' then 'supplier' else 'party' end tipo
             from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.atttypid = 'uuid'::regtype
            where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relispartition and c.relname !~ '(^_|backup|respaldo|merge|mudanza)'
              and c.relname not in ('customer_fiscal', 'supplier_contact') and a.attname ~ '(party|supplier|proveedor|cliente|tercero)' and a.attname !~ 'invoice' order by 1, 2 loop
    v_n := _conta_mud_cambiar(v_m, t.r, array[t.col], format(case when t.r = 'party_role' and t.col = 'party_id' then '%I = case t.role when ''platform'' then m.plataforma else m.nuevo end'
               when t.r in ('channel_settlement', 'platform_store') then '%I = coalesce(m.plataforma, m.nuevo)' else '%I = m.nuevo' end, t.col),
             'from _mud_mapa m', format('m.tipo = %L and t.%I = m.viejo', t.tipo, t.col) || case when t.r = 'party_role' then format(' and t.account_id = %L', p_a) else '' end);
    if v_n > 0 then v_filas := v_filas || jsonb_build_object(t.r || '.' || t.col, v_n); end if;
  end loop;
  v_n := _conta_mud_cambiar(v_m, 'company_account_link', array['entity_id'], 'entity_id = m.nuevo::text', 'from _mud_mapa m',
           't.entity = case m.tipo when ''supplier'' then ''supplier'' else ''customer'' end and t.entity_id = m.viejo::text');
  v_filas := v_filas || jsonb_build_object('company_account_link.entity_id', v_n);

  -- 5 · La cadena de huellas, desde el primer asiento cuyo tercero ha cambiado.
  foreach v_e in array v_empresas loop
    select min(j.chain_seq) into v_seq from journal_entry j
     where j.company_id = v_e and (j.party_id in (select nuevo from _mud_mapa) or exists (select 1 from journal_line l where l.entry_id = j.id and l.party_id in (select nuevo from _mud_mapa)));
    if v_seq is not null then perform _conta_erp10_cambio_encadenar(v_e, v_seq); end if;
  end loop;
  execute 'set local session_replication_role = origin';

  -- 6 · Comprobación: con una sola diferencia, no se ha hecho nada.
  v_despues := _conta_mud_foto(v_empresas);
  if v_despues <> v_antes then
    raise exception 'MUD1: algo no es igual que antes: %', (select jsonb_object_agg(a.key || '.' || b.key, jsonb_build_array(b.value, v_despues->a.key->b.key))
      from jsonb_each(v_antes) a, jsonb_each(a.value) b where b.value is distinct from v_despues->a.key->b.key) using errcode = 'MUD01'; end if;
  foreach v_e in array v_empresas loop
    if _conta_cadena_rota(v_e) <> 0 then raise exception 'MUD1: la cadena de huellas de % no cuadra después.', v_e using errcode = 'MUD02'; end if;
  end loop;
  v_cruces := _conta_mud_cruces(p_de, p_a);
  if v_cruces <> '{}'::jsonb then raise exception 'MUD1: quedan filas de una cuenta que apuntan a la otra: %', v_cruces using errcode = 'MUD03'; end if;
  update conta_mudanza set resumen = jsonb_build_object('filas', v_filas, 'foto', v_antes, 'enlaces', v_enlaces, 'terceros', (select count(*) from _mud_mapa where tipo = 'party'), 'proveedores', (select count(*) from _mud_mapa where tipo = 'supplier')) where id = v_m;
  drop table _mud_mapa;
  return jsonb_build_object('id', v_m, 'empresas', cardinality(v_empresas), 'filas', v_filas);
end $$;

create or replace function public._conta_cuenta_pasar_deshacer(p_mudanza uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare m conta_mudanza; g record; t record; v_pone text; v_une text; v_n bigint; v_nuevas jsonb := '{}'::jsonb; v_cruces jsonb; v_e uuid; v_antes jsonb; v_despues jsonb; v_seq bigint; v_total bigint := 0;
begin
  select * into m from conta_mudanza where id = p_mudanza for update;
  if m.id is null or m.deshecha_en is not null then raise exception 'MUD1: no está, o ya está deshecha.'; end if;
  foreach v_e in array m.empresas loop
    perform pg_advisory_xact_lock(hashtextextended('conta_traer:' || v_e, 0));
    perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || v_e, 0));
  end loop;
  v_antes := _conta_mud_foto(m.empresas);
  execute 'set local session_replication_role = replica';
  -- Primero la cuenta y después el resto: así un N.I.F. no está nunca dos veces en la misma.
  for g in select tabla, cols from (select distinct f.tabla, array(select k from jsonb_object_keys(f.antes) k order by 1) cols from conta_mudanza_fila f where f.mudanza_id = m.id and f.antes <> '{}' and not (f.tabla = 'company_tax_presenter' and f.antes ? 'mode')) z
            order by (cols <> array['account_id']), tabla loop
    select string_agg(format('%I = (f.antes->>%L)::%s', c, c, format_type(a.atttypid, a.atttypmod)), ', ') into v_pone
      from unnest(g.cols) c join pg_attribute a on a.attrelid = format('public.%I', g.tabla)::regclass and a.attname = c;
    select string_agg(format('t.%I = (f.clave->>%L)::%s', c, c, format_type(a.atttypid, a.atttypmod)), ' and ') into v_une
      from unnest(_conta_mud_clave(g.tabla)) c join pg_attribute a on a.attrelid = format('public.%I', g.tabla)::regclass and a.attname = c;
    execute format('update public.%I t set %s from public.conta_mudanza_fila f where f.mudanza_id = $1 and f.tabla = %L and array(select k from jsonb_object_keys(f.antes) k order by 1) = $2 and %s', g.tabla, v_pone, g.tabla, v_une)
      using m.id, g.cols;
    get diagnostics v_n = row_count; v_total := v_total + v_n;
  end loop;
  delete from customer_fiscal c using conta_mudanza_fila f where f.mudanza_id = m.id and f.tabla = 'customer_fiscal' and f.antes = '{}' and c.party_id = (f.clave->>'party_id')::uuid;
  delete from party p using conta_mudanza_fila f where f.mudanza_id = m.id and f.tabla = 'party' and f.antes = '{}' and p.id = (f.clave->>'id')::uuid;
  insert into company_tax_presenter select (jsonb_populate_record(null::company_tax_presenter, f.antes)).* from conta_mudanza_fila f
   where f.mudanza_id = m.id and f.tabla = 'company_tax_presenter' and f.antes ? 'mode' on conflict (company_id) do nothing;
  -- Lo que haya entrado después en esas empresas vuelve con ellas.
  for t in select c.relname::text r from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relispartition and c.relname !~ '(^_|backup|respaldo)'
             and not (c.relname = any (m.ya_estaban)) and (select count(*) from pg_attribute z where z.attrelid = c.oid and z.attname in ('account_id', 'company_id') and not z.attisdropped) = 2 order by 1 loop
    execute format('update public.%I set account_id = $1 where company_id = any ($2) and account_id = $3', t.r) using m.de, m.empresas, m.a;
    get diagnostics v_n = row_count;
    if v_n > 0 then v_nuevas := v_nuevas || jsonb_build_object(t.r, v_n); end if;
  end loop;
  foreach v_e in array m.empresas loop
    select min(chain_seq) into v_seq from journal_entry where company_id = v_e;
    if v_seq is not null then perform _conta_erp10_cambio_encadenar(v_e, v_seq); end if;
  end loop;
  execute 'set local session_replication_role = origin';
  v_despues := _conta_mud_foto(m.empresas);
  if v_despues <> v_antes then raise exception 'MUD1: al deshacer, algo no es igual que antes.' using errcode = 'MUD04'; end if;
  foreach v_e in array m.empresas loop
    if _conta_cadena_rota(v_e) <> 0 then raise exception 'MUD1: la cadena de huellas de % no cuadra al deshacer.', v_e using errcode = 'MUD05'; end if;
  end loop;
  v_cruces := _conta_mud_cruces(m.de, m.a) - array(select jsonb_object_keys(m.resumen->'enlaces'));
  if v_cruces <> '{}'::jsonb then raise exception 'MUD1: al deshacer quedan filas nuevas que apuntan a la otra cuenta; se miran antes: %', v_cruces using errcode = 'MUD06'; end if;
  update conta_mudanza set deshecha_en = now() where id = m.id;
  return jsonb_build_object('filas', v_total, 'nuevas', v_nuevas);
end $$;

/* La carpeta es de una cuenta que pasó a otra, y quien pregunta está en esa otra. */
create or replace function public._conta_carpeta_mudada(p_carpeta text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from conta_mudanza m where m.de::text = p_carpeta and m.deshecha_en is null and m.a = any (current_user_account_ids()))
$$;

/* El PDF está en la carpeta de la otra cuenta de una mudanza: vale en los dos sentidos, para que al deshacerla quepa lo que entró después. */
create or replace function public._conta_ruta_mudada(p_cuenta uuid, p_ruta text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from conta_mudanza m where (m.a = p_cuenta and p_ruta like m.de::text || '/%') or (m.de = p_cuenta and p_ruta like m.a::text || '/%'))
$$;
revoke all on function public._conta_ruta_mudada(uuid, text) from public, anon;
grant execute on function public._conta_ruta_mudada(uuid, text) to authenticated, service_role;
alter table public.document_inbox drop constraint if exists document_inbox_check4;
alter table public.document_inbox add constraint document_inbox_check4
  check (file_path is null or file_path like account_id::text || '/%' or public._conta_ruta_mudada(account_id, file_path));

revoke all on function public._conta_mud_clave(text), public._conta_mud_cambiar(uuid, text, text[], text, text, text), public._conta_mud_foto(uuid[]), public._conta_mud_cruces(uuid, uuid),
  public._conta_cuenta_pasar(uuid, uuid, text), public._conta_cuenta_pasar_deshacer(uuid), public._conta_carpeta_mudada(text) from public, anon, authenticated;
grant execute on function public._conta_carpeta_mudada(text) to authenticated;
