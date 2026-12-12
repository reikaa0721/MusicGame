'use client'
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { characters, difficulties, logs, palettes, tracks, type Track } from '../lib/catalog'
import { chartFor, parseChart, type Chart } from '../lib/chart'
import { guestCredits } from '../lib/catalog'
import { defaults, outputs, restoreSettings, type Output, type Settings } from '../lib/settings'
import type { Action, Result } from '../lib/judge'
import { achievements, earned, type Profile, type RecordEntry } from '../lib/profile'
import { useMenuAudio } from './menu-audio'
import Game from './game'
import Editor from './editor'
import Calibration from './calibration'

type Screen =
  | 'opening'
  | 'home'
  | 'library'
  | 'characters'
  | 'game'
  | 'result'
  | 'settings'
  | 'profile'
  | 'board'
  | 'tutorial'
  | 'editor'
type Local = {
  records: { [key: string]: RecordEntry }
  xp: number
  plays: number
  achievements: string[]
}
const initial: Local = { records: {}, xp: 0, plays: 0, achievements: [] }
const title: Partial<Record<Screen, [string, string]>> = {
  library: ['曲库', 'SONG SELECT'],
  characters: ['回路档案', 'OPERATOR ARCHIVE'],
  settings: ['系统设置', 'SYSTEM SETTINGS'],
  profile: ['个人档案', 'PLAYER PROFILE'],
  board: ['全球排名', 'GLOBAL RANKING'],
  tutorial: ['基本演奏', 'TRAINING'],
  editor: ['谱面工坊', 'CHART WORKSHOP'],
  result: ['演奏完成', 'SIGNAL RECOVERED'],
}
function Logo({ size = 39 }: { size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} fill="none" aria-hidden="true">
      <path d="M32 3l8 20 21 9-21 8-8 21-8-21L3 32l21-9 8-20Z" stroke="currentColor" strokeWidth="2" />
      <path
        d="M32 14l4.5 13.5L50 32l-13.5 4.5L32 50l-4.5-13.5L14 32l13.5-4.5L32 14Z"
        fill="currentColor"
      />
      <path d="M12 15 51 49M50 14 13 50" stroke="currentColor" opacity=".5" />
    </svg>
  )
}
async function api(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST') {
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), path === 'scores' ? 18000 : 10500)
  try {
    const response = await fetch('/api/' + path, {
      method,
      signal: controller.signal,
      ...(body === undefined
        ? {}
        : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    })
    const data = await response.json().catch(() => null)
    if (!response.ok)
      throw Object.assign(new Error(data?.error || '云端服务暂不可用'), { status: response.status })
    if (data === null) throw new TypeError('云端响应不完整')
    return data
  } catch (error) {
    if (controller.signal.aborted) throw new TypeError('云端连接超时')
    throw error
  } finally {
    window.clearTimeout(timeout)
  }
}

function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback
  } catch {
    return fallback
  }
}
type Pending = { ticket: string; actions: Action[]; offset: number; player: string }
type Reservation = { ticket: string; chart: Chart; expires: number; player: string }
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
const localProfileKey = (id?: string | null) => (id ? 'starwave-local-' + id : 'starwave-local')
const offlineChartKey = (id: string, difficulty: number) => 'starwave-chart-' + id + ':' + difficulty
const reservedKey = (id: string, difficulty: number) => 'starwave-reserved-' + id + ':' + difficulty
export default function Page() {
  const [installHint, setInstallHint] = useState(false)
  const [screen, setScreen] = useState<Screen>('opening')
  const [ready, setReady] = useState(false)
  const [settings, setSettings] = useState<Settings>(defaults)
  const [track, setTrack] = useState<Track>(tracks[0])
  const [catalog, setCatalog] = useState<Track[]>(tracks)
  const [difficulty, setDifficulty] = useState(0)
  const [operator, setOperator] = useState(0)
  const [showLog, setShowLog] = useState(false)
  const [local, setLocal] = useState(initial)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [message, setMessage] = useState('')
  const [run, setRun] = useState<{
    chart: Chart
    id: number
    trial: boolean
    back: Screen
    track: Track
  } | null>(null)
  const [ranking, setRanking] = useState<{ name: string; score: number; rank: string }[]>([])
  const [boardVersion, setBoardVersion] = useState('')
  const [archives, setArchives] = useState<string[]>([])
  const [rankingStatus, setRankingStatus] = useState('')
  const [register, setRegister] = useState(false)
  const [profileOption, setProfileOption] = useState<'edit' | 'admin' | 'delete'>('edit')
  const [busy, setBusy] = useState(false)
  const ticket = useRef<{ id: string; player: string; reservation?: string } | null>(null)
  const installPrompt = useRef<InstallEvent | null>(null)
  const menuClick = useMenuAudio(screen, settings)
  const preview = useRef<HTMLAudioElement | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const credit = guestCredits[track.id]
  useEffect(() => {
    setPreviewing(false)
    return () => { preview.current?.pause(); preview.current = null }
  }, [screen, track.id])
  async function previewTrack() {
    if (previewing) { preview.current?.pause(); setPreviewing(false); return }
    const clip = new Audio('/audio/' + track.id + '.mp3')
    preview.current?.pause()
    preview.current = clip
    const start = credit?.preview ?? 64 * 60 / track.bpm
    clip.currentTime = start
    clip.volume = settings.volume
    clip.ontimeupdate = () => {
      if (clip.currentTime >= start + 14) { clip.pause(); setPreviewing(false) }
    }
    try { await clip.play(); if (preview.current === clip) setPreviewing(true) }
    catch { if (preview.current === clip) setMessage('试听加载失败') }
  }
  const carousel = useRef<HTMLDivElement>(null)
  const drafts = useRef<Record<string, Chart>>({})
  const activeTheme =
    screen === 'characters'
      ? operator
      : screen === 'library' || screen === 'result' || screen === 'game'
        ? track.theme
        : settings.theme
  const visibleCatalog = catalog.filter((item) => item.visible !== false)
  const key = track.id + ':' + difficulty
  const best =
    profile?.records[key] && profile.records[key].score >= (local.records[key]?.score ?? 0)
      ? profile.records[key]
      : local.records[key]

  async function sync() {
    let session: Profile | null
    try {
      session = (await api('me')).profile
      applyProfile(session)
    } catch {
      return
    }
    if (!session) return
    for (const pending of read<Pending[]>('starwave-pending', [])) {
      if (pending.player !== session.id) continue
      try {
        const { player: _, ...payload } = pending
        const data = await api('scores', payload)
        applyProfile(data.profile)
      } catch (error) {
        if (
          error instanceof TypeError ||
          [401, 429].includes(Number((error as { status?: number }).status)) ||
          Number((error as { status?: number }).status) >= 500
        )
          return
      }
      localStorage.setItem(
        'starwave-pending',
        JSON.stringify(
          read<Pending[]>('starwave-pending', []).filter((item) => item.ticket !== pending.ticket)
        )
      )
    }
  }
  function applyProfile(value: Profile | null) {
    setProfile(value)
    setLocal(read(localProfileKey(value?.id), initial))
    if (value) localStorage.setItem('starwave-linked-player', JSON.stringify(value.id))
    else localStorage.removeItem('starwave-linked-player')
  }
  useEffect(() => {
    const viewport = window.visualViewport
    const resize = () => document.documentElement.style.setProperty('--visible-height', (viewport?.height ?? innerHeight) + 'px')
    resize()
    viewport?.addEventListener('resize', resize)
    setInstallHint(/iPhone/.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches && !localStorage.getItem('starwave-install-hint'))
    setReady(true)
    setSettings(restoreSettings(read('starwave-settings', {})))
    setLocal(read(localProfileKey(read<string | null>('starwave-linked-player', null)), initial))
    applyCatalog(read('starwave-catalog', tracks))
    void api('catalog')
      .then((data) => applyCatalog(data.tracks))
      .catch(() => {})
    void sync()
    const online = () => {
      void sync()
      void api('catalog')
        .then((data) => applyCatalog(data.tracks))
        .catch(() => {})
    }
    const prompt = (event: Event) => {
      event.preventDefault()
      installPrompt.current = event as InstallEvent
    }
    window.addEventListener('online', online)
    window.addEventListener('beforeinstallprompt', prompt)
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production')
      void navigator.serviceWorker.register('/sw.js').catch(() => {})
    return () => {
      viewport?.removeEventListener('resize', resize)
      window.removeEventListener('online', online)
      window.removeEventListener('beforeinstallprompt', prompt)
    }
  }, [])
  useEffect(() => {
    if (screen !== 'board') return
    let current = true
    setRankingStatus('正在读取排行榜…')
    setRanking([])
    api('board?track=' + track.id + '&difficulty=' + difficulty + (boardVersion ? '&version=' + boardVersion : ''))
      .then((data) => {
        if (current) {
          setArchives(data.archives ?? [])
          setRanking(data.entries)
          setRankingStatus(data.entries.length ? '' : '暂无已验证成绩')
        }
      })
      .catch((error) => {
        if (current) setRankingStatus(error.message)
      })
    return () => {
      current = false
    }
  }, [screen, track, difficulty, boardVersion])
  useEffect(() => {
    if (screen === 'library')
      carousel.current
        ?.querySelector('[aria-selected=true]')
        ?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [screen, track])
  useEffect(() => {
    if (screen !== 'library' || !navigator.onLine) return
    const network = (
      navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
    ).connection
    if (network?.saveData || network?.effectiveType?.includes('2g')) return
    const timer = window.setTimeout(() => {
      void import('../lib/audio')
        .then(({ preloadAudio }) => preloadAudio('/audio/' + track.id + '.mp3'))
        .catch(() => {})
    }, 460)
    return () => clearTimeout(timer)
  }, [screen, track.id])

  function go(next: Screen) {
    if ((next === 'library' || next === 'board') && track.visible === false) setTrack(visibleCatalog[0])
    setMessage('')
    setProfileOption('edit')
    setShowLog(false)
    setScreen(next)
  }
  function saveSettings(next: Settings) {
    const saved = { ...next, delays: { ...next.delays, [next.output]: next.offset } }
    setSettings(saved)
    localStorage.setItem('starwave-settings', JSON.stringify(saved))
  }
  function applyCatalog(next: Track[]) {
    setCatalog(next)
    setTrack((current) => next.find((item) => item.id === current.id) ?? next[0])
    localStorage.setItem('starwave-catalog', JSON.stringify(next))
  }
  function choose(delta: number) {
    const index = visibleCatalog.findIndex((item) => item.id === track.id)
    setTrack(visibleCatalog[(index + delta + visibleCatalog.length) % visibleCatalog.length])
  }
  async function begin(
    chart = chartFor(tracks.find((item) => item.id === track.id) ?? track, difficulty),
    trial = false,
    back: Screen = 'library'
  ) {
    if (busy) return
    setBusy(true)
    const revision = (run?.id ?? 0) + 1
    ticket.current = null
    void import('../lib/audio')
      .then(({ preloadAudio }) => preloadAudio('/audio/' + track.id + '.mp3'))
      .catch(() => {})
    const selected = '?track=' + track.id + '&difficulty=' + difficulty
    let loaded = false
    if (!trial && navigator.onLine) {
      const response = await (
        profile ? api('runs', { track: track.id, difficulty }) : api('charts' + selected)
      ).catch(() => null)
      if (response?.chart) {
        try {
          chart = parseChart(response.chart)
          loaded = true
          localStorage.setItem(offlineChartKey(track.id, difficulty), JSON.stringify(chart))
        } catch {}
      }
      if (loaded && response?.ticket && profile)
        ticket.current = { id: response.ticket, player: profile.id }
    }
    if (!trial && !loaded) {
      const reservation = read<Reservation | null>(reservedKey(track.id, difficulty), null)
      const player = read<string | null>('starwave-linked-player', null)
      if (reservation && reservation.player === player && reservation.expires > Date.now()) {
        ticket.current = {
          id: reservation.ticket,
          player,
          reservation: reservedKey(track.id, difficulty),
        }
        chart = reservation.chart
      } else chart = read(offlineChartKey(track.id, difficulty), chart)
    }
    setRun({ chart, id: revision, trial, back, track })
    go('game')
    setBusy(false)
  }
  async function finish(next: Result, actions: Action[]) {
    setResult(next)
    go('result')
    if (run?.trial) return
    const profileKey = localProfileKey(
      profile?.id ?? read<string | null>('starwave-linked-player', null)
    )
    const previous = read(profileKey, initial)
    const plays = previous.plays + 1
    const priorTicket = ticket.current
    const snapshot = {
      records: {
        ...previous.records,
        [key]: next.score >= (previous.records[key]?.score ?? 0) ? next : previous.records[key],
      },
      xp: previous.xp + 10 + Math.round(next.accuracy * 90),
      plays,
      achievements: [
        ...new Set([...previous.achievements, ...earned(plays, next.combo, next.accuracy)]),
      ],
    }
    setLocal(snapshot)
    localStorage.setItem(profileKey, JSON.stringify(snapshot))
    if (!priorTicket) return
    if (
      priorTicket.reservation &&
      read<Reservation | null>(priorTicket.reservation, null)?.ticket === priorTicket.id
    )
      localStorage.removeItem(priorTicket.reservation)
    const payload = { ticket: priorTicket.id, actions, offset: settings.offset }
    const pending = { ...payload, player: priorTicket.player }
    try {
      const reply = await api('scores', payload)
      applyProfile(reply.profile)
      setMessage('成绩已验证并同步')
    } catch (error) {
      if (error instanceof TypeError || Number((error as { status?: number }).status) >= 500) {
        localStorage.setItem(
          'starwave-pending',
          JSON.stringify([...read<Pending[]>('starwave-pending', []), pending])
        )
        setMessage('成绩已加入同步队列')
      } else setMessage((error as Error).message)
    }
  }
  async function auth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    try {
      const response = await api(register ? 'register' : 'login', data)
      applyProfile(response.profile)
      void sync()
      setMessage('云存档已连接')
    } catch (error) {
      setMessage((error as Error).message)
    } finally {
      setBusy(false)
    }
  }
  async function install() {
    if (window.matchMedia('(display-mode: standalone)').matches) {
      setMessage('游戏正在主屏幕模式运行')
      return
    }
    const prompt = installPrompt.current
    if (prompt) {
      await prompt.prompt()
      const choice = await prompt.userChoice
      if (choice.outcome === 'accepted') setMessage('已添加至主屏幕')
      installPrompt.current = null
    } else if (
      /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent))
    ) {
      setMessage('在 Safari 分享菜单中选择「添加到主屏幕」')
    } else setMessage('在浏览器菜单中选择安装应用或添加到主屏幕')
  }
  async function fullscreen() {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen()
        return
      }
      await document.documentElement.requestFullscreen()
      const orientation = screenOrientation()
      if (orientation?.lock) await orientation.lock('landscape').catch(() => {})
    } catch {
      setMessage('可将游戏添加到主屏幕，再横握设备游玩')
    }
  }
  function screenOrientation() {
    return window.screen.orientation as ScreenOrientation & { lock?: (mode: string) => Promise<void> }
  }
  async function download() {
    if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller) {
      setMessage('离线组件正在初始化，请刷新后重试')
      return
    }
    setMessage('正在下载 ' + track.name + '…')
    try {
      const cache = await caches.open('starwave-downloads-v1')
      await cache.add('/audio/' + track.id + '.mp3')
      const [pack, data] = await Promise.all([
        api('charts?track=' + track.id + '&bundle=1').catch(() => null),
        profile ? api('runs', { track: track.id, difficulty }).catch(() => null) : null,
      ])
      if (data?.ticket && profile) {
        const reservation: Reservation = {
          ticket: data.ticket,
          chart: data.chart,
          player: profile.id,
          expires: Date.now() + 6 * 86400000,
        }
        localStorage.setItem(reservedKey(track.id, difficulty), JSON.stringify(reservation))
      }
      difficulties.forEach((_, level) => {
        const chart =
          (level === difficulty ? data?.chart : null) ??
          pack?.charts?.[level] ??
          chartFor(tracks.find((item) => item.id === track.id) ?? track, level)
        localStorage.setItem(offlineChartKey(track.id, level), JSON.stringify(chart))
      })
      setMessage(track.name + (data?.ticket ? ' 已下载，本难度保留一次可同步演奏' : ' 已可离线演奏'))
    } catch {
      setMessage('离线下载失败，请检查网络或剩余空间')
    }
  }

  return (
    <main
      onClickCapture={menuClick}
      className={'shell screen-' + screen}
      style={
        {
          '--accent': palettes[activeTheme],
          '--cover': `url('/art/${track.id}.webp')`,
          '--scene': `url("/art/scene-${activeTheme}.webp")`,
          '--sector': `url("/art/sector-${activeTheme}.webp")`,
        } as CSSProperties
      }
    >
      <div className="ambient" aria-hidden="true" />
      <div className="grain" aria-hidden="true" />
      {screen === 'opening' && (
        <section className="opening">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <Logo size={82} />
          <div className="opening-logo">
            <p>星 潮 回 路</p>
            <h1>
              STARWAVE
              <br />
              CIRCUIT
            </h1>
          </div>
          <button className="primary" disabled={!ready} onClick={() => go('home')}>
            进入回路 <span>↗</span>
          </button>
          {installHint ? <button className="install-hint" onClick={() => {
            localStorage.setItem('starwave-install-hint', '1')
            setInstallHint(false)
          }}>想隐藏 Safari 工具栏？分享 → 添加到主屏幕 · 知道了</button> : <p className="eyebrow">ORIGINAL RHYTHM GAME</p>}
        </section>
      )}
      {screen === 'home' && (
        <>
          <header className="home-head">
            <div className="wordmark">
              <Logo />
              <div>
                <b>STARWAVE</b>
                <small>C I R C U I T</small>
              </div>
            </div>
            <div className="top-actions">
              <button onClick={() => go('profile')}>
                ◈ <span>{profile?.name ?? '游客档案'}</span>
              </button>
              <button onClick={() => go('settings')} aria-label="设置">
                ⚙︎
              </button>
            </div>
          </header>
          <div className="hero-orbit" aria-hidden="true" />
          <img
            className="hero-art hero-sprite"
            key={activeTheme}
            src={'/art/operator-' + activeTheme + '.webp'}
            alt=""
          />
          <div className="starlight" aria-hidden="true">
            {Array.from({ length: 13 }, (_, index) => (
              <i
                key={index}
                style={
                  {
                    '--star-i': index,
                    '--star-x': (index * 17 + 11) % 91,
                    '--star-y': (index * 29 + 13) % 92,
                  } as CSSProperties
                }
              />
            ))}
          </div>
          <section className="hero-copy">
            <p className="eyebrow signal">
              <span /> 第七环轨 · 讯号已接通
            </p>
            <h1>
              星潮<span>回路</span>
            </h1>
            <div className="hero-en">
              STARWAVE <i>CIRCUIT</i>
            </div>
            <p className="hero-description">
              在环轨城的长夜里，
              <br />
              用演奏找回失落的讯号。
            </p>
            <button className="primary launch" onClick={() => go('library')}>
              开始演奏 <span>↗</span>
            </button>
          </section>
          <button
            className="operator-label"
            onClick={() => {
              setOperator(settings.theme)
              go('characters')
            }}
          >
            <span>
              {characters[settings.theme].alias} / {characters[settings.theme].job}
            </span>
            <b>{characters[settings.theme].name} ↗</b>
          </button>
          <nav className="dock" aria-label="游戏功能">
            {(
              [
                ['characters', '◈', '回路档案'],
                ['tutorial', '▷', '新手训练'],
                ['board', '≋', '全球排名'],
                ['editor', '⌖', '谱面工坊'],
              ] as const
            ).map(([page, icon, label]) => (
              <button key={page} onClick={() => go(page)}>
                <span>{icon}</span>
                {label}
              </button>
            ))}
          </nav>
        </>
      )}
      {title[screen] && (
        <header className="page-head">
          <button
            onClick={() => go(screen === 'result' ? (run?.back ?? 'library') : 'home')}
            aria-label="返回"
          >
            ‹
          </button>
          <div>
            <div className="eyebrow">{title[screen][1]}</div>
            <h1>{title[screen][0]}</h1>
          </div>
          <Logo />
        </header>
      )}
      {screen === 'library' && (
        <section className="library inner">
          <div className="song-focus">
            <div key={track.id} className={'album' + (previewing ? ' listening' : '')}>
              <div className="record-disc" aria-hidden="true" />
              <img src={'/art/' + track.id + '.webp'} alt={track.title + '封面'} />
              <span>{track.genre}</span>
            </div>
            <div className="song-meta">
              <p className="eyebrow">
                {track.bpm} BPM · {Math.floor((track.beats * 60) / track.bpm / 60)}:
                {String(Math.floor((track.beats * 60) / track.bpm) % 60).padStart(2, '0')}
              </p>
              <h2>{track.name}</h2>
              <p>{track.title} {credit && <a href={'https://opengameart.org/content/' + credit.source} target="_blank" rel="noreferrer">{credit.artist} · {credit.license}</a>}</p>
              <div className="difficulty">
                {difficulties.map((label, index) => (
                  <button
                    key={label}
                    aria-pressed={index === difficulty}
                    onClick={() => setDifficulty(index)}
                  >
                    <b>{label}</b>
                    <small>Lv. {index * 4 + 3 + Math.round((track.bpm - 100) / 40)}</small>
                  </button>
                ))}
              </div>
              <div className="record">
                PERSONAL BEST{' '}
                <b>{best ? String(best.score).padStart(7, '0') + ' · ' + best.rank : '—'}</b>
              </div>
              <div className="button-line">
                <button className="primary" disabled={busy} onClick={() => void begin()}>
                  {busy ? '正在连接' : '演奏'} <span>↗</span>
                </button>
                <button onClick={() => void previewTrack()}>{previewing ? '停止试听' : '试听'}</button>
                <button onClick={() => void download()}>↓ 离线</button>
              </div>
              <div className="notice" aria-live="polite">
                {message}
              </div>
            </div>
          </div>
          <div className="selector">
            <button aria-label="上一首" onClick={() => choose(-1)}>
              ‹
            </button>
            <div className="carousel" ref={carousel} role="tablist" aria-label="歌曲">
              {visibleCatalog.map((song) => (
                <button
                  key={song.id}
                  role="tab"
                  aria-selected={song.id === track.id}
                  onClick={() => setTrack(song)}
                >
                  <img src={'/art/' + song.id + '.webp'} alt="" />
                  <span>{song.name}</span>
                </button>
              ))}
            </div>
            <button aria-label="下一首" onClick={() => choose(1)}>
              ›
            </button>
          </div>
        </section>
      )}
      {screen === 'characters' && (
        <section className="archive inner">
          <img
            className="archive-art archive-sprite"
            key={operator}
            src={'/art/operator-' + operator + '.webp'}
            alt={characters[operator].name + '全身立绘'}
          />
          <article>
            <p className="eyebrow">
              {characters[operator].alias} / {characters[operator].job}
            </p>
            <h2>{characters[operator].name}</h2>
            <p>{characters[operator].bio}</p>
            {showLog && (
              <div className="operator-log">
                <h3>{logs[operator].chapter}</h3>
                {(profile?.plays ?? local.plays) >= logs[operator].unlock ? (
                  <p>{logs[operator].entry}</p>
                ) : (
                  <p>完成 {logs[operator].unlock} 次演奏后解锁。</p>
                )}
              </div>
            )}
            <div className="button-line">
              {characters.map((character, index) => (
                <button
                  aria-pressed={operator === index}
                  key={character.alias}
                  onClick={() => setOperator(index)}
                >
                  {character.name}
                </button>
              ))}
            </div>
            <button
              className="primary"
              onClick={() => {
                saveSettings({ ...settings, theme: operator })
                setMessage('主界面已切换')
              }}
            >
              设为主界面 <span>↗</span>
            </button>
            <button className="log-toggle" aria-pressed={showLog} onClick={() => setShowLog(!showLog)}>
              事件记录
            </button>
            <p className="notice">{message}</p>
          </article>
        </section>
      )}
      {screen === 'game' && run && (
        <Game
          key={run.id}
          track={run.track}
          chart={run.chart}
          settings={settings}
          finish={(next, actions) => void finish(next, actions)}
          quit={() => go(run.back)}
          restart={() => begin(run.chart, run.trial, run.back)}
        />
      )}
      {screen === 'result' && result && (
        <section className="results inner">
          <div className="rank-emblem">
            <span>{result.rank}</span>
          </div>
          <div className="result-info">
            <p className="eyebrow">
              {track.name} · {run?.trial ? '练习' : difficulties[difficulty]}
            </p>
            <h2>{String(result.score).padStart(7, '0')}</h2>
            <p>
              {(result.accuracy * 100).toFixed(2)}% 准确率 · {result.combo} 最大连击
            </p>
            <div className="judgments">
              {Object.entries(result.counts).map(([grade, count]) => (
                <div key={grade}>
                  <small>{grade}</small>
                  <strong>{count}</strong>
                </div>
              ))}
            </div>
            <div className="button-line">
              <button className="primary" onClick={() => run && begin(run.chart, run.trial, run.back)}>
                再演奏一次 <span>↗</span>
              </button>
              <button onClick={() => go(run?.back ?? 'library')}>返回</button>
            </div>
            <p className="notice" aria-live="polite">
              {message}
            </p>
          </div>
        </section>
      )}
      {screen === 'settings' && (
        <section className="panel inner settings">
          <div className="field-list">
            <label>
              输出设备
              <select
                value={settings.output}
                onChange={(event) => {
                  const output = event.target.value as Output
                  saveSettings({ ...settings, output, offset: settings.delays[output] })
                }}
              >
                {Object.entries(outputs).map(([key, name]) => (
                  <option value={key} key={key}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            {(
              [
                ['menuVolume', '主界面音乐', 0, 1, 0.01, '%'],
                ['uiVolume', '菜单音效', 0, 1, 0.01, '%'],
                ['volume', '演奏音乐', 0, 1, 0.01, '%'],
                ['hitVolume', '打击音量', 0, 1, 0.01, '%'],
                ['offset', '输入偏移', -250, 250, 1, 'ms'],
                ['visual', '视觉偏移', -250, 250, 1, 'ms'],
                ['lineHeight', '判定线位置', 58, 81, 1, '%'],
                ['speed', '下落速度', 0.65, 2.25, 0.05, '×'],
              ] as const
            ).map(([name, label, min, max, step, unit]) => (
              <label key={name}>
                {label}
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={step}
                  value={settings[name]}
                  onChange={(e) => saveSettings({ ...settings, [name]: Number(e.target.value) })}
                />
                <output>
                  {unit === '%' ? Math.round(settings[name] * 100) : settings[name]}
                  {unit}
                </output>
              </label>
            ))}
            <label>
              画质
              <select
                value={settings.quality}
                onChange={(e) => saveSettings({ ...settings, quality: Number(e.target.value) })}
              >
                {['低', '中', '高', '极致'].map((label, index) => (
                  <option key={label} value={index}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <div className="button-line">
              <button onClick={() => void begin({ beats: 16, tempo: [{ beat: 0, bpm: track.bpm }],
                notes: Array.from({ length: 12 }, (_, i) => ({ beat: i + 2, lane: i % 4, kind: 'tap' })) }, true, 'settings')}>试玩判定线</button>
              <button onClick={() => void fullscreen()}>切换全屏</button>
              <button onClick={() => void install()}>安装到主屏幕</button>
              <button onClick={() => saveSettings({ ...defaults, theme: settings.theme })}>
                重置设置
              </button>
            </div>
            <p className="notice">{message}</p>
          </div>
          <Calibration key={settings.output} offset={settings.offset} onApply={(offset) => saveSettings({ ...settings, offset })} />
        </section>
      )}
      {screen === 'profile' && (
        <section className="panel inner profile">
          <div>
            <p className="eyebrow">{profile ? 'CLOUD SAVE' : 'GUEST SAVE'}</p>
            <h2>{profile?.name ?? '游客'}</h2>
            <p>
              等级 {1 + Math.floor((profile?.xp ?? local.xp) / 400)} · {profile?.xp ?? local.xp} XP ·{' '}
              {profile?.plays ?? local.plays} 次演奏
            </p>
            <h3>成就</h3>
            <ul className="achievements">
              {achievements.map(([id, name, hint]) => (
                <li
                  key={id}
                  className={
                    (profile?.achievements ?? local.achievements).includes(id) ? 'unlocked' : ''
                  }
                >
                  <b>◈ {name}</b>
                  <small>{hint}</small>
                </li>
              ))}
            </ul>
          </div>
          <div>
            {profile && profileOption !== 'edit' ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault()
                  if (
                    profileOption === 'delete' &&
                    !window.confirm('确定永久删除此账号、成绩和成就吗？')
                  )
                    return
                  const values = Object.fromEntries(new FormData(e.currentTarget))
                  try {
                    if (profileOption === 'delete') {
                      await api('me', values, 'DELETE')
                      applyProfile(null)
                      setMessage('云端账号已删除')
                    } else {
                      const data = await api('admin/activate', values)
                      applyProfile(data.profile)
                      setMessage('管理员权限已授权')
                    }
                    setProfileOption('edit')
                  } catch (error) {
                    setMessage((error as Error).message)
                  }
                }}
              >
                <label>
                  {profileOption === 'admin' ? '管理员授权密钥' : '当前密码'}
                  <input
                    type="password"
                    name={profileOption === 'admin' ? 'key' : 'password'}
                    required
                    minLength={profileOption === 'admin' ? 32 : 10}
                  />
                </label>
                <div className="button-line">
                  <button className="primary">
                    {profileOption === 'admin' ? '验证权限' : '删除云端账号'}
                  </button>
                  <button type="button" onClick={() => setProfileOption('edit')}>
                    取消
                  </button>
                </div>
              </form>
            ) : profile ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault()
                  try {
                    const data = await api(
                      'profile',
                      Object.fromEntries(new FormData(e.currentTarget)),
                      'PATCH'
                    )
                    applyProfile(data.profile)
                    setMessage('档案已保存')
                  } catch (error) {
                    setMessage((error as Error).message)
                  }
                }}
              >
                <label>
                  公开昵称
                  <input name="name" defaultValue={profile.name} maxLength={20} required />
                </label>
                <div className="button-line">
                  <button className="primary">保存昵称</button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await api('logout', {})
                        applyProfile(null)
                        setMessage('已登出')
                      } catch (error) {
                        setMessage((error as Error).message)
                      }
                    }}
                  >
                    登出
                  </button>
                </div>
                <div className="button-line account-options">
                  {profile.role !== 'admin' && (
                    <button type="button" onClick={() => setProfileOption('admin')}>
                      管理员授权
                    </button>
                  )}
                  <button type="button" onClick={() => setProfileOption('delete')}>
                    删除账号
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={auth}>
                {register && (
                  <label>
                    公开昵称
                    <input name="name" maxLength={20} required />
                  </label>
                )}
                <label>
                  电子邮箱
                  <input name="email" type="email" required autoComplete="email" />
                </label>
                <label>
                  密码
                  <input
                    name="password"
                    type="password"
                    required
                    minLength={10}
                    maxLength={128}
                    autoComplete={register ? 'new-password' : 'current-password'}
                  />
                </label>
                <div className="button-line">
                  <button className="primary" disabled={busy}>
                    {register ? '建立账号' : '连接云存档'}
                  </button>
                  <button type="button" onClick={() => setRegister(!register)}>
                    {register ? '已有账号' : '注册'}
                  </button>
                </div>
              </form>
            )}
            <p className="notice" aria-live="polite">
              {message}
            </p>
          </div>
        </section>
      )}
      {screen === 'board' && (
        <section className="panel inner leaderboard">
          <div className="button-line">
            <select
              aria-label="排行榜曲目"
              value={track.id}
              onChange={(e) => { setBoardVersion(''); setTrack(visibleCatalog.find((song) => song.id === e.target.value)!) }}
            >
              {visibleCatalog.map((song) => (
                <option key={song.id} value={song.id}>
                  {song.name}
                </option>
              ))}
            </select>
            <select
              aria-label="排行榜难度"
              value={difficulty}
              onChange={(e) => { setBoardVersion(''); setDifficulty(Number(e.target.value)) }}
            >
              {difficulties.map((level, index) => (
                <option key={level} value={index}>
                  {level}
                </option>
              ))}
            </select>
          </div>
          {archives.length > 0 && <select aria-label="排行榜谱面版本" value={boardVersion} onChange={e => setBoardVersion(e.target.value)}>
            <option value="">当前谱面</option>{archives.map(version => <option key={version} value={version}>历史 · {version.slice(0, 8)}</option>)}
          </select>}
          <p role="status">{rankingStatus}</p>
          <ol>
            {ranking.map((entry, index) => (
              <li key={index}>
                <b>{String(index + 1).padStart(2, '0')}</b>
                <span>{entry.name}</span>
                <strong>
                  {entry.score.toLocaleString()} · {entry.rank}
                </strong>
              </li>
            ))}
          </ol>
        </section>
      )}
      {screen === 'tutorial' && (
        <section className="panel inner tutorial">
          <div className="training-grid">
            {[
              ['TAP', '到达判定线时，按下对应轨道。', '●'],
              ['HOLD', '持续按住，等尾端穿过判定线。', '━'],
              ['SLIDE', '按住并划向终点轨道。键盘按住起始键，再按目标键。', '↝'],
              ['FLICK', '在判定线附近向左或向右短划。键盘按 Shift 加轨道键。', '↔'],
            ].map(([name, tip, icon]) => (
              <article key={name}>
                <i>{icon}</i>
                <b>{name}</b>
                <p>{tip}</p>
              </article>
            ))}
          </div>
          <button
            className="primary"
            onClick={() =>
              begin(
                {
                  tempo: [{ beat: 0, bpm: track.bpm }],
                  beats: 28,
                  notes: [
                    { beat: 4, lane: 0, kind: 'tap' },
                    { beat: 6, lane: 1, kind: 'tap' },
                    { beat: 8, lane: 2, kind: 'hold', length: 2 },
                    { beat: 12, lane: 2, kind: 'slide', to: 3, length: 2 },
                    { beat: 16, lane: 0, kind: 'flick' },
                    { beat: 20, lane: 1, kind: 'tap' },
                    { beat: 20, lane: 2, kind: 'tap' },
                  ],
                },
                true,
                'tutorial'
              )
            }
          >
            开始练习 <span>↗</span>
          </button>
        </section>
      )}
      {screen === 'editor' && (
        <Editor
          drafts={drafts.current}
          catalog={catalog}
          track={track}
          setTrack={setTrack}
          difficulty={difficulty}
          setDifficulty={setDifficulty}
          administrator={profile?.role === 'admin'}
          onPublish={(chart) => api('charts', { track: track.id, difficulty, chart }).then(() => {})}
          onReset={() =>
            api('charts', { track: track.id, difficulty }, 'DELETE').then((data) => data.chart)
          }
          onMetadata={(values) =>
            api('catalog', { track: track.id, ...values }, 'PATCH').then((data) =>
              applyCatalog(data.tracks)
            )
          }
          onTest={(chart) => begin(chart, true, 'editor')}
        />
      )}
      <aside className="rotate">
        <Logo size={76} />
        <p className="eyebrow">STARWAVE CIRCUIT</p>
        <h2>横握设备，接入回路</h2>
        <p>旋转手机以进入横屏。</p>
      </aside>
    </main>
  )
}
