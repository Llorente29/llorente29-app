-- TAR2 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. El disparador de la línea «marcó hecho el paso N» (0 antes, 1 después).
select 'disparador conta_crm_punto_hecho_despues' as clave, count(*)::text as valor
  from pg_trigger where tgname = 'conta_crm_punto_hecho_despues' and not tgisinternal;
