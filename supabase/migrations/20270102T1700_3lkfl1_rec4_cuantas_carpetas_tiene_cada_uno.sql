-- supabase/migrations/20270102T1700_3lkfl1_rec4_cuantas_carpetas_tiene_cada_uno.sql
--
-- REC4 · CUÁNTAS CARPETAS TIENE CADA CLIENTE ACTIVO (Julio, 02/01/2027: «quizás debería unificarse, vamos a analizarlo»). SOLO MIRA Drive: no crea, mueve, junta ni borra nada, y
-- no enciende ninguna lectura. conta-drive-gastos recorre todas las carpetas que alcanza el permiso del despacho (como DRV2) y apunta, de cada cliente activo, la que usa Sumied y todas
-- las demás que pueden ser suyas: dónde están, qué último papel tienen, quién lo puso y quién tiene acceso. Condición de Julio (02/01): ningún cliente puede perder el acceso con el
-- que sube sus facturas; por eso se apunta si entra directo, por la carpeta de arriba o con un enlace, y si ha subido algo hace poco.
-- AÑADE dos tablas y cuatro funciones. No cambia ninguna de antes. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20270102T1700_3lkfl1_rec4_cuantas_carpetas_tiene_cada_uno.down.sql
set local lock_timeout = '5s';

create table if not exists public.conta_drive_mirada (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  pedida_en timestamptz not null default now(),
  tomada_en timestamptz,
  intentos integer not null default 0,
  buscada_en timestamptz,
  acabada_en timestamptz,
  resumen jsonb,
  fallo text
);
comment on table public.conta_drive_mirada is 'REC4 · La búsqueda, en todo el Drive del despacho, de las carpetas de sus clientes activos. Solo lee Drive. Se repite poniendo acabada_en, buscada_en y tomada_en a nulo e intentos a 0.';
alter table public.conta_drive_mirada enable row level security;
revoke all on public.conta_drive_mirada from public, anon, authenticated;
grant all on public.conta_drive_mirada to service_role;

create table if not exists public.conta_drive_vista (
  account_id uuid not null references public.accounts(id) on delete cascade,
  party_id uuid not null references public.party(id) on delete cascade,
  folder_id text not null,
  nombre text not null,
  ruta text not null,
  por text not null check (por in ('suya', 'nif', 'nombre', 'comercial', 'contiene', 'codigo', 'parte')),
  en_clientes boolean not null,
  de_varios boolean not null default false,
  dentro text[] not null default '{}',
  mirada_en timestamptz,
  ficheros integer,
  hay_mas boolean,
  ultimo_en timestamptz,
  ultimo_por text,
  ultimo_persona_en timestamptz,
  manos jsonb,
  dueno text,
  unidad text,
  accesos jsonb,
  se_puede_guardar boolean,
  fallo text,
  primary key (account_id, party_id, folder_id)
);
comment on table public.conta_drive_vista is 'REC4 · Cada carpeta de Drive de un cliente activo. por: suya (la apuntada en Sumied) o por qué se le parece. manos: quién ha puesto papeles en los últimos seis meses, cuántos y cuándo. accesos: quién entra en ella o en una de dentro, con qué permiso y si le viene de la de arriba. Ninguna se lee ni se usa por estar aquí.';
alter table public.conta_drive_vista enable row level security;
revoke all on public.conta_drive_vista from public, anon, authenticated;
grant all on public.conta_drive_vista to service_role;

-- Qué toca: buscar las carpetas, o mirar por dentro las que se han encontrado. Nulo, nada.
create or replace function public._conta_drive_mirada_tomar(p_limite integer default 400) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v public.conta_drive_mirada; v_madre text;
begin
  select m.* into v from public.conta_drive_mirada m join public.conta_drive_conexion x on x.account_id = m.account_id and x.estado = 'conectada' and x.activa and x.carpeta_madre_id is not null
   where m.acabada_en is null and m.intentos < 8 and (m.tomada_en is null or m.tomada_en < now() - interval '4 minutes') order by m.pedida_en limit 1 for update of m skip locked;
  if v.account_id is null then return null; end if;
  update public.conta_drive_mirada set tomada_en = now(), intentos = intentos + 1 where account_id = v.account_id;
  if v.buscada_en is not null then
    return jsonb_build_object('account_id', v.account_id, 'paso', 'mirar', 'filas', coalesce((
      select jsonb_agg(jsonb_build_object('party_id', f.party_id, 'folder_id', f.folder_id, 'dentro', to_jsonb(f.dentro))) from (
        select * from public.conta_drive_vista w where w.account_id = v.account_id and w.mirada_en is null order by w.por = 'suya', w.folder_id limit greatest(1, least(coalesce(p_limite, 400), 2000))) f), '[]'::jsonb));
  end if;
  select x.carpeta_madre_id into v_madre from public.conta_drive_conexion x where x.account_id = v.account_id;
  return (
    with suyos as materialized (
      select p.id, p.name, p.tax_id from public.conta_crm_cliente_estado s join public.party p on p.id = s.party_id and p.account_id = v.account_id and p.archived_at is null
       where s.account_id = v.account_id and s.estado = 'activo'
    ), empresas as materialized (
      select d.party_id, c.id, c.legal_name, c.trade_name, c.tax_id from public.conta_despacho_empresa d join public.company c on c.id = d.company_id and c.is_active where d.account_id = v.account_id and d.party_id is not null
    ), puestas as materialized (
      select k.party_id, k.folder_id from public.conta_drive_cliente k where k.account_id = v.account_id
      union
      select e.party_id, k.folder_id from public.conta_drive_carpeta k join empresas e on e.id = k.company_id where k.activa
    )
    select jsonb_build_object('account_id', v.account_id, 'paso', 'buscar', 'madre', v_madre,
      'clientes', coalesce((select jsonb_agg(jsonb_build_object('company_id', s.id, 'nif', coalesce(nullif(btrim(s.tax_id), ''), e.tax_id), 'comercial', e.trade_name, 'codigo', null,
                    'nombres', to_jsonb(array_remove(array[s.name, nullif(e.legal_name, s.name)], null)))) from suyos s
                    left join lateral (select * from empresas y where y.party_id = s.id order by y.id limit 1) e on true), '[]'::jsonb),
      'puestas', coalesce((select jsonb_agg(jsonb_build_object('party_id', u.party_id, 'folder_id', u.folder_id)) from puestas u where exists (select 1 from suyos s where s.id = u.party_id)), '[]'::jsonb),
      'ocupadas', coalesce((select jsonb_agg(distinct o.folder_id) from (select folder_id from puestas union select k.folder_id from public.conta_drive_carpeta k where k.account_id = v.account_id and k.activa) o), '[]'::jsonb)));
end $$;

create or replace function public._conta_drive_mirada_buscada(p_cuenta uuid, p_resumen jsonb, p_filas jsonb, p_fallo text default null) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare v_n integer;
begin
  if p_fallo is not null then update public.conta_drive_mirada set fallo = left(p_fallo, 500) where account_id = p_cuenta; return 0; end if;
  delete from public.conta_drive_vista where account_id = p_cuenta;
  insert into public.conta_drive_vista (account_id, party_id, folder_id, nombre, ruta, por, en_clientes, de_varios, dentro)
  select p_cuenta, p.id, x.folder_id, left(x.nombre, 300), left(x.ruta, 1000), x.por, x.en_clientes, x.de_varios, x.dentro
    from jsonb_to_recordset(coalesce(p_filas, '[]'::jsonb)) x(party_id uuid, folder_id text, nombre text, ruta text, por text, en_clientes boolean, de_varios boolean, dentro text[])
    join public.party p on p.id = x.party_id and p.account_id = p_cuenta
  on conflict (account_id, party_id, folder_id) do nothing;
  get diagnostics v_n = row_count;
  update public.conta_drive_mirada set buscada_en = now(), tomada_en = null, intentos = 0, resumen = p_resumen, fallo = null where account_id = p_cuenta;
  return v_n;
end $$;

-- Lo visto por dentro de cada una. Cuando no queda ninguna, se ha acabado.
create or replace function public._conta_drive_mirada_vistas(p_cuenta uuid, p_filas jsonb) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare v_quedan integer;
begin
  update public.conta_drive_vista w set mirada_en = now(), ficheros = x.ficheros, hay_mas = x.hay_mas, ultimo_en = x.ultimo_en, ultimo_por = x.ultimo_por, ultimo_persona_en = x.ultimo_persona_en,
         manos = x.manos, dueno = x.dueno, unidad = x.unidad, accesos = x.accesos, se_puede_guardar = x.se_puede_guardar, fallo = left(x.fallo, 300)
    from jsonb_to_recordset(coalesce(p_filas, '[]'::jsonb)) x(party_id uuid, folder_id text, ficheros integer, hay_mas boolean, ultimo_en timestamptz, ultimo_por text, ultimo_persona_en timestamptz,
         manos jsonb, dueno text, unidad text, accesos jsonb, se_puede_guardar boolean, fallo text)
   where w.account_id = p_cuenta and w.party_id = x.party_id and w.folder_id = x.folder_id;
  select count(*) into v_quedan from public.conta_drive_vista w where w.account_id = p_cuenta and w.mirada_en is null;
  update public.conta_drive_mirada set tomada_en = null, intentos = case when jsonb_array_length(coalesce(p_filas, '[]'::jsonb)) > 0 then 0 else intentos end,
         acabada_en = case when v_quedan = 0 then now() end where account_id = p_cuenta;
  return v_quedan;
end $$;

-- Los números, sin ningún nombre: para decidir y para el registro.
create or replace function public._conta_drive_mirada_numeros(p_cuenta uuid) returns table (orden integer, clave text, valor bigint)
language sql stable security definer set search_path = public as $$
  with activos as materialized (
    select p.id from public.conta_crm_cliente_estado s join public.party p on p.id = s.party_id and p.account_id = p_cuenta and p.archived_at is null where s.account_id = p_cuenta and s.estado = 'activo'
  ), equipo as materialized ( -- los del despacho: quien entra en Sumied, sus buzones y la cuenta de Drive
    select lower(u.email) correo from public.user_profiles f join auth.users u on u.id = f.user_id where f.account_id = p_cuenta and u.email is not null
    union select lower(b.correo) from public.conta_crm_canal_buzon b where b.account_id = p_cuenta and b.correo is not null
    union select lower(x.correo) from public.conta_drive_conexion x where x.account_id = p_cuenta and x.correo is not null
  ), dominio as materialized (
    select distinct split_part(x.correo, '@', 2) d from public.conta_drive_conexion x where x.account_id = p_cuenta and split_part(lower(x.correo), '@', 2) not in ('', 'gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.es')
  ), de_fuera as materialized (
    select w.party_id, w.folder_id, lower(y.correo) correo, y.tipo, y.rol in ('writer', 'fileOrganizer', 'organizer', 'owner') as sube, coalesce(y.heredado, false) as heredado, coalesce(y.dentro, false) as dentro
      from public.conta_drive_vista w cross join lateral jsonb_to_recordset(coalesce(w.accesos, '[]'::jsonb)) y(correo text, tipo text, rol text, heredado boolean, dentro boolean)
     where w.account_id = p_cuenta and y.tipo in ('user', 'group') and y.correo is not null and lower(y.correo) not in (select correo from equipo) and split_part(lower(y.correo), '@', 2) not in (select d from dominio)
  ), v as materialized (
    select w.*, k.origen,
           exists (select 1 from de_fuera f where f.party_id = w.party_id and f.folder_id = w.folder_id and f.sube) as fuera_sube,
           exists (select 1 from de_fuera f where f.party_id = w.party_id and f.folder_id = w.folder_id and f.sube and not f.heredado) as fuera_directo,
           exists (select 1 from de_fuera f where f.party_id = w.party_id and f.folder_id = w.folder_id and f.sube and f.heredado and not f.dentro
                     and not exists (select 1 from de_fuera g where g.party_id = f.party_id and g.folder_id = f.folder_id and g.correo = f.correo and g.sube and not g.heredado)) as fuera_heredado,
           exists (select 1 from de_fuera f where f.party_id = w.party_id and f.folder_id = w.folder_id and not f.sube) as fuera_lee,
           exists (select 1 from jsonb_to_recordset(coalesce(w.accesos, '[]'::jsonb)) y(tipo text, rol text) where y.tipo = 'anyone' and y.rol = 'writer') as enlace_sube,
           exists (select 1 from jsonb_to_recordset(coalesce(w.accesos, '[]'::jsonb)) y(tipo text, rol text) where y.tipo = 'anyone' and y.rol <> 'writer') as enlace_lee,
           exists (select 1 from jsonb_to_recordset(coalesce(w.manos, '[]'::jsonb)) y(correo text) where lower(y.correo) not in (select correo from equipo) and split_part(lower(y.correo), '@', 2) not in (select d from dominio)) as fuera_ha_subido,
           w.dueno is not null and lower(w.dueno) not in (select correo from equipo) and split_part(lower(w.dueno), '@', 2) not in (select d from dominio) as de_otro, w.por in ('suya', 'nif', 'nombre', 'comercial') and not w.de_varios as segura, coalesce(w.ultimo_en >= now() - interval '6 months', false) as viva,
           coalesce(w.ultimo_persona_en >= now() - interval '6 months', false) as con_gente,
           coalesce(k.origen = 'creada' and k.creada_at >= timestamptz '2027-01-02 10:36+00' and k.creada_at < timestamptz '2027-01-02 11:06+00', false) as de_hoy
      from public.conta_drive_vista w join activos a on a.id = w.party_id left join public.conta_drive_cliente k on k.account_id = w.account_id and k.party_id = w.party_id and k.folder_id = w.folder_id
     where w.account_id = p_cuenta
  ), c as materialized (
    select a.id, count(*) filter (where v.por = 'suya') as suyas, count(*) filter (where v.segura) as seguras, count(*) filter (where v.segura and v.viva) as vivas, count(*) filter (where v.segura and v.con_gente) as gente,
           count(v.folder_id) as todas, count(*) filter (where v.por <> 'suya' and v.segura) as otras, count(*) filter (where v.por <> 'suya' and v.segura and v.viva) as otras_vivas,
           count(*) filter (where v.por <> 'suya' and v.viva) as parecidas_vivas, count(*) filter (where v.por <> 'suya') as parecidas,
           coalesce(bool_or(v.de_hoy), false) as de_hoy, coalesce(sum(v.ficheros) filter (where v.de_hoy), 0) as en_la_de_hoy
      from activos a left join v on v.party_id = a.id group by a.id)
  select * from (
    select 1, 'activos', count(*) from c
    union all select 2, 'sin ninguna carpeta', count(*) from c where todas = 0
    union all select 3, 'con una sola carpeta segura', count(*) from c where seguras = 1
    union all select 4, 'con dos o más carpetas seguras', count(*) from c where seguras > 1
    union all select 5, 'solo con parecidas, por confirmar', count(*) from c where seguras = 0 and todas > 0
    union all select 6, 'dos o más seguras con papeles de los últimos 6 meses', count(*) from c where vivas > 1
    union all select 7, 'dos o más seguras donde personas han puesto papeles en 6 meses', count(*) from c where gente > 1
    union all select 8, 'más de una, y solo una con movimiento en 6 meses', count(*) from c where seguras > 1 and vivas = 1
    union all select 9, 'más de una, y ninguna con movimiento en 6 meses', count(*) from c where seguras > 1 and vivas = 0
    union all select 10, 'sin carpeta en Sumied', count(*) from c where suyas = 0
    union all select 11, 'sin carpeta en Sumied y sin ninguna otra', count(*) from c where suyas = 0 and todas = 0
    union all select 12, 'sin carpeta en Sumied y con otra segura', count(*) from c where suyas = 0 and otras > 0
    union all select 13, 'sin carpeta en Sumied y con otra segura en uso', count(*) from c where suyas = 0 and otras_vivas > 0
    union all select 14, 'sin carpeta en Sumied y con una parecida en uso, por confirmar', count(*) from c where suyas = 0 and otras_vivas = 0 and parecidas_vivas > 0
    union all select 15, 'creadas hoy por el paso nuevo', count(*) from c where de_hoy
    union all select 16, 'creadas hoy y ya tenía otra segura', count(*) from c where de_hoy and otras > 0
    union all select 17, 'creadas hoy y ya tenía otra segura en uso', count(*) from c where de_hoy and otras_vivas > 0
    union all select 18, 'creadas hoy con papeles dentro', count(*) from c where de_hoy and en_la_de_hoy > 0
    union all select 20, 'otras carpetas seguras', count(*) from v where por <> 'suya' and segura
    union all select 21, 'otras seguras dentro de CLIENTES', count(*) from v where por <> 'suya' and segura and en_clientes
    union all select 22, 'otras seguras en una unidad compartida', count(*) from v where por <> 'suya' and segura and unidad is not null
    union all select 23, 'otras seguras con papeles de los últimos 6 meses', count(*) from v where por <> 'suya' and segura and viva
    union all select 24, 'de esas, con papeles puestos por personas', count(*) from v where por <> 'suya' and segura and con_gente
    union all select 25, 'de esas, el dueño es alguien de fuera', count(*) from v where por <> 'suya' and segura and viva and de_otro
    union all select 26, 'de esas, donde Sumied no puede guardar', count(*) from v where por <> 'suya' and segura and viva and not coalesce(se_puede_guardar, false)
    union all select 29, 'papeles en las otras seguras, hasta donde se cuenta', coalesce(sum(ficheros), 0)::bigint from v where por <> 'suya' and segura
    union all select 30, 'papeles en las otras seguras en uso', coalesce(sum(ficheros), 0)::bigint from v where por <> 'suya' and segura and viva
    union all select 31, 'las de Sumied donde personas han puesto papeles en 6 meses', count(*) from v where por = 'suya' and con_gente
    union all select 33, 'las de Sumied', count(*) from v where por = 'suya'
    union all select 50, 'otras seguras: alguien de fuera puede subir', count(*) from v where por <> 'suya' and segura and fuera_sube
    union all select 51, 'otras seguras: con permiso directo', count(*) from v where por <> 'suya' and segura and fuera_directo
    union all select 52, 'otras seguras: solo por la carpeta de arriba', count(*) from v where por <> 'suya' and segura and fuera_heredado
    union all select 53, 'otras seguras: alguien de fuera solo puede ver', count(*) from v where por <> 'suya' and segura and fuera_lee
    union all select 54, 'otras seguras: cualquiera con el enlace puede subir', count(*) from v where por <> 'suya' and segura and enlace_sube
    union all select 55, 'otras seguras: cualquiera con el enlace puede ver', count(*) from v where por <> 'suya' and segura and enlace_lee
    union all select 56, 'otras seguras: alguien de fuera ha subido en 6 meses', count(*) from v where por <> 'suya' and segura and fuera_ha_subido
    union all select 57, 'otras seguras: el dueño es alguien de fuera', count(*) from v where por <> 'suya' and segura and de_otro
    union all select 60, 'las de Sumied: alguien de fuera puede subir', count(*) from v where por = 'suya' and fuera_sube
    union all select 61, 'las de Sumied: con permiso directo', count(*) from v where por = 'suya' and fuera_directo
    union all select 62, 'las de Sumied: solo por la carpeta de arriba', count(*) from v where por = 'suya' and fuera_heredado
    union all select 63, 'las de Sumied: alguien de fuera solo puede ver', count(*) from v where por = 'suya' and fuera_lee
    union all select 64, 'las de Sumied: cualquiera con el enlace puede subir', count(*) from v where por = 'suya' and enlace_sube
    union all select 65, 'las de Sumied: cualquiera con el enlace puede ver', count(*) from v where por = 'suya' and enlace_lee
    union all select 66, 'las de Sumied: alguien de fuera ha subido en 6 meses', count(*) from v where por = 'suya' and fuera_ha_subido
    union all select 67, 'las de Sumied: el dueño es alguien de fuera', count(*) from v where por = 'suya' and de_otro
    union all select 70, 'parecidas, por confirmar: alguien de fuera puede subir', count(*) from v where not segura and fuera_sube
    union all select 71, 'parecidas, por confirmar: con permiso directo', count(*) from v where not segura and fuera_directo
    union all select 72, 'parecidas, por confirmar: solo por la carpeta de arriba', count(*) from v where not segura and fuera_heredado
    union all select 73, 'parecidas, por confirmar: alguien de fuera solo puede ver', count(*) from v where not segura and fuera_lee
    union all select 74, 'parecidas, por confirmar: cualquiera con el enlace puede subir', count(*) from v where not segura and enlace_sube
    union all select 75, 'parecidas, por confirmar: cualquiera con el enlace puede ver', count(*) from v where not segura and enlace_lee
    union all select 76, 'parecidas, por confirmar: alguien de fuera ha subido en 6 meses', count(*) from v where not segura and fuera_ha_subido
    union all select 77, 'parecidas, por confirmar: el dueño es alguien de fuera', count(*) from v where not segura and de_otro
    union all select 80, 'clientes con alguien de fuera que puede subir en alguna', count(distinct party_id) from v where (fuera_sube or enlace_sube) and not de_varios
    union all select 81, 'de esos, con más de una carpeta segura', count(distinct v.party_id) from v join c on c.id = v.party_id where (fuera_sube or enlace_sube) and not de_varios and c.seguras > 1
    union all select 82, 'clientes donde alguien de fuera ha subido en 6 meses', count(distinct party_id) from v where fuera_ha_subido and not de_varios
    union all select 83, 'de esos, con más de una carpeta segura', count(distinct v.party_id) from v join c on c.id = v.party_id where fuera_ha_subido and not de_varios and c.seguras > 1
    union all select 40, 'por mirar por dentro', count(*) from v where mirada_en is null
    union all select 41, 'que no se han podido mirar', count(*) from v where fallo is not null
    union all select 42, 'carpetas recorridas en Drive', coalesce((select (m.resumen ->> 'carpetas')::bigint from public.conta_drive_mirada m where m.account_id = p_cuenta), 0)
    union all select 43, 'recorrido completo (1, sí)', coalesce((select (m.resumen ->> 'completa')::boolean::int::bigint from public.conta_drive_mirada m where m.account_id = p_cuenta), 0)
    union all select 44, 'acabado (1, sí)', coalesce((select (m.acabada_en is not null)::int::bigint from public.conta_drive_mirada m where m.account_id = p_cuenta), 0)
    union all select 45, 'fallos del recorrido', coalesce((select (m.fallo is not null)::int::bigint from public.conta_drive_mirada m where m.account_id = p_cuenta), 0)
  ) t(orden, clave, valor) order by 1
$$;

revoke all on function public._conta_drive_mirada_tomar(integer), public._conta_drive_mirada_buscada(uuid, jsonb, jsonb, text), public._conta_drive_mirada_vistas(uuid, jsonb), public._conta_drive_mirada_numeros(uuid) from public, anon, authenticated;
grant execute on function public._conta_drive_mirada_tomar(integer), public._conta_drive_mirada_buscada(uuid, jsonb, jsonb, text), public._conta_drive_mirada_vistas(uuid, jsonb), public._conta_drive_mirada_numeros(uuid) to service_role;

-- La petición: una, al despacho con su Drive conectado.
insert into public.conta_drive_mirada (account_id) select x.account_id from public.conta_drive_conexion x where x.estado = 'conectada' and x.activa and x.carpeta_madre_id is not null on conflict (account_id) do nothing;
