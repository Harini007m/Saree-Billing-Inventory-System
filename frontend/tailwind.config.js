/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        primary: "#7A1F3D",
        "primary-dark": "#5D162E",
        accent: "#C9962B",
        bg: "#FBF7F2",
        ink: "#2B2326",
        success: "#2E7D5B",
        danger: "#B3261E",
      },
      fontFamily: {
        sans: ["Inter", "Noto Sans Tamil", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};
