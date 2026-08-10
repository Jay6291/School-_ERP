/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef6ff',
          100: '#d9eaff',
          200: '#bcdaff',
          300: '#8ec3ff',
          400: '#599fff',
          500: '#347aff',
          600: '#1f5bf5',
          700: '#1947e0',
          800: '#1a3cb5',
          900: '#1c388f',
          950: '#142457',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'Roboto',
          'sans-serif',
        ],
      },
      boxShadow: {
        soft: '0 1px 2px rgba(15, 23, 42, .06), 0 1px 3px rgba(15, 23, 42, .08)',
        card: '0 1px 3px rgba(15, 23, 42, .06), 0 4px 12px rgba(15, 23, 42, .06)',
      },
    },
  },
  plugins: [],
}
