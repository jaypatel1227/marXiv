import { Moon, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useStorage } from '@/hooks/use-storage';

export default function ThemeSettings() {
  const { setTheme } = useStorage();

  // Icons switch via CSS on data-theme so server and client markup are identical.
  const toggle = () => {
    setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
  };

  return (
    <Button variant="ghost" size="icon" onClick={toggle} aria-label="Toggle dark theme" title="Toggle dark theme">
      <Moon className="h-4 w-4 dark:hidden" />
      <Sun className="hidden h-4 w-4 dark:block" />
    </Button>
  );
}
