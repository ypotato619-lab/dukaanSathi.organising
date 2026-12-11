/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        forest: '#123B35',
        navy: '#0F2438',
        leaf: '#1E8E65',
        lime: '#D9F99D',
        canvas: '#F7F9F7',
        ink: '#172B27',
        muted: '#6E7E75',
      },
      boxShadow: {
        soft: '0 10px 35px rgba(18, 59, 53, 0.06)',
      },
    },
  },
  plugins: [],
}
