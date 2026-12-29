// src/marca/legal.ts
//
// X37 · LA POLÍTICA DE PRIVACIDAD Y LAS CONDICIONES DEL SERVICIO DE UNA MARCA
// (hoy, Sumied). Para publicar en Google la aplicación «Sumied» (el permiso de
// enviar correo, gmail.send, con el que cada empresa manda sus facturas desde
// su Gmail: R23s, conta-envio-gmail) Google pide la página principal, la
// política de privacidad y las condiciones del servicio, públicas y en el
// dominio autorizado: https://app.sumied.com/privacidad y /condiciones.
//
// Aquí está el TEXTO; los datos del titular (razón social, NIF, domicilio y
// correo) NO se escriben aquí: salen de `titular` de la marca
// (supabase/functions/_shared/marcas.ts), el único sitio, para cambiarlos a la
// vez en las dos páginas.
//
// El build (build/paginasLegales.ts) convierte cada página en HTML estático:
// sin iniciar sesión, sin la aplicación y sin JavaScript (lo leen igual una
// persona, el revisor de Google y un buscador). Funciones puras, sin DOM: corren
// en el build (node) y en las pruebas.
//
// Lo que no se sabe no se inventa: los encargados del tratamiento van por
// categorías, no por nombre, y lo pendiente de Julio va en el PR.

import type { Marca, TitularMarca } from '../../supabase/functions/_shared/marcas'

export type IdPaginaLegal = 'privacidad' | 'condiciones'

export const PAGINAS_LEGALES: IdPaginaLegal[] = ['privacidad', 'condiciones']

/** La fecha de «Última actualización» de las dos páginas (cambiarla al cambiar el texto). */
export const ULTIMA_ACTUALIZACION = '12 de diciembre de 2026'

/** La política de Google que hay que citar, con su enlace. */
export const POLITICA_GOOGLE = 'https://developers.google.com/terms/api-services-user-data-policy'

/** La frase de «Limited Use» que Google pide literalmente. Se compone con el nombre de la marca. */
export function fraseUsoLimitado(nombre: string): string {
  return `${nombre}'s use and transfer of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements.`
}

export interface SeccionLegal {
  /** El ancla (#id). */
  id: string
  titulo: string
  /** El título y el cuerpo van en HTML ya escapado. */
  html: string
}

export interface PaginaLegal {
  id: IdPaginaLegal
  /** El título de la página (h1 y pestaña). */
  titulo: string
  /** La frase de debajo del título. */
  entradilla: string
  /** «Lo esencial», en frases cortas, antes del índice. */
  esencial: string[]
  secciones: SeccionLegal[]
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const p = (...t: string[]) => t.map((x) => `<p>${x}</p>`).join('')
const lista = (...t: string[]) => `<ul>${t.map((x) => `<li>${x}</li>`).join('')}</ul>`
const correo = (c: string) => `<a href="mailto:${esc(c)}">${esc(c)}</a>`
const enlace = (url: string, texto = url) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(texto)}</a>`

/** El bloque con los datos del titular (se repite en las dos páginas). */
function fichaTitular(t: TitularMarca, web: string | null): string {
  const filas: Array<[string, string]> = [
    ['Titular', esc(t.razonSocial)],
    ['NIF', esc(t.nif)],
    ['Domicilio', esc(t.domicilio)],
    ['Correo', correo(t.correo)],
  ]
  if (web) filas.push(['Web', enlace(web, web.replace(/^https:\/\//, ''))])
  return `<dl class="ficha">${filas.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`
}

function webDe(m: Marca): string | null {
  return m.dominios.length > 0 ? `https://${m.dominios[0]}` : null
}

function exigirTitular(m: Marca): TitularMarca {
  if (!m.titular) throw new Error(`legal: la marca «${m.nombre}» no tiene titular; sin él no hay textos legales que publicar.`)
  return m.titular
}

// ───────────────────────────── Privacidad ─────────────────────────────

function privacidad(m: Marca): PaginaLegal {
  const t = exigirTitular(m)
  const n = esc(m.nombre)
  const web = webDe(m)
  const frase = fraseUsoLimitado(m.nombre)
  return {
    id: 'privacidad',
    titulo: 'Política de privacidad',
    entradilla: `Qué datos trata ${n}, para qué, durante cuánto tiempo y cómo puedes ejercer tus derechos.`,
    esencial: [
      `El responsable es ${esc(t.razonSocial)}, titular de ${n}.`,
      `Usamos los datos solo para prestar el servicio de ${n}, mantenerlo seguro y cumplir la ley. No los vendemos.`,
      `Los datos de los clientes y proveedores de tu empresa los tratamos por encargo de tu empresa, y solo siguiendo sus instrucciones.`,
      `Si conectas Gmail para enviar facturas, ${n} solo pide permiso para <strong>enviar</strong>. Si además conectas tu correo a la bandeja del CRM, ${n} lee los correos que cruzas con tus contactos para enseñártelos en la bandeja, y nada más.`,
      `Si conectas el WhatsApp de tu empresa, ${n} recibe y envía sus mensajes para que el equipo los vea y conteste desde la bandeja.`,
      `Puedes desconectar Gmail o WhatsApp cuando quieras y pedir que borremos tus datos: te explicamos cómo en «<a href="#borrar-datos">Cómo borrar tus datos</a>».`,
      `Puedes ejercer tus derechos escribiendo a ${correo(t.correo)}.`,
    ],
    secciones: [
      {
        id: 'responsable',
        titulo: 'Quién es el responsable',
        html: p(
          `${n} es un servicio de ${esc(t.razonSocial)}, responsable de los datos de quienes lo usan. Para cualquier cuestión sobre tus datos personales, escríbenos al correo de abajo.`,
        ) + fichaTitular(t, web),
      },
      {
        id: 'a-quien',
        titulo: 'A quién se aplica',
        html: p(`Esta política se aplica a:`) + lista(
          `Las <strong>personas que usan ${n}</strong>: quienes entran con su correo en nombre de una empresa, de un autónomo o de una asesoría.`,
          `Las <strong>empresas y profesionales</strong> que contratan ${n}.`,
          `Las <strong>personas cuyos datos guarda una empresa en ${n}</strong> (sus clientes, proveedores o empleados que aparecen en facturas, cobros o movimientos bancarios). En ese caso el responsable es esa empresa y ${n} trabaja por su encargo: lo explicamos en «<a href="#encargado">Cuando tratamos datos por encargo de tu empresa</a>».`,
        ),
      },
      {
        id: 'que-datos',
        titulo: 'Qué datos tratamos',
        html:
          `<h3>De las personas que usan ${n}</h3>` +
          lista(
            `Nombre, correo electrónico y, si lo das, teléfono.`,
            `La empresa a la que perteneces y lo que puedes hacer en ella (tu función y tus permisos).`,
            `Tus datos de acceso. La contraseña nunca se guarda tal cual: se guarda cifrada.`,
            `Lo que haces en ${n} y cuándo (por ejemplo, quién emitió o envió una factura), y datos técnicos de la conexión, como la dirección IP y el navegador, para la seguridad del servicio.`,
          ) +
          `<h3>De las empresas que contratan ${n}</h3>` +
          lista(
            `Razón social, NIF, domicilio y datos de contacto.`,
            `Los datos necesarios para facturar y cobrar el servicio, incluida la cuenta bancaria si se paga por domiciliación.`,
          ) +
          `<h3>Lo que cada empresa guarda en ${n}</h3>` +
          p(`Para llevar su contabilidad y su facturación, cada empresa guarda en ${n}:`) +
          lista(
            `Facturas emitidas y recibidas, y los datos de sus clientes y proveedores que aparecen en ellas (nombre o razón social, NIF, dirección, correo electrónico).`,
            `Cobros y pagos, recibos, remesas y mandatos de domiciliación, con las cuentas bancarias correspondientes.`,
            `Movimientos de sus cuentas bancarias, cuando la empresa las conecta o los importa.`,
            `Libros contables, impuestos y documentos que la empresa sube.`,
          ) +
          p(`Estos datos los decide y los aporta la empresa. ${n} los trata por su encargo (ver «<a href="#encargado">Cuando tratamos datos por encargo de tu empresa</a>»).`) +
          `<h3>De Google, si la empresa conecta Gmail</h3>` +
          p(`Lo explicamos aparte, en «<a href="#google">Los datos de Google (Gmail)</a>».`) +
          `<h3>De Meta, si la empresa conecta WhatsApp</h3>` +
          p(`Lo explicamos aparte, en «<a href="#whatsapp">Los datos de WhatsApp (Meta)</a>».`),
      },
      {
        id: 'para-que',
        titulo: 'Para qué los usamos y con qué base legal',
        html:
          `<div class="tabla"><table><thead><tr><th scope="col">Para qué</th><th scope="col">Base legal (RGPD)</th></tr></thead><tbody>` +
          [
            [`Dar acceso a ${n} y prestar el servicio contratado: contabilidad, facturación, cobros, bancos y envío de facturas.`, `Ejecución del contrato (art. 6.1.b).`],
            [`Atender tus consultas y avisarte de cosas del servicio (por ejemplo, un cambio importante o una incidencia).`, `Ejecución del contrato (art. 6.1.b).`],
            [`Mantener el servicio seguro: controlar los accesos, guardar el registro de lo que se hace y evitar usos indebidos.`, `Interés legítimo en proteger el servicio y a quienes lo usan (art. 6.1.f).`],
            [`Facturar el servicio y cumplir las obligaciones contables, fiscales y legales.`, `Obligación legal (art. 6.1.c).`],
            [`Enviarte novedades comerciales de ${n}, si algún día lo hacemos.`, `Tu consentimiento o, si ya eres cliente, el interés legítimo que permite el art. 21 de la LSSI-CE. Siempre podrás darte de baja.`],
          ].map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('') +
          `</tbody></table></div>` +
          p(`No tomamos decisiones sobre ti basadas únicamente en un tratamiento automatizado que produzcan efectos jurídicos o te afecten de forma similar.`),
      },
      {
        id: 'encargado',
        titulo: 'Cuando tratamos datos por encargo de tu empresa',
        html: p(
          `Los datos que tu empresa guarda en ${n} sobre sus clientes, proveedores y demás personas son responsabilidad de tu empresa. ${esc(t.razonSocial)} los trata como <strong>encargado del tratamiento</strong> (art. 28 del RGPD), y como tal:`,
        ) + lista(
          `Solo los trata para prestar el servicio y siguiendo las instrucciones de tu empresa.`,
          `Las personas que trabajan en ${n} tienen deber de confidencialidad.`,
          `Aplica medidas de seguridad adecuadas (ver «<a href="#seguridad">Cómo protegemos los datos</a>»).`,
          `Solo recurre a otros proveedores (subencargados) para prestar el servicio, con las mismas obligaciones de protección.`,
          `Ayuda a tu empresa a atender los derechos de las personas y le avisa sin demora si sufre una brecha de seguridad que afecte a sus datos.`,
          `Al terminar el servicio, devuelve o suprime los datos, según elija tu empresa, salvo los que la ley obligue a conservar.`,
        ) + p(
          `Si eres cliente o proveedor de una empresa que usa ${n} y quieres ejercer tus derechos, dirígete a esa empresa. Si nos escribes a nosotros, se lo trasladaremos.`,
        ),
      },
      {
        id: 'google',
        titulo: 'Los datos de Google (Gmail)',
        html: p(
          `Una empresa puede conectar Gmail a ${n} para dos cosas distintas, y cada una pide su propio permiso. Las dos son opcionales y se desconectan por separado.`,
        ) +
          `<h3>1. Enviar las facturas desde tu correo</h3>` +
          p(`Permiso: <strong>enviar correo en tu nombre</strong> (en Google, <code>gmail.send</code>). Sirve únicamente para enviar, desde la cuenta de la empresa, las facturas que la propia empresa emite en ${n}, cuando alguien de la empresa lo pide, y un correo de prueba al conectar. Con este permiso ${n} no lee tu bandeja de entrada ni ningún otro correo.`) +
          p(`Se desconecta en ${n} (Ajustes › Ejercicio › «Envío de facturas a clientes» › Desconectar).`) +
          `<h3>2. La bandeja del CRM</h3>` +
          p(`Permisos: <strong>leer tu correo</strong> (<code>gmail.readonly</code>) y <strong>enviar correo en tu nombre</strong> (<code>gmail.send</code>). Sirven para que el equipo vea en la bandeja de ${n} las conversaciones con sus clientes y posibles clientes, y les conteste desde allí.`) +
          lista(
            `${n} mira los correos nuevos del buzón conectado y guarda solo los que cruzas con personas de tu CRM, o los que el despacho deja «por clasificar» para decidir si son un posible cliente. Los demás (avisos, publicidad, organismos que el despacho bloquea) no se guardan.`,
            `De cada correo guarda el remitente, los destinatarios, el asunto, la fecha y los primeros 2.000 caracteres del texto. El cuerpo completo y los adjuntos se piden a Gmail al abrir el correo en la bandeja y no se guardan.`,
            `Envía solo los correos que una persona del despacho escribe y manda desde la bandeja.`,
            `En un buzón compartido, y solo si un administrador lo permite, ${n} pide además <strong>crear borradores</strong> (en Google, <code>gmail.compose</code>): deja correos preparados en Borradores para que una persona los revise y los mande. ${n} no envía esos borradores.`,
          ) +
          p(`Se desconecta en ${n} (CRM › Bandeja › «Ajustes del correo» › Desconectar). Al desconectar se borra el permiso; las conversaciones ya guardadas siguen en el CRM de la empresa hasta que las borre o pida borrarlas.`) +
          `<h3>Lo que ${n} no hace con los datos de Google</h3>` +
          lista(
            `No los usa para publicidad, no los vende y no los usa para entrenar modelos de inteligencia artificial.`,
            `No los comparte ni los transfiere a nadie, salvo lo imprescindible para prestar el servicio, por seguridad o si la ley lo exige.`,
            `No deja que nadie los lea fuera de las personas del despacho con acceso a la bandeja, salvo con permiso expreso de la empresa para una incidencia, por seguridad o si la ley lo exige.`,
          ) +
          `<h3>Lo que sí guarda siempre</h3>` +
          lista(
            `El permiso que da Google, <strong>cifrado</strong> en un almacén de secretos. Nunca se enseña en pantalla.`,
            `El registro de cada envío (qué, a quién, cuándo y si salió).`,
          ) +
          p(`También puedes quitar cualquiera de los dos permisos desde tu cuenta de Google, en ${enlace('https://myaccount.google.com/permissions', 'myaccount.google.com/permissions')}.`) +
          `<h3>Uso limitado</h3>` +
          `<blockquote lang="en">“${esc(frase)}”</blockquote>` +
          p(`En español: el uso que ${n} hace de la información recibida de las API de Google, y su transferencia a cualquier otra aplicación, se ajustará a la ${enlace(POLITICA_GOOGLE, 'Política de datos de usuario de los servicios de API de Google')} (Google API Services User Data Policy), incluidos los requisitos de uso limitado.`),
      },
      {
        id: 'whatsapp',
        titulo: 'Los datos de WhatsApp (Meta)',
        html: p(
          `Una empresa puede conectar su número de WhatsApp a ${n} desde el CRM (CRM › Bandeja › «Ajustes del correo» › «WhatsApp del despacho»). Para hacerlo, una persona que gestiona el negocio entra con su cuenta de Facebook en la ventana de Meta y elige el negocio y el número. Es opcional.`,
        ) +
          `<h3>Para qué lo usa</h3>` +
          lista(
            `Recibir los mensajes que los clientes y posibles clientes escriben a ese número y enseñarlos en la bandeja del CRM, junto a su ficha.`,
            `Enviar los mensajes que escribe una persona del despacho desde la bandeja, y los avisos que el despacho configure en sus automatizaciones.`,
            `Si el número sigue en la app WhatsApp Business del móvil, recibir también lo que se contesta desde el móvil y, una sola vez al conectar, el historial de los últimos seis meses que Meta comparte, para que la bandeja empiece completa.`,
          ) +
          `<h3>Qué guarda</h3>` +
          lista(
            `De cada mensaje: el número y el nombre de perfil de quien escribe, la fecha, el tipo, el texto y su estado (enviado, entregado, leído o fallido).`,
            `Del número conectado: su identificador en Meta, el número visible y su estado.`,
            `El permiso que da Meta, <strong>cifrado</strong> en un almacén de secretos. Nunca se enseña en pantalla.`,
          ) +
          `<h3>Lo que no hace</h3>` +
          lista(
            `No lee chats de grupos ni listas de difusión.`,
            `No usa los mensajes para publicidad, no los vende y no los usa para entrenar modelos de inteligencia artificial.`,
            `No los comparte con nadie salvo Meta, que transporta los mensajes, y lo que exija la ley.`,
          ) +
          `<h3>Cómo desconectarlo</h3>` +
          p(`En ${n}, en «WhatsApp del despacho» › Desconectar: se borra el permiso y deja de recibir y enviar. También se puede quitar desde el Administrador de WhatsApp de Meta o desde la app WhatsApp Business; ${n} lo detecta y deja de usar el número. El uso de WhatsApp sigue además las condiciones y la política de privacidad de Meta.`),
      },
      {
        id: 'borrar-datos',
        titulo: 'Cómo borrar tus datos',
        html: p(`Puedes pedir en cualquier momento que borremos los datos de Gmail, de WhatsApp o de tu cuenta:`) + lista(
          `<strong>Dejar de compartir</strong>: desconecta Gmail o WhatsApp desde ${n} como se explica arriba. El permiso se borra en ese momento.`,
          `<strong>Borrar conversaciones o mensajes</strong>: una persona administradora de tu empresa puede pedirlo desde ${n} o escribiéndonos.`,
          `<strong>Borrar todo</strong>: escribe a ${correo(t.correo)} con el asunto «Borrar mis datos», desde el correo con el que entras en ${n} o desde el de la empresa, diciendo qué quieres borrar.`,
          `Si escribiste por WhatsApp o por correo a una empresa que usa ${n}, pídeselo a esa empresa, que es la responsable de esos datos. Si nos escribes a nosotros, se lo trasladaremos.`,
        ) + p(`Lo borramos en un plazo máximo de 30 días y te confirmamos por correo lo que se ha borrado. Solo conservamos, bloqueado, lo que la ley nos obliga a guardar (por ejemplo, las facturas), durante el plazo legal.`),
      },
      {
        id: 'conservacion',
        titulo: 'Cuánto tiempo los guardamos',
        html: lista(
          `Mientras tengas cuenta en ${n} o tu empresa mantenga el servicio.`,
          `Después, bloqueados y solo a disposición de jueces, tribunales y administraciones, durante los plazos que fija la ley: por ejemplo, seis años para la documentación contable (Código de Comercio) y cuatro para lo tributario (Ley General Tributaria). Pasados esos plazos, se suprimen.`,
          `Los datos que tratamos por encargo de tu empresa, hasta que termine el servicio; entonces se devuelven o se suprimen, según elija la empresa.`,
          `Los permisos de Google y de Meta, hasta que se desconecte Gmail o WhatsApp o se dé de baja la empresa.`,
          `Los correos y mensajes de WhatsApp guardados en la bandeja, mientras la empresa mantenga el servicio o hasta que pida borrarlos.`,
        ),
      },
      {
        id: 'destinatarios',
        titulo: 'Con quién los compartimos',
        html: p(`No vendemos datos personales. Solo los compartimos cuando hace falta para prestar el servicio o lo exige la ley:`) + lista(
          `<strong>Proveedores que nos ayudan a prestar el servicio</strong>, como encargados del tratamiento y con contrato: alojamiento en la nube y base de datos, envío de correo electrónico, proveedores de cobro y pago (domiciliaciones y pagos con tarjeta), conexión con bancos cuando la empresa conecta sus cuentas, Google cuando la empresa conecta Gmail y Meta (WhatsApp) cuando la empresa conecta su número.`,
          `<strong>Las personas que tu empresa invita</strong> a ${n} (por ejemplo, su asesoría), que ven lo que la empresa les deja ver.`,
          `<strong>Administraciones públicas, jueces y tribunales</strong>, cuando la ley lo exige (por ejemplo, la Agencia Tributaria).`,
        ),
      },
      {
        id: 'internacionales',
        titulo: 'Transferencias fuera del Espacio Económico Europeo',
        html: p(
          `Algunos de nuestros proveedores pueden tratar datos fuera del Espacio Económico Europeo. Cuando ocurre, lo hacemos solo con garantías adecuadas: países con una decisión de adecuación de la Comisión Europea (por ejemplo, empresas adheridas al Marco de Privacidad de Datos UE-EE. UU.) o las cláusulas contractuales tipo aprobadas por la Comisión (art. 46 del RGPD). Puedes pedirnos más información en el correo de contacto.`,
        ),
      },
      {
        id: 'seguridad',
        titulo: 'Cómo protegemos los datos',
        html: lista(
          `Todas las conexiones van cifradas (HTTPS).`,
          `Las contraseñas y los permisos de terceros (como los de Google y Meta) se guardan cifrados.`,
          `Cada persona ve solo lo de su empresa y lo que sus permisos le dejan.`,
          `Queda registro de lo que se hace en ${n}, y quién lo hace.`,
        ),
      },
      {
        id: 'derechos',
        titulo: 'Tus derechos y cómo ejercerlos',
        html: p(`Puedes pedirnos en cualquier momento:`) + lista(
          `<strong>Acceso</strong>: saber qué datos tuyos tratamos.`,
          `<strong>Rectificación</strong>: corregir los que estén mal.`,
          `<strong>Supresión</strong>: que los borremos, cuando ya no sean necesarios.`,
          `<strong>Oposición</strong> y <strong>limitación</strong> del tratamiento.`,
          `<strong>Portabilidad</strong>: recibir tus datos en un formato de uso común.`,
          `<strong>Retirar tu consentimiento</strong>, cuando sea la base del tratamiento, sin que afecte a lo hecho antes.`,
        ) + p(
          `Escríbenos a ${correo(t.correo)} con el asunto «Protección de datos», diciendo qué derecho quieres ejercer y con algo que nos permita comprobar que eres tú. Te contestaremos en un mes como máximo (ampliable en dos meses más si la petición es compleja; te lo diríamos).`,
          `Si crees que no hemos atendido bien tu petición, puedes reclamar ante la <strong>Agencia Española de Protección de Datos</strong> (C/ Jorge Juan 6, 28001 Madrid; ${enlace('https://www.aepd.es', 'www.aepd.es')}).`,
        ),
      },
      {
        id: 'cookies',
        titulo: 'Cookies y almacenamiento del navegador',
        html: p(
          `${n} guarda en tu navegador solo lo necesario para funcionar: tu sesión, para que no tengas que entrar en cada página, y algunas preferencias de pantalla. No usamos cookies de publicidad ni de seguimiento. Para mostrar las páginas, el navegador puede descargar tipografías de un proveedor externo, que recibe la dirección IP de la conexión.`,
        ),
      },
      {
        id: 'menores',
        titulo: 'Menores de edad',
        html: p(`${n} es un servicio para empresas y profesionales. No está dirigido a menores de 14 años y no tratamos a sabiendas sus datos.`),
      },
      {
        id: 'cambios',
        titulo: 'Cambios en esta política',
        html: p(
          `Si cambiamos esta política, lo publicaremos en esta página con su nueva fecha y, si el cambio es importante, avisaremos a las empresas que usan ${n}.`,
        ),
      },
    ],
  }
}

// ───────────────────────────── Condiciones ─────────────────────────────

function condiciones(m: Marca): PaginaLegal {
  const t = exigirTitular(m)
  const n = esc(m.nombre)
  const web = webDe(m)
  return {
    id: 'condiciones',
    titulo: 'Aviso legal y condiciones del servicio',
    entradilla: `Quién presta ${n} y las reglas para usarlo.`,
    esencial: [
      `El titular de ${n} es ${esc(t.razonSocial)}, y es quien lo presta.`,
      `Es un servicio para empresas, autónomos y asesorías, no para consumidores.`,
      `Tus datos y tus facturas son tuyos, y de ti depende que sean correctos.`,
      `${n} es una herramienta: no sustituye a tu asesor fiscal o contable.`,
      `Se rige por la ley española, con los juzgados de Madrid.`,
    ],
    secciones: [
      {
        id: 'titular',
        titulo: 'Quién presta el servicio',
        html: p(
          `En cumplimiento de la Ley 34/2002, de servicios de la sociedad de la información y de comercio electrónico (LSSI-CE), estos son los datos del titular de ${n}:`,
        ) + fichaTitular(t, web),
      },
      {
        id: 'objeto',
        titulo: `Qué es ${n}`,
        html: p(
          `${n} es una aplicación web de contabilidad y facturación. Con ella, una empresa, un autónomo o su asesoría pueden llevar sus libros, el IVA, las facturas emitidas y recibidas, los cobros, las cuentas bancarias y el envío de facturas a sus clientes.`,
          `Estas condiciones regulan el uso de ${n}. Si tu empresa ha firmado con nosotros un contrato o una propuesta propia, lo que diga ese documento prevalece sobre estas condiciones en lo que sean distintos.`,
        ),
      },
      {
        id: 'aceptacion',
        titulo: 'Aceptación',
        html: p(
          `Al entrar en ${n} y usarlo aceptas estas condiciones y la <a href="/privacidad">política de privacidad</a>. Si lo usas en nombre de una empresa, declaras que puedes aceptarlas en su nombre.`,
          `${n} se dirige a empresas y profesionales. No está pensado para consumidores.`,
        ),
      },
      {
        id: 'cuentas',
        titulo: 'Cuentas y acceso',
        html: lista(
          `Se entra con invitación de la empresa o de su asesoría, con un correo electrónico y una contraseña.`,
          `El acceso es personal: no compartas tu contraseña. Si crees que alguien la conoce, cámbiala y avísanos.`,
          `Lo que se hace con una cuenta es responsabilidad de su titular y de la empresa que le dio acceso.`,
          `Los administradores de cada empresa deciden quién entra y qué puede hacer cada persona, y pueden quitar el acceso en cualquier momento.`,
        ),
      },
      {
        id: 'uso',
        titulo: 'Uso aceptable',
        html: p(`Al usar ${n} te comprometes a no:`) + lista(
          `Usarlo para fines ilegales o para emitir facturas falsas o engañosas.`,
          `Guardar datos de personas sin tener una base legal para hacerlo.`,
          `Enviar con ${n} correos que no sean las facturas y comunicaciones propias de tu actividad, ni correo no deseado.`,
          `Intentar entrar en cuentas o datos de otras empresas, ni saltarse las medidas de seguridad.`,
          `Copiar, desmontar o revender el servicio, ni sobrecargarlo de forma intencionada.`,
        ) + p(`Si se incumplen estas reglas, podremos suspender el acceso, avisando antes salvo que la urgencia o la ley lo impidan.`),
      },
      {
        id: 'tus-datos',
        titulo: 'Tus datos y tus facturas',
        html: lista(
          `Los datos que tu empresa guarda en ${n} son suyos. Tu empresa es responsable de que sean correctos, de tener derecho a usarlos y de cumplir con las personas a las que se refieren.`,
          `Tu empresa es responsable de las facturas que emite y envía con ${n}, de su contenido y de sus obligaciones fiscales y contables, aunque ${n} le ayude a prepararlas.`,
          `${n} es una herramienta: no presta asesoramiento fiscal, contable ni jurídico. Revisa lo importante antes de presentarlo o enviarlo.`,
          `Para prestar el servicio tratamos esos datos por encargo de tu empresa, con las garantías que se explican en la <a href="/privacidad#encargado">política de privacidad</a>, que forma parte de estas condiciones.`,
          `Puedes pedirnos una copia de tus datos en un formato de uso común.`,
        ),
      },
      {
        id: 'terceros',
        titulo: 'Servicios de terceros',
        html: p(
          `Algunas funciones se apoyan en servicios de otras empresas, como Gmail para enviar facturas desde tu correo, la conexión con tus bancos o los proveedores de cobro. Al conectarlos, también aceptas sus condiciones. No respondemos de su disponibilidad ni de cambios que esos servicios hagan por su cuenta, aunque haremos lo razonable para que ${n} siga funcionando.`,
        ),
      },
      {
        id: 'precio',
        titulo: 'Precio',
        html: p(`El precio y la forma de pago son los acordados con cada empresa al contratar. Si cambian, se avisará con antelación.`),
      },
      {
        id: 'disponibilidad',
        titulo: 'Disponibilidad y cambios del servicio',
        html: p(
          `Trabajamos para que ${n} esté disponible siempre, pero puede haber paradas por mantenimiento, mejoras o causas ajenas a nosotros. Cuando podamos preverlas, intentaremos que sean fuera de horario y avisar antes.`,
          `${n} evoluciona: podemos mejorar, cambiar o retirar funciones. Si un cambio te afecta de forma importante, te lo diremos con antelación.`,
        ),
      },
      {
        id: 'propiedad',
        titulo: 'Propiedad intelectual',
        html: p(
          `La aplicación ${n}, su diseño, sus textos, su marca y su logotipo pertenecen a ${esc(t.razonSocial)} o a quien se los ha cedido. Mientras dure el servicio, tu empresa tiene derecho a usarlo, sin exclusiva y sin poder cederlo a otros.`,
          `Los datos y documentos de tu empresa siguen siendo suyos. Solo los usamos para prestarle el servicio.`,
        ),
      },
      {
        id: 'responsabilidad',
        titulo: 'Responsabilidad',
        html: p(
          `Respondemos de prestar el servicio con la diligencia de un profesional. No respondemos de daños indirectos ni del lucro cesante, ni de lo que se derive de datos incorrectos aportados por la empresa, de un uso contrario a estas condiciones o de fallos de servicios de terceros.`,
          `Salvo dolo o culpa grave, o cuando la ley no permita limitarla, nuestra responsabilidad se limita a lo que la empresa haya pagado por ${n} en los doce meses anteriores al hecho que la origine.`,
        ),
      },
      {
        id: 'baja',
        titulo: 'Baja',
        html: lista(
          `Tu empresa puede dejar de usar ${n} cuando quiera, escribiéndonos a ${correo(t.correo)}.`,
          `Podemos dar por terminado el servicio si se incumplen estas condiciones de forma grave, o avisando con antelación razonable en los demás casos.`,
          `Antes de la baja, tu empresa puede pedir una copia de sus datos. Después, se tratan como se explica en la <a href="/privacidad#conservacion">política de privacidad</a>.`,
        ),
      },
      {
        id: 'cambios',
        titulo: 'Cambios en estas condiciones',
        html: p(`Si cambiamos estas condiciones, lo publicaremos en esta página con su nueva fecha y, si el cambio es importante, avisaremos antes a las empresas que usan ${n}.`),
      },
      {
        id: 'ley',
        titulo: 'Ley aplicable y jurisdicción',
        html: p(`Estas condiciones se rigen por la ley española. Para cualquier conflicto, las partes se someten a los juzgados y tribunales de Madrid, salvo que la ley establezca otro fuero obligatorio.`),
      },
      {
        id: 'contacto',
        titulo: 'Contacto',
        html: p(`Para cualquier duda sobre estas condiciones, escríbenos a ${correo(t.correo)}.`),
      },
    ],
  }
}

/** Una página legal de una marca. Falla si la marca no tiene titular. */
export function paginaLegal(m: Marca, id: IdPaginaLegal): PaginaLegal {
  return id === 'privacidad' ? privacidad(m) : condiciones(m)
}

/** La ruta pública de una página legal (en el dominio de la marca). */
export function rutaLegal(id: IdPaginaLegal): string {
  return `/${id}`
}

/**
 * El HTML entero de la página, estático y sin JavaScript. `estilos` es lo que
 * va en <head> para la hoja (el build pone el <link> que Vite procesa).
 */
export function htmlPaginaLegal(m: Marca, id: IdPaginaLegal, estilos: string): string {
  const t = exigirTitular(m)
  const pg = paginaLegal(m, id)
  const n = esc(m.nombre)
  const web = webDe(m)
  const otra: IdPaginaLegal = id === 'privacidad' ? 'condiciones' : 'privacidad'
  const nombreOtra = otra === 'privacidad' ? 'Política de privacidad' : 'Aviso legal y condiciones'
  const logo = m.logoHorizontal
    ? `<img src="${esc(m.logoHorizontal)}" alt="${n}" height="28" />`
    : `<span class="logo-texto">${n}</span>`
  const indice = pg.secciones.map((s, i) => `<li><a href="#${s.id}"><span class="num">${i + 1}</span>${s.titulo}</a></li>`).join('')
  const cuerpo = pg.secciones.map((s, i) => `
      <section id="${s.id}" aria-labelledby="t-${s.id}">
        <h2 id="t-${s.id}"><span class="num">${i + 1}</span>${s.titulo}</h2>
        ${s.html}
      </section>`).join('')
  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${esc(pg.titulo)} · ${n}</title>
    <meta name="description" content="${esc(pg.entradilla.replace(/<[^>]+>/g, ''))}" />
    <link rel="icon" type="image/svg+xml" href="${esc(m.favicon)}" />
    ${web ? `<link rel="canonical" href="${esc(web + rutaLegal(id))}" />` : ''}
    ${estilos}
  </head>
  <body>
    <a class="saltar" href="#contenido">Ir al contenido</a>
    <header class="cabecera">
      <div class="cabecera-dentro">
        <a class="marca" href="/" aria-label="${n}: página principal">${logo}</a>
        <nav aria-label="Páginas legales">
          <a href="${rutaLegal('privacidad')}"${id === 'privacidad' ? ' aria-current="page"' : ''}>Privacidad</a>
          <a href="${rutaLegal('condiciones')}"${id === 'condiciones' ? ' aria-current="page"' : ''}>Condiciones</a>
          <a class="boton" href="/">Entrar en ${n}</a>
        </nav>
      </div>
    </header>
    <main id="contenido" class="hoja">
      <p class="antetitulo">${n} · Información legal</p>
      <h1>${esc(pg.titulo)}</h1>
      <p class="entradilla">${pg.entradilla}</p>
      <p class="fecha">Última actualización: <time>${esc(ULTIMA_ACTUALIZACION)}</time></p>

      <aside class="esencial" aria-labelledby="t-esencial">
        <h2 id="t-esencial">Lo esencial</h2>
        <ul>${pg.esencial.map((x) => `<li>${x}</li>`).join('')}</ul>
      </aside>

      <nav class="indice" aria-labelledby="t-indice">
        <h2 id="t-indice">Índice</h2>
        <ol>${indice}</ol>
      </nav>
${cuerpo}

      <p class="otra">Consulta también: <a href="${rutaLegal(otra)}">${nombreOtra}</a>.</p>
    </main>
    <footer class="pie">
      <div class="pie-dentro">
        <p><strong>${esc(t.razonSocial)}</strong> · NIF ${esc(t.nif)} · ${esc(t.domicilio)}</p>
        <p>${correo(t.correo)} · <a href="${rutaLegal('condiciones')}">Aviso legal y condiciones</a> · <a href="${rutaLegal('privacidad')}">Privacidad</a></p>
        <p class="pie-marca">${n} · ${esc(m.direccionVisible ?? '')}</p>
      </div>
    </footer>
  </body>
</html>
`
}
