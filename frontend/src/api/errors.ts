/** Field name -> list of messages, as returned in the API's `fields` property. */
export type FieldErrors = Record<string, string[]>

/** One problem found in a CSV import file. `row` counts the header as row 1. */
export interface RowError {
  row: number
  field: string
  message: string
}

/**
 * Every failed API call becomes an ApiError.
 *
 * The backend always answers with {"code", "detail", "fields"?}. UI code should
 * branch on `code` (stable), and may show `detail` (human readable) as TEXT only.
 */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly fields: FieldErrors
  readonly rowErrors: RowError[]

  constructor(
    status: number,
    code: string,
    detail: string,
    fields: FieldErrors = {},
    rowErrors: RowError[] = [],
  ) {
    super(detail)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.fields = fields
    this.rowErrors = rowErrors
  }

  /** First message for one form field, if the server complained about it. */
  fieldError(name: string): string | undefined {
    return this.fields[name]?.[0]
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError
}

/** True when the error means "you are not signed in (any more)". */
export function isNotAuthenticated(error: unknown): boolean {
  return isApiError(error) && error.code === 'not_authenticated'
}

/** Message that is always safe to show to a user. */
export function errorMessage(error: unknown): string {
  return isApiError(error) ? error.message : 'Something went wrong. Please try again.'
}
