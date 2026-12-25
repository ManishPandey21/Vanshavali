import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { DocumentOut, RecordPrivacyLevel, SharingOut, SharingUpdate } from "../../api/types";
import { ApiError, api } from "../../api/client";
import type { UploadInput } from "../../api/hooks/documents";
import { useMe } from "../../api/hooks/auth";
import { useBranches } from "../../api/hooks/family";
import { useMembers } from "../../api/hooks/trees";
import { useTreeCtx } from "../../lib/tree-context";
import { uploadErrorMessage } from "../documents/DocumentBits";
import { RECORD_AUDIENCES, VisibilitySharing, draftProblem, type SharingDraft } from "../privacy/VisibilitySharing";
import { useErrorMessage } from "../ui/feedback";

/** Large, comfortable controls (44px or more) for the memories screens. */
export const BIG = "min-h-12 !whitespace-normal px-4 !text-base";
export const FIELD = "min-h-12 text-base";
/** The shared person search box, enlarged to match. */
export const BIG_PICKER = "[&_input]:min-h-12 [&_input]:text-base [&_.label]:text-base [&_[role=option]]:min-h-11 [&_[role=option]]:text-base [&_button]:min-h-11 [&_button]:min-w-11";

/**
 * Who may see or hear a new memory (ADR-0027 §9): "Only me" when it is about someone, otherwise the
 * tree's own setting, until the person chooses. The server checks every choice again.
 */
export function useAudience(aboutSomeone: boolean) {
  const { tree, treeId } = useTreeCtx();
  const [chosen, setChosen] = useState<SharingDraft | null>(null);
  const treeDefault = tree.default_person_privacy as RecordPrivacyLevel;
  const draft: SharingDraft = chosen ?? {
    privacy_level: aboutSomeone || !RECORD_AUDIENCES.includes(treeDefault) ? "ONLY_ME" : treeDefault,
    audience_branch_id: null,
    allow_download: !aboutSomeone,
    members: [],
  };
  const selected = draft.privacy_level === "SELECTED_MEMBERS";
  const fields: Pick<UploadInput, "privacy_level" | "audience_branch_id" | "allow_download"> = {
    privacy_level: selected ? "ONLY_ME" : draft.privacy_level, // the chosen members are added right after the upload
    audience_branch_id: draft.privacy_level === "FAMILY_BRANCH" ? (draft.audience_branch_id ?? undefined) : undefined,
    allow_download: draft.allow_download,
  };
  /** Second step for "Selected members". If it fails the file stays with its owner only: safe. */
  const share = async (d: DocumentOut) => {
    if (!selected) return;
    const body: SharingUpdate = { privacy_level: "SELECTED_MEMBERS", allow_download: false, members: draft.members, confirm_wider: true };
    await api.put<SharingOut>(`/trees/${treeId}/documents/${d.id}/sharing`, body);
  };
  return { draft, setDraft: setChosen, problem: draftProblem(draft), fields, share };
}

export function AudienceChoice({ audience, showProblems }: { audience: ReturnType<typeof useAudience>; showProblems: boolean }) {
  const { treeId } = useTreeCtx();
  const members = useMembers(treeId);
  const branches = useBranches(treeId);
  const me = useMe();
  return (
    <div className="[&_.text-sm]:text-sm [&_label]:text-base [&_legend]:text-base">
      <VisibilitySharing
        value={audience.draft}
        onChange={audience.setDraft}
        members={members.data ?? []}
        branches={branches.data ?? []}
        ownMembershipId={members.data?.find((m) => m.user_id === me.data?.id)?.id ?? null}
        showProblems={showProblems}
      />
    </div>
  );
}

/** Plain words for why a memory was not saved. */
export function useUploadMessage() {
  const { t } = useTranslation();
  const general = useErrorMessage();
  return (e: unknown): string => {
    if (e instanceof ApiError && e.code === "privacy_too_open") return t("memories.tooOpen");
    return uploadErrorMessage(e, t) ?? general(e);
  };
}

export function Problem({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-base text-red-900">
      {children}
    </p>
  );
}

/** The browser asks before leaving while something would be lost. */
export function useLeaveWarning(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [active]);
}

/** A local object URL that is released when it is no longer shown. */
export function useObjectUrl(blob: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) return;
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => {
      URL.revokeObjectURL(u);
      setUrl(null);
    };
  }, [blob]);
  return url;
}
