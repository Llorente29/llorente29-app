-- supabase/migrations/20261225T1805_c47bxi_ren16_no_se_quita_lo_ensenado.sql
--
-- cambia: public.conta_renta_quitar(uuid,uuid[]) · prueba: supabase/staging/sql/20261225_ren16_visto_bueno_prueba.sql
--
-- REN16 · Una renta que ya se le ha enseñado al cliente para que la apruebe tampoco se quita (misma firma; el resto, como estaba).
-- Va detrás de 20261225T1800_c47bxi_ren16_visto_bueno.sql. No cambia ninguna fila.
-- Vuelta atrás: supabase/vuelta-atras/20261225T1805_c47bxi_ren16_no_se_quita_lo_ensenado.down.sql

select public._respaldar_funcion('public.conta_renta_quitar(uuid,uuid[])', '20261225T1805_c47bxi_ren16_no_se_quita_lo_ensenado');

create or replace function public.conta_renta_quitar(p_cuenta uuid, p_declaraciones uuid[]) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare d record; v_n integer := 0;
begin
  perform public._conta_renta_exigir(p_cuenta);
  for d in select x.id, x.estado, x.crm_registro_id, coalesce(p.name, 'sin nombre') nombre from public.conta_renta_declaracion x
             left join public.party p on p.id = x.titular_party_id and p.account_id = x.account_id
            where x.account_id = p_cuenta and x.id = any (p_declaraciones) for update of x loop
    if exists (select 1 from public.conta_renta_respuesta z where z.declaracion_id = d.id) or exists (select 1 from public.conta_renta_papel z where z.declaracion_id = d.id and z.subido_at is not null and z.quitado_at is null) then
      raise exception 'RENTA · % ya ha contestado o subido documentos: su renta no se quita. Si no se va a hacer, pásala a «No la hacemos».', d.nombre using errcode = '22023';
    end if;
    if exists (select 1 from public.conta_renta_visto z where z.declaracion_id = d.id) then
      raise exception 'RENTA · a % ya se le ha enseñado su renta: no se quita. Si no se va a hacer, pásala a «No la hacemos».', d.nombre using errcode = '22023';
    end if;
    if d.estado in ('presentada', 'rectificada') or exists (select 1 from public.conta_renta_dato z where z.declaracion_id = d.id and z.origen <> 'sumied')
       or exists (select 1 from public.conta_renta_calculo z where z.declaracion_id = d.id)
       or exists (select 1 from public.conta_renta_persona z where z.declaracion_id = d.id and (z.papel <> 'declarante' or z.fecha_nacimiento is not null)
                    and z.datos ->> 'origen' is distinct from 'renta_anterior') then
      raise exception 'RENTA · la de % ya tiene datos: no se quita. Si no se va a hacer, pásala a «No la hacemos».', d.nombre using errcode = '22023';
    end if;
    if d.crm_registro_id is not null then
      update public.conta_crm_registro set archivado_at = now() where id = d.crm_registro_id and archivado_at is null;
    end if;
    delete from public.conta_renta_declaracion where id = d.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
