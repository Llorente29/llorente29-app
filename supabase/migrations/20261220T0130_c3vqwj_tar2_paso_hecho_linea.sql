-- cambia: public.conta_crm_tarea_punto · prueba: supabase/staging/sql/20261220_tar2_paso_hecho_prueba.sql
-- supabase/migrations/20261220T0130_c3vqwj_tar2_paso_hecho_linea.sql
--
-- TAR2 · Marcar un paso hecho (o volver a abrirlo) deja su línea de sistema en el chat de la tarea («Julio marcó hecho el paso 1: …»,
-- con datos.punto_id) y, al marcarlo, avisa a quien lleva la tarea (responsable, quien la encargó y sus personas), salvo a quien lo marca.
-- SOLO AÑADE una función y un disparador AFTER UPDATE de hecho_at en conta_crm_tarea_punto. No cambia ninguna fila ni columna.
-- Los avisos son internos (equipo del despacho); nada llega a clientes ni al camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261220T0130_c3vqwj_tar2_paso_hecho_linea.down.sql

set local lock_timeout = '20s';

create or replace function public._conta_crm_punto_hecho_despues() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_yo uuid := auth.uid(); v_quien text; v_num int; v_hecho boolean := new.hecho_at is not null; v_texto text;
  v_titulo text; v_registro uuid; u uuid;
begin
  if (old.hecho_at is null) = (new.hecho_at is null) then return null; end if;
  v_quien := public._conta_crm_persona_nombre(new.account_id, v_yo);
  -- El número del paso es el mismo que enseña la pantalla: fases por su primer orden y, dentro, por orden.
  select count(*) into v_num from public.conta_crm_tarea_punto p
   where p.tarea_id = new.tarea_id
     and ((select min(x.orden) from public.conta_crm_tarea_punto x where x.tarea_id = p.tarea_id and x.lista = p.lista), p.orden, p.id)
      <= ((select min(x.orden) from public.conta_crm_tarea_punto x where x.tarea_id = new.tarea_id and x.lista = new.lista), new.orden, new.id);
  v_texto := v_quien || case when v_hecho then ' marcó hecho el paso ' else ' volvió a abrir el paso ' end || v_num || ': ' || left(new.texto, 300);
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, autor_id, texto, datos)
  values (new.account_id, 'tarea', new.tarea_id, 'sistema', v_yo, v_texto,
          jsonb_build_object('accion', 'paso', 'punto_id', new.id, 'hecho', v_hecho, 'numero', v_num));
  if v_hecho then
    select t.titulo, t.registro_id into v_titulo, v_registro from public.conta_crm_tarea t where t.id = new.tarea_id;
    for u in
      select x from (
        select t.responsable_id x from public.conta_crm_tarea t where t.id = new.tarea_id
        union select t.creada_por from public.conta_crm_tarea t where t.id = new.tarea_id
        union select pe.user_id from public.conta_crm_tarea_persona pe where pe.tarea_id = new.tarea_id) s
       where x is not null and x is distinct from v_yo
    loop
      perform public._conta_crm_avisar(new.account_id, u, v_texto || ' («' || coalesce(v_titulo, '…') || '»)', 'tarea', new.tarea_id, v_registro);
    end loop;
  end if;
  return null;
end $$;
revoke all on function public._conta_crm_punto_hecho_despues() from public, anon, authenticated;

drop trigger if exists conta_crm_punto_hecho_despues on public.conta_crm_tarea_punto;
create trigger conta_crm_punto_hecho_despues after update of hecho_at on public.conta_crm_tarea_punto
  for each row execute function public._conta_crm_punto_hecho_despues();
