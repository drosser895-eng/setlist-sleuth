import { useEffect, useId, useRef } from 'react';
import { CloseIcon } from './Icons.jsx';

/** A panel that slides up on phones and sits in the middle on wide screens. */
export default function Sheet({ open, onClose, title, children }) {
  const ref = useRef(null);
  const id = useId();
  useEffect(() => {
    const el = ref.current;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  return (
    <dialog ref={ref} className="sheet" aria-labelledby={id} onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}>
      {open && (
        <div className="sheet-in">
          <div className="sheet-top">
            <h2 id={id}>{title}</h2>
            <button type="button" className="icon-btn" aria-label="Close" onClick={() => ref.current.close()}><CloseIcon /></button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
