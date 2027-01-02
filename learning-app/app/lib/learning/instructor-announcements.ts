export const announcementLinks = {
  workspace: { label: "Instructor workspace", href: "/dashboard/instructor" },
  courses: { label: "My Courses", href: "/dashboard/instructor/courses" },
  create: { label: "Create a course", href: "/dashboard/instructor/courses/new" },
  settings: { label: "Account settings", href: "/dashboard/settings" },
  none: { label: "No link", href: null },
} as const;

export type AnnouncementLink = keyof typeof announcementLinks;
export const maxTitle = 100;
export const maxBody = 500;
