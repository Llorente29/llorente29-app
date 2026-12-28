// src/modules/conta/laboral/nominas/TrabajadorPagina.tsx
//
// ASP6c (28/12/2026) · Laboral › Nóminas › De un trabajador: su año, concepto a concepto y mes a mes.

import { CONTA, rutaConta } from '@/config/navegacion'
import { useLeer } from '@/modules/conta/libros/contexto'
import { BotonEnlace, Tarjeta } from '@/modules/conta/diseno'
import { FiltroSelector, FiltrosLista } from '@/modules/conta/diseno/plantillas'
import { eurosExactos } from '@/modules/conta/lib/formato'
import { Pagina } from './comun'
import { CuentaDeArriba, DelAnio, PruebaDelAnio, SelectorAnio, TablaAncha, type Anio } from './anioComun'
import { deRenglones, useDireccion } from './anioVista'
import { leerCuotasDelTrabajador } from './nominasService'
import { MES_CORTO, fraseSinCalcular, hechasDelAnio, personas, porRecalcular, sinCalcular, tablaDeTrabajador } from './anio'
import { MESES, claveMes, sumaFilas } from './nominas'

export default function TrabajadorPagina() {
  const { q, pon, hoy, anio } = useDireccion()
  return (
    <DelAnio titulo="Nóminas de un trabajador" prueba="laboral-nominas-trabajador" anio={anio} hoy={hoy}>
      {(a) => <Suyo a={a} q={q} pon={pon} />}
    </DelAnio>
  )
}

function Suyo({ a, q, pon }: { a: Anio; q: URLSearchParams; pon: (c: Record<string, string>) => void }) {
  const gente = personas(a.meses)
  // Sin elegir a nadie, el primero que tenga alguna nómina calculada: abrir en una tabla vacía no dice nada.
  const conNomina = new Set(hechasDelAnio(a.meses).map((f) => f.employee_id))
  const persona = gente.find((p) => p.id === q.get('persona')) ?? gente.find((p) => conNomina.has(p.id)) ?? gente[0]
  const elegido = Number(q.get('mes'))
  const mes = Number.isInteger(elegido) && elegido >= 1 && elegido <= 12 ? elegido : 0
  const detalle = q.get('detalle') !== 'no'
  const meses = mes ? [mes] : MESES.map((_, i) => i + 1)
  const hechas = persona ? hechasDelAnio(a.meses).filter((f) => f.employee_id === persona.id && meses.includes(f.mes)) : []
  const ids = hechas.map((f) => f.recibo_id!)
  const cuotas = useLeer(() => leerCuotasDelTrabajador(ids), `${ids.join()}:nom-cuotas`)

  const t = sumaFilas(hechas)
  const n = `${hechas.length} ${hechas.length === 1 ? 'nómina' : 'nóminas'}`
  const cuando = mes ? `${MESES[mes - 1]} de ${a.anio}` : String(a.anio)
  const frase = !persona
    ? `${a.anio}: nadie de alta en ${a.empresa.nombre}.`
    : hechas.length
      ? `${persona.nombre}, ${cuando}: líquido de ${n} ${eurosExactos(t.liquido)}. Solo nóminas mensuales: las pagas extra que se pagan aparte no están.`
      : `${persona.nombre}, ${cuando}: ninguna nómina calculada.`
  const ultima = hechas.at(-1)
  const fuera = fraseSinCalcular(sinCalcular(a.meses, a.anio, a.hoy, mes || 1, mes || 12, persona?.id))

  return (
    <Pagina titulo="Nóminas de un trabajador" frase={frase} prueba="laboral-nominas-trabajador"
      principal={ultima ? <BotonEnlace variante="principal" a={`${rutaConta(CONTA.rutas.laboralPagina, { pagina: 'nominas' })}?mes=${claveMes({ anio: a.anio, mes: ultima.mes })}&recibo=${ultima.recibo_id}`}>{`Abrir la de ${MESES[ultima.mes - 1]}`}</BotonEnlace> : undefined}
      secundarios={<BotonEnlace a={`${rutaConta(CONTA.rutas.laboralPagina, { pagina: 'nominas-total' })}?anio=${a.anio}`}>Totales del año</BotonEnlace>}>
      <FiltrosLista>
        {persona && <FiltroSelector etiqueta="Trabajador" valor={persona.id} alCambiar={(v) => pon({ persona: v })} opciones={gente.map((p) => ({ valor: p.id, texto: p.nombre }))} />}
        <SelectorAnio anio={a.anio} hoy={a.hoy} pon={pon} />
        <FiltroSelector etiqueta="Mes" valor={mes ? String(mes) : ''} alCambiar={(v) => pon({ mes: v })} opciones={[{ valor: '', texto: 'Todo el año' }, ...MESES.map((m, i) => ({ valor: String(i + 1), texto: m }))]} />
        <FiltroSelector etiqueta="Detalle" valor={detalle ? '' : 'no'} alCambiar={(v) => pon({ detalle: v })} opciones={[{ valor: '', texto: 'Conceptos' }, { valor: 'no', texto: 'Sin detalle' }]} />
      </FiltrosLista>
      <PruebaDelAnio meses={a.meses} />
      {(fuera || porRecalcular(hechas) > 0) && (
        <p className="lab-nom-apoyo" data-prueba="nom-anio-fuera">
          {[fuera, porRecalcular(hechas) ? `${porRecalcular(hechas)} habría que volver a calcularlas: su cifra es la de antes.` : ''].filter(Boolean).join(' ')}
        </p>
      )}
      {hechas.length > 0 && (
        <>
          <CuentaDeArriba t={t} liquido={`Líquido de ${n}`} />
          {cuotas.error ? <Tarjeta><p role="alert">{cuotas.error}</p></Tarjeta>
            : !cuotas.datos ? <Tarjeta><p role="status">Cargando…</p></Tarjeta>
              : <TablaAncha etiqueta={`El año de ${persona.nombre}`} concepto="Concepto" columnas={[...meses.map((m) => MES_CORTO[m - 1]), 'Total']}
                  filas={deRenglones(tablaDeTrabajador(hechas, meses, a.del, cuotas.datos, detalle))} />}
        </>
      )}
    </Pagina>
  )
}
