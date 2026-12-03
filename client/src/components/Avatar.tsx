import type { CSSProperties } from 'react'

interface AvatarProps {
  user: {
    name: string
    initials: string
    avatarColor: string
  }
  size?: number
  online?: boolean
  className?: string
  title?: string
}

export function Avatar({ user, size = 32, online = false, className = '', title }: AvatarProps) {
  const style = {
    '--avatar-size': `${size}px`,
    '--avatar-color': user.avatarColor,
  } as CSSProperties

  return (
    <span
      className={`avatar ${className}`.trim()}
      style={style}
      title={title ?? user.name}
      aria-label={user.name}
    >
      <span aria-hidden="true">{user.initials}</span>
      {online && <span className="avatar-online" aria-label="Online" />}
    </span>
  )
}

export function AvatarStack({
  users,
  max = 4,
  size = 28,
}: {
  users: { id: string; name: string; initials: string; avatarColor: string }[]
  max?: number
  size?: number
}) {
  const visible = users.slice(0, max)
  const extra = Math.max(0, users.length - max)

  return (
    <span className="avatar-stack" aria-label={`${users.length} online`}>
      {visible.map((user) => (
        <Avatar key={user.id} user={user} size={size} online />
      ))}
      {extra > 0 && (
        <span className="avatar avatar-extra" style={{ '--avatar-size': `${size}px` } as CSSProperties}>
          +{extra}
        </span>
      )}
    </span>
  )
}
