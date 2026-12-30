/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        lolo: {
          green: "#0B3D1E",
          lime: "#84CC16",
          blue: "#0B3D1E",
          yellow: "#84CC16",
          gray: "#F3F4F6",
        },
      },
    },
  },
  plugins: [],
}
