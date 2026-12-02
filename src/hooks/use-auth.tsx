import { createContext, useContext, useEffect, useState, ReactNode } from 'react'
import pb from '@/lib/pocketbase/client'
import type { RecordModel } from 'pocketbase'
import { getErrorMessage } from '@/lib/pocketbase/errors'

export interface AuthUser {
  id: string
  email: string
  name: string
  role: string
  avatarUrl?: string | null
}

interface AuthContextType {
  user: AuthUser | null
  /** Registro cru do PocketBase (mantém compat com telas que usam user.id) */
  profile: RecordModel | null
  signUp: (email: string, password: string, metadata?: any) => Promise<{ error: any }>
  signIn: (email: string, password: string) => Promise<{ error: any; data?: any }>
  signOut: () => Promise<{ error: any }>
  resetPassword: (email: string) => Promise<{ error: any }>
  updatePassword: (password: string) => Promise<{ error: any }>
  updateProfile: (data: { name?: string; avatar?: File }) => Promise<{ error: any }>
  loading: boolean
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within an AuthProvider')
  return context
}

// Mapeia o erro cru do PocketBase para uma mensagem amigável e sem ambiguidade.
function toFriendlyError(err: any) {
  if (!err) return null
  const msg = getErrorMessage(err)
  const lower = (msg || '').toLowerCase()
  const status = err?.status || err?.response?.status || 0

  if (
    status === 400 &&
    (lower.includes('failed to authenticate') ||
      lower.includes('invalid login') ||
      lower.includes('credenciais'))
  ) {
    return {
      message: 'E-mail ou senha incorretos. Verifique e tente novamente.',
      code: 'invalid_credentials',
      status: 400,
    }
  }
  if (
    lower.includes('not verified') ||
    lower.includes('não confirmado') ||
    lower.includes('nao confirmado')
  ) {
    return {
      message: 'E-mail ainda não confirmado. Verifique sua caixa de entrada.',
      code: 'email_not_confirmed',
      status: 400,
    }
  }
  if (lower.includes('too many requests') || status === 429) {
    return {
      message: 'Muitas tentativas seguidas. Aguarde um minuto e tente novamente.',
      code: 'rate_limited',
      status: 429,
    }
  }
  if (
    lower.includes('failed to fetch') ||
    lower.includes('network') ||
    lower.includes('load failed')
  ) {
    return {
      message: 'Erro de conexão com o servidor. Verifique sua internet e tente novamente.',
      code: 'network_error',
      status: 0,
    }
  }
  return { message: msg || 'Erro inesperado ao fazer login.', status }
}

const mapUser = (rec: RecordModel): AuthUser => ({
  id: rec.id,
  email: rec.email,
  name: rec.name || rec.email,
  role: rec.role || 'customer',
  avatarUrl: rec.avatar ? pb.files.getUrl(rec, rec.avatar) : null,
})

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [profile, setProfile] = useState<RecordModel | null>(pb.authStore.record as any)
  const [user, setUser] = useState<AuthUser | null>(
    pb.authStore.isValid ? mapUser(pb.authStore.record as any) : null,
  )
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const sync = (record: RecordModel | null) => {
      setProfile(record)
      setUser(record && pb.authStore.isValid ? mapUser(record) : null)
    }

    // Estado inicial: valida o token em cache (sem rede se ainda válido)
    if (pb.authStore.isValid) {
      sync(pb.authStore.record as any)
      // Revalida em background para não travar a tela se o token expirou
      pb.collection('users')
        .authRefresh()
        .then(({ record }) => sync(record))
        .catch(() => {
          // token expirado/revogado: mantém o usuário visível até a próxima navegação,
          // mas se a API falhar de novo limpa a sessão
          pb.collection('users')
            .authRefresh()
            .catch(() => {
              pb.authStore.clear()
              sync(null)
            })
        })
    }
    setLoading(false)

    return pb.authStore.onChange((_token, record) => {
      sync(record as any)
    })
  }, [])

  const signUp = async (email: string, password: string, metadata?: any) => {
    try {
      await pb.collection('users').create({
        email,
        password,
        passwordConfirm: password,
        name: metadata?.name || '',
        role: 'customer',
      })
      // Se o auth exige verificação, pedimos o e-mail de confirmação
      try {
        await pb.collection('users').requestVerification(email)
      } catch {
        // Ok se o envio falhar — o cadastro já foi criado
      }
      return { error: null }
    } catch (err) {
      return { error: toFriendlyError(err) }
    }
  }

  const signIn = async (email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase()
    try {
      const auth = await pb.collection('users').authWithPassword(cleanEmail, password)
      return { data: auth, error: null }
    } catch (err) {
      console.warn('[PocketBase Auth] authWithPassword falhou:', getErrorMessage(err))
      return { data: null, error: toFriendlyError(err) }
    }
  }

  const signOut = async () => {
    pb.authStore.clear()
    return { error: null }
  }

  const resetPassword = async (email: string) => {
    try {
      await pb.collection('users').requestPasswordReset(email.trim().toLowerCase())
      return { error: null }
    } catch (err) {
      return { error: toFriendlyError(err) }
    }
  }

  const updatePassword = async (password: string) => {
    try {
      if (!pb.authStore.isValid) throw new Error('Sessão expirada. Faça login novamente.')
      await pb
        .collection('users')
        .update(pb.authStore.record!.id, { password, passwordConfirm: password })
      return { error: null }
    } catch (err) {
      return { error: toFriendlyError(err) }
    }
  }

  const updateProfile = async (data: { name?: string; avatar?: File }) => {
    try {
      if (!pb.authStore.isValid) throw new Error('Sessão expirada. Faça login novamente.')
      const payload: any = {}
      if (data.name !== undefined) payload.name = data.name
      if (data.avatar) payload.avatar = data.avatar
      await pb.collection('users').update(pb.authStore.record!.id, payload)
      return { error: null }
    } catch (err) {
      return { error: toFriendlyError(err) }
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        signUp,
        signIn,
        signOut,
        resetPassword,
        updatePassword,
        updateProfile,
        loading,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
