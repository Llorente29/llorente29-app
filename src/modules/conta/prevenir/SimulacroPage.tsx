// src/modules/conta/prevenir/SimulacroPage.tsx
//
// SIM2 · Simulacro de inspección (/conta/despacho/simulacro): qué pediría hoy un inspector a cada cliente y qué le falta, y las cartas que
// están llegando a varios clientes con quién más está igual. NOT5 · También los aplazamientos (?ver=aplazamientos). Todos los clientes salen siempre, también los que no se han podido mirar (regla 7).
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useIsMobile } from '@/shell/useIsMobile'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { AvisoHecho, Boton, Chip } from '@/modules/conta/diseno'
import { FiltroBuscar, FiltroSelector, FiltrosLista, PestanasEstado, TablaLista, type ColumnaLista } from '@/modules/conta/diseno/plantillas'
import { BotonPulgar, EncabezadoPagina } from '@/modules/conta/marco/EncabezadoPagina'
import { fecha } from '@/modules/conta/certificados/modelo'
import { euros } from '@/modules/conta/lib/formato'
import { leerSimulacro, pasar } from './api'
import { COMPROBACIONES, faltan, graves, pestanaDe, pestanas, salen, situacion, type Simulacro } from './comprobaciones'
import { PanelSimulacro } from './PanelSimulacro'
import { CartasParecidas } from './CartasParecidas'
import { BarraModulo } from '@/modules/conta/notificaciones/modulo/BarraModulo'
import { Aplazamientos } from '@/modules/conta/notificaciones/comprobar/Aplazamientos'
import '@/modules/conta/notificaciones/buzon.css'
import './prevenir.css'

export default function SimulacroPage() {
  const { accountId: cuenta } = useCuentaConta()
  return cuenta ? <Simulacros key={cuenta} cuenta={cuenta} /> : <p className="s-lista-vacia">Cargando la cuenta…</p>
}

function QueFalta({ s }: { s: Simulacro }) {
  const f = faltan(s)
  if (situacion(s) === 'sin') return <span className="prv-dos"><span>{s.fallo ? 'No se ha podido mirar' : 'Todavía no se ha pasado'}</span></span>
  if (!f.length) return <span className="prv-dos"><span>Nada de lo que se ha podido mirar</span></span>
  return <span className="prv-dos"><span>{f[0].titulo}</span><small>{f.length === 1 ? '' : f.length === 2 ? f[1].titulo : `${f[1].titulo} y ${f.length - 2} más`}</small></span>
}
const Estado = ({ s }: { s: Simulacro }) => {
  const x = situacion(s), n = graves(s)
  return x === 'graves' ? <Chip tono="falta">{n === 1 ? '1 grave' : `${n} graves`}</Chip> : x === 'leves' ? <Chip tono="duda">Pendiente</Chip>
    : x === 'bien' ? <Chip tono="seguro">Sin huecos</Chip> : <Chip>Sin mirar</Chip>
}

function Simulacros({ cuenta }: { cuenta: string }) {
  const qc = useQueryClient(), movil = useIsMobile()
  const [params, setParams] = useSearchParams()
  const [hecho, setHecho] = useState<{ ok: boolean; texto: string } | null>(null)
  const [avance, setAvance] = useState<{ hechos: number; de: number } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const q = useQuery({ queryKey: ['cyn-simulacro', cuenta], queryFn: () => leerSimulacro(cuenta) })
  const filas = useMemo(() => q.data ?? [], [q.data])
  const cartas = params.get('ver') === 'cartas', cuotas = params.get('ver') === 'aplazamientos'
  const pestana = pestanaDe(params.get('ver')), texto = params.get('q') ?? '', quien = params.get('de') ?? '', clave = params.get('que') ?? ''
  const lista = useMemo(() => salen(filas, { pestana, texto, quien, clave }), [filas, pestana, texto, quien, clave])
  const abierto = filas.find((f) => f.party_id === params.get('c')) ?? null
  const responsables = useMemo(() => [...new Map(filas.filter((f) => f.responsable_id).map((f) => [f.responsable_id!, f.responsable ?? 'Sin nombre'])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'es')), [filas])

  const poner = (k: string, v: string | null) => setParams((p) => { const x = new URLSearchParams(p); if (v) x.set(k, v); else x.delete(k); return x }, { replace: true })
  const hacer = async (f: () => Promise<string>): Promise<boolean> => {
    setOcupado(true)
    try { setHecho({ ok: true, texto: await f() }); return true } catch (e) { setHecho({ ok: false, texto: (e as Error).message }); return false } finally {
      setOcupado(false); setAvance(null)
      void qc.invalidateQueries({ queryKey: ['cyn-simulacro', cuenta] })
    }
  }
  const pasarA = (l: readonly Simulacro[]) => hacer(async () => {
    setAvance({ hechos: 0, de: l.length })
    const n = await pasar(cuenta, l.map((s) => s.party_id), (hechos) => setAvance({ hechos, de: l.length }))
    return n === 1 && l.length === 1 ? `Simulacro pasado a ${l[0].cliente}.` : `Simulacro pasado a ${n} ${n === 1 ? 'cliente' : 'clientes'}.`
  })

  const columnas: ColumnaLista<Simulacro>[] = [
    { id: 'cliente', titulo: 'Cliente', prioridad: 1, minimo: 200, celda: (s) => <span className="prv-dos"><strong>{s.cliente}</strong><small>{s.nif ?? 'Sin NIF'}</small></span> },
    { id: 'estado', titulo: 'Estado', prioridad: 1, minimo: 110, celda: (s) => <Estado s={s} /> },
    { id: 'falta', titulo: 'Qué le falta', prioridad: 1, minimo: 280, celda: (s) => <QueFalta s={s} /> },
    { id: 'iva', titulo: 'IVA sin factura', cifra: true, prioridad: 2, minimo: 130, celda: (s) => { const h = s.huecos.recibidas_sin_pdf; return !h || h.n === null ? '—' : euros(h.eur ?? 0) } },
    { id: 'quien', titulo: 'Lo lleva', prioridad: 3, minimo: 130, celda: (s) => s.responsable ?? 'Nadie' },
    { id: 'mirado', titulo: 'Mirado', prioridad: 4, minimo: 100, celda: (s) => (s.hecho_at ? fecha(s.hecho_at) : 'Nunca') },
  ]
  const boton = (
    <Boton variante="principal" disabled={ocupado || !lista.length} onClick={() => void pasarA(lista)}>
      {avance ? `Pasando… ${avance.hechos} de ${avance.de}` : `Pasar el simulacro${lista.length ? ` a ${lista.length === 1 ? '1 cliente' : `${lista.length.toLocaleString('es-ES')} clientes`}` : ''}`}
    </Boton>
  )
  return (
    <div className="s-pagina">
      <BarraModulo />
      <EncabezadoPagina titulo={cartas ? 'Cartas parecidas' : cuotas ? 'Aplazamientos' : 'Simulacro de inspección'} principal={cartas || cuotas ? undefined : boton}
        frase={cartas ? 'Lo que un organismo está preguntando a varios clientes a la vez, y quién más está igual.' : cuotas ? 'Las cuotas que tienen que pagar tus clientes, con el saldo de su banco. No se mueve dinero y no se avisa a nadie.'
          : 'Lo que pediría hoy un inspector a cada cliente y lo que le falta. Se repasa solo cada semana, y no se avisa a nadie.'} />
      {hecho && <div className="prv-aviso"><AvisoHecho tono={hecho.ok ? 'ok' : 'falta'} cerrar={() => setHecho(null)}>{hecho.texto}</AvisoHecho></div>}
      {q.isError && <div className="prv-aviso"><AvisoHecho tono="falta">{(q.error as Error).message}</AvisoHecho></div>}
      {cartas ? <CartasParecidas cuenta={cuenta} simulacros={filas} alAbrir={(party) => poner('c', party)} /> : cuotas ? <Aplazamientos cuenta={cuenta} hacer={hacer} ocupado={ocupado} /> : <>
        <PestanasEstado etiqueta="Qué clientes ver" pestanas={pestanas(filas)} actual={pestana} alCambiar={(v) => poner('ver', v === 'todos' ? null : v)} sinNumeros={!q.data} />
        <FiltrosLista>
          <FiltroBuscar etiqueta="Buscar un cliente" placeholder="Cliente o NIF" valor={texto} alCambiar={(v) => poner('q', v || null)} />
          <FiltroSelector etiqueta="Le falta" valor={clave} alCambiar={(v) => poner('que', v || null)} opciones={[{ valor: '', texto: 'Cualquier cosa' }, ...COMPROBACIONES.map((c) => ({ valor: c.clave, texto: c.titulo }))]} />
          <FiltroSelector etiqueta="Lo lleva" valor={quien} alCambiar={(v) => poner('de', v || null)}
            opciones={[{ valor: '', texto: 'Todos' }, { valor: 'nadie', texto: 'Nadie' }, ...responsables.map(([valor, t]) => ({ valor, texto: t }))]} />
        </FiltrosLista>
        <TablaLista etiqueta="Clientes" columnas={columnas} filas={lista} clave={(s) => s.party_id} nombre={(s) => s.cliente} alAbrir={(s) => poner('c', s.party_id)} filaActual={params.get('c')} movil={movil}
          tarjeta={(s) => <span className="prv-tarjeta"><strong>{s.cliente}</strong><QueFalta s={s} /><span className="prv-tarjeta-pie"><small>{s.hecho_at ? `Mirado el ${fecha(s.hecho_at)}` : ''}</small><Estado s={s} /></span></span>}
          vacio={q.isLoading ? 'Leyendo los clientes…' : q.isError ? 'No se han podido leer los clientes.' : filas.length ? 'Ninguno con lo que has elegido.' : 'El despacho no tiene clientes activos.'} />
      </>}
      {!abierto && !cartas && !cuotas && <BotonPulgar>{boton}</BotonPulgar>}
      {abierto && <PanelSimulacro key={abierto.party_id} cuenta={cuenta} s={abierto} hacer={hacer} ocupado={ocupado} pasar={() => void pasarA([abierto])} aviso={hecho} cerrar={() => poner('c', null)} />}
    </div>
  )
}
