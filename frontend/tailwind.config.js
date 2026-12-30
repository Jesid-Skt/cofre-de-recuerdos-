/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        rose: "#a45e68",
        paper: "#fffdf9",
        ink: "#39332e"
      }
    }
  },
  plugins: []
};
