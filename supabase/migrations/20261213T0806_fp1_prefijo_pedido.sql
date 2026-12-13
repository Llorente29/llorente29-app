-- supabase/migrations/20261213T0806_fp1_prefijo_pedido.sql
--
-- FP1 (13/12) · El número de pedido del TPV del banco (Redsys) lleva delante el prefijo de la empresa
-- (conta_cobro_redsys.pedido_prefijo, de la 0805). Así Sumied puede compartir el terminal con otro programa (QBO cobra
-- hoy con el mismo terminal desde Bitrix24) sin repetir un número: Redsys rechaza un pedido repetido en el mismo terminal.
-- Sin prefijo, el número es el de siempre: la fecha y la hora (AAMMDDHH) y 4 cifras al azar. Con prefijo de N cifras, el
-- prefijo, las últimas 8-N cifras de AAMMDDHH y las 4 al azar: siempre 12 cifras (Redsys admite hasta 12, las 4
-- primeras numéricas). La unicidad la sigue guardando conta_enlace_pago_intento (pedido único), con sus 20 intentos.
--
-- cambia: public.conta_enlace_pago_pedido · prueba: supabase/staging/sql/20261213_fp1_formas_de_pago_prueba.sql
--   La MISMA firma; sin prefijo, lo mismo que antes. Respaldo antes (_respaldar_funcion), para la vuelta atrás. Solo la
--   llama conta-pago al abrir un pago con Redsys: no está en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261213T0806_fp1_prefijo_pedido.down.sql

select public._respaldar_funcion('public.conta_enlace_pago_pedido(text,numeric)', '20261213T0806_fp1_prefijo_pedido');

create or replace function public.conta_enlace_pago_pedido(p_token text, p_importe numeric)
returns text language plpgsql security definer set search_path = public as $$
declare e public.conta_enlace_pago; v_pedido text; i int := 0; v_prefijo text;
begin
  select * into e from public.conta_enlace_pago where token = p_token and status = 'abierto';
  if e.id is null then raise exception 'Ese enlace no está abierto.' using errcode = 'P0002'; end if;
  select coalesce(pedido_prefijo, '') into v_prefijo from public.conta_cobro_redsys where company_id = e.company_id;
  v_prefijo := coalesce(v_prefijo, '');
  loop
    i := i + 1;
    v_pedido := v_prefijo || right(to_char(now() at time zone 'Europe/Madrid', 'YYMMDDHH24'), 8 - length(v_prefijo))
                || lpad(floor(random() * 10000)::int::text, 4, '0');
    begin
      insert into public.conta_enlace_pago_intento (pedido, enlace_id, proveedor, importe) values (v_pedido, e.id, 'redsys', p_importe);
      exit;
    exception when unique_violation then
      if i >= 20 then raise; end if;
    end;
  end loop;
  update public.conta_enlace_pago set sesion = 'redsys:' || v_pedido where id = e.id;
  return v_pedido;
end $$;
revoke all on function public.conta_enlace_pago_pedido(text, numeric) from public, anon, authenticated;
grant execute on function public.conta_enlace_pago_pedido(text, numeric) to service_role;
