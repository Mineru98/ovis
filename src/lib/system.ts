import { useEffect, useRef, useState } from "react";
import type { SystemReport } from "../../shared/system.ts";
import { LOCAL_MACHINE } from "../../shared/machines.ts";
import { ApiError, fetchSystem } from "./api.ts";
import { usePageVisible } from "./visibility.ts";

/** the pause between one answer and the next ask for a PC that is on screen; the server shares one reading between asks closer than 1.5 s */
export const SYSTEM_POLL_MS = 5000;
export const SYSTEM_ASK_TIMEOUT_MS = 4000;
export const SYSTEM_STALE_MS = 60_000;
/**
 * This PC cannot say, and asking again will not change that until its bridge does. A bridge from
 * before the route answers 404; one that has a browser token set refuses what its allowlist does
 * not know with 401 or 403. For the PC this browser talks to itself, 401 means signed out, which
 * is not a reason to stop asking.
 */
export function systemUnavailable(error: unknown, machineId: string): boolean {
  if (!(error instanceof ApiError)) return false;
  if (error.status === 404 || error.status === 405) return true;
  return machineId !== LOCAL_MACHINE && (error.status === 401 || error.status === 403);
}

export interface SystemState {
  report: SystemReport | null;
  unavailable: boolean;
}

const lastAnswers = new Map<string, { report: SystemReport; at: number }>();

/** Whether a PC has said its load on this page and, as far as we know, still can. */
export const hasSaidLoad = (machineId: string): boolean => lastAnswers.has(machineId);

/** `resume` starts from what the PC last said on this page, while that is not too old to show as now. */
export function useSystemStats(machineId: string, enabled: boolean, retryKey: string, resume = false): SystemState {
  const [first] = useState(() => {
    const last = resume ? lastAnswers.get(machineId) : undefined;
    return last !== undefined && Date.now() - last.at <= SYSTEM_STALE_MS ? last : null;
  });
  const [state, setState] = useState<SystemState>({ report: first?.report ?? null, unavailable: false });
  const visible = usePageVisible();
  const missing = useRef<string | null>(null);
  const answeredAt = useRef(first?.at ?? 0);

  useEffect(() => {
    if (!enabled || !visible || missing.current === retryKey) return;
    if (Date.now() - answeredAt.current > SYSTEM_STALE_MS) setState((last) => last.report === null ? last : { report: null, unavailable: false });
    const abort = new AbortController();
    let timer: number | undefined;
    const load = async () => {
      try {
        const report = await fetchSystem(machineId, AbortSignal.any([abort.signal, AbortSignal.timeout(SYSTEM_ASK_TIMEOUT_MS)]));
        if (abort.signal.aborted) return;
        missing.current = null;
        answeredAt.current = Date.now();
        lastAnswers.set(machineId, { report, at: answeredAt.current });
        setState({ report, unavailable: false });
      } catch (error) {
        if (abort.signal.aborted) return;
        if (systemUnavailable(error, machineId)) {
          missing.current = retryKey;
          lastAnswers.delete(machineId);
          setState({ report: null, unavailable: true });
          return;
        }
        if (Date.now() - answeredAt.current > SYSTEM_STALE_MS) setState((last) => last.report === null ? last : { report: null, unavailable: false });
      }
      timer = window.setTimeout(() => void load(), SYSTEM_POLL_MS);
    };
    void load();
    return () => { abort.abort(); window.clearTimeout(timer); };
  }, [machineId, enabled, visible, retryKey]);

  return state;
}
