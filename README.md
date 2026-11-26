# 🎵 MusicBuddy — Synchronized Lyrics & Movie Library App

A Full-Stack Synchronized Lyrics & Karaoke Web Application built with **Next.js (Frontend)** and **FastAPI + Faster-Whisper + Google Gemini AI (Backend)**.

Users upload a song once (Tamil, Hindi, or English) and click **Generate & Save Lyrics**. The backend extracts vocal lines with millisecond timestamps, enhances lyrics via Gemini AI using **Round-Robin API key rotation**, generates all target scripts (**Tanglish + Tamil**, **Hinglish + Hindi**, or **English**), and stores the song data in a **per-movie JSON file** (`backend/data/movies/<movie_slug>.json`). Playing or re-uploading the same song loads instantly from the saved Movie JSON with zero re-processing.

---

## ✨ Key Features

- **🎙️ Millisecond-Level Timestamp Transcription**: Uses `faster-whisper` with word timestamps, `condition_on_previous_text=False`, and smart phrase splitting so each lyric line highlights precisely when sung.
- **🌐 Multi-Language & Multi-Script Support**:
  - **Tamil** → Generates **Tanglish** (Tamil in English script) + **Tamil** (தமிழ் Unicode)
  - **Hindi** → Generates **Hinglish** (Hindi in English script) + **Hindi** (हिन्दी Devanagari)
  - **English** → Generates **English** lyrics
- **🔑 Gemini API Key Round-Robin & Failover**: Configure multiple keys in `GEMINI_API_KEYS` (comma-separated) to rotate evenly across requests and automatically fail over if any key hits rate limits.
- **🎬 Per-Movie JSON Storage & Zero Re-Processing Cache**: Automatically reads ID3 tags (`Movie / Album`, `Title`, `Artist`) and saves every song inside `backend/data/movies/<movie_slug>.json`. Re-uploading an already-saved song or selecting it from the **Saved Movie Library** plays immediately without re-running Whisper or Gemini.
- **🎧 Interactive Synced Player**: Sub-frame `requestAnimationFrame` audio sync, click-to-seek, instrumental gap detection, smart auto-scroll with manual scroll pause, `.lrc` export, and fullscreen karaoke mode.

---

## 🏛️ Architecture & Tech Stack

```mermaid
flowchart TD
    User([User in Browser]) -->|Uploads MP3 / WAV| Frontend[Next.js 14+ App Router]
    Frontend -->|POST /api/process-audio| FastAPI[FastAPI Backend /api]
    FastAPI -->|Extracts Timestamps| Whisper[Faster-Whisper CPU/CUDA]
    Whisper -->|Timestamped Segments| FastAPI
    FastAPI -->|Translates/Transliterates| Gemini[Google Gemini AI]
    Gemini -->|Tanglish / Tamil JSON| FastAPI
    FastAPI -->|JSON with start, end, text| Frontend
    Frontend -->|requestAnimationFrame Sync| AudioEngine[HTML5 Audio Player]
```

### Backend (`/backend`)
- **FastAPI + Uvicorn**: High-performance asynchronous Python API.
- **Faster-Whisper**: CTranslate2 implementation of OpenAI Whisper for fast, low-latency audio transcription on CPU or GPU.
- **Google GenAI / Generative AI**: Gemini API for accurate, culturally-aware Tamil-to-Tanglish and Unicode transliteration.
- **Pydantic v2**: Request/response validation and strict schema adherence.

### Frontend (`/frontend`)
- **Next.js 14+ (App Router) & React 19**: Server & Client component architecture.
- **Tailwind CSS v4**: Utility-first styling with custom glassmorphism and ambient glow animations.
- **Lucide React**: Clean icons.
- **HTML5 Audio Engine**: Real-time synchronization loop via `requestAnimationFrame`.

---

## 📁 Project Structure

```
music-buddy/
├── backend/
│   ├── main.py              # FastAPI application & REST endpoints
│   ├── transcriber.py       # Faster-Whisper audio transcription service
│   ├── translator.py        # Google Gemini Tanglish & Tamil script engine
│   ├── requirements.txt     # Python backend dependencies
│   ├── .env.example         # Example environment variables
│   ├── uploads/             # Audio uploads directory
│   └── samples/             # Sample tracks directory
│
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   │   ├── layout.tsx   # Root layout with dark mode metadata
│   │   │   ├── page.tsx     # Main application coordinator
│   │   │   └── globals.css  # Ambient lights, scrollbars, glowing styles
│   │   ├── components/
│   │   │   ├── AudioPlayer.tsx   # Spotify/Apple Music player & scrubber
│   │   │   ├── LyricsViewer.tsx  # Synchronized lyrics viewer & auto-scroll
│   │   │   └── Uploader.tsx      # Drag-and-drop audio uploader
│   │   └── types/
│   │       └── index.ts     # TypeScript data contracts
│   ├── package.json
│   └── .env.local.example
│
└── README.md
```

---

## 🚀 Quickstart Guide

### 1. Prerequisites
- **Node.js** (v18+ or v20+)
- **Python** (3.10 or 3.11)
- *(Optional)* A free Google Gemini API Key from [Google AI Studio](https://aistudio.google.com/) for Tanglish/Tamil translation.

---

### 2. Backend Setup (`/backend`)

1. Open a terminal and navigate to the `backend` folder:
   ```bash
   cd backend
   ```

2. Create and activate a Python virtual environment:
   - **Windows**:
     ```powershell
     python -m venv venv
     venv\Scripts\activate
     ```
   - **macOS / Linux**:
     ```bash
     python3 -m venv venv
     source venv/bin/activate
     ```

3. Install backend dependencies:
   ```bash
   pip install -r requirements.txt
   ```

4. Configure environment variables:
   ```bash
   # Copy example env
   cp .env.example .env
   ```
   Open `.env` and set your `GEMINI_API_KEY`:
   ```env
   GEMINI_API_KEY=your_actual_gemini_api_key_here
   WHISPER_MODEL_SIZE=base
   WHISPER_DEVICE=cpu
   WHISPER_COMPUTE_TYPE=int8
   PORT=8000
   ```

5. Start the FastAPI server:
   ```bash
   uvicorn main:app --reload --port 8000
   ```
   The backend will be running at `http://localhost:8000`. You can test health at `http://localhost:8000/api/health`.

---

### 3. Frontend Setup (`/frontend`)

1. Open a second terminal and navigate to the `frontend` folder:
   ```bash
   cd frontend
   ```

2. Install frontend dependencies:
   ```bash
   npm install
   ```

3. Configure environment variables:
   ```bash
   cp .env.local.example .env.local
   ```
   Verify `.env.local` contains:
   ```env
   NEXT_PUBLIC_API_URL=http://localhost:8000
   ```

4. Start the Next.js development server:
   ```bash
   npm run dev
   ```
   The web application will open at `http://localhost:3000`.

---

## 📡 API Reference

### `POST /api/process-audio`
Upload an audio file and extract synchronized lyrics.

- **Query Parameters**:
  - `language_mode`: `"original"` | `"tanglish"` | `"tamil"` (default: `"original"`)
- **Body**: `multipart/form-data` with `file: UploadFile` (`.mp3`, `.wav`, `.m4a`, `.ogg`, `.flac`)
- **Response Schema**:
  ```json
  {
    "audio_id": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
    "duration": 184.5,
    "audio_url": "/api/audio/9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
    "language_mode": "tanglish",
    "detected_language": "ta",
    "lyrics": [
      {
        "id": 1,
        "start": 0.5,
        "end": 3.2,
        "text": "Un vizhigalil viluntha naatkalil"
      },
      {
        "id": 2,
        "start": 3.4,
        "end": 6.8,
        "text": "En idhayam thudikka maranthu ponadhe"
      }
    ]
  }
  ```

### `POST /api/convert-lyrics`
On-demand conversion of an already extracted lyric segment list to another target script without re-running Whisper.

- **Body**:
  ```json
  {
    "lyrics": [
      { "id": 1, "start": 0.5, "end": 3.2, "text": "Un vizhigalil viluntha naatkalil" }
    ],
    "target_language": "tamil"
  }
  ```
- **Response**:
  ```json
  {
    "lyrics": [
      { "id": 1, "start": 0.5, "end": 3.2, "text": "உன் விழிகளில் விழுந்த நாட்களில்" }
    ],
    "target_language": "tamil"
  }
  ```

### `GET /api/sample-demo`
Returns a bundled demo track with synchronized lyrics in English, Tanglish, and Tamil.

### `GET /api/audio/{audio_id}`
Streams the audio file with HTTP Range support for audio scrubbing.

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| <kbd>Space</kbd> | Play / Pause Audio |
| <kbd>←</kbd> (Left Arrow) | Rewind 5 seconds |
| <kbd>→</kbd> (Right Arrow) | Fast Forward 5 seconds |
| Click on Lyric Line | Seek directly to line timestamp |

---

## 🛡️ Error Handling & Resilience
- **Missing Gemini Key**: If no `GEMINI_API_KEY` is configured, the backend logs a friendly notice and returns the original transcribed text with timestamps intact, preventing application crashes.
- **Zero-Byte / Non-Audio Files**: The API validates MIME types and file extensions, immediately rejecting empty or corrupted files with clear HTTP 400 responses.
- **Silences & Instrumental Sections**: Faster-Whisper VAD (Voice Activity Detection) filters out background silence so lyric cards only trigger on actual vocal passages.

---

## 📄 License
MIT License. Built for full-stack karaoke and synchronized lyric enthusiasts!
