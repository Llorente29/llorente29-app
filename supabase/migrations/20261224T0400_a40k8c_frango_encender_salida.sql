-- supabase/migrations/20261224T0400_a40k8c_frango_encender_salida.sql
--
-- FRANGO (1557) · SE VUELVE A ENCENDER SU SALIDA A ERP10 (23/12). Solo esa empresa (bd73d3ae-…). La apagó la 20261224T0230 para que Julio sacara la copia
-- de la empresa en Cegid sin que nada la cambiara. Julio, 23/12 22:53: «copia de seguridad hecha, podemos seguir». Mismo código (1557) y misma
-- fecha (01/01/2026): con otro código volvería a salir lo ya enviado.
--
-- Qué sale: lo que se validó mientras estaba apagada, 216 asientos: 29 de la segunda tanda de facturas (0230) y 187 del bloque 1 (2350 y 2355). La
-- cola los saca sola, una vez cada uno. De los 29, once se quedan parados con su motivo (cinco anulaciones con IVA y seis de Reino Unido): la conexión
-- no los admite y van a mano. Antes de lanzarla se ha buscado en la copia que ninguno esté ya en Cegid.
--
-- PARA, sin tocar nada, si la salida no está como la dejó la 0230, si hay algo a medio salir, o si espera algo que no es de esas dos tandas: eso
-- no se ha buscado en la copia.
--
-- autorizo: 20261224T0400_a40k8c_frango_encender_salida.sql (Julio, 23/12 22:53).
-- destruye: update en conta_erp10_salida_empresa, una fila. Por eso pide autorizo. Cómo estaba, en conta_respaldo_a40k8c_frango (clave 'salida').
-- Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261224T0400_a40k8c_frango_encender_salida.down.sql (la apaga; lo que ya haya entrado en Cegid, se queda).

do $$
declare
  v_e     constant uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065';
  v_quien constant text := 'Claude (encargo de Julio, 23/12)';
  v_antes jsonb; v_n int; v_mios int; v_suyos int;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'Frango · encender la salida: aquí no está la empresa: nada que hacer.'; return; end if;

  select b.antes into v_antes from public.conta_respaldo_a40k8c_frango b where b.clave = 'salida';
  perform 1 from public.conta_erp10_salida_empresa z where z.company_id = v_e and not z.encendida and z.codigo_erp10 = '1557' and z.desde = date '2026-01-01'
     and to_jsonb(z) - 'encendida' - 'cambiado_en' - 'cambiado_por_nombre' = v_antes - 'encendida' - 'cambiado_en' - 'cambiado_por_nombre' for update;
  if not found then raise exception 'Frango · encender la salida: no está como la dejó la 0230 (apagada, 1557, desde el 01/01/2026).'; end if;
  if exists (select 1 from public.conta_erp10_envio v where v.company_id = v_e and v.estado in ('enviando', 'duda')) then
    raise exception 'Frango · encender la salida: hay algo a medio salir o en duda.';
  end if;

  -- Lo que espera: lo mismo que mira la cola, y sin ningún envío. Todo tiene que ser de las dos tandas buscadas en la copia.
  select count(*), count(*) filter (where e.id in (select b.entry_id from public.conta_respaldo_a40k8c_frango b)),
         count(*) filter (where e.id in (select b.entry_id from public.conta_respaldo_jqgk4a_frango b))
    into v_n, v_mios, v_suyos
    from public.journal_entry e
   where e.company_id = v_e and e.status = 'validado' and e.entry_date >= date '2026-01-01'
     and e.source_type not in ('migrated', 'opening', 'closing', 'template', 'reversal') and e.external_program is null and e.import_run_id is null
     and not exists (select 1 from public.conta_erp10_envio v where v.entry_id = e.id);
  if v_n <> 216 or v_mios <> 29 or v_suyos <> 187 then
    raise exception 'Frango · encender la salida: esperan % asientos (% de la segunda tanda y % del bloque 1), y son 216 (29 y 187).', v_n, v_mios, v_suyos;
  end if;

  update public.conta_erp10_salida_empresa set encendida = true, cambiado_en = now(), cambiado_por_nombre = v_quien where company_id = v_e;
  if not exists (select 1 from public.conta_erp10_salida_empresa z where z.company_id = v_e and z.encendida
                   and to_jsonb(z) - 'encendida' - 'cambiado_en' - 'cambiado_por_nombre' = v_antes - 'encendida' - 'cambiado_en' - 'cambiado_por_nombre') then
    raise exception 'Frango · encender la salida: no queda encendida o ha cambiado algo más.';
  end if;
  raise notice 'Frango · salida a ERP10 encendida: esperan 216 asientos.';
end $$;
