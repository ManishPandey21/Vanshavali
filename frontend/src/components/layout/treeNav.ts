import type { ComponentType } from "react";
import {
  ArchiveRestore,
  ArrowDownUp,
  Bell,
  BookOpen,
  CalendarDays,
  CalendarRange,
  ChartPie,
  ClipboardCheck,
  ClipboardList,
  Copy,
  FileText,
  Handshake,
  History as HistoryIcon,
  Home,
  Images,
  LandPlot,
  MapPin,
  MessageCircleQuestion,
  Network,
  NotebookPen,
  Printer,
  Route,
  Settings,
  ShieldCheck,
  UserPlus,
  Users,
  UsersRound,
  type LucideProps,
} from "lucide-react";
import type { ModulesOut } from "../../api/types";
import { Perm } from "../../lib/permissions";
import type { TreeCtxValue } from "../../lib/tree-context";

export interface NavItem {
  to: string;
  /** i18n key of its name */
  label: string;
  /** i18n key of one plain sentence about it (More page) */
  hint?: string;
  icon: ComponentType<LucideProps>;
  end?: boolean;
  /** other addresses that belong to this item */
  also?: string[];
}

export interface NavGroup {
  id: "family" | "records" | "settings" | "admin" | "start";
  items: NavItem[];
}

type Module = ModulesOut["used"][number];

/** The six places a family uses every week (UX audit B1). Everything else is one step further. */
export function mainItems(ctx: Pick<TreeCtxValue, "treeId" | "can">): NavItem[] {
  const base = `/t/${ctx.treeId}`;
  return [
    { to: base, label: "shell.home", icon: Home, end: true },
    { to: `${base}/tree`, label: "shell.tree", icon: Network },
    { to: `${base}/people`, label: "nav.people", icon: Users },
    { to: `${base}/memories`, label: "shell.memories", icon: Images, also: [`${base}/collections`] },
    { to: `${base}/calendar`, label: "nav.calendar", icon: CalendarDays },
    ...(ctx.can(Perm.MEMBERS_MANAGE) || ctx.can(Perm.PERSON_WRITE)
      ? [{ to: `${base}/invite`, label: "shell.invite", icon: UserPlus, also: [`${base}/admin/invitations`] }]
      : []),
  ];
}

/** The pages that need no permission, for the frame shown while the tree itself is loading. */
export function frameItems(treeId: string): NavItem[] {
  return mainItems({ treeId, can: () => false });
}

/**
 * Everything behind "More", in three groups a family understands: Family, Records and Settings
 * (audit item 51). Tasks for whoever looks after the tree stand apart from them. Households,
 * branches and the joint family are one entry with three tabs. Sections a family has not used yet
 * are offered together under "More to add" (UX audit B11); until the server has
 * answered, every section is shown in its usual place.
 */
export function moreGroups(ctx: TreeCtxValue, used: ModulesOut["used"] | undefined): NavGroup[] {
  const base = `/t/${ctx.treeId}`;
  const start: NavItem[] = [];
  const optional = (modules: Module[], item: NavItem): NavItem[] => {
    if (!used || modules.some((m) => used.includes(m))) return [item];
    start.push(item);
    return [];
  };
  const item = (path: string, label: string, icon: NavItem["icon"]): NavItem => ({ to: `${base}/${path}`, label, icon, hint: `shell.hint.${path.replace("admin/", "").replace("-", "_")}` });
  const property = ctx.can(Perm.PROPERTY_READ) || ctx.can(Perm.PROPERTY_WRITE);
  const groups: NavGroup[] = [
    {
      id: "family",
      items: [
        item("relationship", "nav.relationship", Route),
        item("timeline", "nav.timeline", HistoryIcon),
        item("events", "nav.events", CalendarRange),
        item("visualizations", "nav.visualizations", ChartPie),
        item("questions", "nav.questions", MessageCircleQuestion),
        ...optional(["households", "branches"], { ...item("households", "hm.homes.title", UsersRound), also: [`${base}/branches`, `${base}/joint-family`] }),
        ...optional(["traditions"], item("traditions", "nav.traditions", NotebookPen)),
        item("keepsake", "nav.keepsake", Printer),
      ],
    },
    {
      id: "records",
      items: [
        item("documents", "nav.documents", FileText),
        ...(property ? optional(["property"], item("property", "nav.property", LandPlot)) : []),
        ...optional(["places"], item("places", "nav.places", MapPin)),
        ...optional(["sources"], item("sources", "nav.sources", BookOpen)),
        ...(ctx.can(Perm.GEDCOM_IMPORT) || ctx.can(Perm.GEDCOM_EXPORT) ? [item("import-export", "nav.importExport", ArrowDownUp)] : []),
      ],
    },
    {
      id: "settings",
      items: [
        item("reminders", "nav.reminders", Bell),
        ...(ctx.can(Perm.TREE_MANAGE) ? [item("admin/settings", "nav.settings", Settings)] : []),
        item("admin/members", "nav.members", ShieldCheck),
      ],
    },
    {
      id: "admin",
      items: [
        item("admin/claims", "nav.claims", ClipboardList),
        ...(ctx.isAdmin ? [item("admin/permissions", "nav.permissions", Handshake)] : []),
        item("review", "nav.review", ClipboardCheck),
        item("duplicates", "nav.duplicates", Copy),
        ...(ctx.can(Perm.AUDIT_READ) ? [item("admin/audit", "nav.audit", HistoryIcon)] : []),
        ...(ctx.can(Perm.AUDIT_READ) && ctx.can(Perm.TREE_MANAGE) ? [item("admin/restore", "nav.restore", ArchiveRestore)] : []),
      ],
    },
  ];
  if (start.length) groups.splice(2, 0, { id: "start", items: start });
  return groups;
}

export function isCurrent(item: NavItem, pathname: string): boolean {
  const under = (to: string) => pathname === to || pathname.startsWith(`${to}/`);
  return item.end ? pathname === item.to : under(item.to) || !!item.also?.some(under);
}
