/**
 * Phone/tablet browsers from the User-Agent header.
 * Detection is UA-only; viewport width is ignored.
 */
const MOBILE_UA =
  /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i;

export function isMobileUserAgent(
  userAgent: string | null | undefined,
): boolean {
  if (typeof userAgent !== "string") return false;
  const ua = userAgent.trim();
  if (!ua) return false;
  return MOBILE_UA.test(ua);
}
