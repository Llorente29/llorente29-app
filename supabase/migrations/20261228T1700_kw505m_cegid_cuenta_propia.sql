-- LABORAL · LAB3f · «Actualizar con Cegid» no lee las empresas que tienen su propia cuenta en Folvy.
-- cambia: _lab_cegid_pedir · prueba: supabase/staging/sql/20261228_kw505m_cuenta_propia_prueba.sql
--
--   · El 28/12, 4 de las 380 empresas llevan su contabilidad en otra cuenta (E7a lo permite). Se leían de Cegid tres veces y al guardarlas la base las rechazaba
--     («Esa empresa no es de esta cuenta»). Ahora no se leen, y la pantalla dice por qué.
--   · Lo que ya se había leído de ellas y no se trajo se borra al pedir la vuelta siguiente. Esta migración no toca ninguna fila.
-- Vuelta atrás: supabase/vuelta-atras/20261228T1700_kw505m_cegid_cuenta_propia.down.sql
set local lock_timeout = '10s';
do $$ begin
  if to_regprocedure('public._lab_cegid_pedir(uuid, uuid, boolean)') is null then raise exception 'Hace falta antes la 20261228T1530 (Actualizar con Cegid).'; end if;
end $$;
select public._respaldar_funcion('public._lab_cegid_pedir(uuid,uuid,boolean)', '20261228T1700');

/* Todas las empresas abiertas en Sumied y con código. Si ya hay una vuelta en marcha, no la reinicia: solo deja de esperar. */
create or replace function public._lab_cegid_pedir(p_cuenta uuid, p_quien uuid, p_automatica boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare v public.lab_cegid_vuelta;
begin
  perform pg_advisory_xact_lock(hashtext('lab_cegid:' || p_cuenta::text));
  select * into v from public.lab_cegid_vuelta where account_id = p_cuenta;
  if v.account_id is not null and v.acabada_en is null and v.pedida_en > now() - interval '6 hours' then
    update public.lab_cegid_vuelta set espera_hasta = null where account_id = p_cuenta;
    return false;
  end if;
  insert into public.lab_cegid_vuelta as x (account_id, pedida_por, automatica) values (p_cuenta, p_quien, p_automatica)
  on conflict (account_id) do update set pedida_en = now(), pedida_por = excluded.pedida_por, automatica = excluded.automatica, acabada_en = null, espera_hasta = null;
  delete from public.lab_cegid_empresa e where e.account_id = p_cuenta
     and not exists (select 1 from public.conta_despacho_empresa d where d.id = e.empresa_id and d.account_id = p_cuenta and d.company_id is not null and btrim(d.codigo) ~ '^0*[1-9][0-9]{0,8}$');
  insert into public.lab_cegid_empresa as x (empresa_id, account_id, codigo)
  select d.id, d.account_id, btrim(d.codigo)::bigint from public.conta_despacho_empresa d
   where d.account_id = p_cuenta and d.company_id is not null and btrim(d.codigo) ~ '^0*[1-9][0-9]{0,8}$'
  on conflict (empresa_id) do update set account_id = excluded.account_id, codigo = excluded.codigo, estado = 'pendiente', intentos = 0, motivo = null;
  -- La empresa que lleva su propia cuenta en Folvy no se lee: sus trabajadores son de esa cuenta, y la base no deja (con razón) que entren por esta.
  update public.lab_cegid_empresa e set estado = 'fallo', cuenta = null, revisar = '[]'::jsonb, lote_id = null, motivo = 'Tiene su propia cuenta en Folvy: sus trabajadores no se traen desde aquí, para no mezclarlos con los de allí.'
    from public.conta_despacho_empresa d join public.company c on c.id = d.company_id
   where e.account_id = p_cuenta and d.id = e.empresa_id and c.account_id <> p_cuenta;
  -- Lo que el servidor leyó de ellas antes de saberlo lleva datos personales y no sirve.
  with otras as (
    select l.id from public.lab_import_lote l join public.lab_cegid_empresa e on e.account_id = l.account_id and l.fichero_nombre like '%(' || e.codigo || ')'
      join public.conta_despacho_empresa d on d.id = e.empresa_id join public.company c on c.id = d.company_id and c.account_id <> p_cuenta
     where l.account_id = p_cuenta and l.formato = 'listado' and l.via = 'conexion' and l.subido_por is null and l.estado in ('abierto', 'ensayado')),
  fuera as (delete from public.lab_import_fila f using otras o where f.lote_id = o.id)
  update public.lab_import_lote l set estado = 'descartado', resumen = '{}'::jsonb from otras o where l.id = o.id;
  if p_automatica then
    -- Lo último que se hizo con lo traído de esa empresa fue deshacerlo: sola no vuelve.
    update public.lab_cegid_empresa e set estado = case when public._lab_cegid_traido(e) then 'hecha' else 'deshecha' end
     where e.account_id = p_cuenta and e.estado = 'pendiente' and (select l.estado from public.lab_import_lote l
       where l.account_id = p_cuenta and l.formato = 'listado' and l.via = 'conexion' and l.aplicado_at is not null and l.fichero_nombre like '%(' || e.codigo || ')'
       order by l.aplicado_at desc limit 1) = 'deshecho';
  end if;
  return true;
end $$;
revoke all on function public._lab_cegid_pedir(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public._lab_cegid_pedir(uuid, uuid, boolean) to service_role;
