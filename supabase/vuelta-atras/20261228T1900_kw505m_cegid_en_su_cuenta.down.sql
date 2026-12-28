-- Vuelta atrás de 20261228T1900 (LAB3f · cada empresa en su cuenta): las funciones y la cuenta, como estaban. No quita a los trabajadores que ya se hayan traído:
-- eso se hace antes, desde la pantalla, con «Deshacer»; si queda alguno, se para aquí y no cambia nada. La pantalla se revierte antes que la base (usa lab_cegid_deshacer).
set local lock_timeout = '10s';
do $$ declare v_n int; begin
  select count(*) into v_n from public.lab_import_lote l join public.lab_cegid_empresa e on l.fichero_nombre like '%(' || e.codigo || ')' and l.account_id = public._lab_cegid_de(e.empresa_id) and l.account_id <> e.account_id
   where l.formato = 'listado' and l.via = 'conexion' and l.estado = 'aplicado';
  if v_n > 0 then raise exception 'Quedan % lecturas traídas en cuentas de clientes: primero se deshacen desde «Trabajadores de Cegid».', v_n; end if;
end $$;
drop function if exists public.lab_cegid_deshacer(uuid);
select public._restaurar_funcion(f, '20261228T1900') from unnest(array['public._lab_listado_cuenta()', 'public._lab_listado_mirar(uuid)', 'public._lab_cegid_pedir(uuid,uuid,boolean)', 'public._lab_cegid_tomar(uuid)',
  'public._lab_cegid_listado(uuid,text,jsonb)', 'public._lab_cegid_traido(public.lab_cegid_empresa)', 'public._lab_cegid_situacion(public.lab_cegid_empresa)', 'public.lab_cegid_estado()']) f;
drop function if exists public._lab_cegid_de(uuid), public._lab_administra(uuid), public._lab_cegid_permiso(uuid, uuid);
alter table public.lab_cegid_vuelta drop column if exists leyendo;
-- Primero la cuenta: con marca, a un local sin empresa se le vuelve a poner la suya.
update public.accounts set product_brand = null where id = 'a175c0b8-2eaf-4285-9688-53042910a86e' and product_brand = 'sumied';
update public.locations set company_id = null where account_id = 'a175c0b8-2eaf-4285-9688-53042910a86e'
  and id in ('3289d173-e15c-4047-a6be-f2bf9d951ee8', '3f181fad-567f-430d-b38a-5876d114e520', 'cc3566cc-edf4-49bc-b8e5-05d31a7dae04', 'fe15b36e-dae4-420d-b1f3-6f2183ca1ad4');
