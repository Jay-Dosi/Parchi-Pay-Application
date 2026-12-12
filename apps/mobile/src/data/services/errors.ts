export class ApiError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly fields?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}
