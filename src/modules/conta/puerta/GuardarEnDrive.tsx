// src/modules/conta/puerta/GuardarEnDrive.tsx
//
// GDR1 · «Guardar en Drive lo que mandan tus clientes» (Julio, 17/12), en la Puerta. Con el permiso de Drive de la cuenta
// del despacho (contacto@), Sumied copia los PDF, fotos y XML que un cliente reconocido manda por correo a su carpeta de
// CLIENTES (la crea si falta). Aquí se conecta, se indica la carpeta CLIENTES y se enciende. Solo administrador o encargado.
import { useEffect, useState } from 'react'
import { useLeer } from '@/modules/conta/libros/contexto'
import { diaYHora } from '@/lib/fechas'
import { ajustarGuardado, conectarDrive, desconectarDrive, leerConexion, pasarGuardado, ponerCarpetaClientes } from '@/modules/conta/services/driveGuardarService'

type Aviso = { texto: string; tono?: 'falta' | 'duda' }

export function GuardarEnDrive({ cuenta, quien }: { cuenta: string; quien: string | null }) {
  const [vuelta, setVuelta] = useState(0)
  const con = useLeer(() => leerConexion(cuenta), `${cuenta}:${vuelta}`)
  const [enlace, setEnlace] = useState('')
  const [ocupado, setOcupado] = useState(false)
  // Al volver de Google: ?drive=conectado|cancelado|mal&texto=…
  const [aviso, setAviso] = useState<Aviso | null>(() => {
    const q = new URLSearchParams(window.location.search)
    const r = q.get('drive')
    return r ? { texto: q.get('texto') ?? (r === 'conectado' ? 'Drive conectado.' : 'No se ha conectado.'), tono: r === 'conectado' ? undefined : 'falta' } : null
  })
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    if (!q.has('drive')) return
    q.delete('drive'); q.delete('texto')
    const resto = q.toString()
    window.history.replaceState(null, '', `${window.location.pathname}${resto ? `?${resto}` : ''}`)
  }, [])

  if (con.error && /administrador|encargado/i.test(con.error)) return null
  const c = con.datos
  const hacer = async (f: () => Promise<Aviso | void>) => {
    setOcupado(true); setAviso(null)
    try { const a = await f(); if (a) setAviso(a) } catch (e) { setAviso({ texto: (e as Error).message, tono: 'falta' }) } finally { setOcupado(false); setVuelta((v) => v + 1) }
  }
  const conectar = () => hacer(async () => {
    const r = await conectarDrive(cuenta)
    if (r.ok && r.url) { window.location.href = r.url; return }
    return { texto: r.texto ?? 'No se ha podido empezar.', tono: 'falta' }
  })

  return (
    <section className="cxdo-tarjeta" aria-label="Guardar en Drive lo que mandan tus clientes" data-prueba="guardar-drive">
      <header className="cxdo-columna-cabeza"><h2 className="cxdo-columna-titulo">Guardar en Drive lo que mandan tus clientes</h2></header>
      <div className="cxdo-correo-cuerpo">
        <p className="cxdo-correo-nota">
          Las facturas (PDF, fotos, XML, Excel, Word y lo que venga dentro de un ZIP) que un cliente reconocido te manda por correo se copian a su carpeta de Drive, en
          «RECIBIDO DEL CLIENTE», pase lo que pase con la tarea. Si el cliente no tiene carpeta, se crea en la carpeta que tú indiques. No se copian firmas, nóminas ni DNI. Lo que no se pueda copiar sale en la lista de documentos que no han llegado a su sitio.
        </p>

        {(!c || c.estado !== 'conectada') && (
          <p className="cxdo-correo-nota" data-tono={c?.estado === 'reconectar' ? 'falta' : undefined}>
            {c?.estado === 'reconectar' ? `Hay que volver a conectar Drive: ${c.motivo ?? 'Google ya no deja escribir.'}` : 'Drive aún no está conectado.'}{' '}
            <button type="button" className="cxdo-boton-azul" disabled={ocupado} onClick={() => void conectar()}>Conectar Drive del despacho</button>
          </p>
        )}

        {c?.estado === 'conectada' && (
          <>
            <p className="cxdo-correo-nota">
              Conectado con <strong>{c.correo}</strong>.{' '}
              {c.carpeta_madre_id ? <>Carpeta de clientes: <strong>{c.carpeta_madre_nombre ?? 'sin nombre'}</strong>.</> : <strong data-tono="duda">Falta indicar en qué carpeta están las de tus clientes.</strong>}
            </p>
            {!c.carpeta_madre_id && (
              <p className="cxdo-correo-nota">
                <label>Pega el enlace de la carpeta donde están las de tus clientes{' '}
                  <input className="s-campo" type="url" value={enlace} onChange={(e) => setEnlace(e.target.value)} placeholder="https://drive.google.com/drive/folders/…" />
                </label>{' '}
                <button type="button" className="cxdo-boton-azul" disabled={ocupado || !enlace.trim()}
                  onClick={() => void hacer(async () => { const r = await ponerCarpetaClientes(cuenta, enlace, null, quien); if (r.ok) setEnlace(''); return { texto: r.texto ?? 'Hecho.', tono: r.ok ? undefined : 'falta' } })}>
                  Comprobar y guardar
                </button>
              </p>
            )}
            <p className="cxdo-correo-nota">
              {c.activa ? 'Encendido' : <strong className="cxdo-apagada">Apagado: no se copia nada</strong>}
              {c.activa && c.guardar_desde ? ` · desde el ${diaYHora(c.guardar_desde)}` : ''} · {c.guardados ?? 0} {(c.guardados ?? 0) === 1 ? 'fichero guardado' : 'ficheros guardados'}
              {(c.carpetas_creadas ?? 0) > 0 ? ` · ${c.carpetas_creadas} ${c.carpetas_creadas === 1 ? 'carpeta de cliente creada' : 'carpetas de cliente creadas'}` : ''}
            </p>
            {c.ultima_pasada_at && (
              <p className="cxdo-correo-nota" data-tono={c.ultimo_fallo ? 'falta' : undefined} data-prueba="guardar-drive-ultima">Última vez, {diaYHora(c.ultima_pasada_at)}: {c.ultimo_texto}</p>
            )}
            <p className="cxdo-drive-botones">
              <button type="button" className="cxdo-boton-blanco" disabled={ocupado || !c.carpeta_madre_id}
                onClick={() => void hacer(async () => { await ajustarGuardado(cuenta, !c.activa, quien); return { texto: c.activa ? 'Apagado: no se copia nada.' : 'Encendido: desde ahora se copia lo que manden los clientes.' } })}>
                {c.activa ? 'Apagar' : 'Encender'}
              </button>
              {c.activa && <button type="button" className="cxdo-boton-blanco" disabled={ocupado} onClick={() => void hacer(async () => { const r = await pasarGuardado(cuenta); return { texto: r.texto ?? 'Hecho.', tono: r.ok === false ? 'falta' : undefined } })}>Mirar ahora</button>}
              <button type="button" className="cxdo-boton-blanco" disabled={ocupado} onClick={() => void hacer(async () => { const r = await desconectarDrive(cuenta); return { texto: r.texto ?? 'Hecho.' } })}>Desconectar</button>
            </p>
          </>
        )}

        {aviso && <p className="s-aviso-lista" data-tono={aviso.tono} role={aviso.tono ? 'alert' : 'status'} data-prueba="guardar-drive-aviso">{aviso.texto}</p>}
      </div>
    </section>
  )
}
