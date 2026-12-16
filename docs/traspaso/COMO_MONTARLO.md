# Cómo montar la segunda cuenta y trabajar en paralelo

Para Julio. Objetivo: que la **cuenta B** (nueva suscripción de Claude) lleve **CRM y Renta**, y la **cuenta A** (la actual) siga con **autónomos, sociedades, facturación, cobros y la cuenta de otra empresa del grupo de enero**. Las dos trabajan sobre el mismo repositorio `Llorente29/llorente29-app` y la misma base de Supabase, así que lo importante es no pisarse.

## 1. Alta de la cuenta B (una sola vez, ~10 min)
1. Ve a claude.ai y crea una cuenta con **otro correo** (no el de la cuenta A). Contrata el plan que quieras (Max si va a trabajar mucho; el uso se cuenta por cuenta, no se comparte).
2. Entra en **claude.ai/code** (Claude Code en la web). Es lo más simple: no instalas nada. Alternativa: la app de escritorio de Claude (pestaña Code).
3. Conecta GitHub: en Claude Code pulsa «Conectar GitHub» e inicia sesión con **tu usuario `Llorente29`** (el mismo dueño del repo, así no hay que invitar a nadie). Instala la «Claude GitHub App» si te la pide y dale acceso al repo `llorente29-app`.
4. Crea el entorno: elige el repo `Llorente29/llorente29-app`, rama base `main`. Red: la normal de la plantilla (si algo se bloquea, Claude te dirá qué host abrir).
5. **Supabase y secretos:** la cuenta B no necesita claves de producción. Trabaja en local y en staging a través de GitHub Actions (igual que ahora). **No pegues nunca claves ni tokens en el chat.**

## 2. Primer mensaje a pegar en la cuenta B
Pega esto en la primera sesión (cámbialo para Renta si toca):

> Soy Julio. Trabajas en el repo Llorente29/llorente29-app. Lee `CLAUDE.md` (reglas de trabajo), luego `docs/traspaso/TRASPASO_CRM.md` (o `TRASPASO_RENTA.md`) y `docs/traspaso/COMO_MONTARLO.md`. Tutéame y responde corto, en español. Solo tocas CRM (`src/modules/conta/crm/`) y/o Renta (`src/modules/conta/renta/`). Un PR pequeño por sesión. No fusionas: fusiono yo con «fusiona N». Empieza por el primer paso pendiente del traspaso y dime el plan en 5 líneas antes de construir.

Los tres ficheros ya están en el repo, en `docs/traspaso/` (los sube un PR que solo tienes que fusionar con «fusiona N»). La cuenta B no ve la memoria de este proyecto, así que dile que lea esa carpeta.

## 3. Cómo trabajar (reglas de oro)
- **Una sesión = un PR = un paso.** Al acabar, la sesión deja un resumen de 10 líneas (rama, PR, qué falta) y se cierra. La siguiente empieza limpia con ese resumen. Esto ahorra mucho consumo.
- **Ramas:** `crm/<tema>` y `renta/<tema>` (p. ej. `crm/ficha-f2-campos`, `renta/paso5-ganancias`). Nunca trabajar sobre `main`.
- **Modelo:** Opus (esfuerzo alto) para diseñar, decidir arquitectura, cálculos de impuestos y migraciones con riesgo; **Sonnet (medio)** para construir lo ya decidido. Nunca el nivel «extra» salvo orden tuya. Si Sonnet falla repetidamente o el CI sale rojo más de 2 veces, para y avisa.
- **Maqueta antes de pantalla nueva:** lista de comprobación frente a los líderes (Attio, Pipedrive, HubSpot, Karbon, TaxDome) → tu OK → PR pequeño → captura comparada con la maqueta.
- **Capturas solo al final** del paso, no en cada vuelta.
- **Nunca tocar** (es de la cuenta A): autónomos, sociedades, facturación/emisión («Facturar el mes»), cobros GoCardless, recobro/avisos de impago, cuenta de otra empresa del grupo, `App.tsx`, `AppContext.tsx`, menú/diseño general sin pedirlo, ni `hubrise-webhook`. Si CRM/Renta necesita algo de ahí, se **pide por escrito** (ver §5) y lo hace la cuenta A.
- **Base de datos:** los cambios van en migraciones del repo, con su «tanda» (`supabase/produccion/tandas/<producto>/<rama>/` y `supabase/staging/tandas/<producto>/<rama>.txt`). Ensayo en `rollback` antes del real. La sesión lanza el **ensayo y el real** de «Aplicar en producción» y te avisa; **tú das la última aceptación** en el entorno «produccion» de GitHub (botón de aprobar).
- **Fusionar:** solo tú, escribiendo «fusiona N» en la sesión (o el botón de GitHub). Antes de cualquier push a `main`: `npm run build` limpio.
- **Datos personales reales:** nunca en el repo, PR ni capturas (el repo es público). Datos inventados.
- **Bitrix24 de QBO:** solo lectura. Ningún usuario de Bitrix recibe avisos. **Prohibido desconectar el WhatsApp de QBO (el número de WhatsApp de la gestoría).** Nada a clientes sin tu OK.

## 4. Cómo evitar choques entre las dos cuentas
| | Cuenta A (actual) | Cuenta B (nueva) |
|---|---|---|
| Zona del repo | autónomos, sociedades, `facturacion`, cobros, recobro, Cegid | `src/modules/conta/crm/**`, `src/modules/conta/renta/**`, `tests/**/crm`, `tests/**/renta` |
| Ramas | `claude/…`, `conta/…` | `crm/…`, `renta/…` |
| Tablas | `conta_*` (facturas, cobros, party…) | `conta_crm_*`, `conta_renta_*` |
| Migraciones | las suyas | nombre `AAAAMMDDTHHMM_crm_<qué>.sql` / `…_renta_<qué>.sql` |

Reglas:
1. **Migraciones:** el nombre nunca se repite. Antes de crear una, `ls supabase/migrations | tail` y usar una hora (HHMM) posterior a la última que exista. La cuenta B usa el sufijo `_crm_` o `_renta_`; así se ve de quién es. Una tanda por rama; nadie edita la tanda de otra (`tanda.mjs ajenos` lo comprueba).
2. **Antes de empezar cada sesión:** `git fetch` y traer `main` a la rama (merge, nunca rebase ni push forzado).
3. **Ficheros compartidos** (`productos.ts`, `nucleo/mapa.ts`, `supabase/config.toml`, listas de pruebas): cambios mínimos y avisar; son los que más chocan. Una función nueva se declara en `supabase/config.toml` en el mismo PR.
4. **Una cosa en producción a la vez:** no lances el «real» de B mientras la cuenta A tiene uno en marcha (mira la pestaña Actions). Dos e2e/ensayos a la vez en la misma rama no.
5. **Avisar aquí:** cuando B fusione algo, dilo en este proyecto (una línea: «#N fusionado: qué es, migración sí/no») para que la memoria y la cuenta A lo sepan. Y al revés: la cuenta A avisa a B si fusiona algo que toca `party`, el menú o la facturación.
6. **Consumo:** una sesión a la vez por cuenta (máx. 2). El límite semanal de cada cuenta es independiente. No comprar créditos extra.

## 5. Si B necesita algo de la zona de A
Escribe un «pedido» de 5 líneas (qué, por qué, qué función/tabla) y pégalo en el hilo de la cuenta A. Ejemplos ya conocidos: el nombre de cada trabajador impreso en la factura; retención 15 % por cliente en «Facturar el mes»; cobro suelto desde la ficha.

## 6. Orden de arranque sugerido
1. Cuenta B, sesión 1 (Sonnet): **CRM — ficha de gestoría F2** (ver `TRASPASO_CRM.md`).
2. Cuenta B, sesión 2 (Opus, cuando toque): **Renta — paso 5** (ver `TRASPASO_RENTA.md`).
3. Después, uno por uno. No más de 2 sesiones de B a la vez.


> Versión sin datos internos para el repo público: teléfonos, portales y cifras de clientes se pasan por privado.
