// 또갈래 데이터 모델 — docs/PLAN.md 5장

export type PartnerId = 'partner_a' | 'partner_b'

export interface Partner {
  id: PartnerId
  name: string // 애칭 (예: "민수")
  avatarEmoji: string // 예: "🐻"
}

export interface CoupleProfile {
  id: string
  anniversaryDate: string // 사귄 날 YYYY-MM-DD
  /** 아직 안 들어온 자리는 '짝꿍' 자리표시 정보가 들어간다 (joined[pid] === false) */
  partners: Record<PartnerId, Partner>
  joined?: Record<PartnerId, boolean>
  inviteCode?: string | null // 짝꿍이 들어오기 전까지만 있음
  inviteExpiresAt?: string | null // 초대 코드 만료 시각 (ISO)
  createdAt: string
  updatedAt: string
}

/** 로그인한 사람의 프로필 */
export interface Profile {
  id: string
  name: string
  avatarEmoji: string
}

/** 로그인한 사람이 속한 커플과 자리 */
export interface Membership {
  coupleId: string
  slot: PartnerId
}

export type PlaceCategory = 'cafe' | 'restaurant' | 'bar' | 'exhibition' | 'outdoor' | 'travel' | 'activity' | 'etc'

/** yes: 또 갈래, maybe: 무난해요, no: 한 번으로 충분 */
export type RevisitIntent = 'yes' | 'maybe' | 'no'

export interface PartnerReview {
  partnerId: PartnerId
  rating: number // 0.5 ~ 5.0, 0.5 단위
  revisitIntent: RevisitIntent
  comment: string // 한 줄 후기 (최대 200자)
  highlight?: string // 기억에 남는 메뉴/포인트
  updatedAt: string
}

/** 장소에 붙이는 링크 (예약, 인스타, 메뉴판 등). url은 normalizeUrl을 거친 http(s) 주소 */
export interface PlaceLink {
  url: string
  label?: string // 사용자가 붙인 이름 (없으면 describeLink(url).label 사용)
}

export interface PlaceVisit {
  id: string
  coupleId: string
  placeName: string
  region: string // 동네/지역 (예: "성수동")
  address?: string // 도로명/지번 주소
  phone?: string // 매장 전화번호 (사용자가 입력한 그대로)
  links?: PlaceLink[] // 예약·인스타·홈페이지 등 (최대 5개)
  infoNote?: string // 예약 팁 메모 (예: "매달 1일 10시 예약 오픈")
  cost?: number // 이 데이트에 쓴 돈 (원, 선택). 같은 날 기록끼리 캘린더에서 합친다
  lat?: number // 위도 (지도 핀)
  lng?: number // 경도
  kakaoPlaceId?: string // 카카오 장소 검색으로 고른 경우 장소 id
  category: PlaceCategory
  visitDate: string // YYYY-MM-DD
  tags: string[] // '#' 없이 저장 (예: "분위기맛집")
  photoIds: string[] // 0번이 대표 사진
  reviews: Partial<Record<PartnerId, PartnerReview>>
  createdBy: PartnerId
  createdAt: string
  updatedAt: string
}

export interface PhotoAsset {
  id: string
  visitId: string
  blob: Blob
  mimeType: string
  width: number
  height: number
  order: number
  createdAt: string
}

export type SharedPlaceSource = 'naver' | 'kakao' | 'manual'
export type SharedPlaceStatus = 'saved' | 'visited'

/** 가기 전 공유·예약함 장소 (지도 앱 공유·복붙 + 예약 링크 + 한마디) */
export interface SharedPlace {
  id: string
  coupleId: string
  placeName: string
  region: string
  address?: string
  mapUrl?: string
  reservationUrl?: string
  note: string // 예: "화요일 9시 30분 예약 오픈"
  openAt?: string // ISO timestamptz (선택: 예약 오픈 예정 시각)
  source: SharedPlaceSource
  createdBySlot: PartnerId
  seenByPartnerAt?: string | null
  status: SharedPlaceStatus
  convertedVisitId?: string | null
  createdAt: string
  updatedAt: string
}
