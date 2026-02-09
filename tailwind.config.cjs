/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/renderer/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        panel: {
          950: '#0b1115',
          900: '#121b22',
          800: '#1a2731',
          700: '#273849',
          100: '#dce5ec'
        }
      }
    }
  },
  plugins: []
};
