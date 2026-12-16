import { useTranslation } from "react-i18next";

import type { LanguageChoice } from "../lib/storefrontLanguage";
import type { ContentTranslations } from "../lib/contentTranslations";

export function ContentLanguageSelect<Field extends string>({
  choices,
  value,
  onChange,
  translations,
  fields,
  disabled,
}: {
  choices: readonly LanguageChoice[];
  value: string;
  onChange: (locale: string) => void;
  translations: ContentTranslations<Record<Field, string>>;
  fields: readonly Field[];
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const savedCopies = Object.values(translations);
  const availableFields = fields.filter((field) =>
    savedCopies.some((copy) => copy[field]?.trim()),
  );
  const status = (locale: string) => {
    const filled = availableFields.filter((field) =>
      translations[locale]?.[field]?.trim(),
    ).length;
    if (!filled) return t("Translation missing");
    return t(
      filled === availableFields.length ? "Translated" : "Partially translated",
    );
  };

  return (
    <label className="field content-language-select">
      <span>{t("Translation language")}</span>
      <select
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        {choices.map((choice) => (
          <option
            key={choice.locale}
            value={choice.locale}
            lang={choice.locale}
          >
            {choice.name} · {status(choice.locale)}
          </option>
        ))}
      </select>
      {availableFields.some(
        (field) => !translations[value]?.[field]?.trim(),
      ) && (
        <small>
          {t("Missing text uses the English translation if available.")}
        </small>
      )}
    </label>
  );
}
