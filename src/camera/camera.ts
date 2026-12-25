export type CameraProblem = 'blocked' | 'missing' | 'busy' | 'insecure' | 'unknown'

export class CameraError extends Error {
  problem: CameraProblem
  constructor(problem: CameraProblem) { super(problem); this.problem = problem }
}

export async function openCamera(deviceId?: string): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new CameraError('insecure')
  const video: MediaTrackConstraints = {
    width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 },
    ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: 'user' }),
  }
  try {
    return await navigator.mediaDevices.getUserMedia({ video, audio: false })
  } catch (err) {
    const name = (err as DOMException).name
    if (name === 'NotAllowedError' || name === 'SecurityError') throw new CameraError('blocked')
    if (name === 'NotFoundError' || name === 'OverconstrainedError') throw new CameraError('missing')
    if (name === 'NotReadableError' || name === 'AbortError') throw new CameraError('busy')
    throw new CameraError('unknown')
  }
}

export async function listCameras(): Promise<MediaDeviceInfo[]> {
  return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput' && d.deviceId)
}

/** Browsers only decode video reliably when the element is in the page, so these sit in a 1px corner. */
export function hiddenVideo(stream: MediaStream): HTMLVideoElement {
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.autoplay = true
  video.srcObject = stream
  video.setAttribute('aria-hidden', 'true')
  Object.assign(video.style, { position: 'fixed', left: '0', bottom: '0', width: '1px', height: '1px', opacity: '0.01', pointerEvents: 'none' })
  document.body.append(video)
  void video.play().catch(() => {})
  return video
}

export function dropVideo(video: HTMLVideoElement | null | undefined) {
  if (!video) return
  video.srcObject = null
  video.remove()
}
