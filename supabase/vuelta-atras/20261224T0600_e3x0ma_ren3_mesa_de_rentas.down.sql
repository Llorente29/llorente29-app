-- supabase/vuelta-atras/20261224T0600_e3x0ma_ren3_mesa_de_rentas.down.sql
-- Vuelta atrás de REN3: conta_renta_pasar_libros como estaba, y fuera la mesa y su permiso. Las declaraciones, las personas y las fichas del CRM
-- que se hayan abierto se quedan: son datos del despacho.
select public._restaurar_funcion('public.conta_renta_pasar_libros(uuid,uuid,integer,jsonb)', '20261224T0600_e3x0ma_ren3_mesa_de_rentas');
do $$
declare t text;
begin
  foreach t in array array['conta_renta_declaracion', 'conta_renta_persona', 'conta_renta_dato', 'conta_renta_dato_cambio', 'conta_renta_inmueble',
                           'conta_renta_valor_operacion', 'conta_renta_arrastre', 'conta_renta_calculo', 'conta_renta_caso_prueba'] loop
    execute format('drop policy if exists renta_quien on public.%I', t);
  end loop;
end $$;
drop function if exists public.conta_renta_responsable(uuid, uuid);
drop function if exists public.conta_renta_mover(uuid, uuid, date, bigint, text);
drop function if exists public.conta_renta_familia_guardar(uuid, text, jsonb);
drop function if exists public.conta_renta_candidatos(uuid, integer);
drop function if exists public.conta_renta_ejercicios(uuid);
drop function if exists public.conta_renta_lista(uuid, integer);
drop function if exists public.conta_renta_quitar(uuid, uuid[]);
drop function if exists public.conta_renta_abrir(uuid, integer, uuid[]);
drop function if exists public._conta_renta_es_sociedad(text);
drop function if exists public._conta_renta_montar(uuid);
drop function if exists public._conta_renta_exigir(uuid);
drop function if exists public.conta_renta_puedo(uuid);
drop function if exists public._conta_renta_cuentas();
