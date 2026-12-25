import { useEffect, useState, useSyncExternalStore } from 'react'
import { CODE_LENGTH, cleanCode } from '../shared/protocol'
import { session } from './session'
import { Booth } from './screens/Booth'
import { Finish } from './screens/Finish'
import { Mirror } from './screens/Mirror'
import { Outside } from './screens/Outside'

const invitedTo = () => {
  const code = cleanCode(location.pathname.slice(1))
  return code.length === CODE_LENGTH ? code : null
}

export const useSession = () => useSyncExternalStore(session.subscribe, session.get)

export function App() {
  const s = useSession()
  const [target, setTarget] = useState<{ code: string | null } | null>(null)
  const [invite, setInvite] = useState(invitedTo)

  useEffect(() => {
    // After leaving, go back out to the street rather than to the mirror.
    if (s.link === 'idle' && !s.error && !s.room && session.camera) {
      session.camera.stop()
      session.camera = null
      setTarget(null)
      setInvite(null)
    }
  }, [s.link, s.error, s.room])

  if (s.room) {
    return (
      <>
        {s.room.phase === 'finish' ? <Finish s={s} /> : <Booth s={s} />}
        {s.link === 'lost' && <p className="toast" role="status">Connection lost. Getting you back in…</p>}
        {s.flash && <div className="flash" aria-hidden="true" />}
      </>
    )
  }
  if (target) return <Mirror s={s} code={target.code} onBack={() => { setTarget(null); setInvite(null); history.replaceState(null, '', '/') }} />
  return <Outside invite={invite} onEnter={(code) => setTarget({ code })} />
}
