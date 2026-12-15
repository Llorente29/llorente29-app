# CONTEXTO_CLAUDE.md — índice

> **15/12/2026, por consumo.** Antes era un único fichero de 518 KB (unos 140.000
> tokens). La regla cero obligaba a leerlo entero en cada sesión, y cada paso
> posterior lo volvía a pagar. Ahora es este índice: el contenido está **íntegro,
> sin cambiar una coma**, en `docs/contexto/` (los cinco trozos, uno detrás de
> otro, son byte a byte el fichero de antes).

## Cómo se lee

1. Lee **este índice**, nada más, al empezar.
2. Si el encargo toca uno de los temas de abajo, **busca antes de leer**:
   `grep -n "palabra" docs/contexto/*.md` y lee solo ese tramo, con
   `sed -n 'A,Bp' fichero`. Nunca un trozo entero «por si acaso».
3. **Lo vivo, sobre lo de aquí**: las reglas de `CLAUDE.md`, el código, la base
   (`information_schema`) y la descripción del encargo mandan sobre cualquier
   cosa de estos trozos. Casi todo es de mayo a octubre de 2026.

## Los trozos

| Fichero | Tamaño | Qué tiene | Búscalo si… |
|---|---|---|---|
| `docs/contexto/1_estado_mayo_a_julio.md` | 287 KB | Partes de cierre de sesión del 19/06 al 20/07, lo más nuevo arriba: APK y auto-update, delivery (Glovo, HubRise, Catcher), Folvy Orders, Shop y Stripe, Copiloto multi-agente, recepciones, cliente 2 en Last, CRM de crecimiento F1. | tocas uno de esos módulos y necesitas la decisión de entonces. |
| `docs/contexto/2_cuentas_decisiones_y_estado.md` | 73 KB | §1.0–§1.4: cuentas (Folvy Interno, Llorente29), formación, MRP II, estado construido, integradores, deuda viva y hallazgos de entonces. | necesitas el porqué de la arquitectura. **Ojo:** lo de las cuentas está superado por la regla 9 de `CLAUDE.md`. |
| `docs/contexto/3_nota_historica_mayo.md` | 79 KB | §1.11: finales de mayo. Conector Last.app, editor de escandallos V1, AvT, estudio de competidores, merma. | escandallos, coste teórico o el origen del conector Last. |
| `docs/contexto/4_sesiones_junio.md` | 54 KB | Sesiones del 01/06 al 05/06: portal del trabajador (QR), bottom-tab, sistema de diseño de Kitchen, economía de plataformas, web y correo folvy.app, Folvy Connect, Supply C2, catálogo de marca. | portal del trabajador, diseño de Kitchen, Supply. |
| `docs/contexto/5_c06b_igic_y_promociones.md` | 25 KB | C06b (16/10), Sumied: el IGIC en el cierre del día (aparcado) y las promociones y envíos en el asiento de ventas del día. | asiento de ventas, promociones, IGIC. Es la sección que citan `scripts/conta/lib/libro.mjs` y `tests/conta/cumplimiento/libro-igic.test.ts`. |

## Dónde está lo de hoy

- **Reglas de trabajo y de producción:** `CLAUDE.md` (corto) y, con su historia
  entera, `docs/reglas_completas.md`.
- **Sumied (contabilidad, CRM, Renta):** `docs/conta/` y el código en
  `src/modules/conta/`.
- **Lo que pasó en cada encargo:** la descripción de su PR en GitHub.
