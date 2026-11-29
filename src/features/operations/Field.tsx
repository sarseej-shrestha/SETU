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
  const [draft, setDraft] = useState("");
  const [ready, setReady] = useState(false);
  const [list, setList] = useState<Entry[]>([]);
  const [message, setMessage] = useState("");
  const busy = useRef(false);
  const sync = useCallback(
    async (force = false) => {
      if (busy.current) return;
      busy.current = true;
      try {
        await synchronize(db, scope, force);
        if (navigator.onLine) window.dispatchEvent(new Event("setu-sync"));
        setMessage("");
      } catch (e) {
        setMessage(String(e));
      } finally {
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
          setDraft(text);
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
    <section>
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
            await enqueue(scope, "submit_report", {
              description: draft,
              observed_at: null,
            });
            setDraft("");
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
              setDraft(e.target.value);
              void saveDraft(scope, e.target.value).catch((e) =>
                setMessage(String(e)),
              );
            }}
          />
        </label>
        <button disabled={!ready || !draft.trim()}>Queue report</button>
      </form>
      <button onClick={() => void sync(true)}>Synchronize now</button>
      <p role="status">{message}</p>
      <ul>
        {list.map((i) => (
          <li key={i.key}>
            {String(i.payload.description ?? i.payload.target)} ·{" "}
            <strong>{i.state}</strong> · {i.detail}
          </li>
        ))}
      </ul>
    </section>
  );
}
