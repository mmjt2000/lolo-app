/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        'lolo-green': '#0B3D1E',
        'lolo-lime': '#84CC16',
        'lolo-lime-dark': '#65A30D',
        'lolo-teal': '#0D9488',
        'lolo-danger': '#DC2626',
      }
    }
  },
  plugins: []
}
