-- supabase/vuelta-atras/20261216T1740_da1c_deuda_real_anny.down.sql
--
-- DA1c · La vuelta atrás de la 1740: fuera la deuda anterior que cargó (por su nota), el enlace del cliente de
-- GoCardless con su ficha y lo que puso el cruce con la otra empresa; los recibos, rehechos desde diciembre.
-- sin prueba con datos: en staging no está la empresa que carga la 1740 (es de producción); su efecto se midió en producción en un ensayo revertido (16/12 11:40Z) y el ensayo del workflow lo repite.
do $$
declare
  v_anny constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_gc_sin_ficha constant text := 'CU001KCEB5V1HR';
  v_ficha constant uuid := '0c18c017-f66c-429d-8df9-af5eb61f3e8a';
begin
  if not exists (select 1 from public.company where id = v_anny) then return; end if;
  delete from public.conta_deuda_anterior where company_id = v_anny and nota = 'DA1c · 16/12 · deuda real cargada con Julio';
  if exists (select 1 from public.conta_gestoria_decision
              where company_id = v_anny and tipo = 'enlace' and gc_cliente_id = v_gc_sin_ficha and frase like 'Enlazado (DA1c%') then
    update public.conta_gc_cliente set party_id = null, casado_por = null
     where company_id = v_anny and gc_id = v_gc_sin_ficha and party_id = v_ficha;
    delete from public.conta_cobro_cliente
     where company_id = v_anny and party_id = v_ficha and gc_cliente_id = v_gc_sin_ficha and updated_by_name = 'Julio (cargado por Claude)';
    delete from public.conta_gestoria_decision
     where company_id = v_anny and tipo = 'enlace' and gc_cliente_id = v_gc_sin_ficha and frase like 'Enlazado (DA1c%';
  end if;
  delete from public.conta_gc_cobro_otra_via where company_id = v_anny and movement_id is not null;
  perform public._conta_recibos_control_rehacer_desde(v_anny, date '2026-12-01');
end $$;
