-- supabase/staging/sql/20261219_cn2_fix_aviso_nombre_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba del arreglo 20261219T0900_v3fr3o_cn2_fix_aviso_nombre: public.conta_erp10_cuadre_avisar(date, boolean)
-- lee el nombre de la empresa de trade_name / legal_name. Con una empresa de nombre inventado y una noche «no_se_pudo», el correo sale y
-- lleva ese nombre. Todo en una transacción con ROLLBACK.

begin;
do $$
declare a uuid; n date := '2026-12-13'; v jsonb; m text;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CN2fix: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  select id into a from public.company where public.cuenta_puede_salir(account_id) order by id limit 1;
  if a is null then raise exception 'PRUEBA CN2fix · 0: no hay empresa para probar.'; end if;
  update public.company set trade_name = 'Empresa Inventada Cuadre', legal_name = 'Razón Inventada SL' where id = a;
  delete from public.conta_erp10_cuadre where company_id = a;
  perform public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', a, 'noche', n, 'estado', 'no_se_pudo', 'motivo', 'ERP10 no contesta', 'intento', 3));
  v := public.conta_erp10_cuadre_avisar(n, true);
  if not coalesce((v ->> 'enviado')::boolean, false) then raise exception 'PRUEBA CN2fix · 1: el correo debía salir: %', v; end if;
  select message into m from public.system_alert_queue where kind = 'cuadre_erp10' and debounce_kind = 'cuadre_erp10-2026-12-13' limit 1;
  if m is null or position('Empresa Inventada Cuadre' in m) = 0 then raise exception 'PRUEBA CN2fix · 2: el correo lleva el nombre de la empresa.'; end if;
  raise notice 'PRUEBA CN2fix: comprobaciones en verde';
end $$;
rollback;
