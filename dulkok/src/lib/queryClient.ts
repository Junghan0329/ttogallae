import { QueryClient } from '@tanstack/react-query'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, refetchOnWindowFocus: true, retry: 1 },
  },
})

/** 쿼리 키 모음 */
export const qk = {
  me: (userId: string | undefined) => ['me', userId] as const,
  couple: (coupleId: string | undefined) => ['couple', coupleId] as const,
  visits: (coupleId: string | undefined) => ['visits', coupleId] as const,
  sharedPlaces: (coupleId: string | undefined) => ['sharedPlaces', coupleId] as const,
  photoUrl: (photoId: string | undefined) => ['photoUrl', photoId] as const,
}
