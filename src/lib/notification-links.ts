export function notificationHref(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null;
  const origin = "https://workspace.example";
  try {
    const target = new URL(value, origin);
    if (target.origin !== origin || target.pathname.startsWith("//")) return null;
    if (target.pathname === "/tasks" && !target.search) return "/my-tasks";
    return target.pathname + target.search + target.hash;
  } catch {
    return null;
  }
}
