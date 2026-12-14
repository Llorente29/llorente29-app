// src/modules/conta/ventas/TextosAviso.tsx
//
// FP2c · Ajustes › Pagos y TPV › «El texto del aviso» (Julio, 13/12): cada empresa escribe el asunto y el mensaje de cada
// aviso de impagado, con tres tonos de serie (amable, recordando, firme), huecos que se rellenan solos ({nombre}, {importe}…)
// y una vista previa «Así lo verá tu cliente» que se mueve mientras escribes. «Volver al de serie» deja el aviso como venía.
// Nada se manda a ningún cliente desde aquí. Es por empresa: QBO, Anny o cualquier otra (la empresa activa).
// FP2d (Julio, 14/12) · «Si es de impagos han de ser configurables»: arriba, el calendario (cuántos avisos, cada cuántos
// días y el día del mes en que se prepara la suspensión del servicio, o sin ella), y una pestaña más, «Suspensión», con el
// cuarto modelo. Se guarda todo de una vez. La suspensión nunca sale sola: la prepara el calendario y la confirma una persona.
// FP2e (Julio, 14/12) · Y arriba, el interruptor «Enviar los avisos a clientes» («Reclamar solo»; solo un administrador):
// apagado (de serie) no sale ningún aviso a ningún cliente, tampoco confirmándolo; las pruebas a uno mismo sí.

import { useId, useMemo, useState } from 'react'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { Boton, Chip } from '@/modules/conta/diseno'
import { finalIban, formasDelAviso, type FormaPago } from '@/modules/conta/lib/formasPago'
import { cambiarEnvioAvisos, guardarAvisosImpagado, leerAvisosImpagado, leerFormasPago } from '@/modules/conta/services/cobrosService'
import {
  CLAVE_SUSPENSION, errorDeTexto, HUECOS, textoDeSerie, tonoDe, vistaPrevia, type TextoAviso, type TextosAviso,
} from '../../../../supabase/functions/_shared/cobros/textosAviso.ts'
import { ajustesValidos, textoAjustes } from '../../../../supabase/functions/_shared/cobros/recobro.ts'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
type Aviso = { ok: boolean; texto: string }

/** Cómo se lee {formas} en la vista previa: las que la empresa tiene «En el aviso». */
function formasEnPalabras(formas: readonly FormaPago[]): string {
  const salen = formasDelAviso(formas)
  const enlace = salen.filter((f) => f.forma === 'tarjeta' || f.forma === 'bizum')
  const iban = finalIban(formas)
  const vias: string[] = []
  if (enlace.length) vias.push(`${enlace.length === 2 ? 'con tarjeta o Bizum' : enlace[0].forma === 'bizum' ? 'con Bizum' : 'con tarjeta'}, aquí: [enlace de pago]`)
  if (salen.some((f) => f.forma === 'transferencia')) vias.push(`por transferencia a la cuenta ${iban ? `acabada en ${iban}` : 'de la empresa'}, con la referencia «REC 2026-11/0001»`)
  if (salen.some((f) => f.forma === 'domiciliacion')) vias.push('esperando al próximo cobro de tu banco')
  if (vias.length === 0) return '[ninguna forma de pago sale en el aviso]'
  return vias.length === 1 ? vias[0] : `${vias.slice(0, -1).join(', ')} o ${vias[vias.length - 1]}`
}

const NOMBRE_TONO = { amable: 'Amable', recordando: 'Recordando', firme: 'Firme', suspension: 'El día que toca' } as const
type Pestana = number | typeof CLAVE_SUSPENSION
interface Calendario { avisos: number; cadaDias: number; suspensionDia: number | null }

export function TextosAviso() {
  const { activa } = useEmpresas()
  const { userName } = useCuentaConta()
  const [vuelta, setVuelta] = useState(0)
  const datos = useLeer(activa ? () => leerAvisosImpagado(activa.id) : null, `${activa?.id}:${vuelta}:avisos-impagado`)
  const formas = useLeer(activa ? () => leerFormasPago(activa.id) : null, `${activa?.id}:${vuelta}:formas-pago`)
  const [pestana, setPestana] = useState<Pestana>(1)
  const [borrador, setBorrador] = useState<TextosAviso | null>(null)
  const [cal, setCal] = useState<Calendario | null>(null)
  const idAvisos = useId()
  const idCada = useId()
  const idSusp = useId()
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const idAsunto = useId()
  const idCuerpo = useId()

  const guardados = datos.datos?.textos
  const calGuardado: Calendario | null = datos.datos ? { avisos: datos.datos.avisos, cadaDias: datos.datos.cadaDias, suspensionDia: datos.datos.suspensionDia } : null
  const calendario: Calendario = cal ?? calGuardado ?? { avisos: 3, cadaDias: 3, suspensionDia: null }

  const de = calendario.avisos
  const conSusp = calendario.suspensionDia != null
  // Si la pestaña elegida ya no existe (se bajan los avisos o se quita la suspensión), la primera.
  const n: Pestana = pestana === CLAVE_SUSPENSION ? (conSusp ? pestana : 1) : Math.min(pestana, de)
  const actual: TextosAviso = borrador ?? guardados ?? {}
  const serie = textoDeSerie(n, de, conSusp)
  const propio = actual[String(n)]
  const texto: TextoAviso = propio ?? serie
  const error = propio ? errorDeTexto(propio, conSusp) : null
  const previa = useMemo(
    () => vistaPrevia(texto, activa?.nombre ?? '', formas.datos ? formasEnPalabras(formas.datos) : '[formas de pago]', calendario.suspensionDia),
    [texto, activa?.nombre, formas.datos, calendario.suspensionDia],
  )

  if (!activa) return null
  if (datos.error) return <p className="s-aviso-lista" data-tono="falta" role="alert">No se han podido leer los textos del aviso: {datos.error}</p>
  if (!guardados) return <div className="s-lista" aria-busy="true" aria-label="Cargando los textos del aviso"><div className="s-lista-cargando" /></div>

  // Solo se guardan los textos de las pestañas que existen: un aviso 5 con 3 avisos, o la suspensión sin día, no.
  const vigentes = Object.fromEntries(Object.entries(actual).filter(([k]) => (k === CLAVE_SUSPENSION ? conSusp : Number(k) <= de)))
  const errorCal = ajustesValidos(calendario)
  const cambiado = JSON.stringify(vigentes) !== JSON.stringify(guardados) || JSON.stringify(calendario) !== JSON.stringify(calGuardado)
  const ponerCal = (c: Partial<Calendario>) => { setAviso(null); setCal({ ...calendario, ...c }) }
  const poner = (campo: keyof TextoAviso, v: string) => { setAviso(null); setBorrador({ ...actual, [String(n)]: { ...texto, [campo]: v } }) }
  const volverAlDeSerie = () => {
    setAviso(null); setBorrador(Object.fromEntries(Object.entries(actual).filter(([k]) => k !== String(n))))
  }
  const insertar = (id: string) => poner('cuerpo', `${texto.cuerpo}{${id}}`)
  const encendido = !!datos.datos?.reclamarSolo
  const cambiarEnvio = async () => {
    setOcupado(true); setAviso(null)
    try {
      const frase = await cambiarEnvioAvisos(activa.id, !encendido, userName ?? null)
      setAviso({ ok: true, texto: frase }); setVuelta((v) => v + 1)
    } catch (e) { setAviso({ ok: false, texto: `No se ha cambiado: ${msg(e)}` }) }
    finally { setOcupado(false) }
  }
  const guardar = async () => {
    if (errorCal) { setAviso({ ok: false, texto: errorCal }); return }
    const malos = Object.entries(vigentes).map(([k, t]) => [k, errorDeTexto(t, conSusp)] as const).find(([, e]) => e)
    if (malos) { setAviso({ ok: false, texto: `${malos[0] === CLAVE_SUSPENSION ? 'Suspensión' : `Aviso ${malos[0]}`}: ${malos[1]}` }); return }
    setOcupado(true); setAviso(null)
    try {
      const r = await guardarAvisosImpagado(activa.id, { ...calendario, textos: vigentes }, userName ?? null)
      setAviso({ ok: r.ok, texto: r.texto })
      if (r.ok) { setBorrador(null); setCal(null); setVuelta((v) => v + 1) }
    } catch (e) { setAviso({ ok: false, texto: `No se han guardado los avisos: ${msg(e)}` }) }
    finally { setOcupado(false) }
  }

  return (
    <section className="fp-bloque ta" aria-labelledby="ta-titulo" data-prueba="textos-aviso">
      <div className="fp-bloque-cabeza">
        <div>
          <h2 id="ta-titulo" className="fp-titulo">Los avisos de impagado de {activa.nombre}</h2>
          <p className="fp-apoyo">Cuándo sale cada aviso y lo que le llega a tu cliente. Si no escribes nada, sale el de serie. Ningún aviso sale sin que una persona lo confirme.</p>
        </div>
        <Chip tono="neutro">{Object.keys(guardados).length === 0 ? 'Todos de serie' : `${Object.keys(guardados).length} con texto propio`}</Chip>
      </div>

      <div className="fp-bloque-cabeza" role="group" aria-label="Enviar los avisos a clientes" data-prueba="envio-avisos">
        <div>
          <b>Enviar los avisos a clientes</b>
          <p className="fp-apoyo">{encendido
            ? 'Encendido: los avisos salen por el correo de la empresa cuando una persona los confirma en Recibos y cobros.'
            : 'Apagado: no sale ningún aviso a ningún cliente, tampoco confirmándolo. Puedes mandarte una prueba desde Recibos y cobros.'}</p>
        </div>
        <Boton variante={encendido ? 'secundario' : 'principal'} onClick={() => void cambiarEnvio()} disabled={ocupado}>{encendido ? 'Apagar' : 'Encender'}</Boton>
      </div>

      <div className="ta-calendario" role="group" aria-label="Calendario de los avisos" data-prueba="calendario-avisos">
        <div className="s-campo">
          <label className="s-campo-etiqueta" htmlFor={idAvisos}>Avisos</label>
          <select id={idAvisos} className="s-control" value={calendario.avisos} onChange={(e) => ponerCal({ avisos: Number(e.target.value) })}>
            {[1, 2, 3, 4, 5].map((k) => <option key={k} value={k}>{k === 1 ? '1 aviso' : `${k} avisos`}</option>)}
          </select>
        </div>
        <div className="s-campo">
          <label className="s-campo-etiqueta" htmlFor={idCada}>Entre aviso y aviso</label>
          <select id={idCada} className="s-control" value={calendario.cadaDias} onChange={(e) => ponerCal({ cadaDias: Number(e.target.value) })}>
            {Array.from({ length: 15 }, (_, i) => i + 1).map((k) => <option key={k} value={k}>{k === 1 ? '1 día' : `${k} días`}</option>)}
          </select>
        </div>
        <div className="s-campo">
          <label className="s-campo-etiqueta" htmlFor={idSusp}>Suspensión del servicio</label>
          <select id={idSusp} className="s-control" value={calendario.suspensionDia ?? ''} onChange={(e) => ponerCal({ suspensionDia: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Sin suspensión</option>
            {Array.from({ length: 28 }, (_, i) => i + 1).map((k) => <option key={k} value={k}>{`El día ${k} del mes`}</option>)}
          </select>
        </div>
        <p className="ta-calendario-frase" data-prueba="frase-calendario">
          {errorCal ?? textoAjustes(calendario).replace('lo decide QBO', `lo decidís en ${activa.nombre}`)}
          {conSusp && !errorCal ? ' La suspensión sale solo cuando una persona la confirma.' : ''}
        </p>
      </div>

      <div className="ta-pestanas" role="tablist" aria-label="Aviso">
        {Array.from({ length: de }, (_, i) => i + 1).map((k) => (
          <button key={k} type="button" role="tab" id={`ta-aviso-${k}`} aria-selected={k === n} className="ta-pestana" data-activa={k === n || undefined}
            onClick={() => setPestana(k)}>
            Aviso {k}
            <span className="ta-pestana-tono">{NOMBRE_TONO[tonoDe(k, de)]}{actual[String(k)] ? ' · propio' : ''}</span>
          </button>
        ))}
        {conSusp && (
          <button type="button" role="tab" id="ta-aviso-suspension" aria-selected={n === CLAVE_SUSPENSION} className="ta-pestana" data-activa={n === CLAVE_SUSPENSION || undefined}
            data-tono="suspension" onClick={() => setPestana(CLAVE_SUSPENSION)}>
            Suspensión
            <span className="ta-pestana-tono">El día {calendario.suspensionDia}{actual[CLAVE_SUSPENSION] ? ' · propio' : ''}</span>
          </button>
        )}
      </div>

      <div className="ta-cuerpo">
        <div className="ta-editor" role="tabpanel" aria-labelledby={`ta-aviso-${n}`}>
          <div className="s-campo">
            <label className="s-campo-etiqueta" htmlFor={idAsunto}>Asunto</label>
            <input id={idAsunto} className="s-control" value={texto.asunto} maxLength={200} onChange={(e) => poner('asunto', e.target.value)} />
          </div>
          <div className="s-campo">
            <label className="s-campo-etiqueta" htmlFor={idCuerpo}>Mensaje</label>
            <textarea id={idCuerpo} className="s-control ta-area" rows={10} value={texto.cuerpo} maxLength={4000} onChange={(e) => poner('cuerpo', e.target.value)} />
            <div className="s-campo-nota">Pulsa un hueco para añadirlo al final: se rellena solo con los datos de cada cliente.</div>
          </div>
          <div className="ta-huecos" role="group" aria-label="Huecos">
            {HUECOS.filter((h) => h.id !== 'dia_suspension' || conSusp).map((h) => (
              <button key={h.id} type="button" className="ta-hueco" onClick={() => insertar(h.id)} title={h.id === 'formas' ? 'Las formas de pago «En el aviso»' : `Ejemplo: ${h.ejemplo}`}>{`{${h.id}}`}</button>
            ))}
          </div>
          {error && <p className="s-aviso-lista" data-tono="falta" role="alert">{error}</p>}
          {aviso && <p className="s-aviso-lista" data-tono={aviso.ok ? 'seguro' : 'falta'} role={aviso.ok ? 'status' : 'alert'}>{aviso.texto}</p>}
          <div className="ta-acciones">
            <Boton variante="secundario" onClick={volverAlDeSerie} disabled={ocupado || !propio}>Volver al de serie</Boton>
            <Boton variante="principal" onClick={() => void guardar()} disabled={ocupado || !cambiado || error !== null || errorCal !== null}>{ocupado ? 'Guardando…' : 'Guardar los avisos'}</Boton>
          </div>
        </div>

        <aside className="ta-vista" aria-labelledby="ta-vista-titulo">
          <h3 id="ta-vista-titulo" className="fp-lado-titulo">Así lo verá tu cliente</h3>
          <p className="fp-lado-apoyo">{n === CLAVE_SUSPENSION ? `La suspensión, el día ${calendario.suspensionDia}` : `Aviso ${n} de ${de}`}, con datos de ejemplo y tus formas de pago «En el aviso». Desde aquí no se manda nada.</p>
          <div className="fp-correo" data-prueba="vista-texto-aviso">
            <div className="fp-correo-cabeza">
              <span className="fp-correo-de">{activa.nombre}</span>
              <span className="fp-correo-asunto">{previa.asunto}</span>
            </div>
            <div className="fp-correo-cuerpo ta-previa">
              {previa.cuerpo.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}
            </div>
          </div>
        </aside>
      </div>
    </section>
  )
}
