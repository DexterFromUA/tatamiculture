import React from "react";
import { useTranslation } from "react-i18next";
import type { useProductTranslation } from "../hooks/useProductTranslation";

type TranslationControl = ReturnType<typeof useProductTranslation>;

export function ProductTranslationButton({
  translation,
  disabled = false,
}: {
  translation: TranslationControl;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const buttonDisabled =
    disabled || translation.isTranslating || !translation.canTranslate;

  return (
    <div className="product-translation-control">
      <button
        type="button"
        className="btn btn--ghost"
        disabled={buttonDisabled}
        onClick={() => void translation.translateMissing()}
      >
        {translation.isTranslating
          ? t("Translating…")
          : t("Translate empty fields")}
      </button>
      <p className="muted" aria-live="polite" role="status">
        {translation.isTranslating && translation.progress
          ? t(
              "Translating to {{language}} ({{current}} of {{total}})",
              translation.progress,
            )
          : translation.notConfigured
            ? t(
                "Google Translate is not configured. Add GOOGLE_TRANSLATE_API_KEY to Supabase secrets.",
              )
            : translation.failedLanguages.length
              ? t("Could not translate: {{languages}}", {
                  languages: translation.failedLanguages.join(", "),
                })
              : translation.translatedCount
                ? t("Translated {{count}} fields. Review them before saving.", {
                    count: translation.translatedCount,
                  })
                : !translation.canTranslate
                  ? t("No empty translatable fields.")
                  : ""}
      </p>
    </div>
  );
}
