// src/modules/conta/laboral/nominas/TotalMedidaPagina.tsx
//
// ASP6c (28/12/2026) · Laboral › Nóminas › Totales a medida: se eligen las columnas; de un mes o del año.

import { useState } from 'react'
import { CONTA, rutaConta } from '@/config/navegacion'
import { BotonEnlace, Tarjeta } from '@/modules/conta/diseno'
import { FiltroSelector, FiltrosLista } from '@/modules/conta/diseno/plantillas'
import { eurosExactos } from '@/modules/conta/lib/formato'
import { Pagina } from './comun'
import { CuentaDeArriba, DelAnio, PruebaDelAnio, SelectorAnio, TablaAncha, type Anio } from './anioComun'
import { cifra, useDireccion, type FilaAncha } from './anioVista'
import { COLUMNAS_MEDIDA, MEDIDA_DE_ENTRADA, columnasDeConcepto, fraseSinCalcular, hechasDelAnio, porPersona, sinCalcular, type ColumnaMedida, type DelMes } from './anio'
import { AGRUPAR, MESES, grupos, sumaFilas, type Agrupar } from './nominas'

export default function TotalMedidaPagina() {
  const { q, pon, hoy, anio } = useDireccion()
  return (
    <DelAnio titulo="Totales a medida" prueba="laboral-nominas-total-medida" anio={anio} hoy={hoy}>
      {(a) => <Medida a={a} q={q} pon={pon} />}
    </DelAnio>
  )
}

const unMes = (t: string | null, si: number): number => (Number.isInteger(Number(t)) && Number(t) >= 1 && Number(t) <= 12 ? Number(t) : si)

function Medida({ a, q, pon }: { a: Anio; q: URLSearchParams; pon: (c: Record<string, string>) => void }) {
  const delAnio = q.get('de') === 'anio'
  const conAlgo = a.meses.reduce((u, v, i) => (v.calculados > 0 ? i + 1 : u), 0)
  const mes = unMes(q.get('mes'), conAlgo || (a.anio === a.hoy.anio ? a.hoy.mes : 12))
  const desde = delAnio ? unMes(q.get('desde'), 1) : mes
  const hasta = delAnio ? Math.max(desde, unMes(q.get('hasta'), 12)) : mes
  const por = (AGRUPAR.find((x) => x.valor === q.get('por'))?.valor || null) as Agrupar | null
  const hechas = hechasDelAnio(a.meses, desde, hasta)
  const t = sumaFilas(hechas)

  const todas: ColumnaMedida[] = [...COLUMNAS_MEDIDA.flatMap((g) => g.columnas), ...columnasDeConcepto(hechas, a.del)]
  const pedidas = q.get('col')?.split(',') ?? MEDIDA_DE_ENTRADA
  const columnas = todas.filter((c) => pedidas.includes(c.id))
  const marcar = (id: string) => {
    const nuevas = pedidas.includes(id) ? pedidas.filter((x) => x !== id) : [...pedidas, id]
    pon({ col: nuevas.join(',') || '-' })
  }
  const [eligiendo, setEligiendo] = useState(false)

  const celdas = (fs: readonly DelMes[]) => columnas.map((c) => { const v = c.de(fs, a.del); return c.dias ? String(v).replace('.', ',') : cifra(v) })
  const deGrupo = (nombre: string, fs: DelMes[]): FilaAncha[] => [
    ...(por ? [{ clave: `g:${nombre}`, texto: nombre, celdas: [], clase: 'grupo' as const }] : []),
    ...porPersona(fs).map((p) => ({ clave: `${nombre}:${p.id}`, texto: p.nombre, celdas: celdas(p.filas) })),
    ...(por ? [{ clave: `s:${nombre}`, texto: `Suma de ${nombre}`, celdas: celdas(fs), clase: 'suma' as const }] : []),
  ]
  const filas: FilaAncha[] = [...grupos(hechas, a.del, por).flatMap((g) => deGrupo(g.nombre, g.filas as DelMes[])), { clave: 'total', texto: 'Total', celdas: celdas(hechas), clase: 'suma' }]

  const tramo = desde === hasta ? `${MESES[desde - 1]} de ${a.anio}` : desde === 1 && hasta === 12 ? String(a.anio) : `de ${MESES[desde - 1]} a ${MESES[hasta - 1]} de ${a.anio}`
  const frase = hechas.length
    ? `${a.empresa.nombre}, ${tramo}: líquido ${eurosExactos(t.liquido)} de ${hechas.length} ${hechas.length === 1 ? 'nómina' : 'nóminas'}. Solo nóminas mensuales: las pagas extra que se pagan aparte no están.`
    : `${a.empresa.nombre}, ${tramo}: ninguna nómina calculada.`
  const fuera = fraseSinCalcular(sinCalcular(a.meses, a.anio, a.hoy, desde, hasta))
  const conceptos = todas.filter((c) => c.id.startsWith('c:'))
  const casilla = (c: ColumnaMedida) => (
    <label key={c.id}><input type="checkbox" checked={pedidas.includes(c.id)} onChange={() => marcar(c.id)} />{c.texto}</label>
  )

  return (
    <Pagina titulo="Totales a medida" frase={frase} prueba="laboral-nominas-total-medida"
      secundarios={<BotonEnlace a={`${rutaConta(CONTA.rutas.laboralPagina, { pagina: 'nominas-total' })}?anio=${a.anio}`}>Totales del año</BotonEnlace>}>
      <FiltrosLista>
        <FiltroSelector etiqueta="De qué pagos" valor={delAnio ? 'anio' : ''} alCambiar={(v) => pon({ de: v, desde: '', hasta: '' })} opciones={[{ valor: '', texto: 'Un mes' }, { valor: 'anio', texto: 'El año' }]} />
        {!delAnio && <FiltroSelector etiqueta="Mes" valor={String(mes)} alCambiar={(v) => pon({ mes: v })} opciones={MESES.map((m, i) => ({ valor: String(i + 1), texto: m }))} />}
        <SelectorAnio anio={a.anio} hoy={a.hoy} pon={pon} />
        <FiltroSelector etiqueta="Agrupado por" valor={por ?? ''} opciones={AGRUPAR} alCambiar={(x) => pon({ por: x })} />
      </FiltrosLista>
      <PruebaDelAnio meses={a.meses} />
      {fuera && <p className="lab-nom-apoyo" data-prueba="nom-anio-fuera">{fuera}</p>}
      <details className="lab-nom-columnas" open={eligiendo} onToggle={(e) => setEligiendo(e.currentTarget.open)} data-prueba="nom-columnas">
        <summary>Qué columnas lleva ({columnas.length})</summary>
        <Tarjeta>
          <div className="lab-nom-casillas">
            {COLUMNAS_MEDIDA.map((g) => <fieldset key={g.grupo}><legend>{g.grupo}</legend>{g.columnas.map(casilla)}</fieldset>)}
            {conceptos.length > 0 && <fieldset><legend>Conceptos</legend>{conceptos.map(casilla)}</fieldset>}
          </div>
        </Tarjeta>
      </details>
      {hechas.length > 0 && (
        <>
          <CuentaDeArriba t={t} liquido="Líquido" />
          <TablaAncha etiqueta="Totales a medida" concepto="Trabajador" columnas={columnas.map((c) => c.texto)} filas={filas} />
        </>
      )}
    </Pagina>
  )
}
