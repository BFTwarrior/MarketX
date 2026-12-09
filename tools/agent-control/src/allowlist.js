export const APPROVED_CLICK_IDS = Object.freeze([
  "marketx.agent.symbol-search-button",
  "marketx.agent.symbol-search-input",
  "marketx.agent.profile-menu-button",
  "marketx.agent.theme-toggle",
]);

export const APPROVED_VALUE_IDS = Object.freeze([
  "marketx.agent.symbol-search-input",
]);

export const APPROVED_SELECT_IDS = Object.freeze([]);

export const APPROVED_ACTION_IDS = Object.freeze([
  ...new Set([...APPROVED_CLICK_IDS, ...APPROVED_VALUE_IDS, ...APPROVED_SELECT_IDS]),
]);

export const APP_WINDOW_TITLE = "Market X";
export const APP_URL_BASE = "http://127.0.0.1:1420/";
export const MOCK_SESSION_TOKEN = "0123456789abcdef0123456789abcdef";
export const SESSION_TOKEN_PATTERN = /^[0-9a-f]{32}$/;

export function isApprovedActionId(value) {
  return APPROVED_ACTION_IDS.includes(value);
}

export function isApprovedClickId(value) {
  return APPROVED_CLICK_IDS.includes(value);
}

export function isApprovedValueId(value) {
  return APPROVED_VALUE_IDS.includes(value);
}

export function isApprovedSelectId(value) {
  return APPROVED_SELECT_IDS.includes(value);
}

export function isSessionToken(value) {
  return typeof value === "string" && SESSION_TOKEN_PATTERN.test(value);
}
