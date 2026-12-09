/**
 * Public links. Leave a value empty and the UI hides it — nothing on the site points at an
 * account or address that doesn't exist. Set them via Vite env vars at build time. Email
 * addresses are deliberately not published by default: scraped addresses attract spam, and the
 * bot-protected support form is the contact channel.
 */
export const LINKS = {
  github: import.meta.env.VITE_LINK_GITHUB ?? "",
  x: import.meta.env.VITE_LINK_X ?? "",
  discord: import.meta.env.VITE_LINK_DISCORD ?? "",
  email: import.meta.env.VITE_CONTACT_EMAIL ?? "",
  securityEmail: import.meta.env.VITE_SECURITY_EMAIL ?? "",
};

export const VERSION = "1.2.0";
export const YEAR = 2026;
