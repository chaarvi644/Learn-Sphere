"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import type { Resource } from "./types";

/** Toggle a bookmark and refresh every list that shows bookmark state. */
export function useBookmarkToggle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (r: Resource) => {
      if (r.is_bookmarked) await api.delete(`/bookmarks/${r.id}`);
      else await api.post("/bookmarks", { resource_id: r.id });
    },
    onSuccess: () => {
      for (const key of ["search", "bookmarks", "resource", "collections", "dashboard", "recs"]) qc.invalidateQueries({ queryKey: [key] });
    },
  });
}

export const trackOpen = (r: Resource, signedIn: boolean) => {
  if (signedIn) api.post(`/resources/${r.id}/open`).catch(() => undefined);
};
