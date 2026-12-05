import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

export function UndoIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <path d="M5 7H12.5A4.5 4.5 0 1 1 12.5 16H8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8 4L5 7L8 10" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function MonitorIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <rect x="2.5" y="3.5" width="15" height="10.5" rx="1.5" />
      <path d="M7 17H13M10 14V17" strokeLinecap="round" />
    </svg>
  );
}

export function TrophyIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <path d="M6 3.5H14V8.5A4 4 0 0 1 6 8.5V3.5Z" strokeLinejoin="round" />
      <path
        d="M6 5H3.5A2 2 0 0 0 5.5 8.5H6M14 5H16.5A2 2 0 0 1 14.5 8.5H14"
        strokeLinecap="round"
      />
      <path d="M10 12.5V16M7 16.5H13" strokeLinecap="round" />
    </svg>
  );
}

export function NotesIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <rect x="4" y="3" width="12" height="14" rx="1.5" />
      <path d="M7 7H13M7 10.5H13M7 14H10.5" strokeLinecap="round" />
    </svg>
  );
}

export function KeyboardIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <rect x="2" y="5" width="16" height="10" rx="1.5" />
      <path d="M5 8.5H6M8.5 8.5H9.5M12 8.5H13M15 8.5H15.5M6 12H14" strokeLinecap="round" />
    </svg>
  );
}

export function PlayIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" {...props}>
      <path d="M6 4.5L15.5 10L6 15.5V4.5Z" />
    </svg>
  );
}

export function PauseIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" {...props}>
      <rect x="5" y="4.5" width="3.5" height="11" rx="0.8" />
      <rect x="11.5" y="4.5" width="3.5" height="11" rx="0.8" />
    </svg>
  );
}

export function CheckCircleIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2} {...props}>
      <circle cx="10" cy="10" r="7.5" />
      <path d="M6.8 10.2L9 12.4L13.5 7.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function XCircleIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2} {...props}>
      <circle cx="10" cy="10" r="7.5" />
      <path d="M7.5 7.5L12.5 12.5M12.5 7.5L7.5 12.5" strokeLinecap="round" />
    </svg>
  );
}

export function FullscreenIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <path
        d="M3.5 7.5V3.5H7.5M12.5 3.5H16.5V7.5M16.5 12.5V16.5H12.5M7.5 16.5H3.5V12.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
