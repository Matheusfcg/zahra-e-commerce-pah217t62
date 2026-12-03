import pb from '@/lib/pocketbase/client'

const SITE_ASSETS_KEY = 'site_assets'

/** URL pública de um arquivo gravado em site_settings.file_value. */
export function siteAssetUrl(recId: string, filename: string): string {
  const rec = { id: recId, collectionId: 'site_settings' }
  return pb.files.getUrl(rec as any, filename)
}

/**
 * Envia uma imagem de conteúdo do site (hero, banners) para o storage do
 * PocketBase: anexa em site_settings.file_value sob a chave dada e devolve a
 * URL pública do arquivo gravado.
 */
export async function uploadSiteAsset(file: File, key: string = SITE_ASSETS_KEY): Promise<string> {
  // Localiza (ou cria) o registro que acumula os arquivos dessa chave
  const recs = await pb
    .collection('site_settings')
    .getFullList({ filter: pb.filter('key = {:k}', { k: key }), requestKey: null })

  const existing = recs[0]
  if (existing) {
    const fd = new FormData()
    fd.append('file_value', file)
    const updated = await pb.collection('site_settings').update(existing.id, fd)
    const files: string[] = (updated.file_value as string[]) || []
    const filename = files[files.length - 1]
    if (!filename) throw new Error('Falha ao enviar imagem')
    return siteAssetUrl(updated.id, filename)
  }

  const fd = new FormData()
  fd.append('key', key)
  fd.append('file_value', file)
  const created = await pb.collection('site_settings').create(fd)
  const files: string[] = (created.file_value as string[]) || []
  const filename = files[files.length - 1]
  if (!filename) throw new Error('Falha ao enviar imagem')
  return siteAssetUrl(created.id, filename)
}
