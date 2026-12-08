-- supabase/vuelta-atras/20261216T1130_mfc_marca_varias_subcuentas.down.sql
--
-- MFC · Vuelta atrás de la 1130: _journal_entry_validar y _conta_informe_apuntes vuelven a las de antes (desde su
-- respaldo); fuera las funciones de la pantalla, la de la marca de un apunte, la vista y la tabla. No cierra
-- journal_entry. Lo que se escribió al validar (la marca en apuntes que no la traían) se queda: es un asiento
-- validado y no se toca (se dice en el parte).
-- Lo primero, TODO lo que quitar la tabla cierra (la vista y su tabla, y las tablas madre de sus claves ajenas), de una
-- vez y SIN ESPERAR (nowait): si algo está ocupado, se suelta lo cogido y se reintenta. Así esta vuelta atrás nunca espera
-- con algo cogido, y no puede entrar en un deadlock con quien lee el informe (que lee la vista y las madres): en staging
-- hubo tres esperando (runs 48064362014, 48065182746 y 48070102559). Como mucho ~30 s; si no, para y lo dice.
do $$
declare i int := 0;
begin
  if to_regclass('public.conta_subcuenta_marca') is null then return; end if;
  loop
    begin
      lock table public.conta_subcuenta_marca, public.conta_marca_subcuenta, public.company_account, public.brand,
                 public.company, public.accounts in access exclusive mode nowait;
      exit;
    exception when lock_not_available then
      i := i + 1;
      if i >= 150 then raise exception 'MFC vuelta atrás: no se han podido cerrar las tablas en 30 s (hay quien las está usando). Prueba otra vez.'; end if;
      perform pg_sleep(0.2);
    end;
  end loop;
end $$;
select public._restaurar_funcion('public._journal_entry_validar(uuid,text)', '20261216T1130_mfc_marca_varias_subcuentas');
drop function if exists public._conta_marca_al_validar(uuid);
select public._restaurar_funcion('public._conta_informe_apuntes(uuid,date,date)', '20261216T1130_mfc_marca_varias_subcuentas');
comment on function public._conta_informe_apuntes(uuid, date, date) is
  'E6d. Lo validado (y lo anulado, que su contraasiento compensa) de una empresa entre dos fechas, sumado por cuenta, mes, local, marca, canal y común, con la clase del asiento: apertura, regularización, cierre o normal (también la regularización y el cierre traídos de ERP10). Con la RLS de quien lee.';
drop function if exists public.conta_marca_subcuenta_quitar(uuid, uuid);
drop function if exists public.conta_marca_subcuenta_poner(uuid, uuid, uuid, text, text);
drop function if exists public.conta_marcas_subcuentas(uuid);
drop function if exists public.conta_marca_de_apunte(uuid, uuid, uuid);
drop view if exists public.conta_subcuenta_marca;
drop table if exists public.conta_marca_subcuenta;
drop function if exists public._tg_conta_marca_subcuenta_valida();
drop function if exists public._conta_marca_subcuenta_valida(uuid, uuid, uuid, text);
