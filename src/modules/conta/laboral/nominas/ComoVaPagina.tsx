// src/modules/conta/laboral/nominas/ComoVaPagina.tsx
//
// ASP6b (28/12/2026) · Laboral › Nóminas › Cómo va el mes: cada nómina en una sola situación (las situaciones suman el total) y qué le falta.
// De la empresa abierta o de todas. La lectura es la misma que la del resumen y la de «Calcular todas».

import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { CONTA, rutaConta } from '@/config/navegacion'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { Boton, BotonEnlace, Tarjeta } from '@/modules/conta/diseno'
import { FiltroBuscar, FiltroSelector, FiltrosLista, PestanasEstado, TablaLista, type ColumnaLista } from '@/modules/conta/diseno/plantillas'
import { useIsMobile } from '@/shell/useIsMobile'
import { Pagina, SelectorMes } from './comun'
import { empresasConGente, leerNominasDelMes } from './nominasService'
import { SITUACION, claveMes, leerMesDe, situaciones, sumaMeses, tituloMes, type FilaSituacion, type Situacion } from './nominas'
import './nominas.css'

export default function ComoVaPagina() {
  const { activa, empresas, elegir } = useEmpresas()
  const navegar = useNavigate()
  const movil = useIsMobile()
  const [q, setQ] = useSearchParams()
  const [buscar, setBuscar] = useState('')
  const hoy = new Date(`${hoyEnMadrid()}T12:00:00`)
  const mes = leerMesDe(q.get('mes'), hoy)
  const todas = q.get('empresas') === 'todas'
  const ver = (q.get('ver') === 'sin' || q.get('ver') === 'calculada' ? q.get('ver') : 'todas') as Situacion | 'todas'
  const pon = (cambios: Record<string, string>) => {
    const n = new URLSearchParams(q)
    for (const [k, v] of Object.entries(cambios)) { if (v) n.set(k, v); else n.delete(k) }
    setQ(n, { replace: true })
  }

  const lectura = useLeer(activa ? async () => {
    if (!todas) return leerNominasDelMes([activa], mes)
    const con = await empresasConGente()
    return leerNominasDelMes(empresas.filter((e) => con.has(e.id)), mes)
  } : null, `${todas ? empresas.map((e) => e.id).join() : activa?.id}:${claveMes(mes)}:nom-va`)

  const marco = (apoyo: string, dentro?: React.ReactNode) => <Pagina titulo="Cómo va el mes" frase={apoyo} prueba="laboral-nominas-va">{dentro}</Pagina>
  if (!activa) return marco('Elige una empresa para ver sus nóminas.')
  if (lectura.error) return marco('No se han podido leer.', <Tarjeta><p role="alert">{lectura.error}</p><div><Boton onClick={lectura.recargar}>Volver a intentar</Boton></div></Tarjeta>)
  if (!lectura.datos) return marco('Cargando…', <Tarjeta><p role="status">{todas ? 'Leyendo las nóminas de cada empresa…' : 'Cargando…'}</p></Tarjeta>)
  const { empresas: delMes, sinPermiso } = lectura.datos
  if (!todas && !delMes.length) return marco('Las nóminas son para quien administra la cuenta o lleva Laboral en esta empresa.')

  const todasLas = situaciones(delMes)
  const n = (s: Situacion) => todasLas.filter((x) => x.situacion === s).length
  const texto = buscar.trim().toLocaleLowerCase('es-ES')
  const filas = todasLas.filter((x) => (ver === 'todas' || x.situacion === ver) && `${x.fila.nombre} ${x.empresa}`.toLocaleLowerCase('es-ES').includes(texto))
  const conNominas = new Set(todasLas.map((x) => x.empresaId)).size
  const de = `${tituloMes(mes).toLowerCase()}`
  const frase = todasLas.length
    ? `${todasLas.length} ${todasLas.length === 1 ? 'nómina' : 'nóminas'} de ${de}${todas ? ` en ${conNominas} ${conNominas === 1 ? 'empresa' : 'empresas'}` : ` en ${activa.nombre}`} = ${n('sin')} sin calcular + ${n('calculada')} ${n('calculada') === 1 ? 'calculada' : 'calculadas'}.`
    : `${tituloMes(mes)}: nadie de alta${todas ? ' en ninguna empresa' : ` en ${activa.nombre}`}.`

  const abrir = (x: FilaSituacion) => {
    if (x.empresaId !== activa.id) elegir(x.empresaId)
    navegar(`${rutaConta(CONTA.rutas.laboralPagina, { pagina: 'nominas' })}?mes=${claveMes(mes)}${x.fila.calculado ? `&recibo=${x.fila.recibo_id}` : ''}`)
  }
  const columnas: ColumnaLista<FilaSituacion>[] = [
    ...(todas ? [{ id: 'empresa', titulo: 'Empresa', prioridad: 2, minimo: 180, celda: (x: FilaSituacion) => x.empresa }] : []),
    { id: 'persona', titulo: 'Trabajador', prioridad: 1, minimo: 180, celda: (x) => <strong>{x.fila.nombre}</strong> },
    { id: 'como', titulo: 'Cómo está', prioridad: 1, minimo: 110, celda: (x) => SITUACION[x.situacion] },
    { id: 'falta', titulo: 'Qué falta', prioridad: 1, minimo: 260, celda: (x) => <span className="lab-nom-apoyo">{x.falta || 'Nada'}</span> },
  ]

  return (
    <Pagina titulo="Cómo va el mes" frase={frase} prueba="laboral-nominas-va"
      principal={<BotonEnlace variante="principal" a={`${rutaConta(CONTA.rutas.laboralPagina, { pagina: 'nominas' })}?mes=${claveMes(mes)}`}>Calcular todas</BotonEnlace>}
      secundarios={<BotonEnlace a={`${rutaConta(CONTA.rutas.laboralPagina, { pagina: 'nominas-resumen' })}?mes=${claveMes(mes)}`}>Resumen del mes</BotonEnlace>}>
      <SelectorMes mes={mes} maximo={sumaMeses({ anio: hoy.getFullYear(), mes: hoy.getMonth() + 1 }, 1)} irMes={(m) => pon({ mes: claveMes(m) })} />
      <PestanasEstado etiqueta="Cómo está cada nómina" actual={ver} alCambiar={(v) => pon({ ver: v === 'todas' ? '' : v })}
        pestanas={[{ id: 'todas', etiqueta: 'Todas', n: todasLas.length }, { id: 'sin', etiqueta: SITUACION.sin, n: n('sin') }, { id: 'calculada', etiqueta: 'Calculadas', n: n('calculada') }]} />
      <FiltrosLista>
        <FiltroSelector etiqueta="Empresas" valor={todas ? 'todas' : ''} alCambiar={(v) => pon({ empresas: v })}
          opciones={[{ valor: '', texto: activa.nombre }, { valor: 'todas', texto: 'Todas' }]} />
        <FiltroBuscar etiqueta="Buscar" placeholder={todas ? 'Buscar persona o empresa' : 'Buscar a una persona'} valor={buscar} alCambiar={setBuscar} />
      </FiltrosLista>
      <TablaLista etiqueta="Nóminas del mes y cómo están" columnas={columnas} filas={filas} clave={(x) => x.clave} nombre={(x) => x.fila.nombre} alAbrir={abrir} movil={movil}
        tarjeta={(x) => (
          <span className="lab-nom-tarjeta"><strong>{x.fila.nombre}</strong>
            <span>{todas ? `${x.empresa} · ` : ''}{SITUACION[x.situacion]}</span>
            {x.falta && <span className="lab-nom-apoyo">{x.falta}</span>}
          </span>
        )}
        pie={<span data-prueba="nom-va-pie">{filas.length === todasLas.length ? `Son las ${filas.length}` : `Ves ${filas.length} de ${todasLas.length}`}</span>}
        vacio={todasLas.length ? 'Ninguna con lo que has elegido.' : 'No hay nadie con contrato este mes.'} />
      {sinPermiso > 0 && <p className="s-aviso-lista">No se cuentan {sinPermiso === 1 ? '1 empresa' : `${sinPermiso} empresas`} que no puedes ver en Laboral.</p>}
    </Pagina>
  )
}
