import tailwindcss from 'tailwindcss'
import autoprefixer from 'autoprefixer'
// Sumied · El color de la cinta en todas las pantallas de contabilidad (ver el fichero).
import gamaCinta from './build/gamaCinta.mjs'

export default {
  plugins: [gamaCinta(), tailwindcss(), autoprefixer()],
}
