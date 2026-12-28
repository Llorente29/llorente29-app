// src/modules/conta/laboral/convenios/ConveniosPagina.tsx
//
// ASP7 · Laboral › «Convenios»: las tablas del despacho y las de la biblioteca leídas del boletín. La lista, y con `?v=` la ficha
// de una. No depende de la empresa abierta.

import { useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { CONTA, rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useLeer } from '@/modules/conta/libros/contexto'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { Boton, Chip, Tarjeta } from '@/modules/conta/diseno'
import { PestanasEstado, TablaLista, type ColumnaLista } from '@/modules/conta/diseno/plantillas'
import { EncabezadoPagina } from '@/modules/conta/marco/EncabezadoPagina'
import { useIsMobile } from '@/shell/useIsMobile'
import { leerVersiones } from './conveniosService'
import ConvenioFicha from './ConvenioFicha'
import { NOMBRE_CLASE, ORIGEN, claseDe, estadoDe, frase, vigencia, type Clase, type Version } from './convenios'
import './convenios.css'

export default function ConveniosPagina() {
  const { accountId } = useCuentaConta()
  const [params, setParams] = useSearchParams()
  const movil = useIsMobile()
  const navegar = useNavigate()
  const [clase, setClase] = useState<Clase | 'todos'>('todos')
  const [aviso, setAviso] = useState<string | null>(null)
  const lista = useLeer(accountId ? () => leerVersiones(accountId) : null, `${accountId}:convenios`)
  const abierta = params.get('v')
  const abrir = (id: string | null, hecho?: string) => {
    setAviso(hecho ?? null)
    setParams((p) => { const n = new URLSearchParams(p); if (id) n.set('v', id); else n.delete('v'); return n })
    lista.recargar()
  }
  const marco = (texto: string, dentro: ReactNode, secundarios?: ReactNode) => (
    <div className="s-pagina lab-conv" data-prueba="laboral-convenios">
      <EncabezadoPagina titulo="Convenios" frase={texto} secundarios={secundarios} />
      {dentro}
    </div>
  )
  if (lista.error) {
    return marco('No se han podido leer los convenios.', <Tarjeta><p role="alert">{lista.error}</p><div><Boton onClick={lista.recargar}>Volver a intentar</Boton></div></Tarjeta>)
  }
  if (!lista.datos || !accountId) return marco('Cargando…', <p role="status">Cargando…</p>)
  const vs = lista.datos
  const hoy = hoyEnMadrid()
  const deClase = (v: Version) => claseDe(v, vs, hoy)
  const una = abierta ? vs.find((v) => v.id === abierta) : null
  if (una) {
    return <ConvenioFicha key={una.id} accountId={accountId} version={una} todas={vs} aviso={aviso} volver={() => abrir(null)} abrir={abrir} />
  }

  const clases = (['vigor', 'borrador', 'biblioteca', 'antes'] as const).filter((c) => vs.some((v) => deClase(v) === c))
  const vistas = clase === 'todos' ? vs : vs.filter((v) => deClase(v) === clase)
  const estado = (v: Version) => { const e = estadoDe(v, vs, hoy); return <Chip tono={e.tono}>{e.texto}</Chip> }
  const columnas: ColumnaLista<Version>[] = [
    { id: 'convenio', titulo: 'Convenio', prioridad: 1, minimo: 260, celda: (v) => (
      <span className="lab-conv-dos" data-prueba="conv-fila" data-clase={deClase(v)}><strong>{v.nombre}</strong><small>Código {v.convenio_codigo}</small></span>
    ) },
    { id: 'vale', titulo: 'Vale', prioridad: 2, minimo: 180, celda: vigencia },
    { id: 'origen', titulo: 'De dónde sale', prioridad: 3, minimo: 170, celda: (v) => ORIGEN[v.origen] },
    { id: 'categorias', titulo: 'Categorías', prioridad: 4, minimo: 90, cifra: true, celda: (v) => v.categorias.toLocaleString('es-ES') },
    { id: 'estado', titulo: 'Estado', prioridad: 1, minimo: 170, celda: estado },
  ]

  return marco(frase(vs, hoy), (
    <>
      {aviso && <p className="s-aviso-lista" data-tono="seguro" role="status" data-prueba="conv-aviso">{aviso}</p>}
      <PestanasEstado etiqueta="Qué tablas" actual={clase} alCambiar={(id) => setClase(id as Clase | 'todos')}
        pestanas={[{ id: 'todos', etiqueta: 'Todas', n: vs.length }, ...clases.map((c) => ({ id: c, etiqueta: NOMBRE_CLASE[c], n: vs.filter((v) => deClase(v) === c).length }))]} />
      <TablaLista etiqueta="Convenios" columnas={columnas} filas={vistas} clave={(v) => v.id} nombre={(v) => `${v.nombre}, ${vigencia(v)}`}
        alAbrir={(v) => abrir(v.id)} movil={movil}
        vacio={<p className="lab-conv-gris">Todavía no hay ninguna tabla. Entran al traer los trabajadores de Cegid o copiando una de la biblioteca.</p>}
        tarjeta={(v) => (
          <span className="lab-conv-dos" data-prueba="conv-fila" data-clase={deClase(v)}>
            <strong>{v.nombre}</strong><span>{vigencia(v)}</span><small>{ORIGEN[v.origen]} · {v.categorias} categorías</small><span>{estado(v)}</span>
          </span>
        )} />
    </>
  ), <Boton onClick={() => navegar(rutaConta(CONTA.rutas.laboralPagina, { pagina: 'empresa' }))}>Convenio de cada empresa</Boton>)
}
