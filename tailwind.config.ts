import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "#F6F7F9",
        surface: "#FFFFFF",
        well: "#EEF1F6",
        ink: {
          primary: "#0F1B2D",
          secondary: "#475569",
        },
        navy: {
          DEFAULT: "#0B2545",
          soft: "#153661",
          muted: "#B8C7DC",
        },
        steel: "#274C77",
        accent: {
          DEFAULT: "#025EB8",
          hover: "#014A91",
        },
        border: {
          subtle: "#D6DCE5",
          control: "#64748B",
        },
      },
      fontFamily: {
        display: ["var(--font-display)", "system-ui", "-apple-system", "sans-serif"],
        sans: ["var(--font-sans)", "system-ui", "-apple-system", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
