import { fileUrl } from '../config/assets'

// The little picture of a payment method. Every icon sits in the same square box,
// so they all look the same size, whether it is the emoji or a picture.
export function PayIcon(props: { icon: string; emoji: string; size?: number }): React.JSX.Element {
  const size = props.size ?? 72
  return (
    <div className="pay-icon" style={{ width: size, height: size }}>
      {props.icon ? (
        <img src={fileUrl(`media/${props.icon}`)} alt="" draggable={false} />
      ) : (
        <span style={{ fontSize: Math.round(size * 0.82) }}>{props.emoji}</span>
      )}
    </div>
  )
}