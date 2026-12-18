// getRandomValues also works on a local HTTP/LAN preview. randomUUID requires HTTPS.
export function requestId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), byte => byte.toString(16).padStart(2, "0")).join("");
}
