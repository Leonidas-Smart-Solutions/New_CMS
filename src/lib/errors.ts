/** Errors that carry an HTTP status. Throw them from services; the API wrapper turns them into JSON. */
export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export const badRequest = (message: string, fields?: Record<string, string>) =>
  new AppError(400, "BAD_REQUEST", message, fields);
export const unauthorized = (message = "Please sign in to continue") => new AppError(401, "UNAUTHORIZED", message);
export const forbidden = (message = "You don't have permission to do this") => new AppError(403, "FORBIDDEN", message);
export const notFound = (what = "Record") =>
  new AppError(404, "NOT_FOUND", `${what} doesn't exist or you don't have access`);
export const conflict = (message: string, fields?: Record<string, string>) =>
  new AppError(409, "CONFLICT", message, fields);
export const tooMany = (message: string) => new AppError(429, "TOO_MANY_REQUESTS", message);
export const tooLarge = (message = "The request is too large") => new AppError(413, "PAYLOAD_TOO_LARGE", message);
