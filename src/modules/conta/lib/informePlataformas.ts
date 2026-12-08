// src/modules/conta/lib/informePlataformas.ts
//
// E6pdf · Lo que cuestan las plataformas y lo que vende cada marca en un mes, como lo devuelve conta_informe_plataformas
// (migración 20261215T0320_e6pdf_informe_plataformas). Núcleo puro: tipos y paso del JSON de la base a los nombres del
// cliente. Las cifras no se recalculan aquí.

export interface PlataformaMes {
  clave: string; canalId: string | null; nombre: string
  /** La comisión (623) y las promociones (la subcuenta de promociones del canal), en positivo: lo que cuestan. */
  comision: number; promociones: number
  cuentas: string[]
}
export interface MarcaMes { id: string | null; nombre: string | null; ventas: number }
export interface InformePlataformas { mes: string; plataformas: PlataformaMes[]; marcas: MarcaMes[] }

type J = Record<string, unknown>
const arr = (v: unknown): J[] => (Array.isArray(v) ? (v as J[]) : [])
const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v))
const t = (v: unknown) => (v === null || v === undefined ? null : String(v))

export function aInformePlataformas(json: unknown): InformePlataformas {
  const j = (json && typeof json === 'object' ? json : {}) as J
  return {
    mes: String(j.mes ?? ''),
    plataformas: arr(j.plataformas).map((p) => ({
      clave: String(p.clave), canalId: t(p.canal_id), nombre: String(p.nombre ?? ''), comision: n(p.comision), promociones: n(p.promociones),
      cuentas: (Array.isArray(p.cuentas) ? p.cuentas : []).map(String),
    })),
    marcas: arr(j.marcas).map((m) => ({ id: t(m.id), nombre: t(m.nombre), ventas: n(m.ventas) })),
  }
}
