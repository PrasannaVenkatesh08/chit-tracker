// Settings that are safe to publish.
//
// Google OAuth *Client ID* is NOT a secret (it is visible in any web page that uses Google sign-in);
// what protects it is the "Authorized JavaScript origins" list in Google Cloud Console.
// NEVER put a client *secret*, password or API key with write access in this file.
//
// A value typed into Settings & sync on a device still wins over this one.
export const GOOGLE_CLIENT_ID = '1020626856005-hu58kdevgq6e4p0lmt5q0shu77q6bush.apps.googleusercontent.com';
