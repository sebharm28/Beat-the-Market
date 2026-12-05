/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        terminal: {
          bg: '#0D1117',
          surface: '#161B22',
          elevated: '#1C222B',
          border: '#30363D',
          text: '#E6EDF3',
          muted: '#9DA7B3',
          green: '#00C46A',
          red: '#F85149',
          amber: '#D29922',
          bullBg: '#0E3B2B',
          bearBg: '#4A1A1E',
          trendBg: '#47380B',
        },
      },
      fontFamily: {
        sans: ['"IBM Plex Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
    },
  },
  plugins: [],
};
