// src/modules/conta/laboral/nominas/TotalDetallePagina.tsx
//
// ASP6c (28/12/2026) · Laboral › Nóminas › Totales con detalle: el año concepto a concepto y mes a mes, con bases y personas.

import { CONTA, rutaConta } from '@/config/navegacion'
import { BotonEnlace } from '@/modules/conta/diseno'
import { FiltroSelector, FiltrosLista } from '@/modules/conta/diseno/plantillas'
import { eurosExactos } from '@/modules/conta/lib/formato'
import { Pagina } from './comun'
import { CuentaDeArriba, DelAnio, PruebaDelAnio, SelectorAnio, TablaAncha, type Anio } from './anioComun'
import { deRenglones, useDireccion } from './anioVista'
import { MES_CORTO, fraseSinCalcular, hechasDelAnio, personas, sinCalcular, tablaConDetalle } from './anio'
import { MESES, sumaFilas } from './nominas'

export default function TotalDetallePagina() {
  const { q, pon, hoy, anio } = useDireccion()
  return (
    <DelAnio titulo="Totales con detalle" prueba="laboral-nominas-total-detalle" anio={anio} hoy={hoy}>
      {(a) => <Detalle a={a} q={q} pon={pon} />}
    </DelAnio>
  )
}

function Detalle({ a, q, pon }: { a: Anio; q: URLSearchParams; pon: (c: Record<string, string>) => void }) {
  const gente = personas(a.meses)
  const persona = gente.find((p) => p.id === q.get('persona'))
  const meses = MESES.map((_, i) => i + 1)
  const hechas = hechasDelAnio(a.meses).filter((f) => !persona || f.employee_id === persona.id)
  const t = sumaFilas(hechas)
  const quien = persona?.nombre ?? a.empresa.nombre
  const frase = hechas.length
    ? `${quien}, ${a.anio}: coste ${eurosExactos(t.coste)} = devengado ${eurosExactos(t.devengado)} + cuotas de la empresa ${eurosExactos(t.ss_empresa)}${t.pago_delegado ? ` − pago delegado ${eurosExactos(t.pago_delegado)}` : ''}. Solo nóminas mensuales: las pagas extra que se pagan aparte no están.`
    : `${quien}, ${a.anio}: ninguna nómina calculada.`
  const fuera = fraseSinCalcular(sinCalcular(a.meses, a.anio, a.hoy, 1, 12, persona?.id))

  return (
    <Pagina titulo="Totales con detalle" frase={frase} prueba="laboral-nominas-total-detalle"
      secundarios={<BotonEnlace a={`${rutaConta(CONTA.rutas.laboralPagina, { pagina: 'nominas-total' })}?anio=${a.anio}`}>Totales del año</BotonEnlace>}>
      <FiltrosLista>
        <SelectorAnio anio={a.anio} hoy={a.hoy} pon={pon} />
        <FiltroSelector etiqueta="Trabajador" valor={persona?.id ?? ''} alCambiar={(v) => pon({ persona: v })} opciones={[{ valor: '', texto: 'Todos' }, ...gente.map((p) => ({ valor: p.id, texto: p.nombre }))]} />
      </FiltrosLista>
      <PruebaDelAnio meses={a.meses} />
      {fuera && <p className="lab-nom-apoyo" data-prueba="nom-anio-fuera">{fuera}</p>}
      {hechas.length > 0 && (
        <>
          <CuentaDeArriba t={t} liquido="Líquido" />
          <TablaAncha etiqueta="El año concepto a concepto" concepto="Concepto" columnas={[...meses.map((m) => MES_CORTO[m - 1]), 'Total']} filas={deRenglones(tablaConDetalle(hechas, meses, a.del))} />
        </>
      )}
    </Pagina>
  )
}
