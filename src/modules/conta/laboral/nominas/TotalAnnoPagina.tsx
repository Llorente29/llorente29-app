// src/modules/conta/laboral/nominas/TotalAnnoPagina.tsx
//
// ASP6c (28/12/2026) · Laboral › Nóminas › Totales del año: cada persona en una fila y el total, que es el de la cuenta de arriba.

import { Link } from 'react-router-dom'
import { CONTA, rutaConta } from '@/config/navegacion'
import { BotonEnlace } from '@/modules/conta/diseno'
import { FiltroSelector, FiltrosLista } from '@/modules/conta/diseno/plantillas'
import { eurosExactos } from '@/modules/conta/lib/formato'
import { Pagina } from './comun'
import { CuentaDeArriba, DelAnio, PruebaDelAnio, SelectorAnio, TablaAncha, type Anio } from './anioComun'
import { cifra, useDireccion, type FilaAncha } from './anioVista'
import { fraseSinCalcular, hechasDelAnio, porPersona, sinCalcular, type DelMes } from './anio'
import { AGRUPAR, MESES, grupos, sumaFilas, type Agrupar, type Totales } from './nominas'

export default function TotalAnnoPagina() {
  const { q, pon, hoy, anio } = useDireccion()
  return (
    <DelAnio titulo="Totales del año" prueba="laboral-nominas-total" anio={anio} hoy={hoy}>
      {(a) => <Total a={a} q={q} pon={pon} />}
    </DelAnio>
  )
}

const unMes = (t: string | null, si: number): number => (Number.isInteger(Number(t)) && Number(t) >= 1 && Number(t) <= 12 ? Number(t) : si)

function Total({ a, q, pon }: { a: Anio; q: URLSearchParams; pon: (c: Record<string, string>) => void }) {
  const desde = unMes(q.get('desde'), 1)
  const hasta = Math.max(desde, unMes(q.get('hasta'), 12))
  const por = (AGRUPAR.find((x) => x.valor === q.get('por'))?.valor || null) as Agrupar | null
  const hechas = hechasDelAnio(a.meses, desde, hasta)
  const t = sumaFilas(hechas)
  const gente = porPersona(hechas)
  const tramo = desde === 1 && hasta === 12 ? String(a.anio) : desde === hasta ? `${MESES[desde - 1]} de ${a.anio}` : `de ${MESES[desde - 1]} a ${MESES[hasta - 1]} de ${a.anio}`
  const frase = hechas.length
    ? `${a.empresa.nombre}, ${tramo}: líquido ${eurosExactos(t.liquido)} de ${hechas.length} ${hechas.length === 1 ? 'nómina' : 'nóminas'} y ${gente.length} ${gente.length === 1 ? 'persona' : 'personas'}. Solo nóminas mensuales: las pagas extra que se pagan aparte no están.`
    : `${a.empresa.nombre}, ${tramo}: ninguna nómina calculada.`
  const fuera = fraseSinCalcular(sinCalcular(a.meses, a.anio, a.hoy, desde, hasta))

  const hayOtros = !!t.otros
  const hayDelegado = !!t.pago_delegado
  const columnas = ['Devengado', 'Seg. Social', 'IRPF', ...(hayOtros ? ['Otros'] : []), 'Líquido', 'Cuotas empresa', ...(hayDelegado ? ['Pago delegado'] : []), 'Coste']
  const celdas = (x: Totales) => [x.devengado, x.ss_trabajador, x.irpf, ...(hayOtros ? [x.otros] : []), x.liquido, x.ss_empresa, ...(hayDelegado ? [x.pago_delegado] : []), x.coste].map(cifra)
  const meses = desde !== 1 || hasta !== 12 ? `&desde=${desde}&hasta=${hasta}` : ''
  const deGrupo = (nombre: string, filas: DelMes[]): FilaAncha[] => [
    ...(por ? [{ clave: `g:${nombre}`, texto: nombre, celdas: [], clase: 'grupo' as const }] : []),
    ...porPersona(filas).map((p) => ({
      clave: `${nombre}:${p.id}`, celdas: celdas(p.totales),
      texto: <Link className="lab-nom-enlace" to={`${rutaConta(CONTA.rutas.laboralPagina, { pagina: 'nominas-trabajador' })}?anio=${a.anio}&persona=${p.id}`}>{p.nombre}</Link>,
    })),
    ...(por ? [{ clave: `s:${nombre}`, texto: `Suma de ${nombre}`, celdas: celdas(sumaFilas(filas)), clase: 'suma' as const }] : []),
  ]
  const filas: FilaAncha[] = [
    ...grupos(hechas, a.del, por).flatMap((g) => deGrupo(g.nombre, g.filas as DelMes[])),
    { clave: 'total', texto: 'Total', celdas: celdas(t), clase: 'suma' },
  ]

  return (
    <Pagina titulo="Totales del año" frase={frase} prueba="laboral-nominas-total"
      principal={<BotonEnlace variante="principal" a={`${rutaConta(CONTA.rutas.laboralPagina, { pagina: 'nominas-total-detalle' })}?anio=${a.anio}`}>Con detalle</BotonEnlace>}
      secundarios={<BotonEnlace a={`${rutaConta(CONTA.rutas.laboralPagina, { pagina: 'nominas-total-medida' })}?anio=${a.anio}&de=anio${meses}`}>A medida</BotonEnlace>}>
      <FiltrosLista>
        <SelectorAnio anio={a.anio} hoy={a.hoy} pon={pon} />
        <FiltroSelector etiqueta="Desde" valor={String(desde)} alCambiar={(v) => pon({ desde: v === '1' ? '' : v })} opciones={MESES.map((m, i) => ({ valor: String(i + 1), texto: m }))} />
        <FiltroSelector etiqueta="Hasta" valor={String(hasta)} alCambiar={(v) => pon({ hasta: v === '12' ? '' : v })} opciones={MESES.map((m, i) => ({ valor: String(i + 1), texto: m })).slice(desde - 1)} />
        <FiltroSelector etiqueta="Agrupado por" valor={por ?? ''} opciones={AGRUPAR} alCambiar={(x) => pon({ por: x })} />
      </FiltrosLista>
      <PruebaDelAnio meses={a.meses} />
      {fuera && <p className="lab-nom-apoyo" data-prueba="nom-anio-fuera">{fuera}</p>}
      {hechas.length > 0 && (
        <>
          <CuentaDeArriba t={t} liquido="Líquido" />
          <TablaAncha etiqueta="Totales del año por persona" concepto="Trabajador" columnas={columnas} filas={filas} />
        </>
      )}
    </Pagina>
  )
}
