// src/modules/conta/ventas/TextosAviso.tsx
//
// FP2c · Ajustes › Pagos y TPV › «El texto del aviso» (Julio, 13/12): cada empresa escribe el asunto y el mensaje de cada
// aviso de impagado, con tres tonos de serie (amable, recordando, firme), huecos que se rellenan solos ({nombre}, {importe}…)
// y una vista previa «Así lo verá tu cliente» que se mueve mientras escribes. «Volver al de serie» deja el aviso como venía.
// Nada se manda a ningún cliente desde aquí. Es por empresa: QBO, Anny o cualquier otra (la empresa activa).
// FP2d (Julio, 14/12) · «Si es de impagos han de ser configurables»: arriba, el calendario (cuántos avisos, cada cuántos
// días y el día del mes en que se prepara la suspensión del servicio, o sin ella), y una pestaña más, «Suspensión», con el
// cuarto modelo. Se guarda todo de una vez. La suspensión la confirma una persona o sale sola (SUS5).
// FP2e (Julio, 14/12) · Y arriba, el interruptor «Enviar los avisos a clientes» («Reclamar solo»; solo un administrador):
// apagado (de serie) no sale ningún aviso a ningún cliente, tampoco confirmándolo; las pruebas a uno mismo sí.
// FP2g (Julio, 14/12: «no se parece en nada al previsto en los pdf») · «La plantilla»: cómo se llama la empresa en el aviso,
// quién firma, teléfonos, correo, color y días para pagar ({fecha_limite}). La vista previa es el correo de verdad, con el
// logo de la empresa (el de Ajustes), las negritas y la firma: lo mismo que compone el servidor (componerAviso).
// FP2h y SUS5 (Julio, 29/12) · Debajo del envío, «Recobro automático» (AvisosSolos): los avisos y la suspensión, solos a las 9:00.
// SUS5 · En el calendario, «A partes iguales hasta la suspensión»: el plazo de cada correo es el día del siguiente.

import { useId, useMemo, useState } from 'react'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { Boton, Chip } from '@/modules/conta/diseno'
import { finalIban } from '@/modules/conta/lib/formasPago'
import { cambiarEnvioAvisos, guardarModeloAviso, leerModeloAviso, leerFormasPago, repartirAvisos } from '@/modules/conta/services/cobrosService'
import { urlDelLogo } from '@/modules/conta/services/esqueletoService'
import { componerAviso, ENLACE_EN_PRUEBA } from '../../../../supabase/functions/_shared/cobros/avisoCorreo.ts'
import { colorDe, errorDePlantilla, MAX_CAMPO, type Plantilla } from '../../../../supabase/functions/_shared/cobros/plantillaAviso.ts'
import { viasDeFormas } from '@/modules/conta/facturacion/recibos/reclamar'
import {
  CLAVE_SUSPENSION, errorDeTexto, HUECOS, textoDeSerie, tonoDe, type TextoAviso, type TextosAviso,
} from '../../../../supabase/functions/_shared/cobros/textosAviso.ts'
import { ajustesValidos, textoAjustes } from '../../../../supabase/functions/_shared/cobros/recobro.ts'
import { AvisosSolos } from './AvisosSolos'
import { CaminoMotivo } from './CaminoMotivo'
import { SemaforoAjuste } from './SemaforoAjuste'
import { PlazosAjuste } from './PlazosAjuste'
import { RecargoDevolucion } from './RecargoDevolucion'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
type Aviso = { ok: boolean; texto: string }

/** El IBAN de ejemplo de la vista previa (T11: inventado, banco 9999), con el final del de verdad si lo hay. */
const ibanDeEjemplo = (final: string | null) => `ES00 9999 0000 0000 0000 ${(final ?? '0000').slice(-4).padStart(4, '0')}`

const NOMBRE_TONO = { amable: 'Amable', recordando: 'Recordando', firme: 'Firme', suspension: 'El día que toca' } as const
type Pestana = number | typeof CLAVE_SUSPENSION
interface Calendario { avisos: number; cadaDias: number; suspensionDia: number | null; repartir: boolean }

export function TextosAviso() {
  const { activa } = useEmpresas()
  const { userName } = useCuentaConta()
  const [vuelta, setVuelta] = useState(0)
  const datos = useLeer(activa ? () => leerModeloAviso(activa.id) : null, `${activa?.id}:${vuelta}:avisos-impagado`)
  const logo = useLeer(datos.datos?.logoPath ? () => urlDelLogo(datos.datos!.logoPath!) : null, `${datos.datos?.logoPath}:logo-aviso`)
  const [pl, setPl] = useState<Plantilla | null>(null)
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
  const idPl = useId()

  const guardados = datos.datos?.textos
  const calGuardado: Calendario | null = datos.datos ? { avisos: datos.datos.avisos, cadaDias: datos.datos.cadaDias, suspensionDia: datos.datos.suspensionDia, repartir: datos.datos.repartir } : null
  const calendario: Calendario = cal ?? calGuardado ?? { avisos: 3, cadaDias: 3, suspensionDia: null, repartir: false }

  const de = calendario.avisos
  const conSusp = calendario.suspensionDia != null
  // Si la pestaña elegida ya no existe (se bajan los avisos o se quita la suspensión), la primera.
  const n: Pestana = pestana === CLAVE_SUSPENSION ? (conSusp ? pestana : 1) : Math.min(pestana, conSusp ? Math.max(de - 1, 1) : de)
  const actual: TextosAviso = borrador ?? guardados ?? {}
  const serie = textoDeSerie(n, de, conSusp)
  const propio = actual[String(n)]
  const texto: TextoAviso = propio ?? serie
  const error = propio ? errorDeTexto(propio, conSusp) : null
  const plantilla: Plantilla | null = pl ?? datos.datos?.plantilla ?? null
  const errorPl = plantilla ? errorDePlantilla(plantilla) : null
  // La vista previa es el correo de verdad (componerAviso), con un cliente y un IBAN inventados y el logo de la empresa.
  const previa = useMemo(() => componerAviso({
    tipo: n === CLAVE_SUSPENSION ? 'suspension' : 'aviso', n: n === CLAVE_SUSPENSION ? de : n, de, cliente: 'Cliente de Ejemplo, S.L.', empresa: activa?.nombre ?? 'Tu empresa',
    mes: '2026-11', importe_cent: 24600, referencia: 'REC 2026-11/0001', suspension_dia: calendario.suspensionDia,
    textos: { [String(n)]: texto }, iban: ibanDeEjemplo(formas.datos ? finalIban(formas.datos) : null),
  }, viasDeFormas(formas.datos ?? null), ENLACE_EN_PRUEBA, { plantilla, colorEmpresa: datos.datos?.color ?? null, logo: logo.datos ?? null, repartir: calendario.repartir }),
  [n, de, activa?.nombre, calendario.suspensionDia, calendario.repartir, texto, formas.datos, plantilla, datos.datos?.color, logo.datos])

  if (!activa) return null
  if (datos.error) return <p className="s-aviso-lista" data-tono="falta" role="alert">No se han podido leer los textos del aviso: {datos.error}</p>
  if (!guardados || !plantilla) return <div className="s-lista" aria-busy="true" aria-label="Cargando los textos del aviso"><div className="s-lista-cargando" /></div>

  // Solo se guardan los textos de las pestañas que existen: un aviso 5 con 3 avisos, o la suspensión sin día, no.
  const vigentes = Object.fromEntries(Object.entries(actual).filter(([k]) => (k === CLAVE_SUSPENSION ? conSusp : Number(k) <= de)))
  const errorCal = ajustesValidos(calendario)
  const cambiado = JSON.stringify(vigentes) !== JSON.stringify(guardados) || JSON.stringify(calendario) !== JSON.stringify(calGuardado)
    || JSON.stringify(plantilla) !== JSON.stringify(datos.datos?.plantilla)
  const ponerPl = (c: Partial<Plantilla>) => { setAviso(null); setPl({ ...plantilla, ...c }) }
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
    if (errorPl) { setAviso({ ok: false, texto: `Plantilla: ${errorPl}` }); return }
    const malos = Object.entries(vigentes).map(([k, t]) => [k, errorDeTexto(t, conSusp)] as const).find(([, e]) => e)
    if (malos) { setAviso({ ok: false, texto: `${malos[0] === CLAVE_SUSPENSION ? 'Suspensión' : `Aviso ${malos[0]}`}: ${malos[1]}` }); return }
    setOcupado(true); setAviso(null)
    try {
      const r = await guardarModeloAviso(activa.id, { ...calendario, textos: vigentes, plantilla }, userName ?? null)
      // SUS5 · El reparto va aparte: primero el calendario (que pone el día de suspensión) y luego cómo se reparten.
      const reparto = r.ok && calendario.repartir !== !!calGuardado?.repartir ? await repartirAvisos(activa.id, calendario.repartir, userName ?? null).catch((e: unknown) => { throw new Error(`lo demás está guardado, pero no cómo se reparten (${msg(e)}). Vuelve a guardar`) }) : null
      setAviso({ ok: r.ok, texto: reparto ? `${r.texto} ${reparto}` : r.texto })
      if (r.ok) { setBorrador(null); setCal(null); setPl(null); setVuelta((v) => v + 1) }
    } catch (e) { setAviso({ ok: false, texto: `No se han guardado los avisos: ${msg(e)}` }) }
    finally { setOcupado(false) }
  }

  return (
    <section className="fp-bloque ta" aria-labelledby="ta-titulo" data-prueba="textos-aviso">
      <div className="fp-bloque-cabeza">
        <div>
          <h2 id="ta-titulo" className="fp-titulo">Los avisos de impagado de {activa.nombre}</h2>
          <p className="fp-apoyo">Cuándo sale cada aviso y lo que le llega a tu cliente. Si no escribes nada, sale el de serie. Quién los manda, tú o Sumied, se elige en «Recobro automático».</p>
        </div>
        <Chip tono="neutro">{Object.keys(guardados).length === 0 ? 'Todos de serie' : `${Object.keys(guardados).length} con texto propio`}</Chip>
      </div>

      <div className="fp-bloque-cabeza" role="group" aria-label="Enviar los avisos a clientes" data-prueba="envio-avisos">
        <div>
          <b>Enviar los avisos a clientes</b>
          <p className="fp-apoyo">{encendido
            ? 'Encendido: los avisos salen por el correo de la empresa, cuando una persona los confirma en Recibos y cobros o solos, si enciendes el recobro automático.'
            : 'Apagado: no sale ningún aviso a ningún cliente, tampoco confirmándolo. Puedes mandarte una prueba desde Recibos y cobros.'}</p>
        </div>
        <Boton variante={encendido ? 'secundario' : 'principal'} onClick={() => void cambiarEnvio()} disabled={ocupado}>{encendido ? 'Apagar' : 'Encender'}</Boton>
      </div>

      <AvisosSolos empresa={activa.id} quien={userName ?? null} envioEncendido={encendido} />
      <CaminoMotivo empresa={activa.id} quien={userName ?? null} />
      <SemaforoAjuste empresa={activa.id} quien={userName ?? null} />
      <PlazosAjuste empresa={activa.id} />

      <RecargoDevolucion empresa={activa.id} quien={userName ?? null} />

      <div className="ta-calendario" role="group" aria-label="Calendario de los avisos" data-prueba="calendario-avisos">
        <div className="s-campo">
          <label className="s-campo-etiqueta" htmlFor={idAvisos}>Avisos</label>
          <select id={idAvisos} className="s-control" value={calendario.avisos} onChange={(e) => ponerCal({ avisos: Number(e.target.value) })}>
            {[1, 2, 3, 4, 5].map((k) => <option key={k} value={k}>{k === 1 ? '1 aviso' : `${k} avisos`}</option>)}
          </select>
        </div>
        <div className="s-campo">
          <label className="s-campo-etiqueta" htmlFor={idCada}>Entre aviso y aviso</label>
          <select id={idCada} className="s-control" value={calendario.repartir ? 'repartir' : calendario.cadaDias} onChange={(e) => ponerCal(e.target.value === 'repartir' ? { repartir: true } : { repartir: false, cadaDias: Number(e.target.value) })}>
            {conSusp && <option value="repartir">A partes iguales hasta la suspensión</option>}
            {Array.from({ length: 15 }, (_, i) => i + 1).map((k) => <option key={k} value={k}>{k === 1 ? '1 día' : `${k} días`}</option>)}
          </select>
        </div>
        <div className="s-campo">
          <label className="s-campo-etiqueta" htmlFor={idSusp}>Suspensión del servicio</label>
          <select id={idSusp} className="s-control" value={calendario.suspensionDia ?? ''} onChange={(e) => ponerCal(e.target.value ? { suspensionDia: Number(e.target.value) } : { suspensionDia: null, repartir: false })}>
            <option value="">Sin suspensión</option>
            {Array.from({ length: 28 }, (_, i) => i + 1).map((k) => <option key={k} value={k}>{`El día ${k} del mes`}</option>)}
          </select>
        </div>
        <p className="ta-calendario-frase" data-prueba="frase-calendario">
          {errorCal ?? textoAjustes(calendario).replace('lo decide QBO', `lo decidís en ${activa.nombre}`)}
        </p>
      </div>

      <fieldset className="ta-plantilla" data-prueba="plantilla-aviso">
        <legend className="s-campo-etiqueta">La plantilla: cómo firma {activa.nombre} y cuánto tiempo da para pagar</legend>
        <div className="ta-calendario">
          <div className="s-campo">
            <label className="s-campo-etiqueta" htmlFor={`${idPl}-n`}>Nombre en el aviso</label>
            <input id={`${idPl}-n`} className="s-control" value={plantilla.nombre} maxLength={MAX_CAMPO} placeholder={activa.nombre} onChange={(e) => ponerPl({ nombre: e.target.value })} />
          </div>
          <div className="s-campo">
            <label className="s-campo-etiqueta" htmlFor={`${idPl}-f`}>Firma</label>
            <input id={`${idPl}-f`} className="s-control" value={plantilla.firma} maxLength={MAX_CAMPO} placeholder="Quien firma" onChange={(e) => ponerPl({ firma: e.target.value })} />
          </div>
          <div className="s-campo">
            <label className="s-campo-etiqueta" htmlFor={`${idPl}-t`}>Teléfonos</label>
            <input id={`${idPl}-t`} className="s-control" value={plantilla.telefonos} maxLength={MAX_CAMPO} placeholder="600 000 000 · 900 000 000" onChange={(e) => ponerPl({ telefonos: e.target.value })} />
          </div>
          <div className="s-campo">
            <label className="s-campo-etiqueta" htmlFor={`${idPl}-c`}>Correo de la firma</label>
            <input id={`${idPl}-c`} className="s-control" type="email" value={plantilla.correo} maxLength={MAX_CAMPO} placeholder="cobros@tuempresa.es" onChange={(e) => ponerPl({ correo: e.target.value })} />
          </div>
          <div className="s-campo">
            <label className="s-campo-etiqueta" htmlFor={`${idPl}-k`}>Color de lo destacado</label>
            <input id={`${idPl}-k`} className="s-control ta-color" type="color" value={colorDe(plantilla, datos.datos?.color)} onChange={(e) => ponerPl({ color: e.target.value })} />
          </div>
          <div className="s-campo">
            <label className="s-campo-etiqueta" htmlFor={`${idPl}-d`}>Para pagar</label>
            <select id={`${idPl}-d`} className="s-control" value={plantilla.dias_limite} onChange={(e) => ponerPl({ dias_limite: Number(e.target.value) })}>
              {Array.from({ length: 30 }, (_, i) => i + 1).map((k) => <option key={k} value={k}>{k === 1 ? '1 día' : `${k} días`}</option>)}
            </select>
          </div>
          <p className="ta-calendario-frase">
            {errorPl ?? (calendario.repartir ? '{fecha_limite} es el día del siguiente aviso o, en el último, el de la suspensión.' : null) ?? `{fecha_limite} es el día del aviso más ${plantilla.dias_limite === 1 ? '1 día' : `${plantilla.dias_limite} días`}. El logo es el de la empresa en Ajustes${datos.datos?.logoPath ? '' : ' (no tiene: sale su nombre)'}.`}
          </p>
        </div>
      </fieldset>

      <div className="ta-pestanas" role="tablist" aria-label="Aviso">
        {Array.from({ length: conSusp ? Math.max(de - 1, 1) : de }, (_, i) => i + 1).map((k) => (
          <button key={k} type="button" role="tab" id={`ta-aviso-${k}`} aria-selected={k === n} className="ta-pestana" data-activa={k === n || undefined}
            onClick={() => setPestana(k)}>
            Aviso {k}
            <span className="ta-pestana-tono">{NOMBRE_TONO[tonoDe(k, conSusp ? Math.max(de - 1, 1) : de)]}{actual[String(k)] ? ' · propio' : ''}</span>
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
            <div className="s-campo-nota">Pulsa un hueco para añadirlo al final: se rellena solo con los datos de cada cliente. Para una negrita, **así**. {'{formas}'} solo en su párrafo sale como en los modelos (transferencia, IBAN y referencia).</div>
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
            <Boton variante="principal" onClick={() => void guardar()} disabled={ocupado || !cambiado || error !== null || errorCal !== null || errorPl !== null}>{ocupado ? 'Guardando…' : 'Guardar los avisos'}</Boton>
          </div>
        </div>

        <aside className="ta-vista" aria-labelledby="ta-vista-titulo">
          <h3 id="ta-vista-titulo" className="fp-lado-titulo">Así lo verá tu cliente</h3>
          <p className="fp-lado-apoyo">{n === CLAVE_SUSPENSION ? `La suspensión, el día ${calendario.suspensionDia}` : `Aviso ${n} de ${de}`}, con datos de ejemplo y tus formas de pago «En el aviso». Desde aquí no se manda nada.</p>
          <div className="fp-correo" data-prueba="vista-texto-aviso">
            <div className="fp-correo-cabeza">
              <span className="fp-correo-de">{plantilla.nombre || activa.nombre}</span>
              <span className="fp-correo-asunto">{previa.asunto}</span>
            </div>
            <iframe className="ta-previa-html" title="Vista previa del correo" sandbox="" srcDoc={`<!doctype html><meta charset="utf-8"><body style="margin:16px">${previa.html}</body>`} />
          </div>
        </aside>
      </div>
    </section>
  )
}
