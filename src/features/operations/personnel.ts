import { useQuery } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Scope } from "./offline";
export function usePersonnel(
  db: SupabaseClient,
  scope: Scope,
  coordinator: boolean,
) {
  return useQuery({
    queryKey: ["field-personnel", scope.user, scope.org],
    enabled: coordinator,
    queryFn: async () => {
      const { data, error } = await db.rpc("field_personnel", {
        org: scope.org,
      });
      if (error)
        throw Error("Field personnel unavailable. Refresh while online.");
      return data as { id: string; label: string }[];
    },
  });
}
