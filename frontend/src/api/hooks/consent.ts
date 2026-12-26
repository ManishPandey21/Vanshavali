import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../client";
import type {
  ConsentGiven,
  FamilyPermissionRow,
  GuardianAnswer,
  GuardianConsentIn,
  GuardianLink,
  GuardianPreview,
  GuardianStatus,
  Message,
  MyConsents,
  NoticeOut,
  OptionalPurpose,
} from "../types";
import { authKeys } from "./auth";

/** An account's own consents and guardians' consents for children (ADR-0051). The server owns every word. */
const keys = {
  mine: ["me", "consents"] as const,
  guardian: (t: string, p: string) => ["tree", t, "person", p, "guardian"] as const,
  family: (t: string) => ["tree", t, "family-permissions"] as const,
  link: (token: string) => ["guardian-link", token] as const,
};

export function useNotice(lang: string) {
  const short = lang.split("-")[0] ?? "en";
  return useQuery({ queryKey: ["consent-notice", short] as const, queryFn: () => api.get<NoticeOut>("/consent-notice", { lang: short }), staleTime: Infinity });
}

export function useMyConsents(enabled = true) {
  return useQuery({ queryKey: keys.mine, queryFn: () => api.get<MyConsents>("/me/consents"), enabled });
}

/** What a person allows decides what every page shows, so everything but the wording is read afresh. */
function useConsentChange<V>(mutationFn: (v: V) => Promise<MyConsents>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (mine) => {
      qc.setQueryData(keys.mine, mine);
      void qc.invalidateQueries({ queryKey: ["tree"] });
      return qc.invalidateQueries({ queryKey: authKeys.me });
    },
  });
}

export const useGiveConsent = () => useConsentChange((body: ConsentGiven) => api.post<MyConsents>("/me/consents", body));

export const useSetPermission = () =>
  useConsentChange(({ purpose, notice, allow }: { purpose: OptionalPurpose; notice: NoticeOut; allow: boolean }) =>
    api.put<MyConsents>(`/me/consents/${purpose}`, { version: notice.version, language: notice.language, allow }),
  );

export const useWithdrawConsentAll = () => useConsentChange((_: void) => api.post<MyConsents>("/me/consents/withdraw"));

export const useWithdrawTreeStatement = () =>
  useConsentChange(async (treeId: string) => {
    await api.post(`/trees/${treeId}/attestation/withdraw`);
    return api.get<MyConsents>("/me/consents");
  });

export const useWithdrawChildConsent = () =>
  useConsentChange(async ({ treeId, id }: { treeId: string; id: string }) => {
    await api.post<Message>(`/me/child-consents/${treeId}/${id}/withdraw`);
    return api.get<MyConsents>("/me/consents");
  });

export function useGuardianStatus(treeId: string, personId: string, enabled: boolean) {
  return useQuery({ queryKey: keys.guardian(treeId, personId), queryFn: () => api.get<GuardianStatus>(`/trees/${treeId}/people/${personId}/guardian-consent`), enabled });
}

export function useGiveGuardianConsent(treeId: string, personId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: GuardianConsentIn) => api.post<GuardianAnswer>(`/trees/${treeId}/people/${personId}/guardian-consent`, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.mine });
      return qc.invalidateQueries({ queryKey: ["tree", treeId] });
    },
  });
}

export function useAskGuardian(treeId: string, personId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<GuardianLink>(`/trees/${treeId}/people/${personId}/guardian-links`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.family(treeId) });
      return qc.invalidateQueries({ queryKey: keys.guardian(treeId, personId) });
    },
  });
}

export function useFamilyPermissions(treeId: string, enabled: boolean) {
  return useQuery({ queryKey: keys.family(treeId), queryFn: () => api.get<FamilyPermissionRow[]>(`/trees/${treeId}/family-permissions`), enabled });
}

export function useGuardianLink(token: string, enabled: boolean) {
  return useQuery({ queryKey: keys.link(token), queryFn: () => api.get<GuardianPreview>(`/guardian-links/${encodeURIComponent(token)}`), enabled: enabled && !!token, retry: false });
}

export function useAcceptGuardianLink(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: GuardianConsentIn) => api.post<GuardianAnswer>(`/guardian-links/${encodeURIComponent(token)}/accept`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.link(token) }),
  });
}
