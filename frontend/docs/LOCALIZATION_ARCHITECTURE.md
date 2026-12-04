# English, Vietnamese, and Simplified Chinese Localization

Last updated: 2026-10-10.

## User contract

- The terminal supports English (`en-US`), Vietnamese (`vi-VN`), and
  Simplified Chinese (`zh-CN`).
- The selector is always available in the desktop top bar and under
  **Preferences / Tùy chọn** on mobile.
- The choice is stored in `localStorage` under `app-language`, survives reloads,
  and updates the document `lang` attribute.
- The first visit follows the browser language when it begins with `vi` or
  `zh`; otherwise it defaults to English.
- Locale changes only presentation. Symbol IDs, drawing IDs, saved layouts,
  scripts, account names, user notes, Unix candle timestamps, and backend
  payloads are never translated.

## Ownership

| Layer | Owner | Purpose |
| --- | --- | --- |
| Locale state | `src/store/localeStore.ts` | Detect, persist, and apply `en` / `vi` / `zh` |
| Typed product copy | `src/i18n/localization.ts` | Core navigation, mobile, and drawing terminology |
| React access | `src/hooks/useI18n.ts` | Reactive `t`, locale, tool/group/section helpers |
| Existing-copy boundary | `src/i18n/documentLocalization.ts` | Exact legacy UI strings, accessibility attributes, and bounded count patterns |
| Simplified Chinese legacy copy | `src/i18n/zhLegacyCopy*.ts` | Exact Chinese strings for existing English and Vietnamese UI sources |
| Controls | `LanguageMenu.tsx`, `MobileMenuScreen.tsx` | Desktop and mobile selection |

New components should use `useI18n` and typed semantic keys. The document
boundary is a compatibility layer for existing dialogs and must only contain
exact product copy or narrowly bounded UI patterns. Do not add generic
sentence translation, remote content, log payloads, symbol names, or user data.

## TradingView terminology

Vietnamese drawing names follow TradingView's Vietnamese Help Center. Important
canonical terms include:

- Drawing tools → **Công cụ vẽ**
- Trend line → **Đường xu hướng**
- Fib Retracement → **Fibonacci thoái lui**
- Long/Short position → **Vị thế mua / Vị thế bán**
- Bar Replay → **Chế độ Phát lại thanh**
- Magnet → **Nam châm**
- Lock all drawings → **Khóa tất cả hình vẽ**
- Object Tree → **Cây đối tượng**

Simplified Chinese drawing labels use TradingView's Chinese terminology where
available. Canonical examples include:

- Drawing tools → **绘图工具**
- Trend line → **趋势线**
- Fib Retracement → **斐波那契回撤**
- Long/Short position → **多头仓位 / 空头仓位**
- Object Tree → **对象树**

Stable drawing IDs remain English implementation identifiers. Localization
maps labels by ID, so switching languages cannot invalidate saved drawings,
favorites, templates, alerts, or synchronization scope.

## Drawing control points

- The line midpoint overlay uses `drawing.addText` and `drawing.editText`;
  the hint follows the drawing text color independently of the line color.
- `drawing.addText` labels the blank-line action and supplies its visible
  localized text. The plus is a separate icon; do not include it in the
  translation. `drawing.editText` labels the action when text already exists.
  Visibility is controlled by drawing selection and pointer state.

## Runtime logs

- The bottom dock actions use `layout.closeBottomPanel`, `layout.collapseBottomPanel`,
  `layout.openBottomPanel`, `layout.maximizeBottomPanel` and `layout.restoreBottomPanel`.
  Closing hides the dock and its header. Minimizing leaves a header that can be reopened.

- `panel.openLogs` labels the profile shortcut. `panel.logs` labels the
  runtime panel. Keep both distinct from `panel.journal`, the trading journal.
- `panel.logTime`, `panel.logLevel` and `panel.logMessage` label the table
  columns along with `panel.logSource`. Translate source labels under
  `panel.logSource.*` and the download action under `panel.exportRuntimeLogs`.
  The export uses stable English event codes and summaries for support; do not
  translate those fields or include raw message text. `panel.logInfo`,
  `panel.logWarning` and `panel.logError` translate
  severity names. Timestamps follow the selected app locale and browser time
  zone; diagnostic messages are displayed as recorded.

## Layout name prompts

- `savedLayout.rename` is the layout menu command, including the ellipsis.
  `savedLayout.renameTitle`, `savedLayout.newName`, and `savedLayout.renameConfirm`
  are the dialog title, field label, and confirmation action. Keep the confirmation
  action short and omit the ellipsis. Use `common.cancel` and `common.close` for
  the dismissal controls. Creation and the first save retain `savedLayout.name`.
- Browser QA: compare the equivalent TradingView and Market X actions in Chrome,
  then verify inline labels, name selection and narrow-width wrapping in each locale.

## Trade workspace copy

- `src/i18n/tradeWorkspaceCopy.ts` contains the workspace-specific dynamic
  account count, simulator labels, mode controls, order metrics and activity
  labels. It follows the selected app language and falls back to English for
  languages without a dedicated translation. Keep real account names, symbols,
  broker identifiers and unrecognized external activity messages unchanged.
- Known application-generated activity codes and messages are translated for
  display only; persisted execution data is not modified. Verify both Chinese
  and English in the account rail, positions, activity and order ticket.

- The desktop order ticket uses getOrderTicketCopy; the MT5 confirmation
  extends it via getMt5TicketConfirmCopy. The current branches are Simplified
  Chinese and English fallback, not five separately validated translations.
  Direction selection, opening review and sending an order need distinct
  labels. Keep the close dialog explicitly scoped to the current symbol.
- The Chinese wording and source ownership are recorded in the existing
  project translation handbook «翻译手册-简中基线.md». Review all three
  workspace columns and switch locale before claiming that the full workspace
  has no mixed-language text. Locale changes must not affect execution payloads.

## Verification

```powershell
cd frontend
npm run check:i18n
npm run typecheck
npm run build
```

Browser QA must verify desktop and mobile, switch EN → VI → ZH → EN, reload
after each selection, open at least one drawing group, and search for a tool
using its English and localized names. Confirm `document.documentElement.lang`
uses `zh-CN` while Chinese is selected.
