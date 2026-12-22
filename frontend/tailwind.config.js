/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          50: '#eef3f9',
          100: '#d5e2f0',
          200: '#acc4e0',
          300: '#7b9ec9',
          400: '#4a75ab',
          500: '#264e82',
          600: '#163761',
          700: '#0f2847',
          800: '#0b1f3a',
          900: '#071426',
          950: '#040c18',
        },
        brand: {
          50: '#eff6ff',
          100: '#dbeafe',
          200: '#bfdbfe',
          300: '#93c5fd',
          400: '#60a5fa',
          500: '#2b7bf0',
          600: '#1d63dc',
          700: '#174cb5',
          800: '#183f91',
          900: '#193674',
        },
        tealcare: {
          50: '#f0fdfa',
          100: '#ccfbf1',
          200: '#99f6e4',
          300: '#5eead4',
          400: '#2dd4bf',
          500: '#14b8a6',
          600: '#0d9488',
          700: '#0f766e',
          800: '#115e59',
          900: '#134e4a',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 3px 0 rgba(11, 31, 58, 0.05), 0 1px 2px -1px rgba(11, 31, 58, 0.04)',
        cardHover: '0 10px 24px -10px rgba(11, 31, 58, 0.12)',
      },
    },
  },
  plugins: [],
};
