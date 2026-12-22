// supabase/functions/_shared/factura/loteQbo/tiposQ10.ts
//
// QF2a · Las filas de lo que lee «Facturar el mes» de GoCardless (antes en q10/facturasDelMes.ts, que las reexporta).

export interface CobroQ10 {
  gcId: string
  estado: string
  /** AAAA-MM-DD: el día del cobro. */
  fecha: string
  /** En euros, como lo da GoCardless. */
  importe: number
  suscripcionId: string | null
  mandatoId: string | null
  /** El motivo en palabras que dejó GoCardless (motivo_es), si lo hay. */
  motivo: string | null
  /** A05 · El mes en que se factura, si no es el de su fecha (un cobro de antes pagado en una remesa del mes): mesDelCobro. */
  mesFactura?: string | null
  /** A31 · El día en que se devolvió o falló después de cobrado (conta_gc_cobro.devuelto_el), AAAA-MM-DD; null si no. */
  devueltoEl?: string | null
}
export interface SuscripcionQ10 { gcId: string; nombre: string | null; gcClienteId: string | null }
export interface MandatoQ10 { gcId: string; gcClienteId: string | null }
export interface EnlaceQ10 { gcClienteId: string; partyId: string | null; estado: string }
export interface FichaQ10 { partyId: string; nombre: string; nif: string | null; direccion: string | null }
