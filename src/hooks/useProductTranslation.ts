import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { ContentTranslations } from "../lib/contentTranslations";
import { supabaseRequest, type SupabaseError } from "../lib/supabase";
import type { LanguageChoice } from "../lib/storefrontLanguage";

export const productTranslationFields = [
  "name",
  "description",
  "composition",
  "careInstructions",
] as const;
export type ProductTranslationField = (typeof productTranslationFields)[number];
type ProductCopy = Partial<Record<ProductTranslationField, string>>;
type TranslationResult = { fields: ProductCopy };

type TranslationProgress = {
  language: string;
  current: number;
  total: number;
} | null;

export function useProductTranslation({
  storeId,
  token,
  productKey,
  translations,
  languages,
  enabled,
  onTranslated,
}: {
  storeId?: string;
  token: string | null;
  productKey?: string;
  translations: ContentTranslations<ProductCopy>;
  languages: readonly LanguageChoice[];
  enabled: boolean;
  onTranslated: (locale: string, fields: ProductCopy) => void;
}) {
  const [progress, setProgress] = useState<TranslationProgress>(null);
  const [translatedCount, setTranslatedCount] = useState(0);
  const [failedLanguages, setFailedLanguages] = useState<string[]>([]);
  const [notConfigured, setNotConfigured] = useState(false);
  const requestRef = useRef<AbortController | null>(null);

  const sourceLocale = useMemo(() => {
    const populated = languages
      .map((language, index) => ({
        ...language,
        index,
        filled: productTranslationFields.filter((field) =>
          translations[language.locale]?.[field]?.trim(),
        ).length,
      }))
      .filter((language) => language.filled > 0);
    return (
      populated.find((language) => language.locale === "en")?.locale ??
      populated.sort((a, b) => b.filled - a.filled || a.index - b.index)[0]
        ?.locale ??
      "en"
    );
  }, [languages, translations]);

  const targets = useMemo(
    () =>
      languages.flatMap((language) => {
        if (language.locale === sourceLocale) return [];
        const fields = Object.fromEntries(
          productTranslationFields.flatMap((field) => {
            const source = translations[sourceLocale]?.[field]?.trim();
            const target = translations[language.locale]?.[field]?.trim();
            return source && !target ? [[field, source]] : [];
          }),
        ) as ProductCopy;
        return Object.keys(fields).length ? [{ ...language, fields }] : [];
      }),
    [languages, sourceLocale, translations],
  );

  useEffect(() => {
    (async () => {
      requestRef.current?.abort();
      requestRef.current = null;
      setProgress(null);
      setTranslatedCount(0);
      setFailedLanguages([]);
      setNotConfigured(false);
    })();

    return () => {
      requestRef.current?.abort();
      requestRef.current = null;
    };
  }, [productKey]);

  const translateMissing = useCallback(async () => {
    if (!enabled || !storeId || !token || !targets.length || requestRef.current)
      return;
    const request = new AbortController();
    requestRef.current = request;
    setProgress(null);
    setTranslatedCount(0);
    setFailedLanguages([]);
    setNotConfigured(false);
    let completed = 0;
    const failures: string[] = [];
    try {
      for (const [index, target] of targets.entries()) {
        request.signal.throwIfAborted();
        setProgress({
          language: target.name,
          current: index + 1,
          total: targets.length,
        });
        try {
          const result = await supabaseRequest<TranslationResult>(
            "/functions/v1/translate-product-copy",
            {
              method: "POST",
              token,
              signal: request.signal,
              body: JSON.stringify({
                storeId,
                sourceLocale,
                targetLocale: target.locale,
                fields: target.fields,
              }),
            },
          );
          const translated = Object.fromEntries(
            productTranslationFields.flatMap((field) => {
              const value = result.fields?.[field];
              return typeof value === "string" && value.trim()
                ? [[field, value]]
                : [];
            }),
          ) as ProductCopy;
          if (Object.keys(translated).length) {
            onTranslated(target.locale, translated);
            completed += Object.keys(translated).length;
          }
        } catch (error) {
          if (request.signal.aborted) throw error;
          if ((error as SupabaseError)?.code === "TRANSLATION_NOT_CONFIGURED") {
            setNotConfigured(true);
            break;
          }
          failures.push(target.name);
        }
      }
      if (!request.signal.aborted) {
        setTranslatedCount(completed);
        setFailedLanguages(failures);
      }
    } catch {
      // Closing or switching to another product cancels the pending translation.
    } finally {
      if (requestRef.current === request) requestRef.current = null;
      setProgress(null);
    }
  }, [enabled, storeId, token, sourceLocale, targets, onTranslated]);

  return {
    canTranslate: enabled && Boolean(storeId && token && targets.length),
    isTranslating: progress !== null,
    progress,
    translatedCount,
    failedLanguages,
    notConfigured,
    translateMissing,
  };
}
