# Indicadores del despacho · fase 0 · medir y leer la historia

Diseño: `docs/conta/despacho/indicadores_diseno_v2.md` §8 «Fase 0», §5.1, §5.3 y §2.5.

## 1 · Medir (solo lectura, se puede lanzar ya)

`medir_historia.sql`: cinco medidas por cuenta, con el corte fijo del 19/12/2026 a las 12:00 de Madrid, dentro de
`begin transaction read only … rollback`:

1. volumen contable por fuente y mes (Sumied o migrado; §2.5);
2. ejercicios de DiezREC leídos, con facturas, clientes y fechas;
3. meses de GoCardless y devoluciones;
4. tipos de la copia de Bitrix24 y desde cuándo;
5. desde cuándo hay modelos (`tax_return`) y recibos (`conta_recibo_control`).

```sh
psql "$URL_LECTURA" -v cuenta="'<uuid de la cuenta del despacho>'" -f scripts/conta/despacho/indicadores/medir_historia.sql
```

## 2 · Las tres lecturas de historia (preparadas, NO lanzadas: las decide Julio)

Estas lecturas escriben en tablas que ya existen (`conta_cegid_factura`, `conta_gc_cobro`). No tocan la emisión. Esta
sesión no las lanza.

| Lectura | Qué se pide | Dónde escribe | Para qué cifra |
|---|---|---|---|
| DiezREC 2024 | `conta-cegid-leer` con `{ company_id, accion: 'leer', que: 'facturas', ejercicio: 2024, pagina }`, página a página, hasta la última | `conta_cegid_factura` | C3 del año anterior, R2 (24 meses) |
| DiezREC 2025 | Igual, con `ejercicio: 2025` | `conta_cegid_factura` | C1, C3 y C5 con año anterior; R0 de 12 meses |
| GoCardless 13 meses | Una pasada de `conta-gocardless-leer` con 13 meses en vez de 6 (`desdeHaceMeses(hoy, 6)` en `lectura.ts`). Hoy el lector no admite el rango por parámetro: hace falta un cambio de una línea en la función, que es de la cuenta A (cobros de GoCardless): **se le pide a la cuenta A, no se toca aquí** | `conta_gc_cobro` | K2 con serie y año anterior |

Antes y después de cada lectura, `medir_historia.sql` (las medidas 2 y 3 dicen si ha entrado).

## 3 · Qué enseña la pantalla mientras tanto

Dirección › Indicadores (`/conta/crm/indicadores`) pinta lo que haya. Una cifra sin la historia que necesita dice
«Sin serie todavía» y qué le falta («Hacen falta 24 meses de DiezREC (hay 11)»), nunca un cero.

## 4 · Las respuestas que sirve la e2e

La función llega a staging con la tanda; hasta entonces, la e2e de la pantalla sirve lo que la función **de verdad**
devuelve sobre un despacho inventado, en la base local y en ROLLBACK: `mock_e2e.sql`, lanzado con
`generar_mock_e2e.sh`, escribe `tests/e2e/conta/crm/indicadores-datos/{panel,panel-coste,sin-historia}.json`. Si cambia
la función, se vuelven a generar.
