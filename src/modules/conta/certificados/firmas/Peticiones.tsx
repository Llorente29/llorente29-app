// src/modules/conta/certificados/firmas/Peticiones.tsx
//
// FIR1 · Preparar la petición de firma de cada cliente y ver en qué punto está cada uno. Los textos nacen en borrador, los revisa una persona y
// se copian o se descargan: desde aquí no se envía nada. Que se ha pedido o firmado se apunta en la lista de debajo (Dehu.tsx).
import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AvisoHecho, Boton, Campo, Chip, Dialogo, Texto } from '@/modules/conta/diseno'
import { exportarTabla } from '@/modules/conta/ui/tabla/exportar'
import { puede, type FilaDehu } from '../firmas'
import { fecha } from '../modelo'
import { descartar, guardarPeticion, guardarReceptor, leerCertificados, leerPeticiones, leerReceptor, preparar, revisarVarias } from './api'
import { PASOS, pasoDe, quienFirma, redactar, type CertificadoVivo, type Paso, type Peticion, type Receptor } from './modelo'
import '@/modules/conta/notificaciones/buzon.css'
import '@/modules/conta/notificaciones/cliente/cliente.css'

type Hacer = (f: () => Promise<string>) => Promise<boolean>
interface Una { f: FilaDehu; p: Peticion | undefined; paso: Paso }
const clientes = (n: number) => (n === 1 ? '1 cliente' : `${n.toLocaleString('es-ES')} clientes`)
const QUIEN = { cliente: 'Firma el cliente', despacho: 'Firma el despacho, con su permiso' } as const

export function Peticiones({ cuenta, filas }: { cuenta: string; filas: readonly FilaDehu[] }) {
  const qc = useQueryClient()
  const admin = useQuery({ queryKey: ['cyn-dehu-puede', cuenta], queryFn: () => puede(cuenta) })
  const receptor = useQuery({ queryKey: ['cyn-firma-receptor', cuenta], queryFn: () => leerReceptor(cuenta) })
  const peticiones = useQuery({ queryKey: ['cyn-firma-peticiones', cuenta], queryFn: () => leerPeticiones(cuenta) })
  const certificados = useQuery({ queryKey: ['cyn-firma-certificados', cuenta], queryFn: () => leerCertificados(cuenta) })
  const [lado, setLado] = useState<'receptor' | 'revisar' | 'descartar' | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [hecho, setHecho] = useState<{ ok: boolean; texto: string } | null>(null)
  const todas = useMemo<Una[]>(() => {
    const por = new Map((peticiones.data ?? []).map((p) => [p.party_id, p])), ahora = new Date()
    return filas.map((f) => { const p = por.get(f.party_id); return { f, p, paso: pasoDe(f, p, ahora) } })
  }, [filas, peticiones.data])

  const hacer: Hacer = async (f) => {
    setOcupado(true); setHecho(null)
    try { setHecho({ ok: true, texto: await f() }); return true } catch (e) { setHecho({ ok: false, texto: (e as Error).message }); return false } finally {
      await Promise.all(['receptor', 'peticiones'].map((k) => qc.invalidateQueries({ queryKey: [`cyn-firma-${k}`, cuenta] })))
      setOcupado(false)
    }
  }
  const fallo = receptor.error ?? peticiones.error ?? certificados.error
  if (fallo) return <AvisoHecho tono="falta">{(fallo as Error).message}</AvisoHecho>
  if (!peticiones.data || !certificados.data || receptor.data === undefined) return null

  const r = receptor.data, de = (...p: Paso[]) => todas.filter((x) => p.includes(x.paso))
  const porHacer = de('sin_preparar', 'por_revisar'), porRevisar = de('por_revisar'), revisadas = de('revisada')
  const alPreparar = () => hacer(async () => {
    const suyos = new Map<string, CertificadoVivo[]>()
    for (const c of certificados.data) suyos.set(c.party_id, [...(suyos.get(c.party_id) ?? []), c])
    const ahora = new Date(), lista = porHacer.map(({ f }) => { const quien = quienFirma(suyos.get(f.party_id) ?? [], ahora); return { party_id: f.party_id, quien, texto: redactar(f, quien, r!, ahora) } })
    let n = 0
    for (let i = 0; i < lista.length; i += 200) n += await preparar(cuenta, lista.slice(i, i + 200))
    const sin = de('sin_nif').length
    return `Preparadas las peticiones de ${clientes(n)}. Están en borrador: revísalas.${sin ? ` ${clientes(sin)} sin NIF: ponlo en su ficha para prepararla.` : ''}`
  })
  const descargar = () => hacer(async () => {
    const f = exportarTabla('csv', { nombre: 'Peticiones de firma DEHú', titulo: 'Peticiones de firma de la DEHú', subtitulo: '', columnas: ['Cliente', 'NIF', 'Quién firma', 'Certificado hasta', 'Texto'].map((titulo) => ({ titulo })),
      filas: revisadas.map(({ f: c, p }) => [c.cliente, c.nif ?? '', QUIEN[p!.quien], c.certificado_hasta ? fecha(c.certificado_hasta) : 'No consta', p!.texto]) })
    return `Descargado «${f}» con ${clientes(revisadas.length)}. No se ha enviado nada. Cuando se la pidas a alguien, márcalo en la lista y apúntalo como «pedida».`
  })

  return (
    <section className="nbz-bloque" aria-label="Peticiones de firma">
      <h3>Peticiones de firma</h3>
      <p>Sumied escribe la petición de cada cliente y tú la revisas. No se envía nada desde aquí.</p>
      <ul className="ncl-pasos">{(Object.keys(PASOS) as Paso[]).map((k) => ({ k, n: de(k).length })).filter((x) => x.n > 0).map(({ k, n }) => (
        <li key={k}><Chip tono={PASOS[k].tono}>{PASOS[k].titulo}</Chip> <strong>{n.toLocaleString('es-ES')}</strong></li>))}</ul>
      <p>{r ? <>Autorizan a <strong>{r.nombre}</strong> ({r.nif}). </> : 'Antes de prepararlas, di a nombre de quién se piden. '}
        {admin.data ? <Boton variante="enlace" onClick={() => setLado('receptor')}>{r ? 'Cambiar' : 'Decir quién recoge'}</Boton> : !r && 'Lo pone quien administra los ajustes del despacho.'}</p>
      {hecho && <AvisoHecho tono={hecho.ok ? 'ok' : 'falta'} cerrar={() => setHecho(null)}>{hecho.texto}</AvisoHecho>}
      <div className="nbz-botones">
        {porHacer.length > 0 && <Boton variante={porRevisar.length ? 'secundario' : 'principal'} disabled={ocupado || !r} onClick={() => void alPreparar()}>{de('sin_preparar').length ? `Preparar las de ${clientes(porHacer.length)}` : 'Volver a escribir los borradores'}</Boton>}
        {porRevisar.length > 0 && <Boton variante="principal" disabled={ocupado} onClick={() => setLado('revisar')}>Revisar {porRevisar.length.toLocaleString('es-ES')}</Boton>}
        {revisadas.length > 0 && <Boton disabled={ocupado} onClick={() => void descargar()}>Descargar las revisadas</Boton>}
        {revisadas.length > 0 && <Boton variante="enlace" disabled={ocupado} onClick={() => setLado('descartar')}>Volver a escribir las revisadas</Boton>}
      </div>
      {lado === 'receptor' && <DialogoReceptor inicial={r} ocupado={ocupado} cerrar={() => setLado(null)} guardar={(x) => hacer(() => guardarReceptor(cuenta, x))} />}
      {lado === 'descartar' && (
        <Dialogo titulo="Volver a escribir las revisadas" alCerrar={() => setLado(null)} explicacion={`Se descartan las peticiones de ${clientes(revisadas.length)}, con los cambios hechos a mano. Después las preparas y las revisas otra vez.`}
          acciones={<Boton variante="principal" disabled={ocupado} onClick={() => void hacer(async () => { await descartar(cuenta, revisadas.map((x) => x.f.party_id)); return `Descartadas las de ${clientes(revisadas.length)}. Ya puedes prepararlas otra vez.` }).then((ok) => { if (ok) setLado(null) })}>Descartarlas</Boton>} />)}
      {lado === 'revisar' && porRevisar.length > 0 && <Revisar key={porRevisar[0].f.party_id + porRevisar[0].p!.preparada_at} cuenta={cuenta} lista={porRevisar} ocupado={ocupado} hacer={hacer} cerrar={() => setLado(null)} />}
    </section>
  )
}

function DialogoReceptor({ inicial, ocupado, guardar, cerrar }: { inicial: Receptor | null; ocupado: boolean; guardar: (r: Receptor) => Promise<boolean>; cerrar: () => void }) {
  const [r, setR] = useState<Receptor>(inicial ?? { nombre: '', nif: '', contacto: '' })
  const campo = (k: keyof Receptor, etiqueta: string, ayuda?: string) => <Campo etiqueta={etiqueta} ayuda={ayuda}>{(c) => <Texto {...c} valor={r[k]} alCambiar={(v) => setR({ ...r, [k]: v })} />}</Campo>
  return (
    <Dialogo titulo="Quién recoge las notificaciones" alCerrar={cerrar} explicacion="La empresa que se da de alta en la DEHú y a la que autoriza cada cliente. Lo ya revisado no cambia."
      acciones={<Boton variante="principal" disabled={ocupado || !r.nombre.trim() || !r.nif.trim() || !r.contacto.trim()} onClick={() => void guardar(r).then((ok) => { if (ok) cerrar() })}>Guardar</Boton>}>
      {campo('nombre', 'Razón social')}{campo('nif', 'NIF')}{campo('contacto', 'A quién preguntar', 'Sale en la petición: un nombre y su teléfono o correo.')}
    </Dialogo>
  )
}

/** De una en una. Las demás del mismo tipo se pueden dar por buenas a la vez: cambian el nombre, el NIF y el certificado. */
function Revisar({ cuenta, lista, ocupado, hacer, cerrar }: { cuenta: string; lista: readonly Una[]; ocupado: boolean; hacer: Hacer; cerrar: () => void }) {
  const { f, p } = lista[0]
  const [texto, setTexto] = useState(p!.texto)
  const iguales = lista.filter((x) => x.p!.quien === p!.quien), cambiado = texto.trim() !== p!.texto
  return (
    <Dialogo lateral titulo={f.cliente} alCerrar={cerrar}
      acciones={<Boton variante="principal" disabled={ocupado || !texto.trim()} onClick={() => void hacer(() => guardarPeticion(cuenta, f.party_id, texto, true))}>{lista.length > 1 ? 'Dar por buena y ver la siguiente' : 'Dar por buena'}</Boton>}>
      <div className="nbz-chips"><Chip tono={p!.quien === 'despacho' ? 'accion' : 'neutro'}>{QUIEN[p!.quien]}</Chip><span className="nbz-nota">{lista.length === 1 ? 'Es la última por revisar' : `Quedan ${lista.length.toLocaleString('es-ES')} por revisar`}</span></div>
      <Campo etiqueta="Petición" ayuda="Al darla por buena no se envía.">{(c) => <textarea {...c} className="s-control ncl-texto" value={texto} onChange={(e) => setTexto(e.target.value)} />}</Campo>
      {iguales.length > 1 && (
        <div className="nbz-bloque">
          <p>{cambiado ? 'Los cambios de este texto valen solo para este cliente.' : `Las otras ${(iguales.length - 1).toLocaleString('es-ES')} de este tipo dicen lo mismo, con los datos de cada cliente.`}</p>
          {!cambiado && <div className="nbz-botones"><Boton disabled={ocupado} onClick={() => void hacer(async () => {
            let n = 0
            for (let i = 0; i < iguales.length; i += 200) n += await revisarVarias(cuenta, iguales.slice(i, i + 200).map((x) => ({ party_id: x.f.party_id, texto: x.p!.texto })))
            return `Revisadas las peticiones de ${clientes(n)}. No se ha enviado ninguna.`
          })}>Dar por buenas las {iguales.length.toLocaleString('es-ES')} de este tipo</Boton></div>}
        </div>)}
    </Dialogo>
  )
}
