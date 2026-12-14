// src/modules/conta/ventas/PagosYTpv.tsx
//
// FP1 · Ajustes › Pagos y TPV › «Formas de pago y TPV» (Julio, 13/12): todas las formas de pago de la empresa en un
// sitio. Documento: https://claude.ai/artifact/AwiBHWAHUMGhf8ouBXe1pR (apartado 7).
//
// FP2 · Rehecha con el estilo de Sumied (Julio, 13/12: «fuera de todo diseño moderno… ni siquiera sigue el estilo»),
// con la forma de las páginas de pagos de Stripe, Holded y Attio:
//   · Una tarjeta por forma de pago, con su logo, su estado en una píldora y dos interruptores: «La usa» y «En el
//     aviso» (solo lo que funciona de verdad). Cada cambio se guarda al pulsar y dice lo que ha pasado (regla 8).
//   · «Configurar» abre un panel a la derecha: en tarjeta y Bizum, la pasarela (el TPV del banco con sus datos y el
//     prefijo del número de pedido, o Stripe); en transferencia y domiciliación lleva a Bancos, donde está el IBAN.
//   · A la derecha, «Así lo verá tu cliente»: la vista previa del aviso de recobro con las formas que saldrían hoy.
//   · Las que aún no están en Sumied, abajo, agrupadas y plegadas.
// Nada se manda a ningún cliente desde aquí. Es por empresa: QBO, Anny o cualquier otra (la empresa activa).

import { useId, useState } from 'react'
import { rutaBancos } from '@/config/navegacion'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { Boton, BotonEnlace, Campo, Chip, Dialogo, Texto } from '@/modules/conta/diseno'
import {
  agrupar, dondeSeConfigura, ejemploPedido, errorPrefijo, finalIban, formasDelAviso, resumenUso, sePuedeAvisar, sePuedeEncender, separarFormas,
  textoEstado, tonoEstado, type FormaPago,
} from '@/modules/conta/lib/formasPago'
import { botonAltaStripe, textoMetodoPago } from '@/modules/conta/lib/cobros'
import { useLeerConservando } from '@/modules/conta/bancos/useLeerConservando'
import { cobroStripe, guardarFormaPago, guardarPrefijoRedsys, leerCobroRedsys, leerCobroStripe, leerFormasPago } from '@/modules/conta/services/cobrosService'
import { RedsysTpv } from './RedsysTpv'
import { LogoForma } from './LogoForma'
import { TextosAviso } from './TextosAviso'
import { ClienteSuspendidoAjustes } from './ClienteSuspendidoAjustes'
import { ClienteSuspendidoBloqueos } from './ClienteSuspendidoBloqueos'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
type Aviso = { ok: boolean; texto: string }

function Interruptor({ etiqueta, encendido, desactivado, motivo, alCambiar }: {
  etiqueta: string; encendido: boolean; desactivado: boolean; motivo?: string; alCambiar: (v: boolean) => void
}) {
  const id = useId()
  return (
    <span className="fp-interruptor" data-apagado={desactivado || undefined} title={motivo}>
      <button type="button" role="switch" aria-checked={encendido} aria-labelledby={id} disabled={desactivado}
        className="fp-sw" onClick={() => alCambiar(!encendido)}>
        <span className="fp-sw-bola" aria-hidden="true" />
      </button>
      <span id={id} className="fp-interruptor-texto">{etiqueta}</span>
    </span>
  )
}

function TarjetaForma({ f, ocupado, alCambiar, alConfigurar }: {
  f: FormaPago; ocupado: boolean
  alCambiar: (f: FormaPago, encendida: boolean, enAviso: boolean) => void
  alConfigurar: (f: FormaPago) => void
}) {
  const idNombre = useId()
  const donde = dondeSeConfigura(f)
  const avisable = sePuedeAvisar(f)
  const aviso = f.encendida && (f.estado === 'falta' || f.estado === 'pruebas') ? (f.estado === 'pruebas' ? 'duda' : 'falta') : undefined
  // Debajo del nombre, quién lo cobra; si no hay nadie (o diría lo mismo que la píldora), qué es.
  const subtitulo = f.proveedor && f.proveedor !== textoEstado(f) ? f.proveedor : f.que
  return (
    <li className="fp-forma" data-forma={f.forma} data-encendida={f.encendida || undefined} aria-labelledby={idNombre}>
      <div className="fp-forma-cabeza">
        <LogoForma forma={f.forma} />
        <div className="fp-forma-nombres">
          <h4 id={idNombre} className="fp-forma-nombre">{f.nombre}</h4>
          <span className="fp-forma-proveedor">{subtitulo}</span>
        </div>
        <Chip tono={tonoEstado(f)}>{textoEstado(f)}</Chip>
      </div>
      {subtitulo !== f.que && <p className="fp-forma-que">{f.que}</p>}
      <p className="fp-forma-detalle" data-tono={aviso}>{f.detalle}</p>
      <div className="fp-forma-pie">
        <Interruptor etiqueta="La usa" encendido={f.encendida} desactivado={!sePuedeEncender(f) || ocupado}
          alCambiar={(v) => alCambiar(f, v, f.enAviso)} />
        <Interruptor etiqueta="En el aviso" encendido={f.enAviso && avisable} desactivado={!avisable || ocupado}
          motivo={avisable ? undefined : 'Solo sale en el aviso lo que está en uso y funciona de verdad.'}
          alCambiar={(v) => alCambiar(f, f.encendida, v)} />
        {donde === 'pasarela' && (
          <Boton variante="secundario" onClick={() => alConfigurar(f)} aria-label={`Configurar ${f.nombre}`}>Configurar</Boton>
        )}
        {donde === 'bancos' && <BotonEnlace a={rutaBancos()} variante="secundario" etiqueta={`Configurar ${f.nombre} en Bancos`}>Configurar</BotonEnlace>}
      </div>
    </li>
  )
}

function VistaAviso({ empresa, formas }: { empresa: string; formas: readonly FormaPago[] }) {
  const salen = formasDelAviso(formas)
  const enlace = salen.filter((f) => f.forma === 'tarjeta' || f.forma === 'bizum')
  const iban = finalIban(formas)
  return (
    <section className="fp-vista" aria-labelledby="fp-vista-titulo">
      <h2 id="fp-vista-titulo" className="fp-lado-titulo">Así lo verá tu cliente</h2>
      <p className="fp-lado-apoyo">El aviso de recobro, con las formas que tienes «En el aviso». Es una vista previa: desde aquí no se manda nada.</p>
      <div className="fp-correo" data-prueba="vista-aviso">
        <div className="fp-correo-cabeza">
          <span className="fp-correo-de">{empresa}</span>
          <span className="fp-correo-asunto">Tienes un recibo pendiente</span>
        </div>
        <div className="fp-correo-cuerpo">
          <p>Hola, Nombre:</p>
          <p>El recibo de noviembre, de <strong>49,00 €</strong>, sigue pendiente. Puedes pagarlo así:</p>
          {salen.length === 0 && <p className="fp-correo-falta" role="status">Ninguna forma de pago sale en el aviso: tu cliente no sabría cómo pagar.</p>}
          {enlace.length > 0 && (
            <div className="fp-correo-boton" aria-hidden="true">
              Pagar ahora
              <span className="fp-correo-logos">{enlace.map((f) => <LogoForma key={f.forma} forma={f.forma} pequeno />)}</span>
            </div>
          )}
          {salen.some((f) => f.forma === 'transferencia') && (
            <div className="fp-correo-dato">
              <span className="fp-correo-dato-etiqueta">Por transferencia</span>
              <span>Al IBAN {iban ? `acabado en ${iban}` : 'de la empresa'}, con la referencia <strong>R-0000</strong>.</span>
            </div>
          )}
          {salen.some((f) => f.forma === 'domiciliacion') && (
            <div className="fp-correo-dato">
              <span className="fp-correo-dato-etiqueta">Por domiciliación</span>
              <span>Lo volveremos a pasar por tu banco el próximo día de cobro.</span>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

function PanelPasarela({ empresaId, tarjeta, ocupado, alGuardarPrefijo, alCerrar }: {
  empresaId: string; tarjeta: FormaPago | undefined; ocupado: boolean
  alGuardarPrefijo: (p: string) => Promise<Aviso>
  alCerrar: () => void
}) {
  const [vuelta, setVuelta] = useState(0)
  const stripe = useLeerConservando(() => leerCobroStripe(empresaId).then((c) => ({ c })), empresaId, `${vuelta}:panel-stripe`)
  const tpv = useLeerConservando(() => leerCobroRedsys(empresaId).then((c) => ({ c })), empresaId, `${vuelta}:panel-redsys`)
  const [prefijo, setPrefijo] = useState<string | null>(null)
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [avisoStripe, setAvisoStripe] = useState<Aviso | null>(null)
  const [abriendo, setAbriendo] = useState(false)
  const escrito = prefijo ?? tarjeta?.prefijo ?? ''
  const falla = errorPrefijo(escrito)
  const c = stripe.datos?.c ?? null
  const botonStripe = stripe.datos ? botonAltaStripe(c) : null
  const guardar = async () => {
    if (falla) { setAviso({ ok: false, texto: falla }); return }
    const r = await alGuardarPrefijo(escrito)
    setAviso(r); if (r.ok) setPrefijo(null)
  }
  const altaStripe = async () => {
    setAbriendo(true); setAvisoStripe(null)
    const r = await cobroStripe(empresaId, 'alta')
    if (r.ok && r.url) { setAvisoStripe({ ok: true, texto: r.texto }); window.location.assign(r.url); return }
    setAvisoStripe({ ok: false, texto: r.texto }); setAbriendo(false)
  }
  return (
    <Dialogo lateral titulo="Tarjeta y Bizum por enlace" alCerrar={alCerrar}
      explicacion="Tu cliente paga con tarjeta o Bizum en la página segura de tu pasarela, y Sumied apunta el cobro solo. Cada empresa usa la suya: el TPV de su banco o Stripe."
      acciones={<Boton variante="secundario" onClick={alCerrar}>Hecho</Boton>}>
      <section className="fp-panel-bloque" aria-labelledby="fp-tpv-titulo" data-primero>
        <h3 id="fp-tpv-titulo" className="fp-panel-titulo">El TPV de tu banco</h3>
        {tpv.error && <p className="s-aviso-lista" data-tono="falta" role="alert">No se ha podido leer tu TPV: {tpv.error}</p>}
        {!tpv.datos && !tpv.error && <div className="s-lista" aria-busy="true" aria-label="Cargando tu TPV"><div className="s-lista-cargando" /></div>}
        {tpv.datos && <RedsysTpv empresaId={empresaId} c={tpv.datos.c} conStripe={c?.tarjeta === 'activo'} editar alGuardar={() => setVuelta((x) => x + 1)} />}
      </section>

      {tarjeta?.conTpv && (
        <section className="fp-panel-bloque" aria-labelledby="fp-prefijo-titulo">
          <h3 id="fp-prefijo-titulo" className="fp-panel-titulo">Número de pedido del TPV</h3>
          <p className="fp-lado-apoyo">Si compartes el terminal con otro programa (por ejemplo, Bitrix24), pon un prefijo: el banco rechaza un pedido repetido en el mismo terminal.</p>
          <Campo etiqueta="Prefijo" error={falla} ayuda={ejemploPedido(escrito)}>{(p) => (
            <Texto {...p} valor={escrito} alCambiar={(x) => { setPrefijo(x); setAviso(null) }} inputMode="numeric" autoComplete="off" placeholder="Sin prefijo" />
          )}</Campo>
          <div className="fp-panel-fila">
            <Boton variante="principal" onClick={() => void guardar()} disabled={ocupado || prefijo === null || falla !== null}>{ocupado ? 'Guardando…' : 'Guardar el prefijo'}</Boton>
          </div>
          {aviso && <p className="s-aviso-lista" data-tono={aviso.ok ? 'seguro' : 'falta'} role={aviso.ok ? 'status' : 'alert'}>{aviso.texto}</p>}
        </section>
      )}

      <section className="fp-panel-bloque" aria-labelledby="fp-stripe-titulo">
        <h3 id="fp-stripe-titulo" className="fp-panel-titulo">O con Stripe</h3>
        <p className="fp-lado-apoyo">Si tu banco no te da TPV virtual. Tus datos los pide Stripe en su propia página; Sumied no los ve.</p>
        {stripe.error && <p className="s-aviso-lista" data-tono="falta" role="alert">No se ha podido leer tu alta en Stripe: {stripe.error}</p>}
        {stripe.datos && (
          <div className="fp-panel-proveedor">
            <span className="fp-panel-proveedor-nombre">Stripe</span>
            <Chip tono={c?.tarjeta === 'activo' ? 'seguro' : c ? 'duda' : 'neutro'}>{c ? textoMetodoPago(c.tarjeta) : 'Sin alta'}</Chip>
            {botonStripe && <Boton variante="secundario" onClick={() => void altaStripe()} disabled={abriendo}>{abriendo ? 'Abriendo Stripe…' : botonStripe}</Boton>}
          </div>
        )}
        {avisoStripe && <p className="s-aviso-lista" data-tono={avisoStripe.ok ? 'seguro' : 'falta'} role={avisoStripe.ok ? 'status' : 'alert'}>{avisoStripe.texto}</p>}
      </section>

      <p className="fp-lado-apoyo">El TPV y Stripe se guardan primero en pruebas: no cobran ni salen en ningún aviso. Pasar a real se pide al equipo de Sumied cuando lo hayas probado.</p>
    </Dialogo>
  )
}

export function PagosYTpv() {
  const { activa } = useEmpresas()
  const { userName } = useCuentaConta()
  const [vuelta, setVuelta] = useState(0)
  const datos = useLeer(activa ? () => leerFormasPago(activa.id) : null, `${activa?.id}:${vuelta}:formas-pago`)
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [panel, setPanel] = useState(false)

  if (!activa) return <p className="s-aviso-lista" data-tono="duda" role="status">Elige una empresa arriba para ver sus formas de pago.</p>
  if (datos.error) return <p className="s-aviso-lista" data-tono="falta" role="alert">No se han podido leer las formas de pago: {datos.error}</p>
  const formas = datos.datos
  if (!formas) return <div className="s-lista" aria-busy="true" aria-label="Cargando las formas de pago"><div className="s-lista-cargando" /></div>

  const { disponibles, pronto } = separarFormas(formas)
  const tarjeta = formas.find((f) => f.forma === 'tarjeta')

  const cambiar = async (f: FormaPago, encendida: boolean, enAviso: boolean) => {
    setOcupado(f.forma); setAviso(null)
    try {
      const r = await guardarFormaPago(activa.id, f.forma, encendida, enAviso && encendida, f.orden, userName ?? null)
      setAviso({ ok: r.ok, texto: r.texto }); setVuelta((v) => v + 1)
    } catch (e) { setAviso({ ok: false, texto: `No se ha cambiado ${f.nombre}: ${msg(e)}` }) }
    finally { setOcupado(null) }
  }
  const guardarPrefijo = async (p: string): Promise<Aviso> => {
    setOcupado('prefijo')
    try {
      const r = await guardarPrefijoRedsys(activa.id, p, userName ?? null)
      setVuelta((v) => v + 1)
      return { ok: r.ok, texto: r.texto }
    } catch (e) { return { ok: false, texto: `No se ha guardado el prefijo: ${msg(e)}` } }
    finally { setOcupado(null) }
  }

  return (
    <div className="fp" data-prueba="pagos-y-tpv">
      <div className="fp-principal">
        <section aria-labelledby="fp-titulo" className="fp-bloque">
          <div className="fp-bloque-cabeza">
            <div>
              <h2 id="fp-titulo" className="fp-titulo">Formas de pago de {activa.nombre}</h2>
              <p className="fp-apoyo">Enciende las que usa esta empresa y elige cuáles salen en el aviso de recobro.</p>
            </div>
            <Chip tono="neutro">{resumenUso(formas)}</Chip>
          </div>
          {aviso && <p className="s-aviso-lista" data-tono={aviso.ok ? 'seguro' : 'falta'} role={aviso.ok ? 'status' : 'alert'}>{aviso.texto}</p>}
          {agrupar(disponibles).map((g) => (
            <section key={g.id} className="fp-grupo" aria-labelledby={`fp-grupo-${g.id}`} data-grupo={g.id}>
              <div className="fp-grupo-cabeza">
                <h3 id={`fp-grupo-${g.id}`} className="fp-grupo-titulo">{g.titulo}</h3>
                <p className="fp-grupo-apoyo">{g.apoyo}</p>
              </div>
              <ul className="fp-rejilla" aria-label={g.titulo}>
                {g.formas.map((f) => (
                  <TarjetaForma key={f.forma} f={f} ocupado={ocupado !== null} alCambiar={(x, e, a) => void cambiar(x, e, a)} alConfigurar={() => setPanel(true)} />
                ))}
              </ul>
            </section>
          ))}
        </section>

        {pronto.length > 0 && (
          <details className="fp-pronto">
            <summary>Aún no están en Sumied <span className="fp-pronto-n">{pronto.length}</span></summary>
            <ul className="fp-pronto-lista" aria-label="Formas de pago que aún no están">
              {pronto.map((f) => (
                <li key={f.forma} data-forma={f.forma}>
                  <LogoForma forma={f.forma} pequeno />
                  <span className="fp-pronto-nombre">{f.nombre}</span>
                  <span className="fp-pronto-detalle">{f.detalle}</span>
                </li>
              ))}
            </ul>
          </details>
        )}

        <TextosAviso key={activa.id} />
        <ClienteSuspendidoAjustes key={`susp-${activa.id}`} />
        <ClienteSuspendidoBloqueos key={`susp-b-${activa.id}`} />
      </div>

      <aside className="fp-lado">
        <VistaAviso empresa={activa.nombre} formas={formas} />
      </aside>

      {panel && (
        <PanelPasarela empresaId={activa.id} tarjeta={tarjeta} ocupado={ocupado === 'prefijo'} alGuardarPrefijo={guardarPrefijo}
          alCerrar={() => { setPanel(false); setVuelta((v) => v + 1) }} />
      )}
    </div>
  )
}
