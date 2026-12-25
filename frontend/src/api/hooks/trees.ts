import { queryOptions, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../client";
import type {
  AuditEventOut,
  ClaimOut,
  InvitationCreate,
  InvitationOut,
  InvitationPreview,
  MemberOut,
  MemberUpdate,
  Message,
  NominationCreate,
  NominationOut,
  Page,
  TreeOut,
  TreeUpdate,
} from "../types";

export const treeKeys = {
  all: ["trees"] as const,
  detail: (t: string) => ["tree", t] as const,
  members: (t: string) => ["tree", t, "members"] as const,
  invitations: (t: string) => ["tree", t, "invitations"] as const,
  audit: (t: string, action?: string) => ["tree", t, "audit", action ?? ""] as const,
  claims: (t: string) => ["tree", t, "claims"] as const,
  nominations: (t: string) => ["tree", t, "admin-nominations"] as const,
};

export function useTrees() {
  return useQuery({ queryKey: treeKeys.all, queryFn: () => api.get<TreeOut[]>("/trees") });
}

export const treeQuery = (treeId: string) => queryOptions({ queryKey: treeKeys.detail(treeId), queryFn: () => api.get<TreeOut>(`/trees/${treeId}`) });

export function useTree(treeId: string | undefined) {
  return useQuery({ ...treeQuery(treeId ?? ""), enabled: !!treeId });
}

export function useCreateTree() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; description?: string | null }) => api.post<TreeOut>("/trees", body),
    onSuccess: (tree) => {
      qc.setQueryData(treeKeys.detail(tree.id), tree);
      return qc.invalidateQueries({ queryKey: treeKeys.all });
    },
  });
}

export function useUpdateTree(treeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: TreeUpdate) => api.patch<TreeOut>(`/trees/${treeId}`, body),
    onSuccess: (tree) => {
      qc.setQueryData(treeKeys.detail(treeId), tree);
      qc.invalidateQueries({ queryKey: treeKeys.all });
    },
  });
}

export function useMembers(treeId: string) {
  return useQuery({
    queryKey: treeKeys.members(treeId),
    queryFn: () => api.get<MemberOut[]>(`/trees/${treeId}/members`),
  });
}

export function useUpdateMember(treeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: MemberUpdate }) =>
      api.patch<MemberOut>(`/trees/${treeId}/members/${id}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: treeKeys.members(treeId) }),
  });
}

export function useRemoveMember(treeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del<Message>(`/trees/${treeId}/members/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: treeKeys.members(treeId) }),
  });
}

export function useInvitations(treeId: string, enabled = true) {
  return useQuery({
    queryKey: treeKeys.invitations(treeId),
    queryFn: () => api.get<InvitationOut[]>(`/trees/${treeId}/invitations`),
    enabled,
  });
}

export function useCreateInvitation(treeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: InvitationCreate) => api.post<InvitationOut>(`/trees/${treeId}/invitations`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: treeKeys.invitations(treeId) }),
  });
}

export function useRevokeInvitation(treeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del<Message>(`/trees/${treeId}/invitations/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: treeKeys.invitations(treeId) }),
  });
}

export function useInvitationPreview(token: string, enabled: boolean) {
  return useQuery({
    queryKey: ["invitation", token],
    queryFn: () => api.get<InvitationPreview>(`/invitations/${encodeURIComponent(token)}`),
    enabled,
    retry: false,
  });
}

export function useAcceptInvitation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (token: string) => api.post<TreeOut>(`/invitations/${encodeURIComponent(token)}/accept`),
    onSuccess: () => qc.invalidateQueries({ queryKey: treeKeys.all }),
  });
}

export function useAudit(treeId: string, action?: string) {
  return useInfiniteQuery({
    queryKey: treeKeys.audit(treeId, action),
    queryFn: ({ pageParam }) =>
      api.get<Page<AuditEventOut>>(`/trees/${treeId}/audit`, { cursor: pageParam, limit: 50, action }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
}

export function useClaims(treeId: string) {
  return useQuery({
    queryKey: treeKeys.claims(treeId),
    queryFn: () => api.get<ClaimOut[]>(`/trees/${treeId}/claims`),
  });
}

export function useReviewClaim(treeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, approve, note }: { id: string; approve: boolean; note?: string }) =>
      api.post<ClaimOut>(`/trees/${treeId}/claims/${id}/${approve ? "approve" : "reject"}`, { note: note || null }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: treeKeys.claims(treeId) });
      qc.invalidateQueries({ queryKey: ["tree", treeId, "person"] });
    },
  });
}

// ---- Family Admin nominations (ADR-0006 amendment of 9 Nov 2026) ----
export function useAdminNominations(treeId: string) {
  return useQuery({
    queryKey: treeKeys.nominations(treeId),
    queryFn: () => api.get<NominationOut[]>(`/trees/${treeId}/admin-nominations`),
  });
}

export function useCreateNomination(treeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: NominationCreate) => api.post<NominationOut>(`/trees/${treeId}/admin-nominations`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: treeKeys.nominations(treeId) }),
  });
}

export type NominationStep = "accept" | "decline" | "approve" | "reject" | "withdraw";

export function useNominationStep(treeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, step, clearBranch }: { id: string; step: NominationStep; clearBranch?: boolean }) =>
      api.post<NominationOut>(`/trees/${treeId}/admin-nominations/${id}/${step}`, step === "approve" ? { clear_branch: !!clearBranch } : {}),
    onSuccess: (_d, { step }) => {
      void qc.invalidateQueries({ queryKey: treeKeys.nominations(treeId) });
      // approval changes the nominee's roles; the caller's own roles may have changed too
      if (step === "approve" || step === "accept") {
        void qc.invalidateQueries({ queryKey: treeKeys.members(treeId) });
        void qc.invalidateQueries({ queryKey: treeKeys.detail(treeId) });
      }
    },
  });
}
