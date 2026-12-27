import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { io } from "socket.io-client";
import type { z } from "zod";
import { translate, useI18n } from "../i18n";
import { ApiError, pilotRequest, type RequestOptions } from "./api";

interface PilotConfig {
  api: string;
  support?: string;
}

type PilotRequest = <Schema extends z.ZodType>(
  path: string,
  schema: Schema,
  options?: RequestOptions,
) => Promise<z.infer<Schema>>;

interface PilotContextValue {
  auth: SupabaseClient["auth"];
  storage: SupabaseClient["storage"];
  download: (path: string) => Promise<Blob>;
  session: Session | null;
  recoveryVerified: boolean;
  recoveryExpiresAt: number | null;
  clearRecovery: () => void;
  ready: boolean;
  authError: string;
  request: PilotRequest;
  revision: number;
  refresh: () => void;
  realtime: "connecting" | "connected" | "unavailable";
  matchedId: string;
  clearMatch: () => void;
  support?: string;
}

const PilotContext = createContext<PilotContextValue | null>(null);

export function PilotProvider({
  config,
  supabase,
  children,
}: {
  config: PilotConfig;
  supabase: SupabaseClient;
  children: ReactNode;
}) {
  const { locale } = useI18n();
  const localeRef = useRef(locale);
  useEffect(() => {
    localeRef.current = locale;
  }, [locale]);
  const [session, setSession] = useState<Session | null>(null);
  const [recoveryGrant, setRecoveryGrant] = useState<{
    accessToken: string;
    expiresAt: number;
  } | null>(null);
  const clearRecovery = useCallback(() => setRecoveryGrant(null), []);
  const [ready, setReady] = useState(false);
  const [authError, setAuthError] = useState("");
  const [revision, setRevision] = useState(0);
  const [realtime, setRealtime] =
    useState<PilotContextValue["realtime"]>("connecting");
  const [matchedId, setMatchedId] = useState("");
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const token = session?.access_token;
  const confirmed = Boolean(session?.user.email_confirmed_at);
  const recoveryVerified = Boolean(
    recoveryGrant && recoveryGrant.accessToken === token,
  );

  useEffect(() => {
    if (!recoveryGrant) return;
    const expire = () => {
      if (Date.now() >= recoveryGrant.expiresAt) clearRecovery();
    };
    const timer = window.setTimeout(
      expire,
      Math.max(0, recoveryGrant.expiresAt - Date.now()),
    );
    document.addEventListener("visibilitychange", expire);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", expire);
    };
  }, [clearRecovery, recoveryGrant]);

  useEffect(() => {
    let active = true;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, next) => {
      if (!active) return;
      setSession(next);
      setRecoveryGrant((current) => {
        if (event === "PASSWORD_RECOVERY" && next) {
          const deadline = Date.now() + 10 * 60_000;
          const expiresAt = Math.min(
            deadline,
            (next.expires_at ?? deadline / 1000) * 1000,
          );
          if (expiresAt <= Date.now()) return null;
          return {
            accessToken: next.access_token,
            expiresAt,
          };
        }
        return next && current?.accessToken === next.access_token
          ? current
          : null;
      });
      if (event === "PASSWORD_RECOVERY") setAuthError("");
    });
    void supabase.auth.getSession().then(({ error }) => {
      if (!active) return;
      setAuthError(
        error ? translate(localeRef.current, "auth.sessionCheckError") : "",
      );
      setReady(true);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  useEffect(() => {
    if (!token || !confirmed) return;
    const socket = io(config.api, {
      auth: { accessToken: token },
      transports: ["websocket", "polling"],
      tryAllTransports: true,
    });
    socket.on("connect", () => {
      setRealtime("connected");
      refresh();
    });
    socket.on("connect_error", () => setRealtime("unavailable"));
    socket.on("disconnect", () => {
      setRealtime("unavailable");
      refresh();
    });
    socket.on("matching.match.created", (data: { matchId: string }) => {
      if (typeof data?.matchId === "string") setMatchedId(data.matchId);
      refresh();
    });
    socket.on("matching.match.cancelled", (data: { matchIds: string[] }) => {
      setMatchedId((current) =>
        Array.isArray(data?.matchIds) && data.matchIds.includes(current)
          ? ""
          : current,
      );
      refresh();
    });
    for (const event of [
      "chat.message.created",
      "chat.message.deleted",
      "chat.conversation.read",
      "interaction.like.received",
    ])
      socket.on(event, refresh);
    function onVisible() {
      if (document.visibilityState === "visible") refresh();
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [config.api, confirmed, refresh, token]);

  const request: PilotRequest = useCallback(
    async (path, schema, options) => {
      const {
        data: { session: currentSession },
      } = await supabase.auth.getSession();
      const currentToken = currentSession?.access_token;
      if (!currentToken)
        throw new ApiError(
          401,
          translate(localeRef.current, "auth.signInAgainError"),
        );
      try {
        return await pilotRequest(
          config.api,
          currentToken,
          path,
          schema,
          options,
        );
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          const result = await supabase.auth.refreshSession();
          const renewedToken = result.data.session?.access_token;
          if (
            renewedToken &&
            renewedToken !== currentToken &&
            (!options?.method || options.method === "PUT")
          ) {
            return pilotRequest(
              config.api,
              renewedToken,
              path,
              schema,
              options,
            );
          }
          if (!renewedToken) {
            setAuthError(
              translate(localeRef.current, "auth.sessionExpiredError"),
            );
            await supabase.auth.signOut({ scope: "local" });
          }
        }
        throw error;
      }
    },
    [config.api, supabase],
  );

  return (
    <PilotContext.Provider
      value={{
        auth: supabase.auth,
        storage: supabase.storage,
        download: async (path) => {
          if (!token)
            throw new ApiError(
              401,
              translate(localeRef.current, "auth.signInAgainError"),
            );
          const response = await fetch(
            `${config.api.replace(/\/$/, "")}/api${path}`,
            {
              headers: { Authorization: `Bearer ${token}` },
              cache: "no-store",
            },
          );
          if (!response.ok)
            throw new ApiError(
              response.status,
              translate(localeRef.current, "admin.downloadReportError"),
            );
          return response.blob();
        },
        session,
        recoveryVerified,
        recoveryExpiresAt: recoveryGrant?.expiresAt ?? null,
        clearRecovery,
        ready,
        authError,
        request,
        revision,
        refresh,
        realtime,
        matchedId,
        clearMatch: () => setMatchedId(""),
        support: config.support,
      }}
    >
      {children}
    </PilotContext.Provider>
  );
}

export function usePilot() {
  const context = useContext(PilotContext);
  if (!context) throw new Error("PilotProvider is required");
  return context;
}
