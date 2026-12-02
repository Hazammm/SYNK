// Dropbox and OneDrive file pickers. Each opens the provider's own window; the person picks files, and Synk gets
// a share link to put in the message. Only the public app key or client id is needed, so the server sends those.
export type PickedFile = { name: string; url: string };

type DropboxFile = { name: string; link: string };
type OneDriveFile = { name: string; webUrl: string; permissions?: Array<{ link?: { webUrl?: string } }> };
declare global {
  interface Window {
    Dropbox?: { choose: (options: { linkType: "preview"; multiselect: boolean; success: (files: DropboxFile[]) => void; cancel: () => void }) => void };
    OneDrive?: { open: (options: Record<string, unknown>) => void };
  }
}

function loadScript(src: string, attributes: Record<string, string> = {}) {
  return new Promise<void>((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) { resolve(); return; }
    const script = Object.assign(document.createElement("script"), { src, async: true, onload: () => resolve(), onerror: () => reject(new Error("The file picker could not load. Check your connection.")) });
    for (const [name, value] of Object.entries(attributes)) script.setAttribute(name, value);
    document.head.append(script);
  });
}

export async function pickFromDropbox(appKey: string): Promise<PickedFile[]> {
  await loadScript("https://www.dropbox.com/static/api/2/dropins.js", { id: "dropboxjs", "data-app-key": appKey });
  return new Promise(resolve => window.Dropbox!.choose({
    linkType: "preview", multiselect: true,
    success: files => resolve(files.map(file => ({ name: file.name, url: file.link }))),
    cancel: () => resolve([]),
  }));
}

export async function pickFromOneDrive(clientId: string): Promise<PickedFile[]> {
  await loadScript("https://js.live.net/v7.2/OneDrive.js");
  return new Promise((resolve, reject) => window.OneDrive!.open({
    clientId, action: "share", multiSelect: true,
    advanced: { redirectUri: `${window.location.origin}/` },
    success: (result: { value: OneDriveFile[] }) => resolve(result.value.map(file => ({ name: file.name, url: file.permissions?.[0]?.link?.webUrl ?? file.webUrl }))),
    cancel: () => resolve([]),
    error: () => reject(new Error("OneDrive could not share that file.")),
  }));
}

// Only https links from the providers are put in a message.
export const safeLinks = (files: PickedFile[]) => files.filter(file => /^https:\/\//.test(file.url));
