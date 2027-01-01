// src/modules/conta/puerta/RemitentesProveedor.tsx
//
// GDP1 · «Facturas de proveedores que llegan a contacto@»: el despacho apunta, por empresa, los remitentes de sus proveedores
// (una dirección o «@dominio»). Sus correos con adjunto se copian solos a la carpeta de gastos de esta empresa y de ahí entran
// por la puerta de siempre (sin duplicar lo que ya está en Sumied o en Cegid). No crea conversaciones ni prospectos.
import { useState } from 'react'
import { useLeer } from '@/modules/conta/libros/contexto'
import { asignarCorreo, guardarRemitente, leerARevisar, leerRemitentes, quitarRemitente } from '@/modules/conta/services/driveGuardarService'

type Aviso = { texto: string; tono?: 'falta' | 'duda' }

export function RemitentesProveedor({ cuenta, companyId, quien }: { cuenta: string; companyId: string; quien: string | null }) {
  const [vuelta, setVuelta] = useState(0)
  const lista = useLeer(() => leerRemitentes(cuenta), `${cuenta}:${vuelta}`)
  const revisar = useLeer(() => leerARevisar(cuenta), `${cuenta}:${vuelta}`)
  const [patron, setPatron] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [aviso, setAviso] = useState<Aviso | null>(null)
  if (lista.error && /administrador|encargado/i.test(lista.error)) return null
  const mias = (lista.datos ?? []).filter((r) => r.company_id === companyId)
  const hacer = async (f: () => Promise<Aviso | void>) => {
    setOcupado(true); setAviso(null)
    try { const a = await f(); if (a) setAviso(a) } catch (e) { setAviso({ texto: (e as Error).message, tono: 'falta' }) } finally { setOcupado(false); setVuelta((v) => v + 1) }
  }
  return (
    <section className="cxdo-tarjeta" aria-label="Facturas de proveedores que llegan al correo del despacho" data-prueba="remitentes-proveedor">
      <header className="cxdo-columna-cabeza"><h2 className="cxdo-columna-titulo">Facturas de proveedores que llegan al correo del despacho</h2></header>
      <div className="cxdo-correo-cuerpo">
        <p className="cxdo-correo-nota">
          Apunta aquí quién te manda las facturas (una dirección, como facturas@proveedor.es, o todo un dominio, como @proveedor.es).
          Sus PDF, fotos y XML se copian solos a la carpeta de gastos de esta empresa, desde el 1 de octubre, y entran como cualquier
          otra factura: si ya está en Sumied o en Cegid, no se repite. Si el mismo remitente factura a varias empresas (GoCardless), apúntalo en cada una: se reparte
          por el NIF o el nombre que lleve el correo y, si no está claro, no se guarda: te lo pone abajo para que elijas la empresa.
        </p>
        {mias.length === 0 && <p className="cxdo-correo-nota">Aún no hay ningún remitente apuntado para esta empresa.</p>}
        {mias.map((r) => (
          <p key={r.id} className="cxdo-correo-nota" data-prueba="remitente-fila">
            <strong>{r.patron}</strong> · desde el {r.desde.split('-').reverse().join('/')} · {r.correos} {r.correos === 1 ? 'correo guardado' : 'correos guardados'}
            {!r.carpeta && <> · <strong data-tono="duda">falta la carpeta de gastos de esta empresa (se copiará en cuanto la haya)</strong></>}{' '}
            <button type="button" className="cxdo-boton-blanco" disabled={ocupado}
              onClick={() => void hacer(async () => { await quitarRemitente(cuenta, r.id); return { texto: `Quitado ${r.patron}: sus correos dejan de copiarse. Lo ya copiado se queda.` } })}>Quitar</button>
          </p>
        ))}
        <p className="cxdo-correo-nota">
          <label>Remitente{' '}
            <input className="s-campo" type="text" value={patron} onChange={(e) => setPatron(e.target.value)} placeholder="facturas@proveedor.es o @proveedor.es" />
          </label>{' '}
          <button type="button" className="cxdo-boton-azul" disabled={ocupado || !patron.trim()}
            onClick={() => void hacer(async () => {
              const r = await guardarRemitente(cuenta, companyId, patron, null, quien)
              setPatron('')
              return { texto: `Apuntado ${r.patron}. ${r.carpeta ? 'Sus facturas se copian en la próxima pasada (cada 5 minutos).' : 'Esta empresa aún no tiene carpeta de gastos activa: se copiará en cuanto la haya.'}`, tono: r.carpeta ? undefined : 'duda' }
            })}>Apuntar</button>
        </p>
        {(revisar.datos ?? []).filter((x) => (x.candidatas ?? []).some((c) => c.id === companyId)).map((x) => (
          <p key={x.gmail_id} className="cxdo-correo-nota" data-tono="duda" data-prueba="correo-a-revisar">
            <strong>Sin saber de qué empresa es:</strong> «{x.asunto || 'sin asunto'}» de {x.de ?? 'remitente desconocido'}. No se ha guardado.{' '}
            {(x.candidatas ?? []).map((c) => (
              <button key={c.id} type="button" className="cxdo-boton-blanco" disabled={ocupado}
                onClick={() => void hacer(async () => { await asignarCorreo(cuenta, x.buzon, x.gmail_id, c.id); return { texto: `Es de ${c.nombre}: se copia a su carpeta de gastos en la próxima pasada.` } })}>
                Es de {c.nombre}
              </button>
            ))}
          </p>
        ))}
        {aviso && <p className="s-aviso-lista" data-tono={aviso.tono} role={aviso.tono ? 'alert' : 'status'} data-prueba="remitentes-aviso">{aviso.texto}</p>}
      </div>
    </section>
  )
}
