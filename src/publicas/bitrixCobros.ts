// src/publicas/bitrixCobros.ts
//
// BS1 · Los cobros del cliente en la pestaña de Bitrix24, como en la ficha de Sumied: el próximo cobro de cada empresa que
// le cobra (con el MISMO montaje, montarNota.ts, así que la cifra es la misma), la cuota en los tres programas y los
// cambios. Solo mira. Puro: sin red.

import { montarNota } from '../modules/conta/crm/clientes/ficha/notaDeCargo/montarNota'
import type { FilasNota } from '../../supabase/functions/_shared/cobro/filasNota'
import { centDeTexto, totalDelRecibo } from '../../supabase/functions/conta-bitrix-pestana/escribir'
import { CUANTOS_CAMBIOS, type CambioDelCliente } from '../../supabase/functions/conta-bitrix-pestana/cambios'
import { euros } from '../../supabase/functions/_shared/tarifa/precio'
import { datosDeClientes } from './bitrixPestanaModelo'

type Fila = Record<string, unknown>

export interface ProximoEnBitrix {
  empresa: string | null
  /** «Próximo cobro: …» */
  titulo: string
  /** La cifra principal; null si no se le va a cobrar o la nota está parada. */
  total: string | null
  /** Quién lo cobra y en qué estado está. */
  marca: string
  lineas: { texto: string; cuenta: string; importe: string }[]
  /** Base, IVA y retención (solo las notas de Sumied). */
  cifras: string[]
  avisos: string[]
}

export interface ProgramaDeCuota { nombre: 'Sumied' | 'Bitrix' | 'GoCardless'; importe: string; estado: string; bien: boolean }

export type CobrosEnBitrix =
  | { fallo: string }
  | { proximos: ProximoEnBitrix[]; cuota: string; manda: string; programas: ProgramaDeCuota[]; cambios: { que: string; quien: string; estado: string }[]; notaCambios: string }

const dia = (iso: string) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long' }).format(new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso))

const esMensual = (s: { intervalo: string | null; cada: number | null }) => (s.intervalo ?? 'monthly') === 'monthly' && (s.cada ?? 1) === 1
const soloAjustesDe = (clientes: unknown, empresa: string) => ({ ...(clientes as Fila), ajustes: (((clientes as Fila | null)?.ajustes ?? []) as Fila[]).filter((a) => String(a.company_id) === empresa) })

export function modeloCobros(r: Fila, hoy: string): CobrosEnBitrix | null {
  const bs1 = r.bs1 as { fallo?: string; filas?: FilasNota; casilla?: { texto: string } | null; cambios?: CambioDelCliente[]; falloCambios?: string } | undefined
  if (!bs1) return null
  if (!bs1.filas) return { fallo: bs1.fallo ?? 'No se ha podido leer el próximo cobro.' }
  const cliente = String(r.cliente ?? '')
  const nombres = new Map(((r.empresas ?? []) as Fila[]).map((e) => [String(e.id), String(e.nombre ?? '')]))
  const nota = montarNota(datosDeClientes(r.clientes), bs1.filas, cliente, hoy, nombres)
  const varias = nota.porEmpresa.length > 1

  const proximos = nota.porEmpresa.map((e): ProximoEnBitrix => {
    const p = e.proximo
    const empresa = varias ? e.empresa : null
    // Como en la ficha: lo que cambia frente al mes anterior (ahí va un segundo cargo del mes), el clic que pide y sus avisos.
    const avisos = [
      ...(p.hay ? [...p.nota.cambios.map((x) => x.texto), ...(p.nota.pideClic ? [`${p.nota.pideClic.texto}. ${p.nota.pideClic.detalle}`] : [])] : []),
      ...e.avisos.map((a) => `${a.titulo}. ${a.texto}`),
    ]
    const mes = p.hay ? p.nota.mes : p.mes
    const mesTexto = (p.hay ? p.nota.mesTexto : p.mesTexto).replace(/ de \d{4}$/, '')
    const vacio = { empresa, total: null, lineas: [], cifras: [], avisos }
    // Dejado fuera del mes (como en la ficha: si lo cobra GoCardless no para su cargo, así que no se tapa).
    const fuera = e.cobraGc ? undefined : bs1.filas!.fuera.find((x) => x.company_id === e.empresaId && x.mes === mes)
    if (fuera) return { ...vacio, titulo: `Próximo cobro: ${mesTexto}`, marca: `No se cobra. Motivo: ${fuera.motivo}.` }
    if (!p.hay) return { ...vacio, titulo: `Próximo cobro: ${mesTexto}`, marca: `${p.titulo}. ${p.porque}` }
    const n = p.nota
    const marca = n.modo === 'gocardless' ? (n.cargoCreado ? 'Cargo creado en GoCardless' : 'Lo cobra GoCardless')
      : n.modo === 'estimada' ? 'Estimado, sin preparar' : `${n.estado?.texto ?? 'Preparado'}${n.numero ? ` · ${n.numero}` : ''}`
    const c = n.cifras
    return {
      empresa, titulo: `Próximo cobro: ${dia(n.cargo.fecha)}`, total: c?.total ?? null,
      marca: n.parado.length ? `Está parado, así no se cobra: ${n.parado.join('. ')}.` : marca,
      lineas: n.lineas.map((l) => ({ texto: l.texto, cuenta: l.cuenta, importe: l.importe })),
      cifras: c ? ([['Base', c.base], ['IVA', c.iva], ['Retención', c.retencion]] as const).flatMap(([t, v]) => (v ? [`${t} ${v}`] : [])) : [],
      avisos,
    }
  })

  // La cuota de cada mes en cada programa, sin los trabajos sueltos. Manda quien crea los cargos de esa empresa.
  const porEmpresa = nota.porEmpresa.map((e) => ({
    cobraGc: e.cobraGc,
    // Con los ajustes de ESA empresa (la regla de medio mes es de cada una), como el próximo cobro.
    sumied: totalDelRecibo(soloAjustesDe(r.clientes, e.empresaId), cliente, e.empresaId, e.mesDeTarifa),
    noMensuales: e.vivas.filter((s) => s.estado === 'active' && !esMensual(s)).length,
    gc: e.vivas.filter((s) => s.estado === 'active' && esMensual(s))
      .reduce((t, s) => t + Math.round(Number(s.importe ?? 0) * 100), 0),
  }))
  const suma = (f: (x: (typeof porEmpresa)[number]) => number) => porEmpresa.reduce((t, x) => t + f(x), 0)
  const cobrado = suma((x) => (x.cobraGc ? x.gc : x.sumied))
  const manda = porEmpresa.every((x) => x.cobraGc) ? 'GoCardless' : porEmpresa.every((x) => !x.cobraGc) ? 'Sumied' : 'cada empresa con lo suyo'
  const programa = (nombre: ProgramaDeCuota['nombre'], cent: number | null, sinDato: string): ProgramaDeCuota => cent === null
    ? { nombre, importe: '—', estado: sinDato, bien: false }
    : { nombre, importe: euros(cent), bien: cent === cobrado,
      estado: cent === cobrado ? 'Coincide' : `${euros(Math.abs(cent - cobrado))} ${cent > cobrado ? 'más' : 'menos'} que lo que se cobra` }
  const gc = suma((x) => x.gc)
  const programas: ProgramaDeCuota[] = [
    programa('Sumied', suma((x) => x.sumied), ''),
    programa('Bitrix', centDeTexto(bs1.casilla?.texto), bs1.casilla ? 'La casilla «Cuota mensual» está vacía' : 'No se ha podido mirar la casilla «Cuota mensual»'),
    gc === 0 && suma((x) => x.noMensuales) === 0 && porEmpresa.every((x) => !x.cobraGc)
      ? { nombre: 'GoCardless', importe: '—', estado: 'Sin suscripciones: los cargos los crea Sumied', bien: true }
      : programa('GoCardless', gc, ''),
  ]
  const noMensuales = suma((x) => x.noMensuales)
  if (noMensuales) programas[2]!.estado += `. Aparte tiene ${noMensuales} ${noMensuales === 1 ? 'suscripción que no es mensual' : 'suscripciones que no son mensuales'}`
  const cambios = (bs1.cambios ?? []).map((x) => ({ que: x.que, quien: `${x.quien}, en ${x.donde}, el ${dia(x.cuando)}`, estado: x.aprobado ? 'Aprobado' : 'Sin aprobar' }))
  const notaCambios = bs1.falloCambios ?? (cambios.length === 0 ? 'Nadie ha cambiado nada suyo. Los cambios de la tarifa general no salen aquí.'
    : cambios.length >= CUANTOS_CAMBIOS ? `Los ${CUANTOS_CAMBIOS} últimos.` : '')
  // Sin ninguna empresa que le cobre no hay cuota que comparar.
  return { proximos, cuota: euros(cobrado), manda, programas: porEmpresa.length ? programas : [], cambios, notaCambios }
}
