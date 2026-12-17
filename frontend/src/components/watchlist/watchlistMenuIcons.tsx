// TradingView's own watchlist-title menu icons (28x28), copied verbatim from
// the live panel so the menu matches the reference at pixel level.
import type { ReactNode } from "react";

function TvIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 28 28"
      width="28"
      height="28"
      fill="none"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const AlertListIcon = () => (
  <TvIcon>
    <path
      fill="currentColor"
      d="m19.54 4.5 3.96 4.32-.74.68-3.96-4.32.74-.68ZM7.46 4.5 3.5 8.82l.74.68L8.2 5.18l-.74-.68ZM19.74 10.33A7.5 7.5 0 0 1 21 14.5v.5h1v-.5a8.5 8.5 0 1 0-8.5 8.5h.5v-1h-.5a7.5 7.5 0 1 1 6.24-11.67Z"
    />
    <path fill="currentColor" d="M13 9v5h-3v1h4V9h-1ZM19 20v-4h1v4h4v1h-4v4h-1v-4h-4v-1h4Z" />
  </TvIcon>
);

export const CopyListIcon = () => (
  <TvIcon>
    <path
      stroke="currentColor"
      d="M8 9.5H6.5a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V20m-8-1.5h11a1 1 0 0 0 1-1v-11a1 1 0 0 0-1-1h-11a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1z"
    />
  </TvIcon>
);

export const RenameListIcon = () => (
  <TvIcon>
    <path
      fill="currentColor"
      d="M16.73 6.56a2.5 2.5 0 0 1 3.54 0l1.17 1.17a2.5 2.5 0 0 1 0 3.54l-.59.58-9 9-1 1-.14.15H6v-4.7l.15-.15 1-1 9-9 .58-.59Zm2.83.7a1.5 1.5 0 0 0-2.12 0l-.23.24 3.29 3.3.23-.24a1.5 1.5 0 0 0 0-2.12l-1.17-1.17Zm.23 4.24L16.5 8.2l-8.3 8.3 3.3 3.3 8.3-8.3Zm-9 9L7.5 17.2l-.5.5V21h3.3l.5-.5Z"
    />
  </TvIcon>
);

export const AddSectionIcon = () => (
  <TvIcon>
    <path
      fill="currentColor"
      d="M4 10h5V9H4v1zM11 10h6V9h-6v1zM24 10h-5V9h5v1zM6.5 14c-.83 0-1.5.67-1.5 1.5v3c0 .83.67 1.5 1.5 1.5h15c.83 0 1.5-.67 1.5-1.5v-3c0-.83-.67-1.5-1.5-1.5h-15zM6 15.5c0-.28.22-.5.5-.5h15c.28 0 .5.22.5.5v3a.5.5 0 0 1-.5.5h-15a.5.5 0 0 1-.5-.5v-3z"
    />
  </TvIcon>
);

export const ClearListIcon = () => (
  <TvIcon>
    <path
      stroke="currentColor"
      d="M5.5 16.5c1 3 7 7 11 7 2-4 2-8.5 2-8.5s-1-3.5-2-4-4.5.5-4.5.5-3 3.5-6.5 5z"
    />
    <path
      stroke="currentColor"
      d="M15.5 11l3-6s.5-1 1.5-.5.5 1.5.5 1.5l-3 6M12 11.5l6.5 3.5M7.5 19c2-.5 4-2.5 4-2.5m0 5.5c2-1 3-3.5 3-3.5"
    />
  </TvIcon>
);

export const CreateListIcon = () => (
  <TvIcon>
    <path
      fill="currentColor"
      d="M23 19h4v1h-4v4h-1v-4h-4v-1h4v-4h1zM20.756 4.013A2.5 2.5 0 0 1 23 6.5V13h-1V6.5A1.5 1.5 0 0 0 20.5 5h-13A1.5 1.5 0 0 0 6 6.5v14A1.5 1.5 0 0 0 7.5 22H16v1H7.5a2.5 2.5 0 0 1-2.487-2.244L5 20.5v-14A2.5 2.5 0 0 1 7.5 4h13zM16 18H9v-1h7zm3-4H9v-1h10zm0-4H9V9h10z"
    />
  </TvIcon>
);

export const UploadListIcon = () => (
  <TvIcon>
    <path
      stroke="currentColor"
      d="M6.5 16v4.5a1 1 0 001 1h14a1 1 0 001-1V16M14.5 18V5.5m-4 4l4-4l4 4"
    />
  </TvIcon>
);

export const OpenListIcon = () => (
  <TvIcon>
    <path
      stroke="currentColor"
      d="M5.5 11.5v8a1 1 0 0 0 1 1h15a1 1 0 0 0 1-1v-8m-17 0v-4a1 1 0 0 1 1-1h4l2 2h9a1 1 0 0 1 1 1v2m-17 0h17"
    />
  </TvIcon>
);

export const BackIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m15 18-6-6 6-6" />
  </svg>
);
