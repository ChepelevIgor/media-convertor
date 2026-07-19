import { useCallback, useEffect, useRef, useState } from 'react'
import { Command } from '@tauri-apps/plugin-shell'
import { open as openDialog, save as saveDialog } from '@tauri-apps/plugin-dialog'
import { revealItemInDir, openPath } from '@tauri-apps/plugin-opener'
import { getCurrentWebview } from '@tauri-apps/api/webview'
import './App.css'

// Output formats + the ffmpeg args used to produce them.
const FORMATS = {
  mp3: { label: 'MP3', ext: 'mp3', lossy: true, args: (br) => ['-c:a', 'libmp3lame', '-b:a', br] },
  wav: { label: 'WAV', ext: 'wav', lossy: false, args: () => ['-c:a', 'pcm_s16le'] },
  m4a: { label: 'M4A (AAC)', ext: 'm4a', lossy: true, args: (br) => ['-c:a', 'aac', '-b:a', br] },
  opus: { label: 'Opus', ext: 'opus', lossy: true, args: (br) => ['-c:a', 'libopus', '-b:a', br] },
  flac: { label: 'FLAC', ext: 'flac', lossy: false, args: () => ['-c:a', 'flac'] },
}

const BITRATES = ['128k', '192k', '256k', '320k']

const IN_EXTS = [
  'aifc', 'aiff', 'aif', 'wav', 'mp3', 'm4a', 'flac', 'ogg', 'opus',
  'aac', 'wma', 'alac', 'caf', 'mp4', 'mov', 'mkv', 'webm',
]

const baseName = (name) => name.replace(/\.[^/.]+$/, '')
const fileName = (p) => p.split(/[\\/]/).pop()

// Parse "HH:MM:SS.xx" into seconds.
const hmsToSec = (h, m, s) => Number(h) * 3600 + Number(m) * 60 + parseFloat(s)

export default function App() {
  const [input, setInput] = useState(null) // { path, name }
  const [format, setFormat] = useState('mp3')
  const [bitrate, setBitrate] = useState('192k')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [log, setLog] = useState('')
  const [result, setResult] = useState(null) // { path }
  const [dragOver, setDragOver] = useState(false)
  const [error, setError] = useState('')

  const pickInput = useCallback((path) => {
    if (!path) return
    setInput({ path, name: fileName(path) })
    setResult(null)
    setError('')
    setProgress(0)
  }, [])

  // Native OS drag & drop delivers absolute file paths (HTML drop events do
  // not fire when Tauri's webview drag-drop handler is active).
  useEffect(() => {
    const unlisten = getCurrentWebview().onDragDropEvent((event) => {
      const p = event.payload
      if (p.type === 'over') setDragOver(true)
      else if (p.type === 'drop') {
        setDragOver(false)
        pickInput(p.paths?.[0])
      } else setDragOver(false)
    })
    return () => { unlisten.then((f) => f()) }
  }, [pickInput])

  const browse = useCallback(async () => {
    const selected = await openDialog({
      multiple: false,
      filters: [{ name: 'Аудио / видео', extensions: IN_EXTS }],
    })
    if (typeof selected === 'string') pickInput(selected)
  }, [pickInput])

  const spec = FORMATS[format]

  const convert = useCallback(async () => {
    if (!input || busy) return
    // Ask where to save first, then ffmpeg writes straight to that path —
    // no temp files, no extra filesystem permissions needed.
    const outPath = await saveDialog({
      defaultPath: `${baseName(input.name)}.${spec.ext}`,
      filters: [{ name: spec.label, extensions: [spec.ext] }],
    })
    if (!outPath) return // cancelled

    setBusy(true)
    setError('')
    setLog('')
    setResult(null)
    setProgress(0)

    let total = 0
    try {
      const args = [
        '-y',
        '-i', input.path,
        '-progress', 'pipe:1', '-nostats',
        ...spec.args(bitrate),
        outPath,
      ]
      const cmd = Command.sidecar('binaries/ffmpeg', args)

      cmd.stderr.on('data', (line) => {
        const s = String(line)
        setLog(s)
        const m = s.match(/Duration:\s*(\d+):(\d+):(\d+\.\d+)/)
        if (m) total = hmsToSec(m[1], m[2], m[3])
      })
      cmd.stdout.on('data', (line) => {
        const m = String(line).match(/out_time=(\d+):(\d+):(\d+\.\d+)/)
        if (m && total > 0) {
          const cur = hmsToSec(m[1], m[2], m[3])
          setProgress(Math.min(99, Math.max(0, Math.round((cur / total) * 100))))
        }
      })

      const output = await cmd.execute()
      if (output.code === 0) {
        setProgress(100)
        setResult({ path: outPath })
      } else {
        setError(`ffmpeg завершился с кодом ${output.code}\n` + output.stderr.slice(-800))
      }
    } catch (e) {
      setError('Ошибка конвертации: ' + (e?.message ?? String(e)))
    } finally {
      setBusy(false)
    }
  }, [input, busy, spec, bitrate])

  return (
    <div className="wrap">
      <header>
        <h1>🎵 Конвертер аудиоформатов</h1>
        <p className="sub">
          Нативная конвертация через ffmpeg — полностью офлайн, файлы никуда не
          загружаются. Поддерживает <b>.aifc / .aiff</b>, wav, mp3, m4a, flac, ogg и другие.
        </p>
      </header>

      {error && <div className="banner error">{error}</div>}

      <div
        className={`drop ${dragOver ? 'over' : ''}`}
        onClick={browse}
      >
        {input ? (
          <div className="fileinfo">
            <span className="fname">{input.name}</span>
            <span className="fmeta">{input.path}</span>
          </div>
        ) : (
          <div className="hint">
            <div className="big">Перетащите аудиофайл сюда</div>
            <div>или нажмите, чтобы выбрать</div>
          </div>
        )}
      </div>

      <div className="controls">
        <label>
          Формат:
          <select value={format} onChange={(e) => setFormat(e.target.value)}>
            {Object.entries(FORMATS).map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </select>
        </label>

        <label className={spec.lossy ? '' : 'disabled'}>
          Битрейт:
          <select
            value={bitrate}
            disabled={!spec.lossy}
            onChange={(e) => setBitrate(e.target.value)}
          >
            {BITRATES.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        </label>

        <button className="go" disabled={!input || busy} onClick={convert}>
          {busy ? 'Конвертирую…' : `Конвертировать → ${spec.label}`}
        </button>
      </div>

      {(busy || progress > 0) && (
        <div className="progress">
          <div className={`bar ${busy && progress === 0 ? 'indet' : ''}`} style={{ width: `${progress}%` }} />
          <span className="pct">{progress ? `${progress}%` : '…'}</span>
        </div>
      )}

      {log && busy && <pre className="log">{log}</pre>}

      {result && (
        <div className="result">
          <div>✅ Готово: <b>{fileName(result.path)}</b></div>
          <div className="fmeta">{result.path}</div>
          <div className="actions">
            <button className="download" onClick={() => openPath(result.path)}>▶ Открыть</button>
            <button className="download" onClick={() => revealItemInDir(result.path)}>📂 Показать в Finder</button>
          </div>
        </div>
      )}

      <footer>
        Работает полностью офлайн. Никакие данные не покидают ваш компьютер.
      </footer>
    </div>
  )
}
