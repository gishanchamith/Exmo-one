import {
  Bell,
  Building2,
  CalendarDays,
  CheckSquare,
  ClipboardCheck,
  FileBarChart2,
  FolderKanban,
  LayoutDashboard,
  Network,
  ShieldAlert,
  Users,
  // Icons for deferred navigation groups:
  // Activity,
  // Download,
  // Radio,
  // Search,
  type LucideIcon,
} from "lucide-react";

export const navigationGroups: { label: string; items: [LucideIcon, string][] }[] = [
  { label: "WORKSPACE", items: [[LayoutDashboard, "Dashboard"], [CheckSquare, "My Tasks"], [CalendarDays, "Meetings"], [Bell, "Notifications"]] },
  { label: "PEOPLE & STRUCTURE", items: [[Network, "Organization"], [Users, "Members"], [Users, "Volunteer Pool"], [Building2, "Committee Progress"]] },
  { label: "COMMITTEE WORK", items: [[FolderKanban, "EXMO Overview"], [CheckSquare, "Tasks"], [CalendarDays, "Milestones"], [ClipboardCheck, "Requests & Approvals"], [ShieldAlert, "Risks & Issues"], [FileBarChart2, "Weekly Reports"]] },
  /* Deferred until a future release.
  { label: "EVENT SUPPORT", items: [[Users, "Exhibitions"], [CalendarDays, "Programme"], [Network, "Venues & Zones"], [FolderKanban, "Resources"], [CheckSquare, "Sponsors"]] },
  { label: "LIVE OPERATIONS", items: [[Activity, "Live Operations"], [ShieldAlert, "Incident Register"], [Bell, "Announcements"], [ClipboardCheck, "Readiness"], [CalendarDays, "Shift Handovers"], [Radio, "Emergency & Offline"]] },
  { label: "POST EVENT", items: [[FileBarChart2, "Post-event Closeout"], [Search, "Search Records"], [Download, "Data Exports"]] },
  */
];

export const navigationRoutes: Record<string, string> = {
  Dashboard: "/",
  "My Tasks": "/my-tasks",
  Tasks: "/tasks",
  "EXMO Overview": "/projects",
  Milestones: "/milestones",
  Organization: "/organization",
  Members: "/members",
  "Volunteer Pool": "/volunteers",
  "Committee Progress": "/departments",
  Meetings: "/meetings",
  Notifications: "/notifications",
  "Requests & Approvals": "/requests",
  "Risks & Issues": "/risks",
  "Weekly Reports": "/reports",
  /* Deferred until a future release.
  Exhibitions: "/exhibitions",
  Programme: "/programme",
  "Venues & Zones": "/spaces",
  Resources: "/resources",
  Sponsors: "/sponsors",
  "Live Operations": "/operations",
  "Incident Register": "/incidents",
  Announcements: "/announcements",
  Readiness: "/readiness",
  "Shift Handovers": "/handovers",
  "Emergency & Offline": "/emergency",
  "Post-event Closeout": "/post-event",
  "Search Records": "/search",
  "Data Exports": "/exports",
  */
};

export const mobileLinks = [
  ["Dashboard", "/"], ["My Tasks", "/my-tasks"], ["Meetings", "/meetings"], ["Notifications", "/notifications"],
  ["Organization", "/organization"], ["Members", "/members"], ["Volunteer Pool", "/volunteers"], ["Committee Progress", "/departments"],
  ["EXMO Overview", "/projects"], ["Tasks", "/tasks"], ["Milestones", "/milestones"], ["Requests", "/requests"],
  ["Risks", "/risks"], ["Reports", "/reports"],
  // ["Search", "/search"],
] as const;
