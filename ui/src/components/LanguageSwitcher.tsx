import { useTranslation } from "react-i18next";
import { supportedLanguages } from "../lib/i18n";
import { Globe } from "lucide-react";
import { cn } from "../lib/utils";

export function LanguageSwitcher({ className }: { className?: string }) {
  const { i18n } = useTranslation();

  return (
    <div className={cn("flex items-center gap-1", className)}>
      <Globe className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
      <select
        value={i18n.language}
        onChange={(e) => i18n.changeLanguage(e.target.value)}
        className="bg-transparent text-xs text-muted-foreground outline-none cursor-pointer hover:text-foreground transition-colors"
      >
        {supportedLanguages.map((lang) => (
          <option key={lang.code} value={lang.code}>
            {lang.label}
          </option>
        ))}
      </select>
    </div>
  );
}
