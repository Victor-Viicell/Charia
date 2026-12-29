/** Whether `pathname` matches (or falls under) a nav link's `href`. */
export function isNavLinkActive(pathname: string, href: string): boolean {
  const normalize = (value: string) => value.replace(/\/+$/, "") || "/";
  const current = normalize(pathname);
  const target = normalize(href);
  if (target === "/") return current === "/";
  return current === target || current.startsWith(`${target}/`);
}
