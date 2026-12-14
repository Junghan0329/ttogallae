import type { MapApp } from '../lib/mapApps'
import { createLocalSetting } from './localStore'

/** 장소를 열 때 먼저 쓸 지도 앱. 사람마다 쓰는 앱이 달라서 기기(브라우저)별로 저장한다. */
const store = createLocalSetting<MapApp>({
  key: 'ttogallae.mapApp',
  fallback: 'kakao',
  decode: (raw) => (raw === 'naver' ? 'naver' : 'kakao'),
  encode: (app) => app,
})

export const setPreferredMapApp = store.set

export function usePreferredMapApp(): MapApp {
  return store.useValue()
}
