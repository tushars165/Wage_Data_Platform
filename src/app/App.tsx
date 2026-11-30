import { BrowserRouter } from 'react-router-dom';
import { AppRouter } from './router';
import { SessionProvider } from './providers/SessionProvider';
import { ThemeProvider } from './providers/ThemeProvider';

export default function App() {
  return <ThemeProvider><BrowserRouter><SessionProvider><AppRouter /></SessionProvider></BrowserRouter></ThemeProvider>;
}
