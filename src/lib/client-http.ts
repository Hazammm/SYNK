// Browser-side fetch helper shared by client components.
export class HttpError extends Error { constructor(message: string, public status: number) { super(message); } }
// JSON bodies get a JSON content type. A FormData body (file uploads) must keep the multipart type, with its
// boundary, that the browser sets itself.
export async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const headers = new Headers(options?.headers);
  if (!(options?.body instanceof FormData) && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(url, { ...options, headers, cache: "no-store" });
  const body = await response.json();
  if (!response.ok) throw new HttpError(body.error ?? "Request failed. Please try again.", response.status);
  return body as T;
}
export const messageOf = (error: unknown) => error instanceof Error ? error.message : "Something went wrong. Please try again.";
