/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: '#080b11',
        panel: '#101724',
        raised: '#161f2f',
        line: '#22304a',
        parchment: '#ece7da',
        ember: '#f0b45c',
        blood: '#e5484d',
      },
      fontFamily: {
        display: ['Georgia', 'Cambria', 'Times New Roman', 'serif'],
        mono: ['Consolas', 'Menlo', 'monospace'],
      },
      keyframes: {
        'spy-pulse': {
          '0%, 100%': {
            boxShadow:
              'inset 0 0 0 2px rgba(240,180,92,0.85), 0 0 12px rgba(240,180,92,0.28)',
          },
          '50%': {
            boxShadow:
              'inset 0 0 0 2px rgba(240,180,92,0.35), 0 0 3px rgba(240,180,92,0.08)',
          },
        },
        'traitor-flash': {
          '0%': { opacity: '1' },
          '100%': { opacity: '0' },
        },
        'banner-in': {
          '0%': { opacity: '0', transform: 'translateY(-6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'spy-pulse': 'spy-pulse 2.4s ease-in-out infinite',
        'traitor-flash': 'traitor-flash 2.6s ease-out forwards',
        'banner-in': 'banner-in 220ms ease-out',
      },
    },
  },
  plugins: [],
};