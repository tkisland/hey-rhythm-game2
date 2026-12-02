export interface CloudConfig { apiKey: string; authDomain: string; projectId: string; appId: string }

export function parseCloudConfig(value: unknown): CloudConfig | null {
  if (value == null || value === '') return null;
  const item = typeof value === 'string' ? JSON.parse(value) : value;
  if (!item || typeof item !== 'object') throw new Error('FirebaseのWebアプリ設定を確認してください。');
  const { apiKey, authDomain, projectId, appId } = item as Record<string, unknown>;
  if (typeof apiKey !== 'string' || !apiKey || typeof authDomain !== 'string' || !/^[a-z0-9.-]+$/i.test(authDomain) ||
    typeof projectId !== 'string' || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId) || typeof appId !== 'string' || !appId) {
    throw new Error('Firebase設定のapiKey・authDomain・projectId・appIdを確認してください。');
  }
  return { apiKey, authDomain, projectId, appId };
}
