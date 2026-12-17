import { useCallback, useEffect } from 'react'
import { useSim } from '../store/useSim'
import type { Lang } from '../types'
import { ar } from './ar'
import { en } from './en'

export type TKey = keyof typeof en
export type TParams = Record<string, string | number>

const DICTS: Record<Lang, Record<TKey, string>> = { en, ar }

export function translate(lang: Lang, key: string, params?: TParams): string {
  const dict = DICTS[lang] as Record<string, string>
  let s = dict[key] ?? (en as Record<string, string>)[key] ?? key
  if (params) for (const [k, v] of Object.entries(params)) s = s.split(`{${k}}`).join(String(v))
  return s
}

export type TFn = (key: TKey, params?: TParams) => string

export function useT(): TFn {
  const lang = useSim((s) => s.settings.lang)
  return useCallback((key: TKey, params?: TParams) => translate(lang, key, params), [lang])
}

/** Loose variant for keys built at runtime (activity log keys etc.). */
export function useTx(): (key: string, params?: TParams) => string {
  const lang = useSim((s) => s.settings.lang)
  return useCallback((key: string, params?: TParams) => translate(lang, key, params), [lang])
}

export function useDocumentLanguage(): void {
  const lang = useSim((s) => s.settings.lang)
  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
  }, [lang])
}
