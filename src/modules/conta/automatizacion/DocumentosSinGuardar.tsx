// src/modules/conta/automatizacion/DocumentosSinGuardar.tsx
//
// CTL1 · Configuración del despacho › Automatización: los documentos del correo que no han llegado a la carpeta de su cliente, uno a uno, con su porqué y
// lo que se puede hacer. El control cuadra cada correo con ficheros contra Gmail. Solo administrador o encargado.
import { useState } from 'react'
import { diaYHora } from '@/lib/fechas'
import { useLeer, useLeerConservando } from '@/modules/conta/libros/contexto'
import { buscarClientes, controlarDesde, decidirCorreo, leerControl, type AccionControl, type CorreoControl } from '@/modules/conta/services/driveControlService'
import { controlParado, enGmail, ficherosDe, grupoDe, porqueDelCorreo, totales, type Grupo } from './porQueFalta'

type Aviso = { texto: string; tono?: 'falta' }
type Hacer = (c: CorreoControl, accion: AccionControl, cliente?: { id: string; nombre: string }, siempre?: boolean, carpeta?: string | null) => void
const correos = (n: number) => (n === 1 ? '1 correo' : `${n} correos`)

function ElegirCliente({ cuenta, c, ocupado, hacer }: { cuenta: string; c: CorreoControl; ocupado: boolean; hacer: Hacer }) {
  const [texto, setTexto] = useState('')
  const [siempre, setSiempre] = useState(!c.candidatos)
  const t = texto.trim()
  const r = useLeer(() => (t.length < 2 ? Promise.resolve([]) : buscarClientes(cuenta, t)), `ctl:${cuenta}:${t}`)
  const lista = t.length < 2 ? c.candidatos ?? [] : r.datos ?? []
  return (
    <div className="aut-cuerpo">
      <p className="cxdo-correo-nota">
        <label>¿De qué cliente es?{' '}<input className="s-campo" type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Nombre o NIF" /></label>{' '}
        <label><input type="checkbox" checked={siempre} onChange={(e) => setSiempre(e.target.checked)} /> Recordarlo: lo de {c.de ?? 'este remitente'}, siempre a este cliente</label>
      </p>
      {r.error && <p className="cxdo-correo-nota" data-tono="falta">{r.error}</p>}
      {t.length >= 2 && !r.error && r.datos?.length === 0 && <p className="cxdo-correo-nota">No hay ningún cliente con «{t}».</p>}
      <p className="cxdo-drive-botones">
        {lista.map((x) => <button key={x.id} type="button" className="cxdo-boton-blanco" disabled={ocupado} onClick={() => hacer(c, 'cliente', x, siempre)}>Es de {x.nombre}</button>)}
      </p>
    </div>
  )
}

function Fila({ cuenta, c, ocupado, hacer }: { cuenta: string; c: CorreoControl; ocupado: boolean; hacer: Hacer }) {
  const [eligiendo, setEligiendo] = useState(false)
  const sinCliente = !c.party_id && c.estado === 'falta' && c.motivo !== 'a_revisar' && c.motivo !== 'borrado'
  const ficheros = ficherosDe(c)
  const carpetas = c.motivo === 'carpeta_dudosa' && c.estado === 'falta' ? c.carpetas ?? [] : null
  return (
    <li data-prueba="documento-sin-guardar">
      <div className="aut-fila aut-documento">
        <div className="aut-que">
          <strong>{c.cliente ?? c.de ?? 'Remitente desconocido'}</strong>
          <span>{c.momento_at ? `${diaYHora(c.momento_at)} · ` : ''}«{c.asunto || 'sin asunto'}»{c.cliente && c.de ? ` · ${c.de}` : ''}</span>
          {c.estado === 'falta' && <span>{porqueDelCorreo(c)}</span>}
          {ficheros.length > 0 && <span>{ficheros.slice(0, 6).join(' · ')}{ficheros.length > 6 ? ` y ${ficheros.length - 6} más` : ''}</span>}
        </div>
        <a className="cxdo-enlace" href={enGmail(c)} target="_blank" rel="noreferrer">Ver el correo</a>
        {sinCliente && <button type="button" className="cxdo-boton-azul" aria-expanded={eligiendo} disabled={ocupado} onClick={() => setEligiendo(!eligiendo)}>Decir de quién es</button>}
        {carpetas?.map((x) => <button key={x.id} type="button" className="cxdo-boton-azul" disabled={ocupado} onClick={() => hacer(c, 'carpeta', undefined, false, x.id)}>Es «{x.nombre}»</button>)}
        {carpetas && <button type="button" className="cxdo-boton-blanco" disabled={ocupado} onClick={() => hacer(c, 'carpeta', undefined, false, null)}>Ninguna: crea una nueva</button>}
        {c.estado === 'falta' && !sinCliente && !carpetas && c.motivo !== 'borrado' && c.motivo !== 'a_revisar' && <button type="button" className="cxdo-boton-blanco" disabled={ocupado} onClick={() => hacer(c, 'reintentar')}>Reintentar</button>}
        <button type="button" className="cxdo-boton-blanco" disabled={ocupado} onClick={() => hacer(c, 'cerrar')}>Ya está resuelto</button>
        {sinCliente && c.de && <button type="button" className="cxdo-boton-blanco" disabled={ocupado} onClick={() => hacer(c, 'ignorar')}>No manda documentos</button>}
      </div>
      {eligiendo && <ElegirCliente cuenta={cuenta} c={c} ocupado={ocupado} hacer={hacer} />}
    </li>
  )
}

export function DocumentosSinGuardar({ cuenta, quien }: { cuenta: string; quien: string | null }) {
  const [vuelta, setVuelta] = useState(0)
  const r = useLeerConservando(() => leerControl(cuenta), `ctl:${cuenta}:${vuelta}`, `ctl:${cuenta}`)
  const [ocupado, setOcupado] = useState(false)
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [desde, setDesde] = useState('')
  if (r.error && /administrador|encargado/i.test(r.error)) return null
  const d = r.datos
  if (d && !d.hay) return null

  const con = async (f: () => Promise<string>) => {
    setOcupado(true); setAviso(null)
    try { setAviso({ texto: await f() }) } catch (e) { setAviso({ texto: (e as Error).message, tono: 'falta' }) } finally { setOcupado(false); setVuelta((v) => v + 1) }
  }
  const hacer: Hacer = (c, accion, cliente, siempre, carpeta) => void con(async () => {
    const { correos: n } = await decidirCorreo(cuenta, c, accion, quien, cliente?.id, siempre, carpeta)
    if (accion === 'cliente') return `${correos(n)} de ${c.de ?? 'ese remitente'}: se ${n === 1 ? 'copia' : 'copian'} a la carpeta de ${cliente!.nombre} en la próxima pasada (cada 5 minutos).`
    if (accion === 'carpeta') return `Hecho: ${n === 1 ? 'su correo se copia' : `sus ${n} correos se copian`} en la próxima pasada (cada 5 minutos), y lo que mande después va solo a esa carpeta.`
    if (accion === 'reintentar') return 'Se vuelve a probar en la próxima pasada (cada 5 minutos).'
    return accion === 'ignorar' ? `No se avisa más de lo que mande ${c.de}. ${n === 1 ? 'Quitado 1 correo' : `Quitados ${n} correos`} de la lista.` : `Quitado de la lista: «${c.asunto || 'sin asunto'}».`
  })
  const t = d ? totales(d) : null
  const de = (g: Grupo) => (d?.lista ?? []).filter((c) => grupoDe(c) === g)
  const filas = (g: Grupo) => <ul className="aut-filas">{de(g).map((c) => <Fila key={`${c.buzon}:${c.gmail_id}`} cuenta={cuenta} c={c} ocupado={ocupado} hacer={hacer} />)}</ul>
  const cortada = (g: Grupo) => t && de(g).length < t[g] && <p className="cxdo-correo-nota">Aquí salen {de(g).length} de {t[g]}, los más recientes.</p>

  return (
    <section className="cxdo-tarjeta" aria-label="Documentos que no han llegado a su sitio" data-prueba="documentos-sin-guardar">
      <header className="cxdo-columna-cabeza"><h2 className="cxdo-columna-titulo">Documentos del correo que no han llegado a su sitio</h2></header>
      <div className="cxdo-correo-cuerpo">
        {r.error && <p className="s-aviso-lista" data-tono="falta" role="alert">No se ha podido leer: {r.error}</p>}
        {!d && !r.error && <p className="cxdo-correo-nota" role="status">Leyendo…</p>}
        {d && t && <>
          <p className="cxdo-correo-nota" data-prueba="control-resumen">
            {t.faltan === 0 ? <strong>No falta ninguno.</strong> : <strong data-tono="falta">{correos(t.faltan)} con documentos sin guardar.</strong>}{' '}
            {correos(t.bien)} con todo en su carpeta{d.desde ? `, desde el ${diaYHora(d.desde)}` : ''}.
            {t.curso > 0 && ` ${correos(t.curso)} en marcha.`}
          </p>
          {!d.activa && <p className="cxdo-correo-nota" data-tono="falta">El guardado en Drive está apagado o sin conectar: no se está mirando el correo.</p>}
          {controlParado(d, new Date()) && <p className="cxdo-correo-nota" data-tono="falta" data-prueba="control-parado">
            El control {d.mirado_at ? `no cuadra el correo desde el ${diaYHora(d.mirado_at)}` : 'aún no ha acabado de cuadrar el correo'}: puede faltar alguno en esta lista.</p>}
          {d.activa && !controlParado(d, new Date()) && !d.al_dia && <p className="cxdo-correo-nota">Lo de los últimos días está cuadrado. Lo anterior se está mirando ahora.</p>}
          {t.faltan > 0 && <>{filas('faltan')}{cortada('faltan')}</>}
          {t.aparte > 0 && <details><summary>{correos(t.aparte)} de direcciones automáticas o del propio despacho</summary>{filas('aparte')}{cortada('aparte')}</details>}
          {t.otros > 0 && <details><summary>{correos(t.otros)} con nóminas, DNI, modelos o contratos: no se copian con las facturas</summary>{filas('otros')}{cortada('otros')}</details>}
          <details>
            <summary>Recuperar lo de antes</summary>
            <p className="cxdo-correo-nota">
              <label>Mirar también los correos desde el{' '}<input className="s-campo" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} /></label>{' '}
              <button type="button" className="cxdo-boton-azul" disabled={ocupado || !desde} onClick={() => void con(async () => (await controlarDesde(cuenta, desde)).cambia
                ? 'Hecho. Se van mirando en cada pasada, cada 5 minutos. Lo que ya está copiado no se repite.' : 'Esos correos ya se están mirando: no cambia nada.')}>Mirar desde ese día</button>
            </p>
          </details>
        </>}
        {aviso && <p className="s-aviso-lista" data-tono={aviso.tono} role={aviso.tono ? 'alert' : 'status'} data-prueba="control-aviso">{aviso.texto}</p>}
      </div>
    </section>
  )
}
