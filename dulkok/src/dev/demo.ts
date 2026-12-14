// 개발용 미리보기(데모) 모드: Supabase 키 없이 `npm run dev`로 켜면 가짜 커플 데이터로 화면을 볼 수 있다.
// main.tsx 에서 import.meta.env.DEV 일 때만 동적으로 불러오므로 배포 빌드에는 포함되지 않는다.
// 저장·수정 같은 서버 쓰기는 동작하지 않는다 (화면 확인용).
import { format, subDays } from 'date-fns'
import { qk, queryClient } from '../lib/queryClient'
import { demoView } from '../lib/supabase'
import type { CoupleProfile, PlaceVisit, SharedPlace } from '../types'

export const DEMO_USER_ID = 'demo-user-a'
const COUPLE_ID = 'demo-couple'

const ymd = (daysAgo: number) => format(subDays(new Date(), daysAgo), 'yyyy-MM-dd')
const iso = (daysAgo: number) => subDays(new Date(), daysAgo).toISOString()

/** 파스텔 배경 + 큰 이모지로 된 가짜 사진 */
function fakePhoto(emoji: string, from: string, to: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>
<rect width="800" height="600" fill="url(#g)"/>
<text x="400" y="360" font-size="220" text-anchor="middle">${emoji}</text></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

const PHOTOS: Record<string, string> = {
  p1: fakePhoto('☕', '#FFE3EC', '#FFC2D4'),
  p2: fakePhoto('🍰', '#FFF1D6', '#FFD9E6'),
  p3: fakePhoto('🍝', '#FFE9D6', '#FFC9B5'),
  p4: fakePhoto('🌸', '#E8F3FF', '#FFE0EE'),
  p5: fakePhoto('🖼️', '#EDE7FF', '#D9E8FF'),
  p6: fakePhoto('🎡', '#DDF2FF', '#FFE3F1'),
  p7: fakePhoto('🍷', '#F6E1FF', '#FFD0DC'),
  p8: fakePhoto('🎳', '#E2F7EE', '#E3EEFF'),
}

const couple: CoupleProfile = {
  id: COUPLE_ID,
  anniversaryDate: ymd(299),
  partners: {
    partner_a: { id: 'partner_a', name: '콩이', avatarEmoji: '🐰' },
    partner_b: { id: 'partner_b', name: '곰돌', avatarEmoji: '🐻' },
  },
  joined: { partner_a: true, partner_b: true },
  inviteCode: null,
  inviteExpiresAt: null,
  createdAt: iso(299),
  updatedAt: iso(1),
}

function visit(v: Partial<PlaceVisit> & Pick<PlaceVisit, 'id' | 'placeName' | 'region' | 'category' | 'visitDate'>): PlaceVisit {
  return {
    coupleId: COUPLE_ID,
    tags: [],
    photoIds: [],
    reviews: {},
    createdBy: 'partner_a',
    createdAt: iso(0),
    updatedAt: iso(0),
    ...v,
  }
}

const visits: PlaceVisit[] = [
  visit({
    id: 'v1',
    placeName: '몽글몽글 카페',
    region: '성수동',
    address: '서울 성동구 연무장길 12',
    category: 'cafe',
    visitDate: ymd(1),
    lat: 37.5446,
    lng: 127.0557,
    tags: ['분위기맛집', '사진맛집'],
    photoIds: ['p1', 'p2'],
    links: [{ url: 'https://booking.naver.com/', label: '네이버 예약' }],
    reviews: {
      partner_a: { partnerId: 'partner_a', rating: 5, revisitIntent: 'yes', comment: '딸기 라떼 진짜 맛있었어 🍓', highlight: '딸기 라떼', updatedAt: iso(1) },
      partner_b: { partnerId: 'partner_b', rating: 4.5, revisitIntent: 'yes', comment: '창가 자리 햇살 최고', updatedAt: iso(1) },
    },
  }),
  visit({
    id: 'v2',
    placeName: '파스타 공방',
    region: '연남동',
    category: 'restaurant',
    visitDate: ymd(9),
    lat: 37.5625,
    lng: 126.9236,
    tags: ['기념일'],
    photoIds: ['p3'],
    reviews: {
      partner_a: { partnerId: 'partner_a', rating: 4, revisitIntent: 'maybe', comment: '양이 좀 적었지만 맛있었다', updatedAt: iso(9) },
      partner_b: { partnerId: 'partner_b', rating: 2.5, revisitIntent: 'no', comment: '웨이팅이 너무 길었어', updatedAt: iso(9) },
    },
    createdBy: 'partner_b',
  }),
  visit({
    id: 'v3',
    placeName: '석촌호수 벚꽃길',
    region: '잠실',
    category: 'outdoor',
    visitDate: ymd(32),
    lat: 37.5087,
    lng: 127.1037,
    tags: ['야경'],
    photoIds: ['p4'],
    reviews: {
      partner_b: { partnerId: 'partner_b', rating: 5, revisitIntent: 'yes', comment: '내년에도 꼭 같이 오자 🌸', updatedAt: iso(32) },
    },
    createdBy: 'partner_b',
  }),
  visit({
    id: 'v4',
    placeName: '빛의 미술관',
    region: '을지로',
    category: 'exhibition',
    visitDate: ymd(57),
    lat: 37.5663,
    lng: 126.9910,
    photoIds: ['p5'],
    reviews: {
      partner_a: { partnerId: 'partner_a', rating: 4.5, revisitIntent: 'yes', comment: '몽환적이고 예뻤어', updatedAt: iso(57) },
      partner_b: { partnerId: 'partner_b', rating: 4.5, revisitIntent: 'yes', comment: '사진 백 장 찍음', updatedAt: iso(57) },
    },
  }),
  visit({
    id: 'v5',
    placeName: '월미도 놀이공원',
    region: '인천',
    category: 'travel',
    visitDate: ymd(99),
    lat: 37.4753,
    lng: 126.5978,
    tags: ['야경'],
    photoIds: ['p6'],
    reviews: {
      partner_a: { partnerId: 'partner_a', rating: 5, revisitIntent: 'yes', comment: '100일 데이트 💯', updatedAt: iso(99) },
      partner_b: { partnerId: 'partner_b', rating: 5, revisitIntent: 'yes', comment: '바이킹 또 타자', updatedAt: iso(99) },
    },
  }),
  visit({
    id: 'v6',
    placeName: '골목 와인바',
    region: '한남동',
    category: 'bar',
    visitDate: ymd(140),
    photoIds: ['p7'],
    reviews: {
      partner_a: { partnerId: 'partner_a', rating: 3.5, revisitIntent: 'maybe', comment: '분위기는 좋았는데 비쌌다', updatedAt: iso(140) },
    },
  }),
  visit({
    id: 'v7',
    placeName: '스트라이크 볼링장',
    region: '건대',
    category: 'activity',
    visitDate: ymd(175),
    lat: 37.5404,
    lng: 127.0692,
    photoIds: ['p8'],
    reviews: {
      partner_a: { partnerId: 'partner_a', rating: 4, revisitIntent: 'yes', comment: '내가 이겼다 ✌️', updatedAt: iso(175) },
      partner_b: { partnerId: 'partner_b', rating: 3, revisitIntent: 'maybe', comment: '다음엔 안 져', updatedAt: iso(175) },
    },
    createdBy: 'partner_b',
  }),
  // 🔁 같은 곳 재방문 미리보기: 몽글몽글 카페 첫 방문 (v1 이 2번째)
  visit({
    id: 'v8',
    placeName: '몽글몽글 카페',
    region: '성수동',
    address: '서울 성동구 연무장길 12',
    category: 'cafe',
    visitDate: ymd(150),
    lat: 37.5446,
    lng: 127.0557,
    tags: ['분위기맛집'],
    reviews: {
      partner_a: { partnerId: 'partner_a', rating: 4.5, revisitIntent: 'yes', comment: '첫 데이트 카페 ☕', updatedAt: iso(150) },
      partner_b: { partnerId: 'partner_b', rating: 4.5, revisitIntent: 'yes', comment: '또 오자!', updatedAt: iso(150) },
    },
  }),
]

/** 쿼리 캐시에 데모 데이터를 채워 넣는다. 서버 요청이 다시 나가지 않게 기본 옵션도 바꾼다 */
export function seedDemo() {
  queryClient.setDefaultOptions({
    queries: { staleTime: Infinity, gcTime: Infinity, retry: false, refetchOnWindowFocus: false, refetchInterval: false },
  })
  const profile = { id: DEMO_USER_ID, name: couple.partners.partner_a.name, avatarEmoji: couple.partners.partner_a.avatarEmoji }
  queryClient.setQueryData(qk.me(DEMO_USER_ID), {
    userId: DEMO_USER_ID,
    email: 'demo@ttogallae.app',
    profile: demoView === 'noprofile' ? null : profile,
    membership: demoView === 'noprofile' || demoView === 'nocouple' ? null : { coupleId: COUPLE_ID, slot: 'partner_a' },
  })
  queryClient.setQueryData(qk.couple(COUPLE_ID), couple)
  queryClient.setQueryData(qk.visits(COUPLE_ID), visits)
  const demoShared: SharedPlace[] = [
    {
      id: 'sp1',
      coupleId: COUPLE_ID,
      placeName: '오마카세 하루',
      region: '성수동',
      address: '서울 성동구 서울숲2길 24',
      mapUrl: 'https://map.naver.com/p/search/%EC%84%B1%EC%88%98%EB%8F%99%20%EC%98%A4%EB%A7%88%EC%B9%B4%EC%84%B8%20%ED%95%98%EB%A3%A8',
      reservationUrl: 'https://app.catchtable.co.kr/',
      note: '화요일 9시 30분 예약 오픈! 창가 자리 같이 도전하자 💗',
      openAt: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
      source: 'naver',
      createdBySlot: 'partner_b',
      seenByPartnerAt: null,
      status: 'saved',
      convertedVisitId: null,
      createdAt: iso(0),
      updatedAt: iso(0),
    },
    {
      id: 'sp2',
      coupleId: COUPLE_ID,
      placeName: '딸기 쇼트케이크 하우스',
      region: '연남동',
      address: '서울 마포구 동교로 46길 12',
      mapUrl: 'https://place.map.kakao.com/26338954',
      reservationUrl: 'https://booking.naver.com/',
      note: '주말 오후엔 품절이래! 오전 11시 픽업 예약해두자 🍓',
      source: 'kakao',
      createdBySlot: 'partner_a',
      seenByPartnerAt: iso(0),
      status: 'saved',
      convertedVisitId: null,
      createdAt: iso(1),
      updatedAt: iso(1),
    },
  ]
  queryClient.setQueryData(qk.sharedPlaces(COUPLE_ID), { items: demoShared })
  for (const [id, url] of Object.entries(PHOTOS)) queryClient.setQueryData(qk.photoUrl(id), url)
}
