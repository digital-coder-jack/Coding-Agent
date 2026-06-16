/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx}",
    "./components/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: "#F55036", // Groq-inspired accent
          dark: "#C2371F",
          light: "#FF7A5C",
        },
        ink: {
          950: "#0A0A0B",
          900: "#101114",
          800: "#16181D",
          700: "#1F222A",
          600: "#2A2E38",
          500: "#3A3F4B",
        },
      },
      fontFamily: {
        mono: ["JetBrains Mono", "Fira Code", "Menlo", "monospace"],
      },
    },
  },
  plugins: [],
};
