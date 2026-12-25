import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../client";
import type { CalendarOut, CalendarSettingsIn, CalendarSettingsOut, ConvertIn, ConvertOut, FeedOut } from "../types";

/** Family calendar (ADR-0022): settings, the calendar, conversion suggestions and the feed. */
const keys = {
  settings: (treeId: string, lang: string) => ["tree", treeId, "calendar-settings", lang] as const,
  calendar: (treeId: string, from: string, to: string, lang: string) => ["tree", treeId, "calendar", from, to, lang] as const,
  feed: (treeId: string) => ["tree", treeId, "calendar-feed"] as const,
};

/** City, convention and tithi names come in the language of the page (audit item 58). */
function useLang() {
  const { i18n } = useTranslation();
  return i18n.language.startsWith("hi") ? "hi" : "en";
}

export function useCalendarSettings(treeId: string | null) {
  const lang = useLang();
  return useQuery({
    queryKey: keys.settings(treeId ?? "", lang),
    queryFn: () => api.get<CalendarSettingsOut>(`/trees/${treeId}/calendar-settings`, { lang }),
    enabled: !!treeId,
    staleTime: 60_000,
  });
}

export function useSetCalendarSettings(treeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CalendarSettingsIn) => api.put<CalendarSettingsOut>(`/trees/${treeId}/calendar-settings`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tree", treeId, "calendar-settings"] });
      qc.invalidateQueries({ queryKey: ["tree", treeId, "calendar"] });
    },
  });
}

export function useFamilyCalendar(treeId: string, from: string, to: string) {
  const lang = useLang();
  return useQuery({
    queryKey: keys.calendar(treeId, from, to, lang),
    queryFn: ({ signal }) => api.get<CalendarOut>(`/trees/${treeId}/calendar`, { from, to, lang }, signal),
    placeholderData: keepPreviousData,
  });
}

export function useConvertLunar(treeId: string) {
  return useMutation({ mutationFn: (body: ConvertIn) => api.post<ConvertOut>(`/trees/${treeId}/calendar/convert`, body) });
}

export function useCalendarFeed(treeId: string) {
  return useQuery({ queryKey: keys.feed(treeId), queryFn: () => api.get<FeedOut>(`/trees/${treeId}/calendar-feed`) });
}

export function useCreateCalendarFeed(treeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (include_names: boolean) => api.post<FeedOut>(`/trees/${treeId}/calendar-feed`, { include_names }),
    onSuccess: (f) => qc.setQueryData(keys.feed(treeId), { ...f, url: null }),
  });
}

export function useRevokeCalendarFeed(treeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.del<FeedOut>(`/trees/${treeId}/calendar-feed`),
    onSuccess: (f) => qc.setQueryData(keys.feed(treeId), f),
  });
}
