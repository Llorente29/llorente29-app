// src/modules/conta/ventas/TextosAviso.tsx
//
// FP2c · Ajustes › Pagos y TPV › «El texto del aviso» (Julio, 13/12): cada empresa escribe el asunto y el mensaje de cada
// aviso de impagado, con tres tonos de serie (amable, recordando, firme), huecos que se rellenan solos ({nombre}, {importe}…)
// y una vista previa «Así lo verá tu cliente» que se mueve mientras escribes. «Volver al de serie» deja el aviso como venía.
// Nada se manda a ningún cliente desde aquí. Es por empresa: QBO, Anny o cualquier otra (la empresa activa).

import { useId, useMemo, useState } from 'react'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { Boton, Chip } from '@/modules/conta/diseno'
import { finalIban, formasDelAviso, type FormaPago } from '@/modules/conta/lib/formasPago'
import { guardarTextosAviso, leerFormasPago, leerTextosAviso } from '@/modules/conta/services/cobrosService'
import {
  errorDeTexto, HUECOS, textoDeSerie, tonoDe, vistaPrevia, type TextoAviso, type TextosAviso,
} from '../../../../supabase/functions/_shared/cobros/textosAviso.ts'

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

const NOMBRE_TONO = { amable: 'Amable', recordando: 'Recordando', firme: 'Firme' } as const

export function TextosAviso() {
  const { activa } = useEmpresas()
  const { userName } = useCuentaConta()
  const [vuelta, setVuelta] = useState(0)
  const datos = useLeer(activa ? () => leerTextosAviso(activa.id) : null, `${activa?.id}:${vuelta}:textos-aviso`)
  const formas = useLeer(activa ? () => leerFormasPago(activa.id) : null, `${activa?.id}:${vuelta}:formas-pago`)
  const [n, setN] = useState(1)
  const [borrador, setBorrador] = useState<TextosAviso | null>(null)
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const idAsunto = useId()
  const idCuerpo = useId()

  const guardados = datos.datos?.textos

  const de = datos.datos?.avisos ?? 3
  const actual: TextosAviso = borrador ?? guardados ?? {}
  const serie = textoDeSerie(n, de)
  const propio = actual[String(n)]
  const texto: TextoAviso = propio ?? serie
  const error = propio ? errorDeTexto(propio) : null
  const previa = useMemo(
    () => vistaPrevia(texto, activa?.nombre ?? '', formas.datos ? formasEnPalabras(formas.datos) : '[formas de pago]'),
    [texto, activa?.nombre, formas.datos],
  )

  if (!activa) return null
  if (datos.error) return <p className="s-aviso-lista" data-tono="falta" role="alert">No se han podido leer los textos del aviso: {datos.error}</p>
  if (!guardados) return <div className="s-lista" aria-busy="true" aria-label="Cargando los textos del aviso"><div className="s-lista-cargando" /></div>

  const cambiado = JSON.stringify(actual) !== JSON.stringify(guardados)
  const poner = (campo: keyof TextoAviso, v: string) => { setAviso(null); setBorrador({ ...actual, [String(n)]: { ...texto, [campo]: v } }) }
  const volverAlDeSerie = () => {
    setAviso(null); setBorrador(Object.fromEntries(Object.entries(actual).filter(([k]) => k !== String(n))))
  }
  const insertar = (id: string) => poner('cuerpo', `${texto.cuerpo}{${id}}`)
  const guardar = async () => {
    const malos = Object.entries(actual).map(([k, t]) => [k, errorDeTexto(t)] as const).find(([, e]) => e)
    if (malos) { setAviso({ ok: false, texto: `Aviso ${malos[0]}: ${malos[1]}` }); return }
    setOcupado(true); setAviso(null)
    try {
      const r = await guardarTextosAviso(activa.id, actual, userName ?? null)
      setAviso({ ok: r.ok, texto: r.texto })
      if (r.ok) { setBorrador(null); setVuelta((v) => v + 1) }
    } catch (e) { setAviso({ ok: false, texto: `No se han guardado los textos: ${msg(e)}` }) }
    finally { setOcupado(false) }
  }

  return (
    <section className="fp-bloque ta" aria-labelledby="ta-titulo" data-prueba="textos-aviso">
      <div className="fp-bloque-cabeza">
        <div>
          <h2 id="ta-titulo" className="fp-titulo">El texto del aviso de {activa.nombre}</h2>
          <p className="fp-apoyo">Escribe lo que le llega a tu cliente en cada aviso de impagado. Si no escribes nada, sale el de serie.</p>
        </div>
        <Chip tono="neutro">{Object.keys(guardados).length === 0 ? 'Todos de serie' : `${Object.keys(guardados).length} con texto propio`}</Chip>
      </div>

      <div className="ta-pestanas" role="tablist" aria-label="Aviso">
        {Array.from({ length: de }, (_, i) => i + 1).map((k) => (
          <button key={k} type="button" role="tab" id={`ta-aviso-${k}`} aria-selected={k === n} className="ta-pestana" data-activa={k === n || undefined}
            onClick={() => setN(k)}>
            Aviso {k}
            <span className="ta-pestana-tono">{NOMBRE_TONO[tonoDe(k, de)]}{actual[String(k)] ? ' · propio' : ''}</span>
          </button>
        ))}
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
            {HUECOS.map((h) => (
              <button key={h.id} type="button" className="ta-hueco" onClick={() => insertar(h.id)} title={h.id === 'formas' ? 'Las formas de pago «En el aviso»' : `Ejemplo: ${h.ejemplo}`}>{`{${h.id}}`}</button>
            ))}
          </div>
          {error && <p className="s-aviso-lista" data-tono="falta" role="alert">{error}</p>}
          {aviso && <p className="s-aviso-lista" data-tono={aviso.ok ? 'seguro' : 'falta'} role={aviso.ok ? 'status' : 'alert'}>{aviso.texto}</p>}
          <div className="ta-acciones">
            <Boton variante="secundario" onClick={volverAlDeSerie} disabled={ocupado || !propio}>Volver al de serie</Boton>
            <Boton variante="principal" onClick={() => void guardar()} disabled={ocupado || !cambiado || error !== null}>{ocupado ? 'Guardando…' : 'Guardar los textos'}</Boton>
          </div>
        </div>

        <aside className="ta-vista" aria-labelledby="ta-vista-titulo">
          <h3 id="ta-vista-titulo" className="fp-lado-titulo">Así lo verá tu cliente</h3>
          <p className="fp-lado-apoyo">Aviso {n} de {de}, con datos de ejemplo y tus formas de pago «En el aviso». Desde aquí no se manda nada.</p>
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
