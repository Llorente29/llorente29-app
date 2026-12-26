-- supabase/migrations/20261226T0800_em4x7z_fx27_qbo_concepto_cuota.sql
--
-- FX27 · QBO: el concepto de Cegid de una cuota mensual que no lo tenía, el de la gestoría mensual (00001), como lo eligió Julio (26/12). Sin él, su
-- cobro de enero no se podría facturar. Es lo mismo que «confirmar el concepto» en «Facturar el mes». Ningún importe cambia. No toca GoCardless, Cegid
-- ni facturas; nada va a clientes.
--
-- El repositorio es público: aquí no hay nombres. La cuota se busca por el md5 de su id.
-- LA GUARDA: si la cuota no está como se midió el 26/12, para sin cambiar nada. Si ya tiene concepto, no lo pisa.
-- Vuelta atrás: supabase/vuelta-atras/20261226T0800_em4x7z_fx27_qbo_concepto_cuota.down.sql
do $$
declare v_qbo constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v_cuenta uuid; v_gc text;
begin
  select account_id into v_cuenta from public.company where id = v_qbo;
  if v_cuenta is null then raise notice 'fx27: esta base no tiene a QBO; no se cambia nada.'; return; end if;
  select gc_id into v_gc from public.conta_gc_suscripcion
   where company_id = v_qbo and md5(gc_id) = '695a5f763d75dc2d2dd3d956d8dbf9fa' and estado = 'active' and proximo_cobro_importe = 84.70 and nombre ilike 'gestion contable%';
  if v_gc is null then raise exception 'fx27: la cuota no está como se midió; no se cambia nada.'; end if;
  if exists (select 1 from public.conta_cegid_concepto_elegido where company_id = v_qbo and que = 'suscripcion' and gc_id = v_gc) then
    raise notice 'fx27: esa cuota ya tiene concepto; no se toca.'; return;
  end if;
  insert into public.conta_cegid_concepto_elegido (company_id, account_id, que, gc_id, concepto, quien)
    values (v_qbo, v_cuenta, 'suscripcion', v_gc, '00001', 'Julio (26/12, FX27)');
  raise notice 'fx27: 1 concepto elegido.';
end $$;
