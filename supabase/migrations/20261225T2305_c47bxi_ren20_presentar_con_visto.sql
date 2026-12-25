-- supabase/migrations/20261225T2305_c47bxi_ren20_presentar_con_visto.sql
--
-- cambia: public.conta_renta_mover(uuid,uuid,date,bigint,text) · prueba: supabase/staging/sql/20261225_ren20_presentar_con_visto_prueba.sql
--
-- REN20 · UNA RENTA NO PASA A «PRESENTADA» SIN EL VISTO BUENO DEL CLIENTE a ese mismo resultado, o sin apuntar por qué no lo tiene (Julio, 25/12: «Al
-- aprobarla, antes de presentar»). El motivo queda en la renta mientras esté presentada. Misma firma; el resto, como estaba.
-- Va detrás de 20261225T2300_c47bxi_ren20_presentar_con_motivo.sql. No cambia ninguna fila: lo ya presentado se queda como está.
-- Vuelta atrás: supabase/vuelta-atras/20261225T2305_c47bxi_ren20_presentar_con_visto.down.sql

select public._respaldar_funcion('public.conta_renta_mover(uuid,uuid,date,bigint,text)', '20261225T2305_c47bxi_ren20_presentar_con_visto');

create or replace function public.conta_renta_mover(p_declaracion uuid, p_paso uuid, p_dia date default null, p_resultado_cents bigint default null, p_justificante text default null)
returns void language plpgsql volatile security definer set search_path = public as $$
declare d public.conta_renta_declaracion; v_clave text; v_emb uuid;
begin
  select * into d from public.conta_renta_declaracion where id = p_declaracion for update;
  if d.id is null or not public.conta_renta_puedo(d.account_id) then raise exception 'RENTA · esta declaración no existe o no es de este despacho.' using errcode = '42501'; end if;
  perform public._conta_renta_montar(d.id);
  select * into d from public.conta_renta_declaracion where id = p_declaracion;
  select s.clave, s.embudo_id into v_clave, v_emb from public.conta_crm_paso s join public.conta_crm_registro r on r.id = d.crm_registro_id and r.embudo_id = s.embudo_id
   where s.id = p_paso and s.archivado_at is null;
  if v_clave is null then raise exception 'RENTA · ese paso no es del embudo de Renta.' using errcode = '22023'; end if;
  if v_clave = 'presentada' then
    if p_dia is null or p_resultado_cents is null then raise exception 'RENTA · para darla por presentada hacen falta el día y el resultado.' using errcode = '22023'; end if;
    if p_dia > (now() at time zone 'Europe/Madrid')::date or p_dia <= make_date(d.ejercicio, 12, 31) then
      raise exception 'RENTA · el día de presentación no vale para la renta de %.', d.ejercicio using errcode = '22023';
    end if;
    -- REN20 · Con el visto bueno del cliente a ese mismo resultado, o con el motivo apuntado.
    if exists (select 1 from public.conta_renta_visto v where v.declaracion_id = d.id and v.retirado_at is null and v.aprobado_at is not null and v.resultado_cents = p_resultado_cents and v.modalidad = d.modalidad) then
      d.presentada_sin_visto := null;
    elsif d.presentada_sin_visto is null then
      raise exception 'RENTA · el cliente no ha aprobado ese resultado en su enlace. Si aun así ya está presentada, apunta el motivo.' using errcode = '22023';
    end if;
    update public.conta_renta_declaracion set presentada_sin_visto = d.presentada_sin_visto, estado = 'presentada', resultado_cents = p_resultado_cents, justificante = nullif(btrim(p_justificante), ''),
           presentada_at = (p_dia + time '12:00') at time zone 'Europe/Madrid' where id = d.id;
  elsif d.estado in ('presentada', 'rectificada') then
    update public.conta_renta_declaracion set resultado_cents = null, justificante = null, presentada_at = null, presentada_sin_visto = null,
           estado = case when exists (select 1 from public.conta_renta_calculo z where z.declaracion_id = d.id) then 'revisada' else 'borrador' end where id = d.id;
  end if;
  update public.conta_crm_registro set paso_id = p_paso where id = d.crm_registro_id and paso_id is distinct from p_paso;
end $$;

-- La función nueva de la T2300, en su módulo.
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
