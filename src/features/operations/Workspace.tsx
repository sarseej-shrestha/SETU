import { BridgeMark, DeskIndex, ConnectionState } from "./Atlas";
import CorridorImport from "./CorridorImport";
import { csv, readCsv } from "./regionalInputs";
import Recovery from "./Recovery";
import Compare from "./Compare";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Field from "./Field";
import { cacheSnapshot, snapshot } from "./offline";
import SourceWatch from "./SourceWatch";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  createClient,
  type Session,
  type SupabaseClient,
} from "@supabase/supabase-js";
import type { Incident } from "../../../contracts/generated/operations.v1";
import { readOperationalRecord } from "../../lib/contracts/operational";
import "./workspace.css";

const queryClient = new QueryClient();
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const client = url && key ? createClient(url, key) : null;

function IncidentList({
  db,
  org,
  role,
  user,
}: {
  db: SupabaseClient;
  org: string;
  role: string;
  user: string;
}) {
  const [rows, setRows] = useState<
    (Incident & { closed_at?: string | null })[]
  >([]);
  const [message, setMessage] = useState("Loading incidents…");
  const [refresh, setRefresh] = useState(0);
  const [selected, setSelected] = useState(
    new URLSearchParams(location.search).get("incident") ?? "",
  );
  const chosen = selected ? rows.find((r) => r.id === selected) : rows[0];
  const scope = useMemo(
    () => (chosen ? { user, org, incident: chosen.id } : null),
    [user, org, chosen?.id],
  );
  useEffect(() => {
    const reload = () => setRefresh((n) => n + 1);
    window.addEventListener("setu-incidents", reload);
    return () => window.removeEventListener("setu-incidents", reload);
  }, []);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState({
    title: "",
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    mode: "live",
    request: crypto.randomUUID(),
  });
  useEffect(() => {
    let current = true;
    async function load() {
      const key = JSON.stringify([user, org, "incidents"]);
      if (!navigator.onLine) {
        const saved = await snapshot<Incident[]>(key);
        if (current) {
          setRows(saved?.data ?? []);
          setMessage(
            saved
              ? "Offline snapshot · " + saved.saved
              : "No downloaded incident snapshot.",
          );
        }
        return;
      }
      const { data, error } = await db
        .from("incidents")
        .select(
          "id,organization_id,title,timezone,revision,mode,closed_at:after_action->>closed_at",
        )
        .eq("organization_id", org)
        .order("created_at", { ascending: false });
      if (!current) return;
      if (error) {
        setMessage(error.message);
        return;
      }
      try {
        const items = (data ?? []).map(({ closed_at, ...row }) => {
          const record = readOperationalRecord({
            record: {
              ...row,
              incident_id: row.id,
              version: "setu.v1",
              kind: "incident",
            },
          });
          if (!("kind" in record) || record.kind !== "incident")
            throw new Error("Unexpected incident response");
          return { ...record, closed_at };
        });
        await cacheSnapshot(key, items);
        if (!current) return;
        setRows(items);
        setMessage(items.length ? "" : "No incidents in this organization.");
      } catch {
        setMessage("The server returned an invalid incident record.");
      }
    }
    void load();
    return () => {
      current = false;
    };
  }, [db, org, refresh, user]);
  const [variant, setVariant] = useState("A");
  const [resetId, setResetId] = useState(() => crypto.randomUUID());
  async function resetRegional() {
    setSaving(true);
    try {
      const { data, error } = await db.rpc("reset_robert_exercise", {
        org,
        request: resetId,
        variant,
        settings: readCsv(csv),
      });
      if (error) {
        setMessage(error.message);
        return;
      }
      setResetId(crypto.randomUUID());
      setSelected(data.id);
      setRefresh((n) => n + 1);
    } finally {
      setSaving(false);
    }
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const { error } = await db.rpc("create_incident", { org, ...draft });
      if (error) {
        setMessage(error.message);
        return;
      }
      setDraft({ ...draft, title: "", request: crypto.randomUUID() });
      setRefresh((n) => n + 1);
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <div className="incident-picker" id="case-index">
        {rows.length > 0 && (
          <label>
            Active incident
            <select
              aria-label="Active incident"
              value={chosen?.id ?? ""}
              onChange={(e) => setSelected(e.target.value)}
            >
              {!chosen && (
                <option value="">Select an available incident</option>
              )}
              {rows.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title} · {r.id.slice(0, 8)} {r.closed_at ? "· closed" : ""}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <p role="status">{message}</p>
      {selected && !chosen && rows.length > 0 && (
        <p role="status">
          The selected incident is unavailable in this organization.
        </p>
      )}
      {chosen && scope && (
        <>
          <header className="case-title">
            <span className="atlas-label">{chosen.mode} / incident record</span>
            <h1>{chosen.title}</h1>
            <div className="case-meta">
              <span>{chosen.timezone}</span>
              <span>{chosen.closed_at ? "Closed" : "Open incident"}</span>
              <a
                href={`?incident=${chosen.id}${new URLSearchParams(location.search).get("planner") === "local" ? "&planner=local" : ""}`}
              >
                Link to active incident
              </a>
            </div>
          </header>
          {!chosen.closed_at && role === "field" && (
            <Field coordinator={false} key={chosen.id} db={db} scope={scope} />
          )}
          {chosen.closed_at ? (
            <Recovery
              key={chosen.id}
              db={db}
              scope={scope}
              coordinator={false}
              closureBlockers={[]}
              revision={chosen.revision}
            />
          ) : (
            <Compare
              key={"compare-" + chosen.id}
              db={db}
              scope={scope}
              coordinator={role === "coordinator"}
            />
          )}
          {!chosen.closed_at && role === "coordinator" && (
            <Field
              coordinator={role === "coordinator"}
              key={chosen.id}
              db={db}
              scope={scope}
            />
          )}
        </>
      )}
      <section id="exercise-setup" hidden={role !== "coordinator"}>
        <h2>Incident setup</h2>
        {role === "coordinator" && (
          <CorridorImport
            key={org}
            db={db}
            org={org}
            onSaved={(id) => {
              setSelected(id);
              setRefresh((n) => n + 1);
            }}
          />
        )}
        {role === "coordinator" && (
          <details>
            <summary>Start a fresh regional exercise</summary>
            <p>
              Create a new Robert exercise incident with the frozen setup.
              Previous assignments and study records remain available.
            </p>
            <label>
              Matched exercise variant
              <select
                value={variant}
                onChange={(e) => {
                  setVariant(e.target.value);
                  setResetId(crypto.randomUUID());
                }}
              >
                <option>A</option>
                <option>B</option>
              </select>
            </label>
            <button
              disabled={saving || !navigator.onLine}
              onClick={() => void resetRegional()}
            >
              Create fresh Robert exercise
            </button>
          </details>
        )}
        {role === "coordinator" && (
          <details>
            <summary>Create incident</summary>
            <form onSubmit={save}>
              <fieldset disabled={saving}>
                <legend>Create incident</legend>
                <label>
                  Title
                  <input
                    required
                    maxLength={200}
                    value={draft.title}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        title: e.target.value,
                        request: crypto.randomUUID(),
                      })
                    }
                  />
                </label>
                <label>
                  Incident timezone
                  <input
                    required
                    value={draft.timezone}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        timezone: e.target.value,
                        request: crypto.randomUUID(),
                      })
                    }
                  />
                </label>
                <label>
                  Data mode
                  <select
                    value={draft.mode}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        mode: e.target.value,
                        request: crypto.randomUUID(),
                      })
                    }
                  >
                    {["live", "historical", "exercise"].map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </label>
                <button>Create incident</button>
              </fieldset>
            </form>
          </details>
        )}
      </section>
    </>
  );
}

function Organizations({ db, user }: { db: SupabaseClient; user: string }) {
  const [memberships, setMemberships] = useState<
    { organization_id: string; role: string; organizations: { name: string } }[]
  >([]);
  const [selected, setSelected] = useState("");
  const [message, setMessage] = useState("Loading memberships…");
  useEffect(() => {
    let active = true;
    const key = JSON.stringify([user, "memberships"]);
    if (!navigator.onLine) {
      void snapshot<typeof memberships>(key).then((saved) => {
        if (active) {
          setMemberships(saved?.data ?? []);
          setSelected(saved?.data[0]?.organization_id ?? "");
          setMessage(
            saved
              ? "Offline membership snapshot · " + saved.saved
              : "No downloaded memberships.",
          );
        }
      });
      return () => {
        active = false;
      };
    }
    void db
      .from("memberships")
      .select("organization_id,role,organizations(name)")
      .eq("user_id", user)
      .order("organization_id")
      .overrideTypes<typeof memberships, { merge: false }>()
      .then(({ data, error }) => {
        if (!active) return;
        if (!error) void cacheSnapshot(key, data ?? []);
        setMemberships(data ?? []);
        setSelected(data?.[0]?.organization_id ?? "");
        setMessage(
          error?.message ??
            (data?.length
              ? ""
              : "Your account has no organization membership."),
        );
      });
    return () => {
      active = false;
    };
  }, [user, db]);
  return (
    <>
      {message && <p role="status">{message}</p>}
      <div className="desk-grid">
        <aside className="desk-index">
          {memberships.length > 0 && (
            <label>
              Organization
              <select
                aria-label="Organization"
                value={selected}
                onChange={(e) => setSelected(e.target.value)}
              >
                {memberships.map((m) => (
                  <option key={m.organization_id} value={m.organization_id}>
                    {m.organizations.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <DeskIndex />
        </aside>
        <div className="desk-content">
          {selected && (
            <IncidentList
              key={selected}
              user={user}
              db={db}
              org={selected}
              role={
                memberships.find((m) => m.organization_id === selected)!.role
              }
            />
          )}
          <div id="source-watch">
            {" "}
            {selected && (
              <SourceWatch
                coordinator={
                  memberships.find((m) => m.organization_id === selected)
                    ?.role === "coordinator"
                }
                key={"watch-" + selected}
                db={db}
                org={selected}
              />
            )}
          </div>
        </div>
      </div>
    </>
  );
}

export default function Workspace() {
  const [session, setSession] = useState<Session | null>(null);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!client) return;
    const { data } = client.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setMessage("");
    });
    return () => data.subscription.unsubscribe();
  }, []);
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const result = await client!.auth.signInWithPassword({
      email: String(f.get("email")),
      password: String(f.get("password")),
    });
    if (result.error) setMessage(result.error.message);
  }
  return (
    <QueryClientProvider client={queryClient}>
      <main className="operations-workspace">
        <header className="atlas-mast">
          <div className="mast-brand">
            <BridgeMark />
            <b>SETU</b>
            <span>Operations desk</span>
          </div>
          <div className="mast-links">
            {session && <ConnectionState />}
            <a href="/">Exercise dashboard</a>
            {session && (
              <button
                onClick={async () => {
                  const { error } = await client!.auth.signOut();
                  if (error) setMessage(error.message);
                }}
              >
                Sign out
              </button>
            )}
          </div>
        </header>
        {!client ? (
          <p role="status">
            Incident storage is unavailable. Configure the Supabase URL and
            public key for this deployment.
          </p>
        ) : session ? (
          <>
            <Organizations
              key={session.user.id}
              db={client}
              user={session.user.id}
            />
          </>
        ) : (
          <form className="atlas-login" onSubmit={login}>
            <span className="atlas-label">Account access</span>
            <h1>Open your operations desk</h1>
            <label>
              Email
              <input
                autoComplete="username"
                type="email"
                name="email"
                required
              />
            </label>
            <label>
              Password
              <input
                autoComplete="current-password"
                type="password"
                name="password"
                required
              />
            </label>
            <button>Sign in</button>
          </form>
        )}
        {message && <p role="alert">{message}</p>}
        <footer className="atlas-footer">
          SETU · Sarseej Shrestha and Raman · Southeastern Louisiana University
        </footer>
      </main>
    </QueryClientProvider>
  );
}
