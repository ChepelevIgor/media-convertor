# 🎵 Конвертер аудиоформатов (macOS, Tauri)

Нативное приложение для macOS на **Tauri** (React + Rust), которое конвертирует
аудио **полностью офлайн** через встроенный нативный **ffmpeg** (sidecar-бинарник).
Ничего не грузится из сети и не покидает компьютер.

## Возможности
- Вход: `.aifc`, `.aiff`, `.aif`, `.wav`, `.mp3`, `.m4a`, `.flac`, `.ogg`, `.opus`, а также видео (mp4/mov/mkv/webm — извлекается аудио)
- Выход: **MP3**, WAV, M4A (AAC), **Opus**, FLAC
- Настройка битрейта для сжатых форматов (128–320 kbps)
- Drag & drop файлов, прогресс-бар, открытие результата и показ в Finder
- Главный сценарий: **.aifc / .aiff → MP3**

## Запуск (разработка)
```bash
npm install
npm run tauri dev      # соберёт Rust и откроет нативное окно
```
> ⚠️ `npm run dev` (просто Vite в браузере) больше **не работает** — приложение
> использует нативные API Tauri. Запускать нужно через `npm run tauri dev`.

Требования: Node.js, Rust (`rustup`), Xcode Command Line Tools.

## Сборка .app / .dmg
```bash
npm run tauri build
```
Готовое приложение появится в `src-tauri/target/release/bundle/`.

## Как это работает
- UI — обычный React (`src/App.jsx`), рендерится в системном WebView (WKWebView).
- Конвертация вызывает нативный ffmpeg как **sidecar** через плагин
  `@tauri-apps/plugin-shell`:
  `Command.sidecar('binaries/ffmpeg', ['-i', input, '-c:a', 'libmp3lame', '-b:a', '192k', out])`.
- Выбор файлов — плагин `dialog`, открытие результата — плагин `opener`.

## ⚠️ О переносимости ffmpeg
Сейчас в `src-tauri/binaries/ffmpeg-aarch64-apple-darwin` лежит копия
**Homebrew-ffmpeg**. Она работает офлайн на этой машине, но **динамически
слинкована** с библиотеками из `/opt/homebrew/...`, поэтому на **другом** Mac
(без Homebrew) не запустится, и в этой сборке **нет libvorbis** (поэтому вместо
OGG используется Opus).

Для распространения замените бинарник на **статическую** сборку ffmpeg под нужную
архитектуру (например, с osxexperts.net), сохранив имя
`ffmpeg-<target-triple>` (`ffmpeg-aarch64-apple-darwin` для Apple Silicon,
`ffmpeg-x86_64-apple-darwin` для Intel).
