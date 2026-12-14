import { useEffect, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router'
import { useGate } from '../hooks/data'
import { clearInvite, rememberInvite } from '../lib/invite'

/** 초대 링크(/join?code=ABC123): 코드를 기억해두고 가입/연결 화면으로 보낸다 */
export default function JoinPage() {
  const gate = useGate()
  const [params] = useSearchParams()
  const code = (params.get('code') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (gate === 'loading') return
    if (gate === 'ready') {
      // 이미 연결된 계정이면 코드를 남겨두지 않는다 (로그아웃 후 다른 계정에 잘못 들어가지 않게)
      clearInvite()
      return
    }
    if (code) rememberInvite(code)
    setSaved(true)
  }, [gate, code])

  if (gate === 'ready') {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <p className="text-4xl">💞</p>
        <p className="mt-4 font-bold">이미 짝꿍이랑 연결된 계정이야</p>
        <p className="mt-1 text-sm text-ink-sub">
          다른 계정으로 초대를 받으려면 '정보' 탭에서 로그아웃한 다음 링크를 다시 열어줘
        </p>
        <Link to="/" replace className="mt-6 rounded-2xl bg-primary px-6 py-3 text-[15px] font-bold text-white">
          우리 기록장으로 가기
        </Link>
      </div>
    )
  }
  if (!saved) return null
  return <Navigate to="/onboarding" replace />
}
