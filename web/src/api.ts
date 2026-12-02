export interface Assignment {
  task: number;
  techs: number[];
  start: number;
  end: number;
}

export interface ApiError {
  error: { code: string; task?: string; message: string };
}

export async function getJson<T>(path: string): Promise<T | ApiError> {
  const res = await fetch(path);
  return (await res.json()) as T | ApiError;
}

export function isError(v: unknown): v is ApiError {
  return typeof v === "object" && v !== null && "error" in v;
}
