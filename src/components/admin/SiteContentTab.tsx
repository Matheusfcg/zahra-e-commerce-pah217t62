import { useState, useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { toast } from '@/hooks/use-toast'
import { Trash2, Plus, ArrowUp, ArrowDown, UploadCloud } from 'lucide-react'
import { MelhorEnvioSettings } from '@/components/admin/MelhorEnvioSettings'
import {
  invalidateSiteContentCache,
  getSiteContentCached,
  saveSiteContentMap,
} from '@/services/siteContent'
import { uploadSiteAsset } from '@/lib/pocketbase/upload'
import { getErrorMessage } from '@/lib/pocketbase/errors'

interface PixDetails {
  name: string
  key: string
  institution: string
  formattedKey: string
}

const DEFAULT_HERO_TEXT = {
  eyebrow: 'HEY, GIRL!',
  title: 'BEM-VINDA À MEYVE.',
  buttonText: 'COMPRE AGORA',
  buttonLink: '/produtos',
}

const DEFAULT_PIX: PixDetails = {
  name: 'ELLEN CRISTINA',
  key: '64278774000161',
  institution: 'InfinitePay',
  formattedKey: '64.278.774/0001-61',
}

export default function SiteContentTab() {
  const [heroImages, setHeroImages] = useState<string[]>([])
  const [heroText, setHeroText] = useState(DEFAULT_HERO_TEXT)
  const [pix, setPix] = useState<PixDetails>(DEFAULT_PIX)
  const [loading, setLoading] = useState(false)
  const [initialLoading, setInitialLoading] = useState(true)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    loadContent()
  }, [])

  const loadContent = async () => {
    try {
      const map = await getSiteContentCached(true)

      const bannerImg = map['hero_banner_image']
      if (bannerImg) {
        setHeroImages([bannerImg])
      } else if (map['hero_images']) {
        try {
          const parsed = JSON.parse(map['hero_images'])
          if (Array.isArray(parsed)) setHeroImages(parsed)
        } catch {
          /* valor legado ignorado */
        }
      }

      setHeroText({
        eyebrow: map['hero_eyebrow'] || DEFAULT_HERO_TEXT.eyebrow,
        title: map['hero_title'] || DEFAULT_HERO_TEXT.title,
        buttonText: map['hero_button_text'] || DEFAULT_HERO_TEXT.buttonText,
        buttonLink: map['hero_button_link'] || DEFAULT_HERO_TEXT.buttonLink,
      })

      if (map['pix_details']) {
        try {
          setPix({ ...DEFAULT_PIX, ...JSON.parse(map['pix_details']) })
        } catch {
          /* valor legado ignorado */
        }
      }
    } catch (e) {
      toast({
        title: 'Erro ao carregar conteúdo',
        description: getErrorMessage(e),
        variant: 'destructive',
      })
    } finally {
      setInitialLoading(false)
    }
  }

  const saveHeroImages = async () => {
    setLoading(true)
    try {
      const map = await getSiteContentCached(true)
      const cleanImages = heroImages.filter((img) => img.trim() !== '')
      await saveSiteContentMap({
        ...map,
        hero_images: JSON.stringify(cleanImages),
        hero_banner_image: cleanImages[0] || '',
        hero_eyebrow: heroText.eyebrow,
        hero_title: heroText.title,
        hero_button_text: heroText.buttonText,
        hero_button_link: heroText.buttonLink,
      })
      invalidateSiteContentCache()
      toast({ title: 'Banner principal atualizado com sucesso' })
    } catch (e) {
      toast({
        title: 'Erro ao salvar banner',
        description: getErrorMessage(e),
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  const savePix = async () => {
    setLoading(true)
    try {
      const map = await getSiteContentCached(true)
      await saveSiteContentMap({ ...map, pix_details: JSON.stringify(pix) })
      invalidateSiteContentCache()
      toast({ title: 'Dados do PIX salvos com sucesso' })
    } catch (e) {
      toast({
        title: 'Erro ao salvar PIX',
        description: getErrorMessage(e),
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setLoading(true)
    try {
      const url = await uploadSiteAsset(file, 'hero_images')
      setHeroImages([...heroImages, url])
      toast({ title: 'Imagem carregada com sucesso!' })
    } catch (err: any) {
      toast({
        title: 'Erro ao carregar imagem',
        description: err?.message || getErrorMessage(err),
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const moveItem = (index: number, direction: 'up' | 'down') => {
    const newItems = [...heroImages]
    if (direction === 'up' && index > 0) {
      ;[newItems[index - 1], newItems[index]] = [newItems[index], newItems[index - 1]]
    } else if (direction === 'down' && index < newItems.length - 1) {
      ;[newItems[index + 1], newItems[index]] = [newItems[index], newItems[index + 1]]
    }
    setHeroImages(newItems)
  }

  if (initialLoading) {
    return (
      <div className="py-8 flex justify-center">
        <div className="h-6 w-6 border-2 border-[#2D0B0B] border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="grid gap-8 mt-6 md:grid-cols-2">
      <Card className="border shadow-sm md:col-span-2">
        <CardHeader className="bg-muted/30 pb-4">
          <CardTitle>Banner Principal (Hero)</CardTitle>
          <CardDescription>
            Gerencie as imagens que aparecem no carrossel principal da página inicial. Adicione URLs
            diretas ou faça upload de novas imagens.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 pt-6">
          <div className="space-y-3 pb-2 border-b">
            <Label className="text-sm font-semibold">Imagem do Banner</Label>
            <p className="text-xs text-muted-foreground">
              Insira o link ou faça upload de uma imagem personalizada. Se deixar vazio, o banner
              oficial da Meyve é exibido por padrão.
            </p>
            {heroImages.map((img, i) => (
              <div key={i} className="flex gap-2 items-center group">
                <div className="flex flex-col gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6"
                    onClick={() => moveItem(i, 'up')}
                    disabled={i === 0}
                  >
                    <ArrowUp className="w-3 h-3" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6"
                    onClick={() => moveItem(i, 'down')}
                    disabled={i === heroImages.length - 1}
                  >
                    <ArrowDown className="w-3 h-3" />
                  </Button>
                </div>
                <div className="w-16 h-12 bg-muted rounded border overflow-hidden shrink-0 flex items-center justify-center">
                  {img ? (
                    <img
                      src={img}
                      alt={`Banner ${i}`}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-[10px] text-muted-foreground">Vazio</span>
                  )}
                </div>
                <Input
                  value={img}
                  onChange={(e) => {
                    const nc = [...heroImages]
                    nc[i] = e.target.value
                    setHeroImages(nc)
                  }}
                  placeholder="https://..."
                  className="font-medium tracking-wide"
                />
                <Button
                  variant="destructive"
                  size="icon"
                  aria-label={`Remover banner ${i + 1}`}
                  onClick={() => setHeroImages(heroImages.filter((_, idx) => idx !== i))}
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            ))}
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                className="w-full"
                onClick={() => setHeroImages([...heroImages, ''])}
              >
                <Plus className="w-4 h-4 mr-2" /> Adicionar URL
              </Button>
              <div>
                <input
                  type="file"
                  className="hidden"
                  ref={fileInputRef}
                  onChange={handleFileUpload}
                  accept="image/*"
                  aria-label="Enviar imagem do banner"
                />
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={loading}
                >
                  <UploadCloud className="w-4 h-4 mr-2" /> Fazer Upload
                </Button>
              </div>
            </div>
          </div>

          {/* Text and Button Customization */}
          <div className="space-y-4 pt-2">
            <Label className="text-sm font-semibold">Textos e Botão em Destaque</Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="hero-eyebrow" className="text-xs text-muted-foreground">
                  Linha 1 (Ex: HEY, GIRL!)
                </Label>
                <Input
                  id="hero-eyebrow"
                  value={heroText.eyebrow}
                  onChange={(e) => setHeroText({ ...heroText, eyebrow: e.target.value })}
                  placeholder="HEY, GIRL!"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hero-title" className="text-xs text-muted-foreground">
                  Linha 2 (Ex: BEM-VINDA À MEYVE.)
                </Label>
                <Input
                  id="hero-title"
                  value={heroText.title}
                  onChange={(e) => setHeroText({ ...heroText, title: e.target.value })}
                  placeholder="BEM-VINDA À MEYVE."
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hero-btn-text" className="text-xs text-muted-foreground">
                  Texto do Botão
                </Label>
                <Input
                  id="hero-btn-text"
                  value={heroText.buttonText}
                  onChange={(e) => setHeroText({ ...heroText, buttonText: e.target.value })}
                  placeholder="COMPRE AGORA"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hero-btn-link" className="text-xs text-muted-foreground">
                  Destino do Botão
                </Label>
                <Input
                  id="hero-btn-link"
                  value={heroText.buttonLink}
                  onChange={(e) => setHeroText({ ...heroText, buttonLink: e.target.value })}
                  placeholder="/produtos"
                />
              </div>
            </div>
          </div>

          <Button className="w-full mt-4" onClick={saveHeroImages} disabled={loading}>
            Salvar Banner e Textos
          </Button>
        </CardContent>
      </Card>

      <Card className="border shadow-sm">
        <CardHeader className="bg-muted/30 pb-4">
          <CardTitle>Detalhes de Pagamento PIX</CardTitle>
          <CardDescription>
            Configure os dados da conta que receberá os pagamentos via PIX.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5 pt-6">
          <div className="space-y-2">
            <Label htmlFor="pix-name">Nome do Recebedor</Label>
            <Input
              id="pix-name"
              value={pix.name}
              onChange={(e) => setPix({ ...pix, name: e.target.value })}
              placeholder="Ex: ELLEN CRISTINA"
              className="uppercase"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pix-key">CNPJ / Chave PIX (Apenas números ou formato exato)</Label>
            <Input
              id="pix-key"
              value={pix.key}
              onChange={(e) => setPix({ ...pix, key: e.target.value })}
              placeholder="Ex: 64278774000161"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pix-formatted">Chave Formatada (Apenas para exibição)</Label>
            <Input
              id="pix-formatted"
              value={pix.formattedKey}
              onChange={(e) => setPix({ ...pix, formattedKey: e.target.value })}
              placeholder="Ex: 64.278.774/0001-61"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pix-institution">Instituição Financeira</Label>
            <Input
              id="pix-institution"
              value={pix.institution}
              onChange={(e) => setPix({ ...pix, institution: e.target.value })}
              placeholder="Ex: InfinitePay"
            />
          </div>
          <div className="pt-2">
            <Button className="w-full" onClick={savePix} disabled={loading}>
              Salvar Dados PIX
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="md:col-span-2">
        <MelhorEnvioSettings />
      </div>
    </div>
  )
}
