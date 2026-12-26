import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { folvyVersion } from './build/folvyVersionPlugin'
import { novedadesPlugin } from './build/novedadesPlugin'
import { guardaVistaPrevia } from './build/guardaVistaPrevia'
import { indexDeMarcas } from './build/indexDeMarca'
import { entradasLegales, paginasLegales } from './build/paginasLegales'
import { soloContabilidad } from './build/soloContabilidad'

export default defineConfig({
  // folvyVersion sella la build: escribe dist/version.json y estampa el id en
  // dist/sw.js. Con eso el service worker cambia de bytes en cada despliegue
  // sin que nadie tenga que acordarse de subir una constante a mano.
  // guardaVistaPrevia para el build de una vista previa conta/** o reparto-**
  // que no vaya contra staging-conta (05/10, la del C02 iba contra producción).
  // indexDeMarcas escribe dist/marcas/<id>/index.html con las metas de cada
  // marca (C06): lo que lee la vista previa de un enlace. El de Folvy no cambia.
  // X37: paginasLegales escribe las páginas de privacidad y condiciones de cada
  // marca con titular (Sumied), estáticas y sin iniciar sesión (dist/legal/<marca>/).
  // NV1: novedadesPlugin junta novedades/pr-*.json en dist/novedades.json y sella cuáles conoce esta build.
  // soloContabilidad: con VITE_MARCA_FIJA=sumied, el paquete no lleva las piezas de hostelería (sin la variable, nada).
  plugins: [soloContabilidad(), react(), folvyVersion(), novedadesPlugin(), guardaVistaPrevia(), indexDeMarcas(), paginasLegales()],
  base: '/',
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    // Compatibilidad con navegadores antiguos (Sunmi T2 / Android 7.1 y tablets viejas):
    // transpila la sintaxis moderna a un nivel que esos Chrome sí entienden.
    // Si el build fallara mencionando "top-level await", subir a 'es2022'.
    target: 'es2020',
    // PC01 · E3 · Dos páginas: la app (index.html) y la de firmar un mandato de
    // domiciliación sin cuenta (mandato.html), que no pasa por la app.
    rollupOptions: {
      input: {
        index: path.resolve(__dirname, 'index.html'),
        mandato: path.resolve(__dirname, 'mandato.html'),
        // PC01 · E4 · La de pagar una factura con tarjeta o Bizum, sin cuenta (pagar.html).
        pagar: path.resolve(__dirname, 'pagar.html'),
        // EMB7 · La de firmar un documento de una ficha del CRM, sin cuenta (firmar.html).
        firmar: path.resolve(__dirname, 'firmar.html'),
        // EMB8 · La de rellenar un formulario del despacho, sin cuenta (formulario.html).
        formulario: path.resolve(__dirname, 'formulario.html'),
        // REN14 · La de contestar y subir los papeles de la renta, sin cuenta (mi-renta.html).
        papeles: path.resolve(__dirname, 'mi-renta.html'),
        // RECL1 · La de subir los documentos que se le han pedido a un cliente, sin cuenta (mis-documentos.html).
        papelesPedidos: path.resolve(__dirname, 'mis-documentos.html'),
        // ALTA · La de identificarse un cliente nuevo, sin cuenta (identificarme.html).
        identificacion: path.resolve(__dirname, 'identificarme.html'),
        // EMB10 · La de no recibir más envíos, desde el enlace del correo (baja.html).
        baja: path.resolve(__dirname, 'baja.html'),
        // EMB11 · La de reservar, cambiar o anular una cita, sin cuenta (cita.html).
        cita: path.resolve(__dirname, 'cita.html'),
        // CHW1 · El chat de la web del despacho, en un marco (chat.html); el globo lo pone public/chat-web.js.
        chat: path.resolve(__dirname, 'chat.html'),
        // B01 Revolut · La vuelta de Revolut (/bancos/revolut/vuelta, por vercel.json): devuelve a Bancos.
        revolutVuelta: path.resolve(__dirname, 'revolut-vuelta.html'),
        googleVuelta: path.resolve(__dirname, 'google-vuelta.html'),
        // GB · La pestaña «Sumied» dentro de la ficha de Bitrix24 (bitrix-pestana.html), sin la app.
        bitrixPestana: path.resolve(__dirname, 'bitrix-pestana.html'),
        // GP · El portal del cliente de la gestoría (portal.html): entrada aparte, no pasa por App.tsx.
        portal: path.resolve(__dirname, 'portal.html'),
        // IAN1 · El permiso a la IA de cada usuario (/conector/autorizar, por vercel.json): aparte, no pasa por App.tsx.
        conector: path.resolve(__dirname, 'conector.html'),
        // X37 · La política de privacidad y las condiciones de Sumied (legal/sumied/*.html): /privacidad y /condiciones.
        ...entradasLegales(__dirname),
      },
      // TIEMPOS (26/12) · Con las pantallas de contabilidad en ficheros aparte (marco/aparte.tsx), dos ficheros pueden importarse el uno al otro.
      // Sin esto, uno se ejecutaba antes de que el otro tuviera lo suyo y la app no arrancaba («ce is not a function»).
      output: { strictExecutionOrder: true },
    },
  },
})
