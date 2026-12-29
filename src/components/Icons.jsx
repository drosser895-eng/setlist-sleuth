const make = (path, extra) => function Icon({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true" focusable="false">
      {path}{extra}
    </svg>
  );
};
export const HomeIcon = make(<path d="M3 11.5 12 4l9 7.5M6 9.5V20h12V9.5" />);
export const SearchIcon = make(<><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></>);
export const ArenaIcon = make(<><path d="M7.5 6.5h9c3.5 0 5.5 4.6 5.5 8.2 0 3.3-3 4-4.6 1.8L16 14.6H8l-1.4 1.9C5 18.7 2 18 2 14.7c0-3.6 2-8.2 5.5-8.2Z" /><path d="M8.3 9v3.2M6.7 10.6h3.2" /><circle cx="15.8" cy="10.6" r="1.3" fill="currentColor" stroke="none" /></>);
export const PersonIcon = make(<><circle cx="12" cy="8" r="4.2" /><path d="M4 21c.6-4.6 3.8-7 8-7s7.4 2.4 8 7" /></>);
export const ShareIcon = make(<path d="M12 15V3.5M7.5 8 12 3.5 16.5 8M5 12v8.5h14V12" />);
export const TipIcon = make(<path d="M12 20.5S3.5 15.7 3.5 9.6C3.5 6.7 5.6 5 7.8 5c1.9 0 3.4 1.1 4.2 2.7C12.8 6.1 14.3 5 16.2 5c2.2 0 4.3 1.7 4.3 4.6 0 6.1-8.5 10.9-8.5 10.9Z" fill="currentColor" />);
export const UploadIcon = make(<path d="M12 16V4M7 9l5-5 5 5M4 15v5h16v-5" />);
export const CloseIcon = make(<path d="m5 5 14 14M19 5 5 19" />);
export const PlayIcon = make(<path d="M7 4.5v15l12-7.5Z" fill="currentColor" />);
export const FlagIcon = make(<path d="M5 21V4h13l-3 4.5L18 13H5" />);
export const OutIcon = make(<path d="M14 4h6v6M20 4l-9 9M10 5H4v15h15v-6" />);
export const CheckIcon = make(<path d="m4 12.5 5.5 5.5L20 6.5" />);
