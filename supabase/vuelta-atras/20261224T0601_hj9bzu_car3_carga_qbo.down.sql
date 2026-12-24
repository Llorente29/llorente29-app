-- supabase/vuelta-atras/20261224T0601_hj9bzu_car3_carga_qbo.down.sql
--
-- CAR3 · Vuelta atrás de la carga: deshace sus cambios «carga», del último al primero, y devuelve a las personas su
-- departamento y suplente. Las personas creadas se quedan (ya salían de la copia), sin departamento ni áreas.
-- AUTORIZO: borra el ajuste y las áreas que puso la carga. Si después de la carga alguien cambió las carteras, para.
-- sin prueba con datos: se probó en local cargando, deshaciendo y comparando.
set local lock_timeout = '20s';
do $$
declare cta constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; k record; j jsonb;
begin
  if to_regclass('public.conta_car3_respaldo') is null or not exists (select 1 from public.conta_car3_respaldo) then return; end if;
  if exists (select 1 from public.conta_crm_cartera_cambio where account_id = cta and deshecho_at is null and que <> 'carga') then
    raise exception 'CAR3 vuelta atrás: alguien cambió las carteras después de la carga. Hay que mirarlo a mano.';
  end if;
  perform set_config('conta_crm.sin_avisos', '1', true);
  delete from public.conta_crm_cartera_ajuste where account_id = cta;
  for k in select id from public.conta_crm_cartera_cambio where account_id = cta and que = 'carga' and deshecho_at is null order by orden desc loop
    j := public._conta_crm_cartera_deshacer_hacer(cta, k.id);
    if coalesce((j ->> 'sin_tocar')::integer, 0) > 0 then
      raise exception 'CAR3 vuelta atrás: % clientes cambiaron después de la carga. Hay que mirarlos a mano.', j ->> 'sin_tocar';
    end if;
  end loop;
  delete from public.conta_crm_persona_area a using public.conta_car3_respaldo r
   where r.que = 'area_puesta' and a.persona_id = (r.fila ->> 'persona_id')::uuid and a.area = r.fila ->> 'area';
  update public.conta_crm_persona p set departamento_id = (r.fila ->> 'departamento_id')::uuid, suplente_id = (r.fila ->> 'suplente_id')::uuid
    from public.conta_car3_respaldo r where r.que = 'persona' and p.id = r.clave::uuid and p.account_id = cta;
  update public.conta_crm_persona p set departamento_id = null, suplente_id = null
   where p.account_id = cta and p.bitrix_id in ('39', '1669', '2198', '37') and p.user_id is null
     and not exists (select 1 from public.conta_car3_respaldo r where r.que = 'persona' and r.clave = p.id::text);
  perform set_config('conta_crm.sin_avisos', '', true);
end $$;
drop table if exists public.conta_car3_respaldo;
