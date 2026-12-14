import { openDB } from "idb";
import type { SupabaseClient } from "@supabase/supabase-js";

const storage = openDB("setu-field-v1", 1, {
  upgrade(db) {
    db.createObjectStore("snapshots");
    db.createObjectStore("drafts");
    const outbox = db.createObjectStore("outbox", { keyPath: "key" });
    outbox.createIndex("scope", "scope");
  },
});
export type Scope = { user: string; org: string; incident: string };
export const scopeKey = (s: Scope) =>
  JSON.stringify([s.user, s.org, s.incident]);
export type Entry = {
  key: string;
  scope: string;
  request: string;
  command:
    | "submit_report"
    | "report_assignment_progress"
    | "submit_observation"
    | "update_assignment";
  payload: Record<string, unknown>;
  state: "queued" | "sending" | "accepted" | "conflict" | "rejected";
  attempts: number;
  due: number;
  detail: string;
  receipt?: unknown;
};
export async function cacheSnapshot(key: string, data: unknown) {
  await (
    await storage
  ).put("snapshots", { saved: new Date().toISOString(), data }, key);
}
export async function snapshot<T>(
  key: string,
): Promise<{ saved: string; data: T } | undefined> {
  return (await storage).get("snapshots", key);
}
export async function saveDraft(s: Scope, value: string) {
  await (await storage).put("drafts", value, scopeKey(s));
}
export async function readDraft(s: Scope): Promise<string> {
  return (await (await storage).get("drafts", scopeKey(s))) ?? "";
}
export async function entries(s: Scope): Promise<Entry[]> {
  return (await storage).getAllFromIndex("outbox", "scope", scopeKey(s));
}
export async function enqueue(
  s: Scope,
  command: Entry["command"],
  payload: Entry["payload"],
) {
  const scope = scopeKey(s),
    request = crypto.randomUUID();
  const item: Entry = {
    scope,
    request,
    key: scope + request,
    command,
    payload: { ...payload, org: s.org, incident: s.incident, request },
    state: "queued",
    attempts: 0,
    due: 0,
    detail: "Stored on this device",
  };
  const tx = (await storage).transaction(["drafts", "outbox"], "readwrite");
  await tx.objectStore("outbox").add(item);
  if (command === "submit_report" || command === "submit_observation")
    await tx.objectStore("drafts").delete(scope);
  await tx.done;
}
export async function synchronize(
  db: SupabaseClient,
  s: Scope,
  force: boolean,
) {
  if (!navigator.onLine) return;
  const { data, error } = await db.auth.getUser();
  if (error || data.user?.id !== s.user)
    throw new Error("Sign in to synchronize. Queued work is saved.");
  const member = await db
    .from("memberships")
    .select("role")
    .eq("organization_id", s.org)
    .eq("user_id", s.user)
    .maybeSingle();
  if (member.error || !member.data)
    throw new Error(
      "Organization membership could not be verified. Queued work is saved.",
    );
  return synchronizeOutbox(s, force, (item) =>
    db.rpc(item.command, item.payload),
  );
}
export async function synchronizeOutbox(
  s: Scope,
  force: boolean,
  send: (
    item: Entry,
  ) => PromiseLike<{
    data: unknown;
    error: { message: string } | null;
    status: number;
  }>,
) {
  if (!navigator.onLine) return;
  const store = await storage;
  for (const item of await entries(s)) {
    if (
      !["queued", "sending"].includes(item.state) ||
      (!force && item.due > Date.now())
    )
      continue;
    const claim = store.transaction("outbox", "readwrite");
    const latest: Entry | undefined = await claim.store.get(item.key);
    if (!latest || !["queued", "sending"].includes(latest.state)) {
      await claim.done;
      continue;
    }
    item.state = "sending";
    item.attempts = latest.attempts + 1;
    await claim.store.put(item);
    await claim.done;
    const response = await send(item);
    if (!response.error) {
      item.state = "accepted";
      item.detail = "Accepted by server";
      item.receipt = response.data;
    } else {
      item.detail = response.error.message;
      if (
        [
          "payload_mismatch",
          "stale_revision",
          "resource_conflict",
          "invalid_transition",
          "observation_required",
        ].includes(item.detail)
      )
        item.state = "conflict";
      else if (
        response.status === 401 ||
        response.status === 0 ||
        response.status === 429 ||
        response.status >= 500
      ) {
        item.state = "queued";
        item.due =
          Date.now() + Math.min(300000, 1000 * 2 ** Math.min(item.attempts, 8));
      } else item.state = "rejected";
    }
    const tx = store.transaction("outbox", "readwrite");
    if ((await tx.store.get(item.key))?.state !== "accepted")
      await tx.store.put(item);
    await tx.done;
  }
}
