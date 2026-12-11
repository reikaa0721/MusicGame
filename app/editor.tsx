'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { difficulties, tracks, type Track } from '../lib/catalog'
import { beatTime, chartFor, kinds, parseChart, type Chart, type Kind } from '../lib/chart'
import { loadAudio } from '../lib/audio'

type Metadata = { name: string; title: string; genre: string; visible: boolean }
type Props = {
  drafts: Record<string, Chart>
  catalog: Track[]
  track: Track
  setTrack: (track: Track) => void
  difficulty: number
  setDifficulty: (value: number) => void
  administrator: boolean
  onTest: (chart: Chart) => void
  onPublish: (chart: Chart) => Promise<void>
  onReset: () => Promise<Chart>
  onMetadata: (values: Metadata) => Promise<void>
}
export default function Editor({
  drafts,
  catalog,
  track,
  setTrack,
  difficulty,
  setDifficulty,
  administrator,
  onTest,
  onPublish,
  onReset,
  onMetadata,
}: Props) {
  const draftId = track.id + ':' + difficulty
  const [chart, setCurrent] = useState(
    () => drafts[draftId] ?? chartFor(tracks.find((item) => item.id === track.id) ?? track, difficulty)
  )
  function setChart(value: Chart) {
    drafts[draftId] = value
    setCurrent(value)
  }
  const [start, setStart] = useState(0)
  const [grid, setGrid] = useState(0.5)
  const [contentForm, setContentForm] = useState(false)
  const [kind, setKind] = useState<Kind>('tap')
  const [length, setLength] = useState(1)
  const [target, setTarget] = useState(1)
  const [message, setMessage] = useState('')
  const [bpm, setBpm] = useState(track.bpm)
  const [multiplier, setMultiplier] = useState(1)
  const [wave, setWave] = useState<AudioBuffer | null>(null)
  const audio = useRef<HTMLAudioElement>(null)
  const display = useRef<HTMLCanvasElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const columns = 32
  const interval = columns * grid
  const notesByPosition = useMemo(
    () => new Map(chart.notes.map((note) => [`${note.lane}/${Math.round((note.beat-start)/grid)}`, note])),
    [chart.notes, start, grid]
  )
  const url = '/audio/' + track.id + '.mp3'
  useEffect(() => {
    setCurrent(
      drafts[draftId] ?? chartFor(tracks.find((item) => item.id === track.id) ?? track, difficulty)
    )
    setStart(0)
    setBpm(track.bpm)
  }, [track, difficulty, drafts, draftId])
  useEffect(() => {
    setWave(null)
  }, [url])
  useEffect(() => {
    const canvas = display.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')!
    const { width, height } = canvas
    ctx.fillStyle = '#100e23'
    ctx.fillRect(0, 0, width, height)
    if (!wave) return
    const data = wave.getChannelData(0)
    const from = beatTime(chart.tempo, start),
      to = beatTime(chart.tempo, start + interval)
    ctx.strokeStyle = '#c3a6ff'
    ctx.beginPath()
    for (let x = 0; x < width; x++) {
      const sample = Math.floor((from + ((to - from) * x) / width) * wave.sampleRate)
      const step = Math.max(2, Math.floor(((to - from) * wave.sampleRate) / width / 7))
      let peak = 0
      for (let i = 0; i < 7; i++) peak = Math.max(peak, Math.abs(data[sample + i * step] ?? 0))
      ctx.moveTo(x, height / 2 - peak * height * 0.48)
      ctx.lineTo(x, height / 2 + peak * height * 0.48)
    }
    ctx.stroke()
  }, [chart.tempo, start, wave, interval, contentForm])
  function change(column: number, lane: number) {
    const beat = start + column * grid
    const existing = notesByPosition.get(`${lane}/${column}`)
    try {
      setChart(
        parseChart({
          ...chart,
          notes: existing
            ? chart.notes.filter((note) => note !== existing)
            : [
                ...chart.notes,
                {
                  beat,
                  lane,
                  kind,
                  ...(['hold', 'slide'].includes(kind) ? { length } : {}),
                  ...(kind === 'slide' ? { to: target } : {}),
                },
              ],
        })
      )
      setMessage('')
    } catch (error) {
      setMessage((error as Error).message)
    }
  }
  function exportChart() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(parseChart(chart), null, 2)], { type: 'application/json' })
    )
    const link = document.createElement('a')
    link.href = url
    link.download = track.id + '-' + difficulty + '.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <section className="panel inner editor">
      <div className="editor-tools">
        <select
          aria-label="网格精度"
          value={grid}
          onChange={(event) => {
            const step = Number(event.target.value)
            const page = columns * step
            setGrid(step)
            setStart(Math.floor(start / page) * page)
          }}
        >
          <option value={0.5}>½ 拍</option>
          <option value={0.25}>¼ 拍</option>
          <option value={0.125}>⅛ 拍</option>
        </select>
        <select
          aria-label="编辑曲目"
          value={track.id}
          onChange={(e) => setTrack(catalog.find((item) => item.id === e.target.value)!)}
        >
          {catalog.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <select
          aria-label="编辑难度"
          value={difficulty}
          onChange={(e) => setDifficulty(Number(e.target.value))}
        >
          {difficulties.map((item, index) => (
            <option value={index} key={item}>
              {item}
            </option>
          ))}
        </select>
        <select aria-label="音符类型" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
          {kinds.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
        {(kind === 'hold' || kind === 'slide') && (
          <input
            aria-label="长音拍数"
            type="number"
            min=".25"
            max="16"
            step=".25"
            value={length}
            onChange={(e) => setLength(Number(e.target.value))}
          />
        )}
        {kind === 'slide' && (
          <select
            aria-label="目标轨道"
            value={target}
            onChange={(e) => setTarget(Number(e.target.value))}
          >
            {[0, 1, 2, 3].map((lane) => (
              <option key={lane} value={lane}>
                {lane + 1}
              </option>
            ))}
          </select>
        )}
        <input
          aria-label="BPM"
          type="number"
          min="40"
          max="350"
          value={bpm}
          onChange={(e) => setBpm(Number(e.target.value))}
        />
        <button
          onClick={() => {
            try {
              setChart(
                parseChart({
                  ...chart,
                  tempo: [
                    ...chart.tempo.filter((point) => point.beat !== start),
                    { beat: start, bpm },
                  ].sort((a, b) => a.beat - b.beat),
                })
              )
              setMessage('已应用 BPM')
            } catch (error) {
              setMessage((error as Error).message)
            }
          }}
        >
          本段 BPM
        </button>
        {start > 0 && (
          <button
            onClick={() =>
              setChart({ ...chart, tempo: chart.tempo.filter((point) => point.beat !== start) })
            }
          >
            清除 BPM
          </button>
        )}
        <input
          aria-label="本段变速倍率"
          type="number"
          min=".5"
          max="2"
          step=".05"
          value={multiplier}
          onChange={(e) => setMultiplier(Number(e.target.value))}
        />
        <button
          onClick={() => {
            try {
              const scroll = chart.scroll ?? [{ beat: 0, multiplier: 1 }]
              setChart(
                parseChart({
                  ...chart,
                  scroll: [
                    ...scroll.filter((point) => point.beat !== start),
                    { beat: start, multiplier },
                  ].sort((a, b) => a.beat - b.beat),
                })
              )
              setMessage('已应用变速')
            } catch (error) {
              setMessage((error as Error).message)
            }
          }}
        >
          本段变速
        </button>
        {start > 0 && (
          <button
            onClick={() =>
              setChart({ ...chart, scroll: chart.scroll?.filter((point) => point.beat !== start) })
            }
          >
            清除变速
          </button>
        )}
      </div>
      {contentForm && administrator ? (
        <form
          key={track.id}
          className="catalog-form"
          onSubmit={(e) => {
            e.preventDefault()
            const fields = new FormData(e.currentTarget)
            onMetadata({
              name: String(fields.get('name')),
              title: String(fields.get('title')),
              genre: String(fields.get('genre')),
              visible: fields.has('visible'),
            })
              .then(() => {
                setMessage('曲目信息已保存')
                setContentForm(false)
              })
              .catch((error) => setMessage(error.message))
          }}
        >
          <label>
            曲名
            <input name="name" defaultValue={track.name} maxLength={30} required />
          </label>
          <label>
            中文曲名
            <input name="title" defaultValue={track.title} maxLength={30} required />
          </label>
          <label>
            曲风
            <input name="genre" defaultValue={track.genre} maxLength={26} required />
          </label>
          <label>
            <input name="visible" type="checkbox" defaultChecked={track.visible !== false} />{' '}
            在选曲中展示
          </label>
          <button className="primary">保存曲目信息</button>
          <button type="button" onClick={() => setContentForm(false)}>
            取消
          </button>
        </form>
      ) : (
        <>
          <div className="editor-timeline">
            <button
              aria-label="上一段"
              disabled={start === 0}
              onClick={() => setStart(start - interval)}
            >
              ‹
            </button>
            <span>
              {start + 1}–{Math.min(start + interval, chart.beats)} 拍
            </span>
            <input
              aria-label="时间轴"
              type="range"
              min={0}
              max={Math.max(0, Math.floor((chart.beats - 1) / interval))}
              value={start / interval}
              onChange={(e) => setStart(Number(e.target.value) * interval)}
            />
            <button
              aria-label="下一段"
              disabled={start + interval >= chart.beats}
              onClick={() => setStart(start + interval)}
            >
              ›
            </button>
            <button
              onClick={async () => {
                try {
                  const { buffer } = await loadAudio(url)
                  setWave(buffer)
                  if (audio.current) {
                    audio.current.currentTime = beatTime(chart.tempo, start)
                    await audio.current.play()
                  }
                } catch {
                  setMessage('试听失败')
                }
              }}
            >
              试听此段
            </button>
            <button onClick={() => audio.current?.pause()}>停止</button>
          </div>
          <audio ref={audio} src={url} preload="none" />
          <canvas ref={display} width={1200} height={60} aria-label="音频波形" />
          <div className="editor-grid">
            {[0, 1, 2, 3].map((lane) => (
              <div className="editor-row" key={lane}>
                {Array.from({ length: columns }, (_, column) => {
                  const beat = start + column * grid
                  const note = notesByPosition.get(`${lane}/${column}`)
                  return (
                    <button
                      key={column}
                      aria-label={`轨道 ${lane + 1} 第 ${beat + 1} 拍`}
                      aria-pressed={!!note}
                      data-kind={note?.kind}
                      disabled={beat >= chart.beats}
                      onClick={() => change(column, lane)}
                    >
                      {note ? { tap: '●', hold: '━', slide: '↝', flick: '↔' }[note.kind] : ''}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
          <div className="button-line">
            <button
              className="primary"
              onClick={() => {
                audio.current?.pause()
                onTest(parseChart(chart))
              }}
            >
              测试谱面 <span>↗</span>
            </button>
            <button onClick={() => file.current?.click()}>导入</button>
            <button onClick={exportChart}>导出</button>
            {administrator && (
              <button
                onClick={() =>
                  onPublish(chart)
                    .then(() => setMessage('已发布到曲库'))
                    .catch((error) => setMessage(error.message))
                }
              >
                发布到曲库
              </button>
            )}
          </div>
          {administrator && (
            <div className="button-line">
              <button onClick={() => setContentForm(true)}>管理曲目信息</button>
              <button
                onClick={() => {
                  if (window.confirm('恢复此难度的内置谱面？'))
                    onReset()
                      .then((value) => {
                        setChart(value)
                        setMessage('已恢复内置谱面')
                      })
                      .catch((error) => setMessage(error.message))
                }}
              >
                恢复内置谱面
              </button>
            </div>
          )}
        </>
      )}
      <input
        type="file"
        accept=".json,application/json"
        hidden
        ref={file}
        onChange={async (e) => {
          try {
            const selected = e.target.files?.[0]
            if (!selected) return
            if (selected.size > 600_000) throw new Error('谱面文件过大')
            setChart(parseChart(JSON.parse(await selected.text())))
            setStart(0)
            setMessage('已导入谱面')
          } catch (error) {
            setMessage((error as Error).message)
          } finally {
            e.target.value = ''
          }
        }}
      />
      <div className="notice" aria-live="polite">
        {message}
      </div>
    </section>
  )
}
