/**
 * Naishitha Gold logo.
 * variant="mark" (default): the crown-and-diamond emblem on black, for small spots like the menu.
 * variant="full": the complete logo with the name and "Gold buyers".
 */
export function Logo({ size = 32, variant = 'mark', radius = 8, style, ...rest }) {
  const full = variant === 'full';
  return (
    <img
      src={full ? '/logo.jpg' : '/logo-mark.png'}
      alt="Naishitha Gold"
      width={size}
      height={size}
      draggable={false}
      style={{ width: size, height: size, borderRadius: radius, background: '#000', objectFit: 'cover', display: 'block', flexShrink: 0, ...style }}
      {...rest}
    />
  );
}
