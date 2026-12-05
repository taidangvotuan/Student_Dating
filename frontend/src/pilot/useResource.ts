import { useEffect, useMemo, useState } from "react";
import { ApiError, errorText } from "./api";

export function useResource<T>(
  load: (signal: AbortSignal) => Promise<T>,
  revision = 0,
) {
  const [attempt, setAttempt] = useState(0);
  const key = useMemo(
    () => ({ load, revision, attempt }),
    [load, revision, attempt],
  );
  const [result, setResult] = useState<{
    key: typeof key;
    data?: T;
    error: string;
    status?: number;
  }>();
  useEffect(() => {
    const controller = new AbortController();
    void key.load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ key, data, error: "" });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setResult((previous) => ({
            key,
            data: previous?.key.load === key.load ? previous.data : undefined,
            error: errorText(error),
            status: error instanceof ApiError ? error.status : undefined,
          }));
        }
      },
    );
    return () => controller.abort();
  }, [key]);
  return {
    data: result?.key.load === load ? result.data : undefined,
    error: result?.key === key ? result.error : "",
    status: result?.key === key ? result.status : undefined,
    loading: result?.key !== key,
    retry: () => setAttempt((value) => value + 1),
  };
}
