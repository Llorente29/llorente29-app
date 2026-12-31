// src/modules/conta/notificaciones/servicio/Informe.tsx
//
// NOT5 · El informe del año de un cliente: se rellena con sus cartas, se elige qué enseñar, se revisa y se baja. También el de todos de una vez.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { diaMadrid } from '@/modules/conta/certificados/modelo'
import { AvisoHecho, Boton, Campo, Importe, importeDeTexto, Selector } from '@/modules/conta/diseno'
import { leerDeCliente } from '@/modules/conta/prevenir/api'
import { leerAplazamientos } from '../comprobar/api'
import { euros } from '../comprobar/modelo'
import { leerBuzon } from '../api'
import { Hoja } from './Hoja'
import { useDespacho, useImprimir, type Despacho } from './useHoja'
import { aniosCon, clientesDelAnio, cuotasDe, informeDe, type Informe as Datos } from './modelo'

interface Extra { retirado?: number | null; cuotas?: { total: number; pagadas: number }; subvenciones?: string[]; deseo?: string; cartas?: boolean }
function HojaInforme({ d, cliente, i, x }: { d: Despacho; cliente: string; i: Datos; x: Extra }) {
  const visibles = i.hitos.slice(0, 8)
  return (
    <Hoja d={d} para={`${cliente} · ${i.anio}`} titular={i.titular} nombre={`Informe de ${cliente}`}>
      <div className="nts-cifras">
        <div><span>Cartas oficiales</span><b>{i.cartas}</b><small>{i.resumen}</small></div>
        {!!x.retirado && <div><span>Se pedía de más</span><b>{euros(x.retirado)}</b><small>y se retiró</small></div>}
        {!!x.cuotas?.total && <div><span>Cuotas aplazadas vigiladas</span><b>{x.cuotas.total}</b><small>{x.cuotas.pagadas ? `${x.cuotas.pagadas} vistas pagadas en el banco` : 'con el saldo del banco'}</small></div>}
      </div>
      {x.cartas !== false && !!visibles.length && <section><h3>Lo que contestamos por ti</h3>
        <ol className="nts-hitos">{visibles.map((h) => <li key={h.id}><span>{h.mes}</span><div><strong>{h.asunto}</strong><p>{h.texto}</p></div></li>)}</ol>
        {i.hitos.length > visibles.length && <p>Y {i.hitos.length - visibles.length} más.</p>}</section>}
      {!!x.subvenciones?.length && <section><h3>Ayudas públicas que te pueden encajar</h3><ul>{x.subvenciones.slice(0, 4).map((s) => <li key={s}>{s}</li>)}</ul></section>}
      {!!x.deseo?.trim() && <section className="nts-destaca"><h3>Para {i.anio + 1}</h3><p>{x.deseo}</p></section>}
    </Hoja>
  )
}

export function Informe({ cuenta, de, elegir }: { cuenta: string; de: string; elegir: (id: string) => void }) {
  const d = useDespacho(), { papel, imprimir } = useImprimir()
  const q = useQuery({ queryKey: ['cyn-buzon', cuenta, true], queryFn: () => leerBuzon(cuenta, true) })
  const hoy = diaMadrid(new Date()), [anio, setAnio] = useState(Number(hoy.slice(0, 4)))
  const [ver, setVer] = useState({ cartas: true, cuotas: false, subvenciones: false })
  const [escrito, setEscrito] = useState<Record<string, { retirado: string; deseo: string }>>({})
  const [hecho, setHecho] = useState('')
  const filas = q.data?.filas ?? [], clientes = clientesDelAnio(filas, anio)
  const cliente = clientes.find((c) => c.id === de) ?? (de ? undefined : clientes[0])
  const aplazadas = useQuery({ queryKey: ['cyn-aplazamientos', cuenta], queryFn: () => leerAplazamientos(cuenta), staleTime: 60_000, enabled: ver.cuotas })
  const ayudas = useQuery({ queryKey: ['cyn-subv', cuenta, 'cliente', cliente?.id], queryFn: () => leerDeCliente(cuenta, cliente!.id), enabled: ver.subvenciones && !!cliente })
  if (q.isError) return <AvisoHecho tono="falta">{(q.error as Error).message}</AvisoHecho>
  if (!q.data) return <p className="s-lista-vacia">Leyendo las cartas…</p>

  const mio = escrito[`${cliente?.id}-${anio}`] ?? { retirado: '', deseo: '' }
  const poner = (v: Partial<typeof mio>) => setEscrito({ ...escrito, [`${cliente?.id}-${anio}`]: { ...mio, ...v } })
  const i = cliente && informeDe(filas, cliente.id, anio)
  const cuotas = ver.cuotas && cliente ? cuotasDe(aplazadas.data?.cuotas ?? [], cliente.id, anio) : undefined
  const encajan = (ayudas.data ?? []).filter((s) => !s.dudas.length && s.decision !== 'apartada').map((s) => s.titulo)
  const x: Extra = { cartas: ver.cartas, retirado: importeDeTexto(mio.retirado), deseo: mio.deseo, cuotas, subvenciones: ver.subvenciones ? encajan : [] }
  const leyendo = (ver.cuotas && aplazadas.isLoading) || (ver.subvenciones && ayudas.isLoading), fallo = (ver.cuotas && aplazadas.error) || (ver.subvenciones && ayudas.error)
  const bajar = () => { if (!cliente || !i) return; imprimir(`Informe ${anio} · ${cliente.nombre}`, <HojaInforme d={d} cliente={cliente.nombre} i={i} x={x} />); setHecho(`Preparada la hoja de ${cliente.nombre}. Sumied no la ha mandado a nadie.`) }
  const todos = () => {
    imprimir(`Informes ${anio}`, clientes.map((c) => { const e = escrito[`${c.id}-${anio}`]; return <HojaInforme key={c.id} d={d} cliente={c.nombre} i={informeDe(filas, c.id, anio)} x={{ cartas: ver.cartas, retirado: importeDeTexto(e?.retirado ?? ''), deseo: e?.deseo }} /> }))
    setHecho(`Preparadas ${clientes.length} hojas, una por cliente. Sumied no las ha mandado a nadie.`)
  }
  return (
    <div className="nts-dos">
      <div className="nts-fondo">{cliente && i ? <HojaInforme d={d} cliente={cliente.nombre} i={i} x={x} /> : <p className="s-lista-vacia">{de ? `Este cliente no tiene cartas en ${anio}. Elige otro cliente u otro año.` : `Ningún cliente tiene cartas apuntadas en ${anio}.`}</p>}</div>
      <aside className="nts-lado" aria-label="Preparar el informe">
        <Campo etiqueta="Cliente">{(p) => <Selector {...p} valor={cliente?.id ?? ''} alCambiar={elegir} opciones={[...(cliente ? [] : [{ valor: '', texto: 'Elige un cliente' }]), ...clientes.map((c) => ({ valor: c.id, texto: `${c.nombre} · ${c.n} ${c.n === 1 ? 'carta' : 'cartas'}` }))]} />}</Campo>
        <Campo etiqueta="Año">{(p) => <Selector {...p} valor={String(anio)} alCambiar={(v) => setAnio(Number(v))} opciones={aniosCon(filas, hoy).map((a) => ({ valor: String(a), texto: String(a) }))} />}</Campo>
        <fieldset className="nts-marcas"><legend>Qué enseñar</legend>
          <label><input type="checkbox" checked={ver.cartas} onChange={(e) => setVer({ ...ver, cartas: e.target.checked })} />Las cartas contestadas</label>
          <label><input type="checkbox" checked={ver.cuotas} onChange={(e) => setVer({ ...ver, cuotas: e.target.checked })} />Los aplazamientos vigilados</label>
          <label><input type="checkbox" checked={ver.subvenciones} onChange={(e) => setVer({ ...ver, subvenciones: e.target.checked })} />Las ayudas que le encajan</label>
        </fieldset>
        {leyendo ? <p className="nts-nota" role="status">Leyendo…</p> : fallo ? <AvisoHecho tono="falta">{(fallo as Error).message}</AvisoHecho> : <>
          {ver.cuotas && !cuotas?.total && <p className="nts-nota">No consta ninguna cuota aplazada suya en {anio}: no sale en la hoja.</p>}
          {ver.subvenciones && !encajan.length && <p className="nts-nota">Ahora mismo no hay ninguna ayuda que encaje seguro: no sale en la hoja.</p>}</>}
        <Campo etiqueta="Lo que se pedía de más y se retiró (€)" ayuda="Solo con la resolución delante. Vacío, no sale.">{(p) => <Importe {...p} valor={mio.retirado} alCambiar={(v) => poner({ retirado: v })} />}</Campo>
        <Campo etiqueta={`Para ${anio + 1}`} ayuda="Lo que vais a hacer por él. Vacío, no sale.">{(p) => <textarea {...p} className="s-control" rows={3} value={mio.deseo} onChange={(e) => poner({ deseo: e.target.value })} />}</Campo>
        {!!i?.dudosas.length && <div className="nts-ojo" role="note"><strong>Antes de dársela, míralo</strong>
          <ul>{i.dudosas.map((o) => <li key={o.id}>{o.asunto}: {o.porque}.</li>)}</ul><p>Por eso la hoja no dice que no se pasó ninguna. Esto no sale en ella.</p></div>}
        <Boton variante="principal" disabled={!cliente || leyendo} onClick={bajar}>Bajar en PDF</Boton>
        {clientes.length > 1 && <Boton onClick={todos}>Bajar las {clientes.length} hojas de {anio}</Boton>}
        <p className="nts-nota">Se abre la ventana de imprimir: elige «Guardar como PDF». En la de todos no salen aplazamientos ni ayudas.</p>
        {hecho && <AvisoHecho cerrar={() => setHecho('')}>{hecho}</AvisoHecho>}
      </aside>
      {papel}
    </div>
  )
}
