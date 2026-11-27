import { createTheme } from '@mui/material/styles'

/**
 * Cetus research desk: cool paper, ink type, sparse blue accent.
 * Brand/titles in Fraunces; UI in Plex Sans; numbers in Plex Mono.
 */
export const theme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: '#2a5f8f',
      dark: '#1a3f63',
      light: '#4a7faf',
      contrastText: '#f7f8fa',
    },
    secondary: {
      main: '#12151a',
    },
    success: {
      main: '#1f6b4a',
    },
    error: {
      main: '#9b2f2f',
    },
    warning: {
      main: '#8a6a1f',
    },
    info: {
      main: '#5b4b8a',
      light: '#7a6ba8',
      dark: '#3f3463',
      contrastText: '#f7f8fa',
    },
    background: {
      default: '#eef1f4',
      paper: '#ffffff',
    },
    text: {
      primary: '#12151a',
      secondary: '#4a5562',
    },
    divider: '#c8ced6',
  },
  typography: {
    fontFamily: '"IBM Plex Sans", "Helvetica Neue", Arial, sans-serif',
    h1: {
      fontFamily: '"Fraunces", "Georgia", serif',
      fontSize: '2.25rem',
      fontWeight: 550,
      letterSpacing: '-0.02em',
      lineHeight: 1.15,
    },
    h2: {
      fontFamily: '"Fraunces", "Georgia", serif',
      fontSize: '1.35rem',
      fontWeight: 550,
      letterSpacing: '-0.01em',
    },
    h3: {
      fontFamily: '"Fraunces", "Georgia", serif',
      fontSize: '1.1rem',
      fontWeight: 500,
    },
    body1: {
      fontFamily: '"IBM Plex Sans", "Helvetica Neue", Arial, sans-serif',
      fontSize: '1rem',
      lineHeight: 1.5,
    },
    body2: {
      fontFamily: '"IBM Plex Sans", "Helvetica Neue", Arial, sans-serif',
      fontSize: '0.925rem',
      lineHeight: 1.45,
    },
    button: {
      fontFamily: '"IBM Plex Mono", "Menlo", monospace',
      textTransform: 'none',
      fontWeight: 500,
    },
    overline: {
      fontFamily: '"IBM Plex Mono", "Menlo", monospace',
      letterSpacing: '0.04em',
      textTransform: 'none',
      fontSize: '0.75rem',
    },
    caption: {
      fontFamily: '"IBM Plex Mono", "Menlo", monospace',
      fontSize: '0.8rem',
    },
  },
  shape: {
    borderRadius: 2,
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        html: {
          height: '100%',
        },
        body: {
          minHeight: '100%',
          backgroundImage:
            'radial-gradient(ellipse 120% 80% at 10% -20%, #dde5ee 0%, transparent 55%), radial-gradient(ellipse 80% 60% at 100% 0%, #e4ebe6 0%, transparent 45%)',
          backgroundAttachment: 'fixed',
        },
        '#root': {
          minHeight: '100%',
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: 2,
        },
      },
    },
    MuiAppBar: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
        },
      },
    },
  },
})
