-- supabase/vuelta-atras/20261225T2100_c47bxi_ren18_tarea_guia.down.sql
-- REN18 · Quita la tarea de la guía con sus pasos y su copia. Se niega si ya ha llegado a Bitrix24 (allí no la quitaría) o si alguien ya la ha usado.
do $$
declare t constant uuid := '5e18a000-0000-4000-8000-000000000018';
begin
  if exists (select 1 from public.conta_crm_tarea_espejo where tarea_id = t and (bitrix_id is not null or creando_at is not null))
     or exists (select 1 from public.conta_crm_tarea_punto where tarea_id = t and hecho_at is not null)
     or exists (select 1 from public.conta_crm_comentario where objeto = 'tarea' and objeto_id = t and tipo = 'mensaje') then
    raise exception 'REN18 · la tarea ya está en Bitrix24 o ya se ha usado: archívala desde su ficha.';
  end if;
  delete from public.conta_crm_tarea where id = t;
end $$;
