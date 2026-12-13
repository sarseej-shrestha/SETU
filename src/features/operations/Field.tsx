import { useEffect, useState, useCallback, useRef } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  enqueue,
  entries,
  readDraft,
  saveDraft,
  synchronize,
  type Entry,
  type Scope,
} from "./offline";
import Assignments from "./Assignments";
export default function Field({
  coordinator,
  db,
  scope,
}: {
  coordinator: boolean;
  db: SupabaseClient;
  scope: Scope;
}) {
  const empty = {
    description: "",
    place: "",
    latitude: "",
    longitude: "",
    observed: "",
    reference: "",
    conflict: "",
  };
  const [form, setForm] = useState(empty);
  const draft = form.description;
  function change(key: keyof typeof form, value: string) {
    const next = { ...form, [key]: value };
    setForm(next);
    void saveDraft(scope, JSON.stringify({ version: 2, form: next })).catch(
      (e) => setMessage(String(e)),
    );
  }
  const [ready, setReady] = useState(false);
  const [list, setList] = useState<Entry[]>([]);
  const [message, setMessage] = useState("");
  const busy = useRef(false);
  const [syncing, setSyncing] = useState(false);
  const sync = useCallback(
    async (force = false) => {
      if (busy.current) return;
      busy.current = true;
      setSyncing(true);
      try {
        await synchronize(db, scope, force);
        if (navigator.onLine) window.dispatchEvent(new Event("setu-sync"));
        setMessage("");
      } catch (e) {
        setMessage(String(e));
      } finally {
        setSyncing(false);
        busy.current = false;
        setList(await entries(scope));
      }
    },
    [db, scope],
  );
  useEffect(() => {
    let current = true;
    void Promise.all([readDraft(scope), entries(scope)]).then(
      ([text, items]) => {
        if (current) {
          let saved = { ...empty, description: text };
          try {
            const value = JSON.parse(text);
            if (
              value?.version === 2 &&
              typeof value.form?.description === "string"
            )
              saved = { ...empty, ...value.form };
          } catch {
            /* Legacy plain text draft. */
          }
          setForm(saved);
          setReady(true);
          setList(items);
        }
      },
    );
    const resume = () => {
      if (document.visibilityState === "visible") void sync();
    };
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    const timer = setInterval(resume, 30000);
    void sync();
    return () => {
      current = false;
      clearInterval(timer);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [scope, sync]);
  return (
    <section id="incident-field">
      <Assignments
        db={db}
        scope={scope}
        coordinator={coordinator}
        onQueued={() => {
          void entries(scope).then(setList);
          void sync(true);
        }}
      />
      <h3>Field reports</h3>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!draft.trim()) return;
          setReady(false);
          try {
            if (Boolean(form.latitude) !== Boolean(form.longitude))
              throw Error("Enter both coordinates or leave both unknown.");
            await enqueue(scope, "submit_observation", {
              description: draft,
              observed_at: form.observed
                ? new Date(form.observed).toISOString()
                : null,
              place: form.place || null,
              latitude: form.latitude ? Number(form.latitude) : null,
              longitude: form.longitude ? Number(form.longitude) : null,
              reference: form.reference || null,
              conflicts_with: form.conflict || null,
            });
            setForm(empty);
            setList(await entries(scope));
            void sync(true);
          } catch (e) {
            setMessage(String(e));
          } finally {
            setReady(true);
          }
        }}
      >
        <label>
          Field observation
          <textarea
            required
            maxLength={8000}
            disabled={!ready}
            value={draft}
            onChange={(e) => {
              change("description", e.target.value);
            }}
          />
        </label>
        <details>
          <summary>Observation location, time and evidence</summary>
          <label>
            Place or asset
            <input
              maxLength={180}
              value={form.place}
              onChange={(e) => change("place", e.target.value)}
            />
          </label>
          <label>
            Observed time (device timezone)
            <input
              type="datetime-local"
              value={form.observed}
              onChange={(e) => change("observed", e.target.value)}
            />
          </label>
          <label>
            Latitude
            <input
              type="number"
              step="any"
              min="-90"
              max="90"
              value={form.latitude}
              onChange={(e) => change("latitude", e.target.value)}
            />
          </label>
          <label>
            Longitude
            <input
              type="number"
              step="any"
              min="-180"
              max="180"
              value={form.longitude}
              onChange={(e) => change("longitude", e.target.value)}
            />
          </label>
          <label>
            Supporting evidence reference
            <input
              maxLength={500}
              value={form.reference}
              onChange={(e) => change("reference", e.target.value)}
            />
          </label>
          <label>
            Conflicting report ID (from timeline)
            <input
              pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
              value={form.conflict}
              onChange={(e) => change("conflict", e.target.value)}
            />
          </label>
        </details>
        <button disabled={!ready || !draft.trim()}>Queue report</button>
      </form>
      <p>
        Queued is saved on this device. Sending awaits a receipt. Accepted means
        the server received the report. The commander reviews it in the evidence
        timeline. For a conflict or rejection, read the reason before submitting
        a correction.
      </p>
      <button disabled={syncing} onClick={() => void sync(true)}>
        Synchronize now
      </button>
      <p role="status">
        {syncing && navigator.onLine
          ? "Synchronizing with the server…"
          : message}
      </p>
      <ul>
        {list.map((i) => (
          <li key={i.key}>
            {String(
              i.payload.description ?? i.payload.note ?? i.payload.target,
            )}{" "}
            ·{" "}
            <strong className="queue-state" data-state={i.state}>
              {i.state}
            </strong>{" "}
            · {i.detail}
          </li>
        ))}
      </ul>
    </section>
  );
}
