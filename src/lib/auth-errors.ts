// The message the sign-in page shows for an ?error= code. NextAuth sends its own codes here (pages.error is
// /login), and Synk's routes add a few of their own. Each gets a plain explanation instead of a blanket
// "Invalid email or password".
const messages: Record<string, string> = {
  CredentialsSignin: "Invalid email or password",
  OAuthAccountNotLinked: "That account is already connected to a different Synk user. Sign in as that user to use it.",
  AccessDenied: "Sign-in was cancelled or is not allowed for this account.",
  // NextAuth sends OAuthCallback when the provider returns an error (the person cancelled, or the provider refused),
  // and Callback when Synk itself failed while finishing sign-in (for example the database was unavailable).
  OAuthCallback: "Sign-in was cancelled or could not complete. Try again in Chrome or Edge if this browser is embedded.",
  Callback: "Something went wrong while signing in. Please try again.",
  OAuthSignin: "Could not start that sign-in method. Please try again.",
  Configuration: "Sign-in is missing a required setting. Check the app configuration.",
  google_expired: "Your Google sign-in took too long. Please continue with Google again.",
  rate_limit: "Too many attempts. Wait a minute, then try again.",
  unauthorized: "Your session has ended. Please sign in again.",
};

export function authErrorMessage(code: string | undefined): string {
  if (!code) return "";
  // Object.hasOwn keeps names such as "constructor" from matching built-in object properties.
  return Object.hasOwn(messages, code) ? messages[code] : "We could not finish signing in. Please try again.";
}
