import type { Config } from "tailwindcss";
import forms from "@tailwindcss/forms";
import plugin from "tailwindcss/plugin";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Hanken Grotesk"', "system-ui", "sans-serif"],
        mono: ['"Space Grotesk"', "monospace"],
      },
      colors: {
        brand: {
          forest: "#0F5C4D",
          "forest-hover": "#0A4338",
          mint: "#10B981",
          sage: "#34D399",
          slate: "#334155",
          dark: "#0E1715",
          "dark-surface": "#14211E",
          "dark-elevated": "#1C2E29",
          "dark-border": "#263D37",
          light: "#F2F5F3",
          canvas: "#FAFBF9",
          danger: "#B91C1C",
        },
      },
      borderRadius: {
        DEFAULT: "0px",
        sm: "0px",
        md: "0px",
      },
    },
  },
  plugins: [
    forms,
    plugin(({ addVariant }) => {
      addVariant("pointer-fine", "@media (hover: hover) and (pointer: fine)");
    }),
  ],
};

export default config;
