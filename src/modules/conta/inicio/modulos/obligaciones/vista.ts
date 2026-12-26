// src/modules/conta/inicio/modulos/obligaciones/vista.ts
//
// D5 · El Inicio de Obligaciones (impuestos), sin React ni base. NO calcula nada nuevo: ordena lo que ya devuelve el
// calendario de Impuestos (conta_impuesto_calendario: los plazos de verdad, con festivos, y lo ya presentado) y, en una
// asesoría, «Clientes del despacho» (conta_despacho_trimestre). Las palabras y los estados, los de esas pantallas
// (impuestos/calendario.ts, impuestos/despacho/despacho.ts). Lo prueba tests/unit/modules/conta/d5inicio.
//   · Próximos vencimientos: lo que queda por presentar de la empresa, por fecha de plazo.
//   · Falta por presentar: lo que se pasó de plazo sin presentar, el certificado que caduca y el cargo que no llegó.
//   · Presentados del mes: lo presentado en el mes de hoy, y el año («N de M»).
//   · Vencimientos de tus clientes (solo asesoría): por empresa, lo que les queda del trimestre que toca presentar.

import { fraseDelPago } from '@/modules/conta/impuestos/pagoVisto'
import type { Nivel } from '@/modules/conta/esqueleto/preferencias'
import { rutaClienteImpuestos, rutaImpuestos, rutaIvaPeriodo } from '@/config/navegacion'
import { diaMesCorto, eurosExactos } from '@/modules/conta/lib/formato'
import { cifraPresentados, cuandoEs, diasHasta, nombreDeFila, periodoEnPalabras, textoResultado, vistaDeFila, type Calendario, type FilaCalendario } from '@/modules/conta/impuestos/calendario'
import { avisoCaducidad } from '@/modules/conta/impuestos/certificados'
import { ddmm, type TrimestreDespacho } from '@/modules/conta/impuestos/despacho/despacho'
import type { Catalogo, DefTarjeta } from '../../marco/configInicio'

export type IdTarjetaObligaciones = 'vencimientos' | 'faltan' | 'presentados' | 'clientes'

export const TARJETAS_OBLIGACIONES: readonly DefTarjeta<IdTarjetaObligaciones>[] = [
  { id: 'vencimientos', titulo: 'Próximos vencimientos', dice: 'Lo que te toca presentar, por fecha, con su estado y su botón', fuente: 'El calendario de Impuestos: los plazos de cada modelo, con festivos, y lo ya presentado' },
  { id: 'faltan', titulo: 'Falta por presentar', dice: 'Lo que se pasó de plazo, el certificado que caduca y el cargo que no ha llegado', fuente: 'El calendario de Impuestos y el certificado de la empresa' },
  { id: 'presentados', titulo: 'Presentados del mes', dice: 'Lo presentado este mes y cómo va el año', fuente: 'Las declaraciones presentadas (Impuestos › Presentados)' },
  { id: 'clientes', titulo: 'Vencimientos de tus clientes', dice: 'Por empresa, lo que les queda por presentar del trimestre', fuente: '«Clientes del despacho»: los modelos de cada cliente en el trimestre', solo: 'asesoria' },
]

/** Lo de serie: los vencimientos y lo que falta arriba; debajo, los clientes (asesoría) y lo presentado. */
export const CATALOGO_OBLIGACIONES: Catalogo<IdTarjetaObligaciones> = {
  tarjetas: TARJETAS_OBLIGACIONES,
  estandar: {
    version: 1,
    tarjetas: [
      { id: 'vencimientos', tamano: 'ancho' }, { id: 'faltan', tamano: 'estrecho' },
      { id: 'clientes', tamano: 'ancho' }, { id: 'presentados', tamano: 'estrecho' },
    ],
  },
}

const PRESENTADA = ['filed', 'booked', 'paid', 'offset', 'refunded']
const presentada = (f: FilaCalendario) => !!f.declaracion && PRESENTADA.includes(f.declaracion.estado)
const noHaceFalta = (f: FilaCalendario) => f.declaracion?.estado === 'not_required'

export interface LineaImpuesto { id: string; marca: string | null; titulo: string; apoyo: string; boton: string; a: string; tono?: 'ambar' | 'rojo' }

const titulo = (f: FilaCalendario, nivel: Nivel) =>
  `${nombreDeFila(f, nivel)}${nivel === 'experto' ? '' : f.cadencia === 'annual' ? ` de ${f.ejercicio}` : ` · ${periodoEnPalabras(f.periodo)}`}`
/** Adónde lleva una fila: su declaración si Sumied la calcula; si no, el calendario. */
const destino = (f: FilaCalendario) => (f.se_calcula ? rutaIvaPeriodo(f.ejercicio, f.periodo) : rutaImpuestos())

/** El día que manda: el de domiciliar si se domicilia y aún llega; si no, el de presentar (como los avisos de Inicio). */
const diaDe = (f: FilaCalendario, hoy: string) => (f.domicilia && f.domiciliacion && f.domiciliacion >= hoy ? f.domiciliacion : f.presentacion)

/** Próximos vencimientos: lo que queda por presentar con plazo de hoy en adelante, por fecha (hasta `cuantos`). */
export function proximosVencimientos(c: Calendario, nivel: Nivel, cuantos = 6): LineaImpuesto[] {
  return c.filas
    .filter((f) => !presentada(f) && !noHaceFalta(f) && diaDe(f, c.hoy) >= c.hoy)
    .sort((a, b) => diaDe(a, c.hoy).localeCompare(diaDe(b, c.hoy)) || a.modelo.localeCompare(b.modelo))
    .slice(0, cuantos)
    .map((f) => {
      const dia = diaDe(f, c.hoy)
      const dias = diasHasta(c.hoy, dia)
      const v = vistaDeFila(f)
      const estado = v.chip?.texto ?? v.frase ?? ''
      return {
        id: `${f.modelo}-${f.ejercicio}-${f.periodo}`, marca: f.modelo, titulo: titulo(f, nivel),
        apoyo: `${dia === f.domiciliacion ? 'Domiciliado: hasta' : 'Hasta'} el ${diaMesCorto(dia)}, ${cuandoEs(dias)}${estado ? ` · ${estado}` : ''}`,
        boton: v.textoAccion ?? 'Ver', a: destino(f), tono: dias <= 2 ? 'rojo' : dias <= 15 ? 'ambar' : undefined,
      }
    })
}

/** La frase de debajo del saludo: lo siguiente que vence, o que no queda nada. */
export function fraseObligaciones(c: Calendario, nivel: Nivel): string {
  const f = c.filas.filter((x) => !presentada(x) && !noHaceFalta(x) && diaDe(x, c.hoy) >= c.hoy).sort((a, b) => diaDe(a, c.hoy).localeCompare(diaDe(b, c.hoy)))[0]
  if (!f) return 'Nada por presentar en el calendario'
  const dia = diaDe(f, c.hoy)
  return `Lo siguiente: ${titulo(f, nivel)}, hasta el ${diaMesCorto(dia)} (${cuandoEs(diasHasta(c.hoy, dia))})`
}

/** Cuántos quedan por presentar con plazo por delante (para la nota de la tarjeta). */
export const quedanPorPresentar = (c: Calendario): number => c.filas.filter((f) => !presentada(f) && !noHaceFalta(f) && diaDe(f, c.hoy) >= c.hoy).length

/** Falta por presentar: lo pasado de plazo sin presentar, el certificado que caduca y el cargo de lo presentado que no llegó. */
export function faltaPorPresentar(c: Calendario, nivel: Nivel): LineaImpuesto[] {
  const out: LineaImpuesto[] = []
  for (const f of c.filas) {
    if (presentada(f) || noHaceFalta(f) || diaDe(f, c.hoy) >= c.hoy) continue
    out.push({ id: `${f.modelo}-${f.ejercicio}-${f.periodo}`, marca: f.modelo, titulo: titulo(f, nivel), apoyo: f.pago_visto ? `${fraseDelPago(f.pago_visto)}.` : `Se pasó el plazo: era hasta el ${diaMesCorto(diaDe(f, c.hoy))}.`,
      boton: vistaDeFila(f).textoAccion ?? 'Ver', a: destino(f), tono: f.pago_visto ? 'ambar' : 'rojo' })
  }
  if (c.certificado) {
    const a = avisoCaducidad(c.certificado.caduca, c.hoy)
    if (a) out.push({ id: 'certificado', marca: null, titulo: 'El certificado', apoyo: a.texto, boton: 'Certificados', a: rutaImpuestos('certificados'), tono: a.tono === 'falta' ? 'rojo' : 'ambar' })
  }
  for (const p of c.pagos_sin_llegar) {
    out.push({ id: `pago-${p.declaracion}`, marca: p.modelo, titulo: `${p.modelo === '303' ? `IVA del ${periodoEnPalabras(p.periodo)}` : `El ${p.modelo} del ${p.periodo}`} de ${p.ejercicio}`,
      apoyo: `${p.domicilia ? 'El cargo domiciliado' : 'El pago'} de ${eurosExactos(p.importe)} no ha llegado al banco: el plazo era el ${diaMesCorto(p.plazo)}.`,
      boton: 'Casar el pago', a: rutaIvaPeriodo(p.ejercicio, p.periodo), tono: 'ambar' })
  }
  return out
}

/** Presentados del mes de hoy (por la fecha en que se presentaron), el más reciente primero. */
export function presentadosDelMes(c: Calendario, nivel: Nivel): LineaImpuesto[] {
  const mes = c.hoy.slice(0, 7)
  return c.filas
    .filter((f) => presentada(f) && (f.declaracion!.presentada ?? '').slice(0, 7) === mes)
    .sort((a, b) => (b.declaracion!.presentada ?? '').localeCompare(a.declaracion!.presentada ?? ''))
    .map((f) => {
      const d = f.declaracion!
      const res = d.resultado ? `${textoResultado(d.resultado)}${d.importe !== null && (d.resultado === 'to_pay' || d.resultado === 'to_refund' || d.resultado === 'to_offset') ? ` ${eurosExactos(d.importe)}` : ''}` : ''
      return { id: `${f.modelo}-${f.ejercicio}-${f.periodo}`, marca: f.modelo, titulo: titulo(f, nivel),
        apoyo: `Presentado el ${diaMesCorto(d.presentada!)}${d.por === 'outside' ? ' fuera de Sumied' : ''}${res ? ` · ${res}` : ''}`, boton: 'Ver', a: destino(f) }
    })
}

/** El año, en una línea: la misma cifra que Impuestos («Presentados en 2026: 9 de 10»). */
export function elAnio(c: Calendario): string {
  const x = cifraPresentados(c)
  return `${x.etiqueta}: ${x.valor}${x.apoyo ? ` · ${x.apoyo}` : ''}`
}

// ── Asesoría: por empresa ────────────────────────────────────────────────────────────────────────────────────────────

/**
 * El trimestre cuyo plazo viene: en enero, abril, julio y octubre, el que acaba de terminar (se presenta ese mes); el
 * resto del año, el que está en curso (se presenta al acabar).
 */
export function trimestreQueVence(hoy: string): { ejercicio: number; periodo: string } {
  const a = Number(hoy.slice(0, 4)), m = Number(hoy.slice(5, 7))
  const q = Math.floor((m - 1) / 3) + 1
  if ((m - 1) % 3 === 0) return q === 1 ? { ejercicio: a - 1, periodo: '4T' } : { ejercicio: a, periodo: `${q - 1}T` }
  return { ejercicio: a, periodo: `${q}T` }
}

export interface LineaCliente extends LineaImpuesto { empresa: string }

/** Por empresa, lo que les queda por presentar del trimestre (sin lo presentado ni lo que no hace falta), por plazo. */
export function vencimientosDeClientes(t: TrimestreDespacho): LineaCliente[] {
  const out: { plazo: string; linea: LineaCliente }[] = []
  for (const c of t.clientes) {
    for (const m of c.modelos) {
      if (m.estado === 'presentado' || m.estado === 'no_hace_falta') continue
      const plazo = m.plazo_suyo ?? m.plazo ?? ''
      const cuando = m.dias === null ? '' : m.dias < 0 ? `venció hace ${-m.dias} ${m.dias === -1 ? 'día' : 'días'}` : cuandoEs(m.dias)
      out.push({ plazo, linea: {
        id: `${c.empresa}-${m.modelo}-${m.periodo}`, empresa: c.empresa, marca: m.modelo,
        titulo: `${c.nombre} · ${m.nombre ?? `modelo ${m.modelo}`}`,
        apoyo: m.pago_visto ? fraseDelPago(m.pago_visto) : `${plazo ? `Hasta el ${ddmm(plazo)}${cuando ? `, ${cuando}` : ''} · ` : ''}${m.estado_texto}`,
        boton: 'Abrir', a: rutaClienteImpuestos(c.empresa),
        tono: m.pago_visto ? 'ambar' : m.atrasado || (m.dias !== null && m.dias <= 2) ? 'rojo' : m.urgente || m.errores > 0 || m.avisos > 0 ? 'ambar' : undefined,
      } })
    }
  }
  return out.sort((a, b) => (a.plazo || '9999').localeCompare(b.plazo || '9999') || a.linea.titulo.localeCompare(b.linea.titulo, 'es')).map((x) => x.linea)
}
