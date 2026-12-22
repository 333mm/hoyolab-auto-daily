#!/usr/bin/env node
// Fetches Genshin resin from HoYoLAB Real-Time Notes and records
// stamina-state.json. The file is rewritten when the predicted full
// time moves materially, or as a freshness heartbeat once the previous
// checked_at is over two hours old, so readers can tell how fresh the
// value is even when scheduled runs are thinned by GitHub.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'

const STATE_FILE = 'stamina-state.json'
const cookie = (process.env.COOKIE || '').split('\n')[0].trim()
if (!cookie) throw new Error('COOKIE environment variable not set!')

const DS_SALT = '6s25p5ox5y14umn1p61aqyyvbvvl3lrt'
function ds() {
  const t = Math.floor(Date.now() / 1000)
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
  let r = ''
  for (let i = 0; i < 6; i++) r += chars[Math.floor(Math.random() * chars.length)]
  const hash = createHash('md5').update(`salt=${DS_SALT}&t=${t}&r=${r}`).digest('hex')
  return `${t},${r},${hash}`
}

async function get(url, useDs) {
  const headers = {
    cookie,
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
    referer: 'https://act.hoyolab.com/',
    origin: 'https://act.hoyolab.com',
    'x-rpc-app_version': '1.5.0',
    'x-rpc-client_type': '5',
    'x-rpc-language': 'ja-jp',
  }
  if (useDs) headers.DS = ds()
  const res = await fetch(url, { headers })
  const json = await res.json()
  if (json.retcode !== 0) {
    const err = new Error(`retcode ${json.retcode}: ${json.message || ''}`)
    err.retcode = json.retcode
    throw err
  }
  return json.data
}

function writeState(state) {
  let prev = null
  if (existsSync(STATE_FILE)) {
    try { prev = JSON.parse(readFileSync(STATE_FILE, 'utf8')) } catch {}
  }
  const sameFull = prev && state.full_at && prev.full_at &&
    Math.abs(Date.parse(state.full_at) - Date.parse(prev.full_at)) < 10 * 60 * 1000
  const sameError = prev && state.error && prev.error === state.error
  const stale = !prev?.checked_at ||
    Date.now() - Date.parse(prev.checked_at) > 2 * 60 * 60 * 1000
  if ((sameFull && !stale) || sameError) {
    console.log('No material change; state file left as-is.')
    return
  }
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2) + '\n')
  console.log('State updated:', JSON.stringify(state))
}

try {
  const roles = await get(
    'https://api-account-os.hoyolab.com/account/binding/api/getUserGameRolesByCookie?game_biz=hk4e_global',
    false,
  )
  const list = (roles.list || []).sort((a, b) => b.level - a.level)
  if (!list.length) throw new Error('No Genshin account bound to this cookie')
  const acc = list[0]
  const note = await get(
    `https://bbs-api-os.hoyolab.com/game_record/genshin/api/dailyNote?server=${acc.region}&role_id=${acc.game_uid}`,
    true,
  )
  const current = Number(note.current_resin)
  const max = Number(note.max_resin)
  const recovery = Number(note.resin_recovery_time)
  writeState({
    game: 'genshin',
    current,
    max,
    regen_seconds_per_unit: 480,
    checked_at: new Date().toISOString(),
    full_at: new Date(Date.now() + recovery * 1000).toISOString(),
  })
} catch (e) {
  writeState({
    game: 'genshin',
    checked_at: new Date().toISOString(),
    error: e.retcode ? `retcode_${e.retcode}` : 'fetch_failed',
  })
  console.error(e.message)
}
