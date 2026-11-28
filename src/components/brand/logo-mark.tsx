import {
  logoBowl,
  logoDot,
  logoHeight,
  logoStem,
  logoWidth,
} from "./logo-shape";

type LogoMarkProps = {
  className?: string;
  title?: string;
};

/** The "iP" mark. Inherits colour from the surrounding text. */
export function LogoMark({ className, title }: LogoMarkProps) {
  return (
    <svg
      viewBox={`0 0 ${logoWidth} ${logoHeight}`}
      className={className}
      fill="currentColor"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <rect
        x={logoStem.x}
        y={logoStem.y}
        width={logoStem.width}
        height={logoStem.height}
        rx={logoStem.radius}
      />
      <circle cx={logoDot.cx} cy={logoDot.cy} r={logoDot.r} />
      <path d={logoBowl} />
    </svg>
  );
}
