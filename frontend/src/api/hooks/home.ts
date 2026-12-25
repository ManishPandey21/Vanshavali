import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../client";
import type { HomeOut, InvitationOut, ModulesOut, NotJoined, PeopleStats, PersonContext, PersonOut, StartPerson, ThumbnailsOut } from "../types";
import { peopleKeys } from "./people";

export const homeQuery = (treeId: string) => queryOptions({ queryKey: ["tree", treeId, "home"], queryFn: () => api.get<HomeOut>(`/trees/${treeId}/home`) });

export function useFamilyHome(treeId: string) {
  return useQuery(homeQuery(treeId));
}

export function usePeopleStats(treeId: string) {
  return useQuery({ queryKey: ["tree", treeId, "people-stats"], queryFn: () => api.get<PeopleStats>(`/trees/${treeId}/people-stats`) });
}

/** Which optional sections hold something; the menu offers the others as things to start. */
export const modulesQuery = (treeId: string) =>
  queryOptions({
    queryKey: ["tree", treeId, "modules"],
    queryFn: () => api.get<ModulesOut>(`/trees/${treeId}/modules`),
    staleTime: 60_000,
  });

export function useModules(treeId: string) {
  return useQuery(modulesQuery(treeId));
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

// ---------------------------------------------------------------- who someone is
type Asked = { id: string; resolve: (c: PersonContext | null) => void; reject: (e: unknown) => void };
const contextQueues = new Map<string, Asked[]>();

/** One request for everyone a page asks about in the same moment, like the thumbnails above. */
function personContext(treeId: string, id: string, lang: string): Promise<PersonContext | null> {
  return new Promise((resolve, reject) => {
    const key = `${treeId}:${lang}`;
    const queue = contextQueues.get(key);
    if (queue) {
      queue.push({ id, resolve, reject });
      return;
    }
    const mine: Asked[] = [{ id, resolve, reject }];
    contextQueues.set(key, mine);
    setTimeout(() => {
      contextQueues.delete(key);
      for (let i = 0; i < mine.length; i += 60) {
        const batch = mine.slice(i, i + 60);
        api
          .post<PersonContext[]>(`/trees/${treeId}/people-context`, { person_ids: batch.map((w) => w.id), lang })
          .then((r) => batch.forEach((w) => w.resolve(r.find((c) => c.person_id === w.id) ?? null)))
          .catch((e: unknown) => batch.forEach((w) => w.reject(e)));
      }
    }, 10);
  });
}

/** Parents, partner, place and relation to the reader (ADR-0050); null when there is nothing to say. */
export function usePersonContext(treeId: string, personId: string | null | undefined, lang: string) {
  return useQuery({
    queryKey: ["tree", treeId, "context", lang, personId],
    queryFn: () => personContext(treeId, personId!, lang),
    enabled: !!treeId && !!personId,
    staleTime: 300_000,
    retry: false,
  });
}

/** Whose family the tree opens on when the address names nobody; for the poster, who gives the fullest sheet. */
export function useStartPerson(treeId: string, enabled = true, forPoster = false) {
  return useQuery({
    queryKey: ["tree", treeId, "start-person", forPoster],
    queryFn: () => api.get<StartPerson>(`/trees/${treeId}/start-person`, { for_poster: forPoster || undefined }),
    enabled,
  });
}
