import { useState, useEffect } from 'react'
import { ChevronRight, Lock, Copy, Loader2 } from 'lucide-react'
import { useCart } from '@/contexts/CartContext'
import { useAuth } from '@/hooks/use-auth'
import { useCepLookup } from '@/hooks/use-cep-lookup'
import { createOrder } from '@/services/orders'
import pb from '@/lib/pocketbase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { toast } from '@/hooks/use-toast'
import { generatePixPayload } from '@/lib/pix'
import { getSiteContentCached } from '@/services/siteContent'
import { useCartProductImages } from '@/hooks/use-cart-images'
import { ProgressiveImage } from '@/components/ui/ProgressiveImage'
import { optimizeImage } from '@/lib/image'
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from '@/components/ui/carousel'

const Checkout = () => {
  const { items, subtotal, clearCart } = useCart()
  const { user } = useAuth()

  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [cep, setCep] = useState('')
  const [isCalculatingShipping] = useState(false)
  const [shippingMethod, setShippingMethod] = useState('A calcular')
  const [deliveryDays, setDeliveryDays] = useState<number | null>(null)
  const [shippingCost, setShippingCost] = useState(0)
  const { isLoading: isCepLoading, error: cepError, lookup: lookupCep } = useCepLookup()
  const [cepNotFound, setCepNotFound] = useState(false)

  const total = subtotal + shippingCost

  const [paymentMethod, setPaymentMethod] = useState<'credit' | 'pix'>('pix')
  const [guestEmail, setGuestEmail] = useState('')
  const [pixPayload, setPixPayload] = useState('')
  const [isGeneratingPix, setIsGeneratingPix] = useState(false)
  const [pixGenerated, setPixGenerated] = useState(false)
  const [pixDetails, setPixDetails] = useState({
    name: 'ELLEN CRISTINA',
    key: '64278774000161',
    institution: 'InfinitePay',
    formattedKey: '64.278.774/0001-61',
  })
  const [createdOrderId, setCreatedOrderId] = useState<string | null>(null)
  const [pixError, setPixError] = useState(false)
  const [addressStreet, setAddressStreet] = useState('')
  const [addressNumber, setAddressNumber] = useState('')
  const [addressComplement, setAddressComplement] = useState('')
  const [addressNeighborhood, setAddressNeighborhood] = useState('')
  const [addressCity, setAddressCity] = useState('')
  const [addressState, setAddressState] = useState('')

  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [phone, setPhone] = useState('')

  const userEmail = user?.email || ''
  const userId = user?.id || ''
  const displayEmail = userEmail || guestEmail

  const imagesMap = useCartProductImages(items)

  // Carrega endereço salvo do usuário logado (registro users do PocketBase)
  useEffect(() => {
    if (!userId) return
    pb.collection('users')
      .getOne(userId)
      .then((rec: any) => {
        const addr = rec?.shipping_address
        if (addr && typeof addr === 'object') {
          if (addr.zip_code) setCep(addr.zip_code)
          if (addr.street) setAddressStreet(addr.street)
          if (addr.number) setAddressNumber(addr.number)
          if (addr.complement) setAddressComplement(addr.complement)
          if (addr.neighborhood) setAddressNeighborhood(addr.neighborhood)
          if (addr.city) setAddressCity(addr.city)
          if (addr.state) setAddressState(addr.state)
        }
        if (rec?.name) {
          const parts = String(rec.name).trim().split(' ')
          if (!firstName && parts[0]) setFirstName(parts[0])
          if (!lastName && parts.length > 1) setLastName(parts.slice(1).join(' '))
        }
      })
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  const handleCepLookup = async (rawCep: string) => {
    const clean = rawCep.replace(/\D/g, '')
    if (clean.length !== 8) {
      setCepNotFound(false)
      return
    }
    const data = await lookupCep(clean)
    if (data) {
      setAddressStreet(data.street)
      setAddressNeighborhood(data.neighborhood)
      setAddressCity(data.city)
      setAddressState(data.state)
      setCepNotFound(false)
    } else {
      setCepNotFound(true)
    }
  }

  useEffect(() => {
    const clean = cep.replace(/\D/g, '')
    if (clean.length === 8) {
      handleCepLookup(cep)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cep])

  useEffect(() => {
    if (userEmail && step === 1) {
      setStep(2)
    }
  }, [userEmail, step])

  useEffect(() => {
    // Dynamically fix WhatsApp links to prevent ERR_BLOCKED_BY_RESPONSE
    const fixWhatsAppLinks = () => {
      const links = document.querySelectorAll('a[href*="api.whatsapp.com"]')
      links.forEach((link) => {
        const href = link.getAttribute('href') || ''
        if (href.includes('api.whatsapp.com')) {
          try {
            const urlString = href.startsWith('http') ? href : `https://${href}`
            const url = new URL(urlString)
            let phone = url.searchParams.get('phone')
            const text =
              url.searchParams.get('text') || 'Olá, preciso de ajuda para finalizar minha compra'

            if (!phone) {
              const match = href.match(/phone=([0-9]+)/)
              if (match) phone = match[1]
            }

            if (phone) {
              link.setAttribute('href', `https://wa.me/${phone}?text=${encodeURIComponent(text)}`)
              link.setAttribute('target', '_blank')
              link.setAttribute('rel', 'noopener noreferrer')
            }
          } catch (e) {
            const newHref = href
              .replace('api.whatsapp.com/send/?phone=', 'wa.me/')
              .replace('api.whatsapp.com/send?phone=', 'wa.me/')
            link.setAttribute('href', newHref)
          }
        }
      })
    }

    fixWhatsAppLinks()
    const observer = new MutationObserver(fixWhatsAppLinks)
    observer.observe(document.body, { childList: true, subtree: true })

    return () => observer.disconnect()
  }, [step])

  useEffect(() => {
    getSiteContentCached()
      .then((contentMap) => {
        const raw = contentMap?.pix_details
        if (raw) {
          try {
            const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
            setPixDetails((prev) => ({ ...prev, ...parsed }))
          } catch {
            /* intentionally ignored */
          }
        }
      })
      .catch(() => {})
  }, [])

  const handleGeneratePix = async () => {
    if (items.length === 0) {
      toast({
        title: 'Carrinho vazio',
        description: 'Adicione produtos antes de finalizar.',
        variant: 'destructive',
      })
      return
    }

    const pixKey = pixDetails.key || '64278774000161'
    const merchantName = pixDetails.name || 'ELLEN CRISTINA'
    const merchantCity = 'SAO PAULO'
    const formattedKey = pixDetails.formattedKey || '64.278.774/0001-61'

    if (createdOrderId && pixPayload) {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('SHOW_PIX_MODAL', {
            detail: { payload: pixPayload, pixKey: formattedKey, merchantName, amount: total },
          }),
        )
      }
      return
    }

    setIsGeneratingPix(true)
    setPixError(false)

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('START_PIX_FLOW'))
    }

    try {
      // Create Order via PocketBase (items e endereço em JSON, um único registro)
      const customerName = firstName || lastName ? `${firstName} ${lastName}`.trim() : 'Cliente'
      const customerEmail = displayEmail
      const customerPhone = phone

      const orderItems = items.map((item: any) => ({
        product_name: item.name,
        product_image: item.image || '',
        size: item.size || '',
        color: item.color || '',
        quantity: item.quantity,
        price: item.price,
      }))

      const shippingAddress = {
        zip_code: cep,
        street: addressStreet,
        number: addressNumber,
        complement: addressComplement,
        neighborhood: addressNeighborhood,
        city: addressCity,
        state: addressState,
      }

      const order = await createOrder({
        customer_name: customerName,
        customer_email: customerEmail,
        customer_phone: customerPhone,
        items: orderItems,
        shipping_address: shippingAddress,
        subtotal,
        shipping_cost: shippingCost,
        total_amount: total,
        payment_method: 'pix',
        status: 'pending',
        shipping_method: shippingMethod,
        delivery_days: deliveryDays,
        ...(userId ? { user: userId } : {}),
      })

      setCreatedOrderId(order.id)
      clearCart()

      // Update UI for PIX Flow
      const payload = generatePixPayload({
        pixKey,
        merchantName,
        merchantCity,
        amount: total,
      })
      setPixPayload(payload)
      setPixGenerated(true)

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('SHOW_PIX_MODAL', {
            detail: { payload, pixKey: formattedKey, merchantName, amount: total },
          }),
        )
      }
    } catch (error: any) {
      console.error(error)
      setPixError(true)
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('PIX_ERROR'))
      }
      toast({
        title: 'Erro ao gerar Pix',
        description: error?.message || 'Falha ao processar o pedido. Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setIsGeneratingPix(false)
    }
  }

  useEffect(() => {
    const handleRetryPix = () => {
      handleGeneratePix()
    }
    window.addEventListener('RETRY_PIX_FLOW', handleRetryPix)
    return () => window.removeEventListener('RETRY_PIX_FLOW', handleRetryPix)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    items,
    subtotal,
    total,
    firstName,
    lastName,
    phone,
    guestEmail,
    paymentMethod,
    createdOrderId,
    pixPayload,
    cep,
    addressStreet,
    addressNumber,
    addressComplement,
    addressNeighborhood,
    addressCity,
    addressState,
  ])

  const copyPixKey = () => {
    navigator.clipboard.writeText(pixPayload)
    toast({
      title: 'Copiado!',
      description: 'Chave PIX copiada para a área de transferência.',
    })
  }

  return (
    <div className="min-h-screen bg-background pt-20 pb-24">
      <div className="container mx-auto px-4 max-w-6xl">
        <div className="flex flex-col lg:flex-row gap-12 mt-8">
          {/* Left Column: Form Steps */}
          <div className="flex-1 space-y-8">
            <div className="mb-8">
              <h1 className="font-serif text-3xl">Finalizar Compra</h1>
            </div>

            {/* Step 1: Identificação */}
            <div className={`border p-6 transition-opacity ${step !== 1 && 'opacity-60'}`}>
              <h2 className="text-lg font-medium mb-4 flex justify-between items-center">
                <span>1. Identificação</span>
                {step > 1 && (
                  <Button variant="link" onClick={() => setStep(1)} className="p-0 h-auto">
                    Editar
                  </Button>
                )}
              </h2>
              {step === 1 ? (
                <div className="space-y-4 animate-fade-in">
                  {userEmail ? (
                    <div className="space-y-4">
                      <p className="text-sm font-medium">Você está logado como: {userEmail}</p>
                      <Button className="w-full rounded-none h-12 mt-4" onClick={() => setStep(2)}>
                        Continuar para Entrega
                      </Button>
                    </div>
                  ) : (
                    <>
                      <div className="space-y-2">
                        <Label htmlFor="email">E-mail</Label>
                        <Input
                          id="email"
                          type="email"
                          autoComplete="email"
                          value={guestEmail}
                          onChange={(e) => setGuestEmail(e.target.value)}
                          placeholder="seu@email.com"
                          className="rounded-none h-12"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="firstName">Nome</Label>
                          <Input
                            id="firstName"
                            autoComplete="given-name"
                            value={firstName}
                            onChange={(e) => setFirstName(e.target.value)}
                            className="rounded-none h-12"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="lastName">Sobrenome</Label>
                          <Input
                            id="lastName"
                            autoComplete="family-name"
                            value={lastName}
                            onChange={(e) => setLastName(e.target.value)}
                            className="rounded-none h-12"
                          />
                        </div>
                        <div className="space-y-2 col-span-2">
                          <Label htmlFor="phone">Telefone</Label>
                          <Input
                            id="phone"
                            type="tel"
                            autoComplete="tel"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="(11) 99999-9999"
                            className="rounded-none h-12"
                          />
                        </div>
                      </div>
                      <Button className="w-full rounded-none h-12 mt-4" onClick={() => setStep(2)}>
                        Continuar para Entrega
                      </Button>
                    </>
                  )}
                </div>
              ) : (
                <p className="text-muted-foreground text-sm">{displayEmail || 'Convidado'}</p>
              )}
            </div>

            {/* Step 2: Entrega */}
            <div className={`border p-6 transition-opacity ${step !== 2 && 'opacity-60'}`}>
              <h2 className="text-lg font-medium mb-4 flex justify-between items-center">
                <span>2. Entrega</span>
                {step > 2 && (
                  <Button variant="link" onClick={() => setStep(2)} className="p-0 h-auto">
                    Editar
                  </Button>
                )}
              </h2>
              {step === 2 && (
                <div className="space-y-4 animate-fade-in">
                  <div className="space-y-2">
                    <Label htmlFor="cep">CEP</Label>
                    <div className="flex gap-2">
                      <Input
                        id="cep"
                        inputMode="numeric"
                        value={cep}
                        onChange={(e) => {
                          let value = e.target.value.replace(/\D/g, '')
                          if (value.length > 5) value = value.replace(/^(\d{5})(\d)/, '$1-$2')
                          setCep(value)
                          if (value.replace(/\D/g, '').length !== 8) {
                            setCepNotFound(false)
                          }
                        }}
                        onBlur={(e) => handleCepLookup(e.target.value)}
                        maxLength={9}
                        placeholder="00000-000"
                        className="rounded-none h-12 w-1/3"
                      />
                      {isCepLoading && (
                        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground self-center ml-1" />
                      )}
                    </div>
                    {cepNotFound && (
                      <p className="text-sm text-red-600 mt-1">
                        CEP não encontrado. Preencha o endereço manualmente.
                      </p>
                    )}
                    {cepError && !cepNotFound && (
                      <p className="text-sm text-amber-600 mt-1">{cepError}</p>
                    )}
                  </div>

                  <div className="flex items-center justify-between border p-4 text-sm">
                    <div>
                      <p className="font-medium">Frete</p>
                      <p className="text-xs text-muted-foreground">
                        {deliveryDays
                          ? `Prazo estimado: ${deliveryDays} dias`
                          : 'Valor calculado após a confirmação do pedido'}
                      </p>
                    </div>
                    <p className="font-medium">
                      {shippingCost > 0
                        ? `R$ ${shippingCost.toFixed(2).replace('.', ',')}`
                        : 'A calcular'}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="address">Rua *</Label>
                    <Input
                      id="address"
                      autoComplete="address-line1"
                      value={addressStreet}
                      onChange={(e) => setAddressStreet(e.target.value)}
                      disabled={isCepLoading}
                      className="rounded-none h-12"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="number">Número *</Label>
                      <Input
                        id="number"
                        inputMode="numeric"
                        autoComplete="off"
                        value={addressNumber}
                        onChange={(e) => setAddressNumber(e.target.value)}
                        className="rounded-none h-12"
                      />
                    </div>
                    <div className="space-y-2 col-span-2">
                      <Label htmlFor="complement">Complemento</Label>
                      <Input
                        id="complement"
                        autoComplete="off"
                        value={addressComplement}
                        onChange={(e) => setAddressComplement(e.target.value)}
                        className="rounded-none h-12"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="neighborhood">Bairro *</Label>
                    <Input
                      id="neighborhood"
                      value={addressNeighborhood}
                      onChange={(e) => setAddressNeighborhood(e.target.value)}
                      disabled={isCepLoading}
                      className="rounded-none h-12"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="city">Cidade *</Label>
                      <Input
                        id="city"
                        value={addressCity}
                        onChange={(e) => setAddressCity(e.target.value)}
                        disabled={isCepLoading}
                        className="rounded-none h-12"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="state">Estado *</Label>
                      <Input
                        id="state"
                        value={addressState}
                        onChange={(e) => setAddressState(e.target.value.toUpperCase())}
                        maxLength={2}
                        disabled={isCepLoading}
                        className="rounded-none h-12"
                      />
                    </div>
                  </div>
                  <Button
                    className="w-full rounded-none h-12 mt-4"
                    onClick={() => {
                      if (
                        !cep ||
                        !addressStreet ||
                        !addressNumber ||
                        !addressNeighborhood ||
                        !addressCity ||
                        !addressState
                      ) {
                        toast({
                          title: 'Preencha todos os campos de endereço obrigatórios',
                          variant: 'destructive',
                        })
                        return
                      }
                      setStep(3)
                    }}
                  >
                    Continuar para Pagamento
                  </Button>
                </div>
              )}
            </div>

            {/* Step 3: Pagamento */}
            <div className={`border p-6 transition-opacity ${step !== 3 && 'opacity-60'}`}>
              <h2 className="text-lg font-medium mb-4">3. Pagamento</h2>
              {step === 3 && (
                <div className="space-y-6 animate-fade-in">
                  <div className="flex border rounded-none overflow-hidden">
                    <button
                      className={`flex-1 py-3 text-sm font-medium ${paymentMethod === 'credit' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
                      onClick={() => setPaymentMethod('credit')}
                    >
                      Cartão de Crédito
                    </button>
                    <button
                      className={`flex-1 py-3 text-sm font-medium ${paymentMethod === 'pix' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
                      onClick={() => setPaymentMethod('pix')}
                    >
                      Pix
                    </button>
                  </div>

                  {paymentMethod === 'credit' ? (
                    <div className="space-y-4 text-center py-6">
                      <p className="text-lg font-medium mb-4">Conclua sua compra em crédito aqui</p>
                      <Button
                        asChild
                        className="w-full rounded-none h-14 text-lg bg-[#25D366] hover:bg-[#128C7E] text-white"
                      >
                        <a
                          href="https://wa.me/5511934160219?text=Ol%C3%A1%2C%20preciso%20de%20ajuda%20para%20finalizar%20minha%20compra"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Falar com Atendente
                        </a>
                      </Button>
                    </div>
                  ) : pixGenerated ? (
                    <div className="space-y-6 flex flex-col items-center py-4 animate-fade-in">
                      <div className="bg-green-50 text-green-700 p-4 rounded-lg w-full text-center mb-2 font-medium">
                        Pedido criado com sucesso!
                      </div>
                      <p className="font-medium text-lg text-center">
                        Abra o aplicativo do seu banco e escaneie o QR Code para pagar
                      </p>
                      <div className="bg-white p-4 rounded-lg border">
                        <img
                          src={`https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(pixPayload)}`}
                          alt="PIX QR Code"
                          width={192}
                          height={192}
                          loading="lazy"
                          decoding="async"
                          className="w-48 h-48 mix-blend-multiply"
                        />{' '}
                      </div>
                      <div className="w-full max-w-sm space-y-2">
                        <Label>Ou copie o código Pix:</Label>
                        <div className="flex gap-2">
                          <Input value={pixPayload} readOnly className="font-mono text-xs" />
                          <Button variant="outline" onClick={copyPixKey} title="Copiar">
                            <Copy className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4 text-center py-6">
                      <p className="text-2xl font-medium text-primary mb-2">
                        Total a pagar: R$ {total.toFixed(2).replace('.', ',')}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        Chave Pix será gerada com o valor exato da compra.
                      </p>

                      {pixError && (
                        <div className="bg-red-50 text-red-600 p-3 rounded text-sm mb-4">
                          Houve um erro ao gerar seu pedido. Por favor, tente novamente.
                        </div>
                      )}

                      <Button
                        className="w-full rounded-none h-14 text-lg flex items-center justify-center gap-2"
                        onClick={handleGeneratePix}
                        disabled={isGeneratingPix}
                      >
                        <Lock className="h-4 w-4" />
                        {isGeneratingPix
                          ? 'Processando...'
                          : pixError
                            ? 'Tentar novamente'
                            : 'Finalizar Compra'}
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Order Summary */}
          <div className="w-full lg:w-96">
            <div className="bg-cream-dark/20 border p-6 sticky top-28">
              <h3 className="font-serif text-xl mb-6">Resumo do Pedido</h3>

              <div className="space-y-4 mb-6">
                {items.map((item) => {
                  const itemImages = imagesMap[`${item.id}-${item.color}`] || [item.image]
                  return (
                    <div key={`${item.id}-${item.color}-${item.size}`} className="flex gap-4">
                      <div className="h-24 w-20 bg-muted flex-shrink-0 group relative">
                        <Carousel opts={{ loop: true, align: 'start' }} className="w-full h-full">
                          <CarouselContent className="-ml-0 h-full">
                            {itemImages.map((img, i) => (
                              <CarouselItem key={i} className="pl-0 basis-full h-full">
                                <ProgressiveImage
                                  src={optimizeImage(img, {
                                    width: 120,
                                    height: 150,
                                    quality: 80,
                                    format: 'webp',
                                  })}
                                  alt={`${item.name} ${i + 1}`}
                                  loading={i === 0 ? 'eager' : 'lazy'}
                                  decoding="async"
                                  width={80}
                                  height={96}
                                  containerClassName="w-full h-full"
                                  className="w-full h-full object-cover"
                                />
                              </CarouselItem>
                            ))}
                          </CarouselContent>
                          {itemImages.length > 1 && (
                            <>
                              <CarouselPrevious className="left-1 h-5 w-5 opacity-0 group-hover:opacity-100 transition-opacity disabled:opacity-0" />
                              <CarouselNext className="right-1 h-5 w-5 opacity-0 group-hover:opacity-100 transition-opacity disabled:opacity-0" />
                            </>
                          )}
                        </Carousel>
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-medium">{item.name}</p>
                        <p className="text-xs text-muted-foreground">
                          Cor: {item.color} | Tam: {item.size} | Qtd: {item.quantity}
                        </p>
                        <p className="text-sm font-medium mt-1">
                          R$ {(item.price * item.quantity).toFixed(2).replace('.', ',')}
                        </p>
                      </div>
                    </div>
                  )
                })}
              </div>

              <Separator className="mb-6" />

              <div className="space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span>R$ {subtotal.toFixed(2).replace('.', ',')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Frete</span>
                  <span className="text-green-600 font-medium">
                    {shippingCost === 0
                      ? 'A calcular'
                      : `R$ ${shippingCost.toFixed(2).replace('.', ',')}`}
                  </span>
                </div>
                <Separator className="my-2" />
                <div className="flex justify-between text-base font-medium">
                  <span>Total</span>
                  <span>R$ {total.toFixed(2).replace('.', ',')}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default Checkout
