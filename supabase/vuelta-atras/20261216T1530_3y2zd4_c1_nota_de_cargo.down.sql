-- supabase/vuelta-atras/20261216T1530_3y2zd4_c1_nota_de_cargo.down.sql
--
-- C1 · La vuelta atrás de la 1530: las tres funciones vuelven a las de antes desde su respaldo (byte a byte), fuera el
-- disparador, las dos funciones nuevas y el contador. Las columnas de conta_recibo se quitan SOLO si ninguna nota tiene
-- número: si ya se emitió alguna, el número se queda guardado (no se pierde un número dado) y la vuelta atrás lo dice.
select public._restaurar_funcion('public.conta_cobro_guardar(uuid,text,jsonb,jsonb,text)', '20261216T1530_3y2zd4_c1_nota_de_cargo');
select public._restaurar_funcion('public.conta_cobro_para_enviar(uuid,text)', '20261216T1530_3y2zd4_c1_nota_de_cargo');
select public._restaurar_funcion('public.conta_pantalla_cobro(uuid,uuid,text)', '20261216T1530_3y2zd4_c1_nota_de_cargo');
drop trigger if exists conta_recibo_nota_fija on public.conta_recibo;
drop function if exists public._conta_recibo_nota_fija();
drop function if exists public.conta_notas_emitir(uuid, text, text);
drop function if exists public.conta_nota_anular(uuid, text);
do $$
begin
  if exists (select 1 from public.conta_recibo where numero is not null) then
    raise notice 'C1 · vuelta atrás: hay notas con número; se quedan las columnas y el contador para no perder ningún número.';
  else
    alter table public.conta_recibo drop constraint if exists conta_recibo_numero_forma;
    drop index if exists public.conta_recibo_numero;
    alter table public.conta_recibo drop column if exists numero, drop column if exists emitida_at,
      drop column if exists emitida_por_name, drop column if exists anulada_motivo;
    drop table if exists public.conta_nota_cargo_contador;
  end if;
end $$;
