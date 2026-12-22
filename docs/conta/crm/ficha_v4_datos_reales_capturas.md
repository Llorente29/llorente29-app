# Ficha v4 con datos reales · la real frente a la maqueta v4.2

`comparar-<cliente>-<tema>.png`: a la izquierda, la ficha real en staging (1440 px); a la derecha, la maqueta
(`docs/conta/crm/ficha_v4_maqueta.html?d=c42`). También salen sueltas: `real-…` y `maqueta-…`.

- **Clientes (todo inventado, `supabase/seeds/conta/seed_ficha_v4_datos_reales_staging.sql`):**
  - `recien-importado`: «Importados Inventados, S.L.»: 12 cuotas repetidas (3 + 6 + 3), 9 «Creada en Bitrix24», sin contactos
    en Bitrix24, 7 trámites abiertos (3 parados) y un contacto solo en GoCardless;
  - `lleno`: «Talleres Ejemplo del Levante, S.L.», el caso de la maqueta (185 €/mes, retención 7 %, domiciliación, dos contactos).
- **Sin cobros ni facturas de Sumied:** la semilla nunca escribe en ellos; las facturas que salen son las de DiezREC (inventadas, por NIF) y «Al mes» sale de las cuotas de GoCardless.
- **Origen:** la e2e `tests/e2e/conta/crm/fichaV4DatosReales.spec.ts`. Las PNG van como artefacto del run y a `capturas/<rama>`;
  la rama del PR no lleva ninguna.
