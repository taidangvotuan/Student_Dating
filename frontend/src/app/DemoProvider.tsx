import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useI18n } from "../i18n";
import { createInitialState } from "../mocks/data";
import { loadDemo, saveDemo } from "../services/storage";
import type { DemoState } from "../services/models";

interface DemoContextValue {
  state: DemoState;
  update: (change: (state: DemoState) => DemoState) => void;
  notice: string;
  notify: (message: string) => void;
  storageWarning: string;
}
const DemoContext = createContext<DemoContextValue | null>(null);
function boot() {
  try {
    return loadDemo(window.localStorage);
  } catch {
    return { state: createInitialState(), recovered: true };
  }
}
export function DemoProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [initial] = useState(boot);
  const [state, setState] = useState(initial.state);
  const current = useRef(initial.state);
  const [notice, notify] = useState(
    initial.recovered ? t("demo.recoveredNotice") : "",
  );
  const [storageWarning, setStorageWarning] = useState("");
  const update = useCallback(
    (change: (state: DemoState) => DemoState) => {
      const next = change(current.current);
      current.current = next;
      setState(next);
      let saved = false;
      try {
        saved = saveDemo(window.localStorage, next);
      } catch {
        /* localStorage can be disabled */
      }
      if (!saved) setStorageWarning(t("demo.storageWarning"));
    },
    [t],
  );
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => notify(""), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  return (
    <DemoContext.Provider
      value={{ state, update, notice, notify, storageWarning }}
    >
      {children}
    </DemoContext.Provider>
  );
}
export function useDemo() {
  const value = useContext(DemoContext);
  if (!value) throw new Error("DemoProvider is required");
  return value;
}
