declare module '#auth-utils' {
  interface User {
    id: number
    displayName: string
    anonymousDefault?: boolean
    currency?: string
    createdAt?: number
  }

  interface SecureSessionData {
    firebaseRefreshToken?: string
  }
}

export {}
