import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiRequest } from "../client";
import type { AnswerIn, Message, PublicQuestionOut, QuestionCreated, QuestionIn, QuestionOut, QuestionSuggestion } from "../types";

interface QuestionPage {
  items: QuestionOut[];
  next_cursor?: string | null;
}

export const questionKeys = {
  all: (t: string) => ["tree", t, "questions"] as const,
  list: (t: string, personId?: string) => ["tree", t, "questions", "list", personId ?? ""] as const,
  suggestions: (t: string, lang: string) => ["tree", t, "questions", "suggestions", lang] as const,
};

/** Questions the user has sent (all of them, for tree admins); undecided answers come first. */
export function useQuestions(treeId: string, personId?: string) {
  return useQuery({
    queryKey: questionKeys.list(treeId, personId),
    queryFn: () => api.get<QuestionPage>(`/trees/${treeId}/questions`, { person_id: personId, limit: 100 }).then((p) => p.items),
  });
}

export function useSuggestedQuestions(treeId: string, lang: string) {
  return useQuery({
    queryKey: questionKeys.suggestions(treeId, lang),
    queryFn: () => api.get<QuestionSuggestion[]>(`/trees/${treeId}/questions/suggestions`, { limit: 10, lang }),
    staleTime: 60_000,
  });
}

export function useAskQuestion(treeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: QuestionIn) => api.post<QuestionCreated>(`/trees/${treeId}/questions`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: questionKeys.all(treeId) }),
  });
}

/** A fresh link for the same question; the old one stops working. */
export function useAskAgain(treeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<QuestionCreated>(`/trees/${treeId}/questions/${id}/ask-again`, {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: questionKeys.all(treeId) }),
  });
}

/** Accepting writes to the person (or sends a proposal), so everything shown for the tree is refreshed. */
export function useDecideAnswer(treeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, accept }: { id: string; accept: boolean }) =>
      api.post<QuestionOut>(`/trees/${treeId}/questions/${id}/${accept ? "accept" : "dismiss"}`, {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tree", treeId] }),
  });
}

export function useRevokeQuestion(treeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del<Message>(`/trees/${treeId}/questions/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: questionKeys.all(treeId) }),
  });
}

/** The link holder's view. The token goes in the body, so it is never part of a request URL. */
export function usePublicQuestion(token: string) {
  return useQuery({
    queryKey: ["family-question", token],
    queryFn: () => apiRequest<PublicQuestionOut>("/family-questions/open", { method: "POST", body: { token }, skipAuthRedirect: true }),
    enabled: !!token,
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
}

export function useAnswerQuestion() {
  return useMutation({
    mutationFn: (body: AnswerIn) => apiRequest<Message>("/family-questions/answer", { method: "POST", body, skipAuthRedirect: true }),
  });
}
