export function getAuthToken(): string | null {
  return document.cookie.match(/(?:^|;\s*)nf_jwt=([A-Za-z0-9._-]+)/)?.[1] ?? null;
}

export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  const token = getAuthToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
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
  const token = getAuthToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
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
