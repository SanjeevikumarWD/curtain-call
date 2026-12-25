const PATHS = {
  filters: 'M9 9m-6 0a6 6 0 1 0 12 0a6 6 0 1 0-12 0M15 15m-6 0a6 6 0 1 0 12 0a6 6 0 1 0-12 0',
  props: 'M4 20C4 9 6 4 7 4L11 8H13L17 4C18 4 20 9 20 20ZM9 13V14.5M15 13V14.5M10.5 17.5H13.5',
  scene: 'M3 5H21V19H3ZM3 16L9 10L14 15L17 12L21 16M16 8.500H16.01',
  layout: 'M4 3H20V21H4ZM4 9H20M4 15H20M12 9V15',
  stickers: 'M12 3a9 9 0 1 0 9 9C16 12 12 8 12 3ZM12 3C17 4 20 7 21 12M8 11V12M9 16C10 17 12 17 13 16',
  draw: 'M4 20L5 15L16 4L20 8L9 19ZM13 7L17 11',
  text: 'M5 7V4H19V7M12 4V20M9 20H15',
  camera: 'M3 8H7L9 5H15L17 8H21V19H3ZM12 13m-3.500 0a3.500 3.500 0 1 0 7 0a3.500 3.500 0 1 0-7 0',
  mic: 'M9 6a3 3 0 0 1 6 0V11a3 3 0 0 1-6 0ZM5 11a7 7 0 0 0 14 0M12 18V21',
  micOff: 'M9 6a3 3 0 0 1 6 0V11a3 3 0 0 1-6 0ZM5 11a7 7 0 0 0 14 0M12 18V21M4 3L20 21',
  sound: 'M4 9V15H8L13 19V5L8 9ZM16 9a4 4 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11',
  soundOff: 'M4 9V15H8L13 19V5L8 9ZM16 9.500L21 14.500M21 9.500L16 14.500',
  exit: 'M14 4H5V20H14M10 12H21M17 8L21 12L17 16',
  link: 'M10 14a4 4 0 0 0 6 0L20 10a4 4 0 0 0-6-6L12.500 5.500M14 10a4 4 0 0 0-6 0L4 14a4 4 0 0 0 6 6L11.500 18.500',
  bin: 'M5 7H19M9 7V4H15V7M7 7L8 20H16L17 7',
  turn: 'M20 4V10H14M20 10A8 8 0 1 0 20 15',
  undo: 'M8 5L4 9L8 13M4 9H14a5.500 5.500 0 0 1 0 11H9',
  save: 'M12 3V15M7 10L12 15L17 10M4 20H20',
} as const
export type IconName = keyof typeof PATHS

export const Icon = ({ name, size = 24 }: { name: IconName; size?: number }) => (
  <svg className="icon" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
)
