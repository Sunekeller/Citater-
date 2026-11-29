/** Fejl med HTTP-status og en besked, der kan vises direkte til brugeren (på dansk). */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
