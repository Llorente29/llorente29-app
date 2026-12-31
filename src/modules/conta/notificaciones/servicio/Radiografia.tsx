// src/modules/conta/notificaciones/servicio/Radiografia.tsx
//
// NOT5 · La radiografía: una hoja para la primera reunión con un cliente. Sale del simulacro de inspección, dicho para él. El precio lo escribe el
// despacho; si no lo escribe, no sale.
import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { rutaConta } from '@/config/navegacion'
import { fecha } from '@/modules/conta/certificados/modelo'
import { AvisoHecho, Boton, Campo, Chip, Selector, Texto } from '@/modules/conta/diseno'
import { euros } from '@/modules/conta/lib/formato'
import { leerSimulacro, pasar } from '@/modules/conta/prevenir/api'
import { Hoja } from './Hoja'
import { useDespacho, useImprimir } from './useHoja'
import { LUZ, planDelMes, radiografia, titularRadiografia } from './modelo'

export function Radiografia({ cuenta, de, elegir }: { cuenta: string; de: string; elegir: (id: string) => void }) {
  const d = useDespacho(), { papel, imprimir } = useImprimir(), qc = useQueryClient(), caja = useRef<HTMLElement>(null)
  const q = useQuery({ queryKey: ['cyn-simulacro', cuenta], queryFn: () => leerSimulacro(cuenta) })
  const [ver, setVer] = useState({ plan: true, cuota: true }), [precio, setPrecio] = useState('')
  const [ocupado, setOcupado] = useState(false), [hecho, setHecho] = useState<{ ok: boolean; texto: string } | null>(null)
  if (q.isError) return <AvisoHecho tono="falta">{(q.error as Error).message}</AvisoHecho>
  if (!q.data) return <p className="s-lista-vacia">Leyendo el simulacro…</p>
  const clientes = [...q.data].sort((a, b) => a.cliente.localeCompare(b.cliente, 'es')), s = clientes.find((c) => c.party_id === de) ?? null
  const apartados = s?.hecho_at ? radiografia(s, euros) : null, plan = s ? planDelMes(s) : []
  const mirar = async () => {
    if (!s) return
    setOcupado(true)
    try { await pasar(cuenta, [s.party_id], () => {}); await qc.invalidateQueries({ queryKey: ['cyn-simulacro', cuenta] }); setHecho({ ok: true, texto: `Mirado ahora ${s.cliente}. No se ha avisado a nadie.` }) }
    catch (e) { setHecho({ ok: false, texto: (e as Error).message }) } finally { setOcupado(false) }
  }
  const hoja = (ref?: typeof caja) => (s && apartados ? (
    <Hoja d={d} caja={ref} para={`${s.cliente} · ${fecha(s.hecho_at)}`} titular={titularRadiografia(apartados, s)} nombre={`Radiografía de ${s.cliente}`}>
      <p>Hemos mirado los últimos cuatro años con los datos que hay en el despacho.</p>
      <ul className="nts-luces">{apartados.map((a) => <li key={a.grupo}><div><strong>{a.nombre}</strong><Chip tono={LUZ[a.luz].tono}>{LUZ[a.luz].nombre}</Chip></div><div>{a.textos.map((t) => <p key={t}>{t}</p>)}</div></li>)}</ul>
      {ver.plan && !!plan.length && <section><h3>Lo que haríamos el primer mes</h3><ol className="nts-plan">{plan.map((p) => <li key={p}>{p}</li>)}</ol></section>}
      {ver.cuota && !!precio.trim() && <section className="nts-destaca nts-cuota"><h3>Vigilancia de notificaciones</h3><p><b>{precio.trim()}</b> al mes</p></section>}
    </Hoja>
  ) : null)
  const completa = () => { void caja.current?.requestFullscreen?.().catch(() => setHecho({ ok: false, texto: 'Este navegador no deja ponerla a pantalla completa. Bájala en PDF y ábrela desde ahí.' })) }
  const bajar = () => { if (!s) return; imprimir(`Radiografía · ${s.cliente}`, hoja()); setHecho({ ok: true, texto: `Preparada la radiografía de ${s.cliente}. Sumied no la ha mandado a nadie.` }) }
  const sinMirar = apartados?.filter((a) => a.luz === 'sin').map((a) => a.nombre.toLowerCase()) ?? []
  return (
    <div className="nts-dos">
      <div className="nts-fondo">{apartados ? hoja(caja) : <p className="s-lista-vacia">{s ? `A ${s.cliente} todavía no se le ha pasado el simulacro. Pásalo y aquí sale su hoja.` : 'Elige el cliente con el que te vas a reunir.'}</p>}</div>
      <aside className="nts-lado" aria-label="Preparar la radiografía">
        <Campo etiqueta="Cliente" ayuda={<>¿No está? <Link to={rutaConta('crm/clientes')}>Dalo de alta en Clientes</Link></>}>{(p) => <Selector {...p} valor={s?.party_id ?? ''} alCambiar={elegir} opciones={[...(s ? [] : [{ valor: '', texto: 'Elige un cliente' }]), ...clientes.map((c) => ({ valor: c.party_id, texto: c.cliente }))]} />}</Campo>
        {s && <>
          <fieldset className="nts-marcas"><legend>Qué enseñar</legend>
            <label><input type="checkbox" checked={ver.plan} onChange={(e) => setVer({ ...ver, plan: e.target.checked })} />El plan del primer mes</label>
            <label><input type="checkbox" checked={ver.cuota} onChange={(e) => setVer({ ...ver, cuota: e.target.checked })} />La cuota de vigilancia</label>
          </fieldset>
          {ver.cuota && <Campo etiqueta="Tu precio al mes" ayuda="Lo pones tú. Vacío, no sale.">{(p) => <Texto {...p} valor={precio} alCambiar={setPrecio} />}</Campo>}
          <div className="nts-ojo" role="note"><strong>Antes de enseñarla</strong>
            <ul><li>Ten su permiso para mirar sus datos.</li>{apartados && <li>{sinMirar.length ? `Sin datos para mirar: ${sinMirar.join(', ')}.` : 'Se han podido mirar los cinco apartados.'}</li>}{!s.con_libros && <li>No hay facturas suyas en Sumied.</li>}</ul></div>
          <Boton variante={apartados ? 'principal' : 'secundario'} disabled={!apartados} onClick={completa}>Enseñar a pantalla completa</Boton>
          <Boton disabled={!apartados} onClick={bajar}>Bajar en PDF</Boton>
          <Boton variante={apartados ? 'secundario' : 'principal'} disabled={ocupado} onClick={() => void mirar()}>{ocupado ? 'Mirando…' : apartados ? 'Volver a mirar' : 'Pasar el simulacro'}</Boton>
          <Link to={rutaConta(`despacho/simulacro?c=${s.party_id}`)}>Ver el simulacro entero</Link></>}
        {hecho && <AvisoHecho tono={hecho.ok ? 'ok' : 'falta'} cerrar={() => setHecho(null)}>{hecho.texto}</AvisoHecho>}
      </aside>
      {papel}
    </div>
  )
}
