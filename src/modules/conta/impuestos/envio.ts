// src/modules/conta/impuestos/envio.ts
//
// Lo que se decide sin red del envío directo a Hacienda, el mismo para todos los modelos: por qué no se puede
// mandar y lo que se enseña antes de confirmar (empresa, modelo, periodo, importe, forma de pago y cuenta, y certificado).

import { diaMesCorto, eurosExactos } from '@/modules/conta/lib/formato'
import { periodoEnPalabras, textoResultado, type Resultado } from './calendario'
import type { CertificadosVer } from './certificados'
import type { Puerta } from './declaracion'

/** Lo que impide mandar un modelo por la conexión con Hacienda, o null si está abierta para él. */
export function porQueNoConecta(puerta: Puerta | null, modelo: string): string | null {
  if (!puerta) return 'Comprobando la conexión con Hacienda…'
  if (!puerta.abierta) return puerta.mensaje || 'La conexión con Hacienda está cerrada.'
  if (puerta.modelos && !puerta.modelos.includes(modelo)) return `El ${modelo} todavía no se presenta desde Sumied.`
  return null
}

/** El certificado con el que presenta la empresa y, si no vale, por qué. */
export function certificadoParaPresentar(c: CertificadosVer | null, hoy: string): { id: string; nombre: string } | string {
  if (!c) return 'Mirando el certificado…'
  const ce = c.certificados.find((x) => x.id === c.presentador.certificado)
  if (!ce || ce.estado === 'removed') return 'Aún no hay certificado para presentar: súbelo en Impuestos › Certificados.'
  if (ce.estado === 'expired' || ce.caduca.slice(0, 10) <= hoy) return `El certificado caducó el ${diaMesCorto(ce.caduca)}: sube uno nuevo en Impuestos › Certificados.`
  return { id: ce.id, nombre: ce.titular }
}

/** «Presentar el 111»: por qué no todavía, o null. Lo primero, lo que lo impide para todos; después, lo que le falta a ese modelo. */
export function porQueNoEnvia(a: { modelo: string; puerta: Puerta | null; aPagar: boolean; domiciliado: boolean | null; certificado: ReturnType<typeof certificadoParaPresentar>; sinMirar: number; falta?: string | null }): string | null {
  const puerta = porQueNoConecta(a.puerta, a.modelo)
  if (puerta) return puerta
  if (a.sinMirar > 0) return `Antes, da por ${a.sinMirar === 1 ? 'bueno el aviso' : `buenos los ${a.sinMirar} avisos`} de arriba.`
  if (a.falta) return a.falta
  if (a.aPagar && !a.domiciliado) return `Desde Sumied, el ${a.modelo} a ingresar se presenta domiciliado: elige en qué banco, o descarga el fichero y súbelo tú.`
  return typeof a.certificado === 'string' ? a.certificado : null
}

export interface Envio {
  empresa: string; modelo: string; ejercicio: number; periodo: string
  resultado: Resultado | null; importe: number | null; pago: string; certificado: string
  /** El importe ya escrito, si `resultado` no lo cuenta entero (un 130 negativo del 4T). */
  textoImporte?: string
}

/** Lo que la persona ve antes de confirmar. */
export function datosDelEnvio(e: Envio): { que: string; valor: string }[] {
  const res = e.textoImporte ? e.textoImporte : e.resultado === 'to_pay' || e.resultado === 'to_refund' || e.resultado === 'to_offset'
    ? `${eurosExactos(e.importe ?? 0)} ${textoResultado(e.resultado)}` : textoResultado(e.resultado)
  return [
    { que: 'Empresa', valor: e.empresa },
    { que: 'Modelo', valor: e.modelo },
    { que: 'Periodo', valor: `${periodoEnPalabras(e.periodo)} de ${e.ejercicio}` },
    { que: 'Importe', valor: res },
    { que: 'Pago', valor: e.pago },
    { que: 'Certificado', valor: e.certificado },
  ]
}
