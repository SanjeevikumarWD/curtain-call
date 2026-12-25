import { useEffect, useRef, useState } from 'react'
import { CameraError, listCameras, openCamera, type CameraProblem } from '../camera/camera'
import { LocalCamera } from '../camera/packed'
import { session, type Snapshot } from '../session'
import { Curtain } from '../ui/parts'
import { LOOKS, Pal } from '../ui/Pals'
import { sound } from '../ui/sound'

const CAMERA_HELP: Record<CameraProblem, string> = {
  blocked: "Your browser is blocking the camera. Open the site settings next to the address bar, allow the camera, then try again.",
  missing: 'No camera was found. Plug one in or switch to a phone, then try again.',
  busy: 'Another app is using the camera. Close it, then try again.',
  insecure: 'Cameras only work on secure pages. Open this booth with an address that starts with https.',
  unknown: 'The camera did not start. Try again, or reload the page.',
}
const ENTRY_HELP: Record<string, string> = {
  'no-room': 'That booth has closed or the code is wrong. Check it with your friend.',
  full: 'That booth already has four people in it.',
  busy: 'They are in the middle of a strip. Try again when they are done.',
  'slow-down': 'Too many tries. Wait a minute, then try again.',
  offline: 'The booth could not be reached. Check your connection and try again.',
}

export function Mirror({ s, code, onBack }: { s: Snapshot; code: string | null; onBack: () => void }) {
  const [name, setName] = useState(() => localStorage.getItem('booth-name') ?? '')
  const [camera, setCamera] = useState<LocalCamera | null>(session.camera)
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([])
  const [problem, setProblem] = useState<CameraProblem | null>(null)
  const [starting, setStarting] = useState(false)
  const preview = useRef<HTMLVideoElement>(null)

  const start = async (deviceId?: string) => {
    sound.unlock()
    setStarting(true)
    setProblem(null)
    session.camera?.stop()
    try {
      const next = new LocalCamera(await openCamera(deviceId))
      session.useCamera(next)
      setCamera(next)
      setCameras(await listCameras())
    } catch (err) {
      session.camera = null
      setCamera(null)
      setProblem(err instanceof CameraError ? err.problem : 'unknown')
    }
    setStarting(false)
  }

  useEffect(() => {
    if (preview.current && camera) { preview.current.srcObject = camera.stream; void preview.current.play().catch(() => {}) }
  }, [camera])

  const back = () => { session.camera?.stop(); session.camera = null; onBack() }
  const joining = s.link === 'connecting'

  return (
    <main className="mirror">
      <Curtain />
      <button className="quiet back" onClick={back}>Back outside</button>
      <div className="looking-glass">
        {camera ? <video ref={preview} muted playsInline autoPlay aria-label="Your camera" /> : (
          <div className="no-picture">
            <svg viewBox="-230 -290 460 440" aria-hidden="true"><Pal look={LOOKS.priya} mood={problem ? 'wow' : 'wink'} prop="cat" /></svg>
            <p>{problem ? CAMERA_HELP[problem] : 'Check your hair before you go in. Only you can see this.'}</p>
            <button className="press" disabled={starting} onClick={() => void start()}>
              {starting ? 'Starting camera…' : problem ? 'Try again' : 'Turn on camera'}
            </button>
          </div>
        )}
      </div>
      <form className="mirror-form" onSubmit={(e) => {
        e.preventDefault()
        if (!camera || !name.trim()) return
        localStorage.setItem('booth-name', name.trim())
        session.enter(code, name.trim())
      }}>
        <label htmlFor="name">Your name
          <input id="name" value={name} maxLength={24} required autoComplete="given-name" onChange={(e) => setName(e.target.value)} />
        </label>
        {cameras.length > 1 && (
          <label htmlFor="camera">Camera
            <select id="camera" value={camera?.rawTrack.getSettings().deviceId} onChange={(e) => void start(e.target.value)}>
              {cameras.map((c, i) => <option key={c.deviceId} value={c.deviceId}>{c.label || `Camera ${i + 1}`}</option>)}
            </select>
          </label>
        )}
        <button className="press" type="submit" disabled={!camera || !name.trim() || joining}>{joining ? 'Opening the curtain…' : 'Step inside'}</button>
        <p className="problem" role="alert">{s.error ? ENTRY_HELP[s.error] : ''}</p>
      </form>
    </main>
  )
}
