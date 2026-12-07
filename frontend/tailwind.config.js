/** Design tokens map to CSS variables (src/styles/index.css) so light/dark themes share one palette definition. */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: 'rgb(var(--bg) / <alpha-value>)',
        surface: 'rgb(var(--surface) / <alpha-value>)',
        muted: 'rgb(var(--muted) / <alpha-value>)',
        border: 'rgb(var(--border) / <alpha-value>)',
        fg: 'rgb(var(--fg) / <alpha-value>)',
        subtle: 'rgb(var(--subtle) / <alpha-value>)',
        primary: { DEFAULT: 'rgb(var(--primary) / <alpha-value>)', fg: 'rgb(var(--primary-fg) / <alpha-value>)' },
        accent: 'rgb(var(--accent) / <alpha-value>)',
        navy: 'rgb(var(--navy) / <alpha-value>)',
        success: 'rgb(var(--success) / <alpha-value>)',
        warning: 'rgb(var(--warning) / <alpha-value>)',
        danger: 'rgb(var(--danger) / <alpha-value>)',
      },
      fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'] },
      borderRadius: { lg: '10px', md: '8px', sm: '6px' },
      fontSize: { xs: ['0.75rem', '1rem'], sm: ['0.8125rem', '1.25rem'] },
    },
  },
  plugins: [],
};
