-- LABORAL · LAB3f · «Actualizar con Cegid» trae también a los trabajadores de las empresas del despacho que tienen su propia cuenta, y los guarda en esa cuenta.
-- cambia: _lab_listado_cuenta · prueba: supabase/staging/sql/20261228_kw505m_en_su_cuenta_prueba.sql
-- cambia: _lab_listado_mirar · prueba: supabase/staging/sql/20261228_kw505m_en_su_cuenta_prueba.sql
-- cambia: _lab_cegid_pedir · prueba: supabase/staging/sql/20261228_kw505m_en_su_cuenta_prueba.sql
-- cambia: _lab_cegid_tomar · prueba: supabase/staging/sql/20261228_kw505m_en_su_cuenta_prueba.sql
-- cambia: _lab_cegid_listado · prueba: supabase/staging/sql/20261228_kw505m_en_su_cuenta_prueba.sql
-- cambia: _lab_cegid_traido · prueba: supabase/staging/sql/20261228_kw505m_en_su_cuenta_prueba.sql
-- cambia: _lab_cegid_situacion · prueba: supabase/staging/sql/20261228_kw505m_en_su_cuenta_prueba.sql
-- cambia: lab_cegid_estado · prueba: supabase/staging/sql/20261228_kw505m_en_su_cuenta_prueba.sql
--
--   · Julio, 28/12: las nóminas de Piripiri las hace el despacho y sus trabajadores tienen que estar. El trabajador es siempre de la cuenta de su empresa (LSE1a):
--     la lectura la pide el despacho, con su conexión, y cada empresa se guarda en la suya. Con las empresas de la cuenta del despacho no cambia nada.
--   · Solo cuentas de Sumied (con marca) que tienen dado permiso al despacho (company_tax_presenter, sin retirar): si el cliente lo retira, se deja de escribir en su
--     cuenta. Una cuenta de Folvy lleva allí a su gente: esa sigue sin leerse. En los dos casos la pantalla dice por qué.
--   · «Piri Piri» pasa a ser una cuenta de Sumied: solo usa la contabilidad (sin ventas, recetas, albaranes ni trabajadores, medido el 28/12) y sin la marca Laboral no
--     funciona en ella. Sus cuatro locales quedan con su empresa, la que ya dice location_company. En una base sin esa cuenta no se toca ninguna fila.
-- Vuelta atrás: supabase/vuelta-atras/20261228T1900_kw505m_cegid_en_su_cuenta.down.sql
set local lock_timeout = '10s';
do $$ begin
  if to_regprocedure('public._lab_cegid_pedir(uuid, uuid, boolean)') is null then raise exception 'Hace falta antes la 20261228T1530 (Actualizar con Cegid).'; end if;
end $$;

-- Qué empresa se está leyendo en el turno: de ella sale la cuenta donde se guarda.
alter table public.lab_cegid_vuelta add column if not exists leyendo uuid;

/* La cuenta de la empresa: ahí van sus trabajadores y sus lecturas. Casi siempre es la del despacho. */
create or replace function public._lab_cegid_de(p_empresa uuid) returns uuid language sql stable security definer set search_path = public as $$
  select coalesce(c.account_id, d.account_id) from public.conta_despacho_empresa d left join public.company c on c.id = d.company_id where d.id = p_empresa
$$;
revoke all on function public._lab_cegid_de(uuid) from public, anon, authenticated;
grant execute on function public._lab_cegid_de(uuid) to service_role;

/* Quien entra administra esa cuenta, sin límites, aunque ahora tenga abierta otra (current_user_is_admin_of solo mira la abierta). */
create or replace function public._lab_administra(p_cuenta uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_profiles up where up.user_id = auth.uid() and up.account_id = p_cuenta and up.role = 'admin' and up.active and up.suspended_at is null)
     and not exists (select 1 from public.conta_acceso a where a.user_id = auth.uid() and a.account_id = p_cuenta and a.perfil <> 'administrador')
$$;
revoke all on function public._lab_administra(uuid) from public, anon, authenticated;
grant execute on function public._lab_administra(uuid) to service_role;

/* El cliente tiene dado permiso a ese despacho para llevar la empresa, y no lo ha retirado. */
create or replace function public._lab_cegid_permiso(p_company uuid, p_despacho uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.company_tax_presenter t where t.company_id = p_company and t.mode = 'advisor' and t.advisor_account_id = p_despacho and t.consented_at is not null and t.revoked_at is null)
$$;
revoke all on function public._lab_cegid_permiso(uuid, uuid) from public, anon, authenticated;
grant execute on function public._lab_cegid_permiso(uuid, uuid) to service_role;

-- ── Las funciones que ya estaban: solo cambian estos trozos ──
do $$
declare r record; v_def text; v_firma text := ''; v_veces int;
begin
  for r in select * from (values
    -- Quién: el servidor en su turno o, ahora, el administrador de esa cuenta que deshace desde el despacho (lab_cegid_deshacer).
    (1, 'public._lab_listado_cuenta()',
     $a$v_turno uuid := case when auth.role() = 'service_role' then nullif(current_setting('lab.cegid_cuenta', true), '')::uuid end;$a$,
     $b$v_turno uuid := nullif(current_setting('lab.cegid_cuenta', true), '')::uuid;$b$, 1),
    (2, 'public._lab_listado_cuenta()',
     $a$if v_turno is null and (v_acc is null$a$,
     $b$if (v_turno is not null and auth.role() is distinct from 'service_role' and not public._lab_administra(v_turno)) or v_turno is null and (v_acc is null$b$, 1),
    -- La empresa se busca por su código, que está en la lista del despacho aunque la empresa sea de otra cuenta.
    (3, 'public._lab_listado_mirar(uuid)',
     $a$  v_acc uuid;
$a$,
     $b$  v_acc uuid;
  v_desp uuid := nullif(current_setting('lab.cegid_despacho', true), '')::uuid;  -- solo en «Actualizar con Cegid»
$b$, 1),
    (4, 'public._lab_listado_mirar(uuid)',
     $a$select de.id, de.company_id, de.party_id, public._lab_cod(de.codigo) cod$a$,
     $b$select de.id, de.company_id, case when de.account_id = v_acc then de.party_id end party_id, public._lab_cod(de.codigo) cod$b$, 1),
    (5, 'public._lab_listado_mirar(uuid)',
     $a$       where de.account_id = v_acc
$a$,
     $b$       where de.account_id = v_acc or (de.account_id = v_desp and c.account_id = v_acc)
$b$, 1),
    (6, 'public._lab_listado_mirar(uuid)',
     $a$where de.account_id = v_acc and de.company_id = c.id)),$a$,
     $b$where (de.account_id = v_acc or de.account_id = v_desp) and de.company_id = c.id)),$b$, 1),
    (7, 'public._lab_cegid_pedir(uuid,uuid,boolean)',
     $a$  -- La empresa que lleva su propia cuenta en Folvy no se lee: sus trabajadores son de esa cuenta, y la base no deja (con razón) que entren por esta.
$a$,
     $b$  -- La empresa que lleva a su gente en Folvy, o cuya cuenta no da permiso al despacho, no se lee.
$b$, 1),
    (8, 'public._lab_cegid_pedir(uuid,uuid,boolean)',
     $a$'Tiene su propia cuenta en Folvy: sus trabajadores no se traen desde aquí, para no mezclarlos con los de allí.'$a$,
     $b$case when exists (select 1 from public.accounts a where a.id = c.account_id and a.product_brand is not null)
           then 'Tiene su propia cuenta y no hay permiso vigente para llevarla: sus trabajadores no se traen.'
           else 'Lleva a sus trabajadores en Folvy: no se traen de Cegid, para no tenerlos dos veces.' end$b$, 1),
    (9, 'public._lab_cegid_pedir(uuid,uuid,boolean)',
     $a$and d.id = e.empresa_id and c.account_id <> p_cuenta;$a$,
     $b$and d.id = e.empresa_id and c.account_id <> p_cuenta
     and not (public._lab_cegid_permiso(c.id, p_cuenta) and exists (select 1 from public.accounts a where a.id = c.account_id and a.product_brand is not null));$b$, 1),
    (10, 'public._lab_cegid_pedir(uuid,uuid,boolean)',
     $a$where l.account_id = p_cuenta and l.formato = 'listado' and l.via = 'conexion' and l.aplicado_at is not null$a$,
     $b$where l.account_id = public._lab_cegid_de(e.empresa_id) and l.formato = 'listado' and l.via = 'conexion' and l.aplicado_at is not null$b$, 1),
    (11, 'public._lab_cegid_tomar(uuid)',
     $a$set turno = coalesce(p_turno, gen_random_uuid()), turno_en = now(),$a$,
     $b$set turno = coalesce(p_turno, gen_random_uuid()), leyendo = e.empresa_id, turno_en = now(),$b$, 1),
    (12, 'public._lab_cegid_tomar(uuid)', $a$where l.account_id = v.account_id and$a$, $b$where l.account_id = public._lab_cegid_de(e.empresa_id) and$b$, 2),
    (13, 'public._lab_cegid_listado(uuid,text,jsonb)',
     $a$perform set_config('lab.cegid_cuenta', v.account_id::text, true);$a$,
     $b$-- La empresa que se está leyendo se guarda en su cuenta.
  perform set_config('lab.cegid_cuenta', coalesce((select public._lab_cegid_de(x.empresa_id) from public.lab_cegid_empresa x where x.empresa_id = v.leyendo and x.account_id = v.account_id), v.account_id)::text, true),
          set_config('lab.cegid_despacho', v.account_id::text, true);$b$, 1),
    (14, 'public._lab_cegid_listado(uuid,text,jsonb)',
     $a$perform set_config('lab.cegid_cuenta', '', true);$a$,
     $b$perform set_config('lab.cegid_cuenta', '', true), set_config('lab.cegid_despacho', '', true);$b$, 1),
    (15, 'public._lab_cegid_traido(public.lab_cegid_empresa)', $a$l.account_id = e.account_id$a$, $b$l.account_id = public._lab_cegid_de(e.empresa_id)$b$, 1),
    (16, 'public._lab_cegid_situacion(public.lab_cegid_empresa)', $a$l.account_id = e.account_id$a$, $b$l.account_id = public._lab_cegid_de(e.empresa_id)$b$, 1),
    (17, 'public.lab_cegid_estado()', $a$where l.account_id = v_acc and l.formato$a$, $b$where l.account_id = public._lab_cegid_de(e.empresa_id) and l.formato$b$, 1),
    -- En la cuenta de un cliente: qué despacho lleva sus empresas y las actualiza. Aquí no hay claves que poner.
    (18, 'public.lab_cegid_estado()',
     $a$    'abre', public._lab_cegid_hora(),$a$,
     $b$    'lo_lleva', (select a.name from public.company c join public.conta_despacho_empresa d on d.company_id = c.id and d.account_id <> v_acc
                       join public.lab_cegid_vuelta v on v.account_id = d.account_id and v.cada_dia join public.accounts a on a.id = d.account_id where c.account_id = v_acc and public._lab_cegid_permiso(c.id, d.account_id) order by a.name limit 1),
    'abre', public._lab_cegid_hora(),$b$, 1)
  ) x(n, firma, antes, ahora, veces) order by n loop
    perform public._respaldar_funcion(r.firma, '20261228T1900');
    v_def := pg_get_functiondef(r.firma::regprocedure);
    if position(r.ahora in v_def) > 0 then continue; end if;  -- ya puesta
    v_veces := (length(v_def) - length(replace(v_def, r.antes, ''))) / length(r.antes);
    if v_veces <> r.veces then raise exception '% (trozo %): se esperaba % veces y está %. Ha cambiado: no se toca.', r.firma, r.n, r.veces, v_veces; end if;
    execute replace(v_def, r.antes, r.ahora);
  end loop;
end $$;

/* Deshace lo traído de una empresa del despacho. Si la empresa tiene su propia cuenta, hace falta ser administrador también en ella (_lab_administra). */
create or replace function public.lab_cegid_deshacer(p_lote uuid) returns jsonb
language plpgsql security definer set search_path = public set statement_timeout to '55s' as $$
declare v_acc uuid := public._lab_listado_cuenta(); v_de uuid; r jsonb;
begin
  select l.account_id into v_de from public.lab_import_lote l join public.lab_cegid_empresa e on e.account_id = v_acc and l.fichero_nombre like '%(' || e.codigo || ')' and l.account_id = public._lab_cegid_de(e.empresa_id)
   where l.id = p_lote and l.formato = 'listado' and l.via = 'conexion';
  if v_de is null then raise exception 'NO_AUTORIZADO' using errcode = '42501', hint = 'Esa lectura no es de una empresa de este despacho.'; end if;
  if v_de <> v_acc then
    if not public._lab_administra(v_de) then raise exception 'EMPRESA_CON_SU_CUENTA' using errcode = '42501', hint = 'Hay que ser administrador también en la cuenta de esa empresa.'; end if;
    perform set_config('lab.cegid_cuenta', v_de::text, true);
  end if;
  r := public.lab_listado_deshacer(p_lote);
  perform set_config('lab.cegid_cuenta', '', true);
  return r;
end $$;
revoke all on function public.lab_cegid_deshacer(uuid) from public, anon, authenticated;
grant execute on function public.lab_cegid_deshacer(uuid) to authenticated, service_role;

-- ── «Piri Piri», cuenta de Sumied, y cada local con su empresa ──
update public.accounts set product_brand = 'sumied' where id = 'a175c0b8-2eaf-4285-9688-53042910a86e' and product_brand is null;
update public.locations l set company_id = x.company_id
  from (select lc.location_id, min(lc.company_id::text)::uuid company_id from public.location_company lc group by 1 having count(distinct lc.company_id) = 1) x
 where l.account_id = 'a175c0b8-2eaf-4285-9688-53042910a86e' and l.company_id is null and x.location_id = l.id;
