import { Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../app/providers/ThemeProvider';

export function ThemeToggle() {
  const { t } = useTranslation();
  const { theme, toggleTheme } = useTheme();
  const label = theme === 'dark' ? t('lightTheme') : t('darkTheme');
  return <button className="icon-button theme-toggle" onClick={toggleTheme} title={label} aria-label={label}>{theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}</button>;
}
