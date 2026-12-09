// src/modules/conta/lib/informePlataformas.ts
//
// E6pdf · Lo que cuestan las plataformas y lo que vende cada marca en un mes, como lo devuelve conta_informe_plataformas
// (migración 20261215T0320_e6pdf_informe_plataformas). Núcleo puro: tipos y paso del JSON de la base a los nombres del
// cliente. Las cifras no se recalculan aquí.

export interface PlataformaMes {
  clave: string; canalId: string | null
  /** El nombre comercial (lib/plataformas.ts: «Uber Eats»), no el del canal compartido con Folvy («Uber»). */
  nombre: string
  /** La comisión (623) y las promociones (la subcuenta de promociones del canal), en positivo: lo que cuestan. */
  comision: number; promociones: number
  cuentas: string[]
}
export interface MarcaMes { id: string | null; nombre: string | null; ventas: number }
/** La 623 que no es de ninguna plataforma (Julio, 08/12: Catcher es reparto, no plataforma): aparte. */
export interface Otro623 { cuenta: string; nombre: string; importe: number }
export interface InformePlataformas { mes: string; plataformas: PlataformaMes[]; otros623: Otro623[]; marcas: MarcaMes[] }

import { nombreComercialCanal } from './plataformas'

type J = Record<string, unknown>
const arr = (v: unknown): J[] => (Array.isArray(v) ? (v as J[]) : [])
const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v))
const t = (v: unknown) => (v === null || v === undefined ? null : String(v))

export function aInformePlataformas(json: unknown): InformePlataformas {
  const j = (json && typeof json === 'object' ? json : {}) as J
  return {
    mes: String(j.mes ?? ''),
    plataformas: arr(j.plataformas).map((p) => ({
      clave: String(p.clave), canalId: t(p.canal_id), nombre: nombreComercialCanal(String(p.nombre ?? ''), t(p.slug)), comision: n(p.comision), promociones: n(p.promociones),
      cuentas: (Array.isArray(p.cuentas) ? p.cuentas : []).map(String),
    })),
    otros623: arr(j.otros_623).map((o) => ({ cuenta: String(o.cuenta), nombre: String(o.nombre ?? ''), importe: n(o.importe) })),
    marcas: arr(j.marcas).map((m) => ({ id: t(m.id), nombre: t(m.nombre), ventas: n(m.ventas) })),
  }
}
