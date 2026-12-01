/**
 * api.js - the ONLY place that talks to the backend.
 * Every URL is process.env.REACT_APP_BACKEND_URL + "/api/...".
 */
import { useCallback, useEffect, useState } from "react";

const BASE = (process.env.REACT_APP_BACKEND_URL || "").replace(/\/+$/, "");
export const API = BASE + "/api";

const UNREACHABLE =
  "Cannot reach the CastVision server. Please check that the backend is running and try again.";

/** Core request helper: turns every failure into an Error with a friendly message. */
async function request(path, options) {
  let res;
  try {
    res = await fetch(API + path, options);
  } catch (err) {
    throw new Error(UNREACHABLE); // network error / backend down
  }
  if (!res.ok) {
    let message = "The server returned an error (" + res.status + "). Please try again.";
    try {
      const body = await res.json();
      if (body && typeof body.detail === "string") message = body.detail; // our clear 400 messages
    } catch (err) {
      /* response was not JSON: keep the generic message */
    }
    throw new Error(message);
  }
  try {
    return await res.json();
  } catch (err) {
    throw new Error("The server sent an unexpected response. Please try again.");
  }
}

export const apiGet = (path) => request(path);
export const apiPost = (path, formData) => request(path, { method: "POST", body: formData });

/**
 * useFetch(path): loads a GET endpoint and gives { data, loading, error, reload }.
 * The try/catch lives inside apiGet/useFetch so every page gets a loading + error state.
 */
export function useFetch(path) {
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ data: s.data, loading: true, error: null }));
    (async () => {
      try {
        const data = await apiGet(path);
        if (!cancelled) setState({ data, loading: false, error: null });
      } catch (err) {
        if (!cancelled) setState({ data: null, loading: false, error: err.message });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [path, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, reload };
}
