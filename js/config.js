// Settings that are safe to publish.
//
// A Google OAuth *Client ID* is NOT a secret (it is visible in any web page that uses Google sign-in);
// what protects it is the "Authorized JavaScript origins" list in Google Cloud Console.
// NEVER put a client *secret*, password or API key with write access in this file.
//
// These accounts always appear in Settings & sync, the first one is the default.
// More accounts can be added on a device with "Add new" (kept on that device only).
export const GOOGLE_CLIENTS = [
  { name: 'Prasanna', id: '1020626856005-hu58kdevgq6e4p0lmt5q0shu77q6bush.apps.googleusercontent.com' },
];
