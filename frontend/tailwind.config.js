/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        primary: "#7A1F3D",
        "primary-dark": "#5A122B",
        accent: "#C9962B",
        bg: "#FAF6F0",
        ink: "#2B2326",
        line: "#E8DFD5",
        cream: "#F3ECE4",
        success: "#2E7D5B",
        danger: "#B3261E",
      },
      fontFamily: {
        sans: ["Inter", "Noto Sans Tamil", "system-ui", "sans-serif"],
        display: ["Playfair Display", "Georgia", "serif"],
      },
      boxShadow: {
        soft: "0 1px 2px rgba(43, 35, 38, 0.04), 0 8px 24px rgba(43, 35, 38, 0.06)",
      },
    },
  },
  plugins: [],
};
