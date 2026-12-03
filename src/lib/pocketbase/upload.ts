import pb from '@/lib/pocketbase/client'

/**
 * Envia um arquivo de imagem do admin para o storage do PocketBase
 * (coleção site_assets, leitura pública) e devolve a URL pública.
 */
export async function uploadSiteAsset(file: File): Promise<string> {
  const fd = new FormData()
  fd.append('name', file.name)
  fd.append('file', file)
  const rec = await pb.collection('site_assets').create(fd)
  return pb.files.getUrl(rec, rec.file as string)
}
