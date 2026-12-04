export interface BackendErrorEnvelope {
  error?:
    | {
        code?: string;
        message?: string;
        details?: unknown;
      }
    | string;
  message?: string;
  code?: string;
  details?: unknown;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export function isUnauthorizedApiError(error: unknown): boolean {
  return isApiError(error) && error.status === 401;
}

export interface UserFacingError {
  title: string;
  message: string;
  technical?: string;
}

interface ErrorLike {
  name?: string;
  message?: string;
  code?: string;
}

export function errorMessage(error: unknown, fallback = "Unknown error"): string {
  if (isApiError(error)) return error.message || fallback;
  if (error instanceof Error && error.message) return error.message;
  const maybe = error as ErrorLike | undefined;
  return maybe?.message || fallback;
}

export function describeUserFacingError(
  error: unknown,
  title = "Request failed",
): UserFacingError {
  if (isApiError(error)) {
    return {
      title,
      message: apiErrorMessage(error),
      technical: `${error.status} ${error.code}: ${error.message}`,
    };
  }

  const maybe = error as ErrorLike | undefined;
  if (maybe?.name === "TimeoutError") {
    return {
      title,
      message:
        "The backend did not respond in time. Check that the Go API and Rust execution gateway are running, then try again.",
      technical: maybe.message,
    };
  }

  const rawMessage = errorMessage(error, "");
  if (isNetworkFailure(rawMessage)) {
    return {
      title,
      message:
        "Cannot connect to the backend API. Check that the Go backend is running and NEXT_PUBLIC_API_BASE_URL points to the correct host.",
      technical: rawMessage,
    };
  }

  return {
    title,
    message: rawMessage || "Something went wrong. Check Logs for details.",
    technical: rawMessage || undefined,
  };
}

function apiErrorMessage(error: ApiError): string {
  if (error.status === 401) {
    return "Your guest workspace session expired. Retry to reconnect and continue syncing.";
  }
  if (error.status === 403) {
    if (error.message.toLowerCase().includes("trade password")) {
      return "The trade password is incorrect. Try again.";
    }
    return "You do not have permission to perform this action.";
  }
  if (error.status === 404) {
    return "The requested backend resource was not found.";
  }
  if (error.status >= 500) {
    return `Backend error (${error.status}). ${error.message || "Check backend logs."}`;
  }
  return error.message || `Request failed with status ${error.status}.`;
}

function isNetworkFailure(message: unknown): boolean {
  const lower = typeof message === "string" ? message.toLowerCase() : "";
  return (
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("network request failed") ||
    lower.includes("load failed")
  );
}
