# Translation Guide

## Supported locales

| Code | Native label | BCP 47 tag |
| --- | --- | --- |
| `en` | English | `en-US` |
| `zh` | 中文 | `zh-CN` |
| `zh-TW` | 繁體中文 | `zh-TW` |
| `ja` | 日本語 | `ja-JP` |
| `vi` | Tiếng Việt | `vi-VN` |
| `ko` | 한국어 | `ko-KR` |

Locale definitions live beside each message pack in `frontend/src/i18n/locales`. The registry in `locales/index.ts` supplies the language menu label, browser detection prefixes, document language tag, and `AppLanguage` type.

## Message catalog

- `locales/zh.ts` defines the canonical message keys. `locales/types.ts` derives the required `Messages` shape from it.
- Keep every locale aligned with the canonical keys. Additions and removals must be reflected in each locale pack.
- Preserve placeholder names such as `{count}`, `{symbol}`, and `{price}`. The localized message must contain the same placeholder set as its English message.
- Write concise, natural product copy for the target language. Keep product names, ticker symbols, acronyms, and code identifiers in their established form where needed. Do not use untranslated English sentences as fallback copy.
- Set each pack's native language label, BCP 47 tag, and lowercase browser prefixes in `localeMeta`.
- Register each pack in `LOCALE_REGISTRY`. The registry derives the locale union used by translation and language selection.
- Large catalogues can be split into feature-specific files under `locales/<code>/`. Type each fragment as `Partial<Messages>`, combine the fragments in `locales/<code>.ts`, and use `satisfies Messages` on the combined catalogue.

## Feature-specific copy

Some labels are maintained separately because they map to typed application data rather than message keys. Keep these tables localized when adding a locale.

- Drawing tool and group labels, section names, and drawing synchronization modes are defined in the i18n modules.
- Built-in indicator names and descriptions are defined in `localization.ts`.
- Under `frontend/src/i18n/`, update `alertCopy.ts` for older alert dialogs, `emojiPickerCopy.ts` for the picker and `chartDataExportCopy.ts` for exports. Check `documentLocalization.ts` for older text and accessible names.
- Keep `tradeWorkspaceCopy.ts`, `tradeWorkspaceTranslations.ts` and `tradeEntryCopy.ts` aligned for the workspace, tickets and confirmation dialogs.
- Under `frontend/src/components/`, check `chart/settings/chartSettingsTranslations.ts`, `alerts/alertPanelCopy.ts` and `watchlist/watchlistDetailsCopy.ts`. Check dynamic suffixes, symbol substitution and plural counts as well as static strings.
- Use the same action name in enabled and disabled states. Use the shared disabled style for unavailable controls. Avoid availability text in labels, tooltips and badges.

## Verification

From `frontend/`, run the focused locale checks:

```bash
npm run typecheck
npm run test:preview
TSX_TSCONFIG_PATH=tests/tsconfig.json node --import tsx --test tests/ui/additionalLocales.test.ts tests/ui/chartSettingsCopy.test.ts tests/ui/localization.test.ts
```

The locale test checks registry coverage, browser detection, non-empty messages, placeholder parity, drawing labels, indicator copy, and dedicated UI copy tables.

For visual review, switch languages in the profile menu, reopen the view and check headings, row labels, shortcuts, clipping, keyboard focus and tooltips. Verify that user-entered names and market symbols stay intact. Automated coverage checks cannot assess idiomatic wording.
