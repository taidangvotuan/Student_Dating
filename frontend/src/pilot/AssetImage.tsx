import { useCallback } from "react";
import { z } from "zod";
import { UserRound } from "lucide-react";
import { payload } from "./api";
import { usePilot } from "./PilotProvider";
import { useResource } from "./useResource";

const assetResponse = payload(
  z.object({ url: z.url(), expiresInSeconds: z.number() }),
);
function Asset({ id, alt }: { id: string; alt: string }) {
  const { request, revision } = usePilot();
  const load = useCallback(
    (signal: AbortSignal) =>
      request(`/media/${encodeURIComponent(id)}`, assetResponse, { signal }),
    [request, id],
  );
  const resource = useResource(load, revision);
  return resource.data ? (
    <img
      className="pilot-avatar-image"
      src={resource.data.url}
      alt={alt}
      referrerPolicy="no-referrer"
    />
  ) : (
    <span className="pilot-avatar" role="img" aria-label={alt}>
      <UserRound />
    </span>
  );
}
export function AssetImage({ id, alt }: { id?: string | null; alt: string }) {
  return id ? (
    <Asset id={id} alt={alt} />
  ) : (
    <span className="pilot-avatar" role="img" aria-label={alt}>
      <UserRound />
    </span>
  );
}
