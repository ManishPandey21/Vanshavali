import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../client";
import type { HomeOut, InvitationOut, ModulesOut, NotJoined, PeopleStats, PersonOut, ThumbnailsOut } from "../types";
import { peopleKeys } from "./people";

export function useFamilyHome(treeId: string) {
  return useQuery({ queryKey: ["tree", treeId, "home"], queryFn: () => api.get<HomeOut>(`/trees/${treeId}/home`) });
}

export function usePeopleStats(treeId: string) {
  return useQuery({ queryKey: ["tree", treeId, "people-stats"], queryFn: () => api.get<PeopleStats>(`/trees/${treeId}/people-stats`) });
}

/** Which optional sections hold something; the menu offers the others as things to start. */
export function useModules(treeId: string) {
  return useQuery({
    queryKey: ["tree", treeId, "modules"],
    queryFn: () => api.get<ModulesOut>(`/trees/${treeId}/modules`),
    staleTime: 60_000,
  });
}

export function useNotJoined(treeId: string, enabled: boolean) {
  return useQuery({ queryKey: ["tree", treeId, "not-joined"], queryFn: () => api.get<NotJoined[]>(`/trees/${treeId}/not-joined`), enabled });
}

export function useSetPortrait(treeId: string, personId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (documentId: string | null) => api.put<PersonOut>(`/trees/${treeId}/people/${personId}/portrait`, { document_id: documentId }),
    onSuccess: () => qc.invalidateQueries({ queryKey: peopleKeys.tree(treeId) }),
  });
}

export function useRenewInvitation(treeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, sendEmail }: { id: string; sendEmail: boolean }) =>
      api.post<InvitationOut>(`/trees/${treeId}/invitations/${id}/renew`, { send_email: sendEmail }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tree", treeId, "invitations"] }),
  });
}

// ---------------------------------------------------------------- thumbnails
type Waiting = { id: string; resolve: (url: string | null) => void; reject: (e: unknown) => void };
const queues = new Map<string, Waiting[]>();

/**
 * One request for all the small pictures a page needs, instead of one per person: ids asked for
 * within the same moment go together. A picture the reader may not open is `null`, not an error.
 */
function thumbnailUrl(treeId: string, id: string): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const queue = queues.get(treeId);
    if (queue) {
      queue.push({ id, resolve, reject });
      return;
    }
    const mine: Waiting[] = [{ id, resolve, reject }];
    queues.set(treeId, mine);
    setTimeout(() => {
      queues.delete(treeId);
      for (let i = 0; i < mine.length; i += 100) {
        const batch = mine.slice(i, i + 100);
        api
          .post<ThumbnailsOut>(`/trees/${treeId}/photo-thumbnails`, { document_ids: batch.map((w) => w.id) })
          .then((r) => batch.forEach((w) => w.resolve(r.urls?.[w.id] ?? null)))
          .catch((e: unknown) => batch.forEach((w) => w.reject(e)));
      }
    }, 10);
  });
}

/** A short-lived link to a photo's thumbnail, or null when there is none for this reader. */
export function useThumbnail(treeId: string, documentId: string | null | undefined) {
  return useQuery({
    queryKey: ["thumbnail", treeId, documentId],
    queryFn: () => thumbnailUrl(treeId, documentId!),
    enabled: !!documentId,
    staleTime: 200_000, // links last at most five minutes
    gcTime: 240_000,
    retry: false,
    // a photo just added gets its small copy a moment later
    refetchInterval: (q) => (q.state.data === null && q.state.dataUpdateCount < 4 ? 4000 : false),
  });
}
