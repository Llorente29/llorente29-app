// src/modules/conta/gestoria/r22/deLaPagina.ts
//
// R22c · Lo que la factura necesita de lo que ya lee «Facturar el mes» (q10/datos.ts y lo cobrado por el banco), sin
// leer nada más. Puro.
//   · El día del cobro de cada línea: GoCardless, el de su cobro (conta_gc_cobro.fecha); por el banco, el del
//     movimiento (su clave «mov:…»); con tarjeta, el que va en su clave («tpv:2026-11-05T08:37:18Z|…»).
//   · La cuenta del mandato del cobro de GoCardless (país y últimos dígitos): el IBAN oculto.
//   · La dirección de cada cliente de Cegid, de su ficha en Sumied (atada con su código de cliente), en sus líneas.
//   · R23k · La parte repartida de un cobro («<clave>:reparto») tiene el día y la cuenta de su cobro.
// Lo prueba tests/unit/modules/conta/r22/lineas.test.ts.

import type { CobroBanco } from '../../../../../supabase/functions/_shared/cegidBanco'
import type { DatosQ10 } from '../q10/datos'
import { claveDelCobro } from '../../../../../supabase/functions/_shared/repartoCobro'

export interface DeLaRevision {
  fecha: (gcCobroId: string, origen: string | null) => string | null
  cuenta: (gcCobroId: string) => { pais: string | null; final: string | null } | null
  direcciones: Map<number, string[]>
}

export function datosDeLaRevision(d: Pick<DatosQ10, 'cobros' | 'mandatos' | 'fichas' | 'codigoCliente'>, banco: readonly Pick<CobroBanco, 'clave' | 'fecha'>[]): DeLaRevision {
  const cobros = new Map(d.cobros.map((c) => [c.gcId, c]))
  const mandatos = new Map(d.mandatos.map((m) => [m.gcId, m]))
  const delBanco = new Map(banco.map((b) => [b.clave, b.fecha]))
  const direcciones = new Map<number, string[]>()
  const fichas = new Map(d.fichas.map((f) => [f.partyId, f]))
  for (const [party, codigo] of d.codigoCliente) {
    const dir = fichas.get(party)?.direccion
    if (dir && !direcciones.has(codigo)) {
      // Una línea que ya está dentro de la de antes (el código postal escrito en la calle) no se repite.
      const ls = dir.split(' · ').map((x) => x.trim()).filter(Boolean)
      direcciones.set(codigo, ls.filter((x, i) => i === 0 || !ls[i - 1].includes(x)))
    }
  }
  return {
    fecha: (gc, origen) => {
      if (origen?.startsWith('tpv:')) return /^tpv:(\d{4}-\d{2}-\d{2})/.exec(origen)?.[1] ?? null
      if (origen?.startsWith('mov:')) return delBanco.get(origen) ?? null
      return cobros.get(claveDelCobro(gc))?.fecha ?? null
    },
    cuenta: (gc) => {
      const m = mandatos.get(cobros.get(claveDelCobro(gc))?.mandatoId ?? '')
      return m?.final ? { pais: m.pais, final: m.final } : null
    },
    direcciones,
  }
}
