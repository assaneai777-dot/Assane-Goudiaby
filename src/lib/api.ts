// In-memory session token (never stored in localStorage/sessionStorage for security)
let memoryAuthToken: string | null = null;

export function setAuthToken(token: string | null) {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (memoryAuthToken) {
    headers.set("Authorization", `Bearer ${memoryAuthToken}`);
  }
  if (!(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const resp = await fetch(url, {
    ...options,
    headers,
  });

  const contentType = resp.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    const data = (await resp.json()) as T & { error?: string };
    if (!resp.ok) {
      throw new Error(data.error || `Erreur serveur (${resp.status})`);
    }
    return data;
  }

  if (!resp.ok) {
    throw new Error(`Erreur serveur (${resp.status})`);
  }
  return (await resp.blob()) as unknown as T;
}

export async function downloadGeneratedFile(docId: number, filename: string) {
  const headers = new Headers();
  if (memoryAuthToken) {
    headers.set("Authorization", `Bearer ${memoryAuthToken}`);
  }
  const resp = await fetch(`/api/generated/${docId}/download`, { headers });
  if (!resp.ok) {
    throw new Error("Impossible de télécharger le document.");
  }
  const blob = await resp.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function createAudioFromBase64(base64: string, mimeType = "audio/wav"): HTMLAudioElement {
  return new Audio(`data:${mimeType};base64,${base64}`);
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
