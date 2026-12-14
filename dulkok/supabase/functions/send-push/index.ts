// 3순위 선택 기능: 잠금화면 Web Push 발송용 Supabase Edge Function (Deno)
// 배포 시 필요한 시크릿(supabase secrets set):
// - VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (예: mailto:you@example.com)
// - SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (Supabase 기본 제공)
// 배포 명령: supabase functions deploy send-push

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

/** 이름 뒤 '가': 받침이 있으면 '이가' (src/lib/format.ts 의 withGa 와 같음) */
function withGa(name: string): string {
  const t = name.trim()
  const last = t.charCodeAt(t.length - 1)
  return last >= 0xac00 && last <= 0xd7a3 && (last - 0xac00) % 28 !== 0 ? `${t}이가` : `${t}가`
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) return new Response('Unauthorized', { status: 401, headers: corsHeaders })

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const vapidPublic = Deno.env.get('VAPID_PUBLIC_KEY')
    const vapidPrivate = Deno.env.get('VAPID_PRIVATE_KEY')
    const vapidSubject = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:ttogallae@example.com'

    if (!vapidPublic || !vapidPrivate) {
      return new Response(JSON.stringify({ skipped: 'vapid-not-configured' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const admin = createClient(supabaseUrl, serviceKey)
    const jwt = authHeader.replace(/^Bearer\s+/i, '')
    const {
      data: { user },
    } = await admin.auth.getUser(jwt)
    if (!user) return new Response('Unauthorized', { status: 401, headers: corsHeaders })

    const { sharedPlaceId } = (await req.json()) as { sharedPlaceId?: string }
    if (!sharedPlaceId) return new Response('Missing sharedPlaceId', { status: 400, headers: corsHeaders })

    const { data: place } = await admin
      .from('shared_places')
      .select('id, couple_id, place_name, note, reservation_url, created_by')
      .eq('id', sharedPlaceId)
      .single()

    if (!place || place.created_by !== user.id) {
      return new Response('Forbidden', { status: 403, headers: corsHeaders })
    }

    // 같은 공유로 여러 번 불러도 한 번만 보낸다 (push_sent_at 이 비어 있을 때만 원자적으로 차지)
    const { data: claimed, error: claimErr } = await admin
      .from('shared_places')
      .update({ push_sent_at: new Date().toISOString() })
      .eq('id', place.id)
      .is('push_sent_at', null)
      .select('id')
    // DB 오류(컬럼 미적용 등)는 '이미 보냄'으로 숨기지 말고 500 으로 드러낸다
    if (claimErr) throw claimErr
    if (!claimed?.length) {
      return new Response(JSON.stringify({ skipped: 'already-sent' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const { data: senderProfile } = await admin.from('profiles').select('name').eq('id', user.id).single()
    const { data: subs } = await admin
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .eq('couple_id', place.couple_id)
      .neq('user_id', user.id)

    if (!subs?.length) {
      return new Response(JSON.stringify({ sent: 0 }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate)
    const payload = JSON.stringify({
      title: `💌 ${withGa(senderProfile?.name ?? '짝꿍')} 장소를 공유했어!`,
      body: place.note ? `${place.place_name} — ${place.note}` : `${place.place_name} 확인해봐!`,
      url: place.reservation_url || './shared',
      tag: `shared-${place.id}`,
    })

    let sent = 0
    for (const sub of subs) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload,
        )
        sent += 1
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode
        if (status === 404 || status === 410) {
          await admin.from('push_subscriptions').delete().eq('id', sub.id)
        }
      }
    }

    return new Response(JSON.stringify({ sent }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
