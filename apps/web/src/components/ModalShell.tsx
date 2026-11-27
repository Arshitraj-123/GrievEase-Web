'use client';

import React, { useEffect, useRef, useId, useCallback } from 'react';
import { X, AlertCircle, Loader2 } from 'lucide-react';

export interface ModalShellProps {
  isOpen: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** When provided, renders standard Cancel & Save buttons in the footer */
  onSave?: (e: React.FormEvent | React.MouseEvent) => void | Promise<void>;
  saveLabel?: string;
  cancelLabel?: string;
  isSaving?: boolean;
  savingLabel?: string;
  saveDisabled?: boolean;
  /** Short validation summary string or element shown in footer */
  validationSummary?: React.ReactNode;
  /** If true, user is prompted for confirmation before closing on Esc */
  hasUnsavedChanges?: boolean;
  discardConfirmMessage?: string;
  /** Maximum width of the modal on desktop (defaults to min(960px, 100%)) */
  maxWidth?: string;
  className?: string;
  bodyClassName?: string;
  headerClassName?: string;
  footerClassName?: string;
  /** Optional custom initial focus element ref */
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  /** Optional trigger element to return focus to on close */
  triggerRef?: React.RefObject<HTMLElement | null>;
  /** Allow clicking backdrop to close (default false to prevent accidental loss) */
  closeOnBackdropClick?: boolean;
}

export function ModalShell({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  children,
  footer,
  onSave,
  saveLabel = 'Save',
  cancelLabel = 'Cancel',
  isSaving = false,
  savingLabel = 'Saving...',
  saveDisabled = false,
  validationSummary,
  hasUnsavedChanges = false,
  discardConfirmMessage = 'You have unsaved changes. Are you sure you want to discard them and close?',
  maxWidth = 'min(960px, 100%)',
  className = '',
  bodyClassName = '',
  headerClassName = '',
  footerClassName = '',
  initialFocusRef,
  triggerRef,
  closeOnBackdropClick = false,
}: ModalShellProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const previousActiveElement = useRef<HTMLElement | null>(null);

  const baseId = useId();
  const titleId = `modal-title-${baseId}`;
  const subtitleId = subtitle ? `modal-subtitle-${baseId}` : undefined;

  // Safe close handler that checks for unsaved changes
  const handleClose = useCallback(() => {
    if (hasUnsavedChanges) {
      const confirmDiscard = window.confirm(discardConfirmMessage);
      if (!confirmDiscard) return;
    }
    onClose();
  }, [hasUnsavedChanges, discardConfirmMessage, onClose]);

  // Lock body scroll and prevent layout shift from scrollbar disappearing
  useEffect(() => {
    if (!isOpen) return;

    // Save previous active element to restore focus when closing
    if (triggerRef?.current) {
      previousActiveElement.current = triggerRef.current;
    } else if (document.activeElement instanceof HTMLElement) {
      previousActiveElement.current = document.activeElement;
    }

    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    const originalOverflow = document.body.style.overflow;
    const originalPaddingRight = document.body.style.paddingRight;

    document.body.style.overflow = 'hidden';
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    // Focus initial field
    const timer = setTimeout(() => {
      if (initialFocusRef?.current) {
        initialFocusRef.current.focus();
      } else if (dialogRef.current) {
        const focusableSelector =
          'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';
        const firstFocusable = dialogRef.current.querySelector<HTMLElement>(focusableSelector);
        if (firstFocusable) {
          firstFocusable.focus();
        } else {
          dialogRef.current.focus();
        }
      }
    }, 50);

    return () => {
      clearTimeout(timer);
      document.body.style.overflow = originalOverflow;
      document.body.style.paddingRight = originalPaddingRight;
      // Restore focus
      if (previousActiveElement.current && typeof previousActiveElement.current.focus === 'function') {
        previousActiveElement.current.focus();
      }
    };
  }, [isOpen, initialFocusRef, triggerRef]);

  // Keyboard navigation: Escape key & Focus Trap
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        handleClose();
        return;
      }

      if (e.key === 'Tab') {
        if (!dialogRef.current) return;
        const focusableSelector =
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(focusableSelector)
        ).filter((el) => el.offsetParent !== null || el.offsetWidth > 0 || el.offsetHeight > 0);

        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }

        const firstEl = focusables[0];
        const lastEl = focusables[focusables.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === firstEl || !dialogRef.current.contains(document.activeElement)) {
            e.preventDefault();
            lastEl.focus();
          }
        } else {
          if (document.activeElement === lastEl || !dialogRef.current.contains(document.activeElement)) {
            e.preventDefault();
            firstEl.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, handleClose]);

  if (!isOpen) return null;

  return (
    <div
      data-testid="modal-backdrop"
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overscroll-contain animate-in fade-in duration-150"
      onClick={(e) => {
        // Prevent backdrop click from discarding changes
        if (e.target === e.currentTarget && closeOnBackdropClick) {
          handleClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        data-testid="modal-shell"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitleId}
        tabIndex={-1}
        style={{ maxWidth }}
        className={`flex flex-col bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full overflow-hidden outline-none transition-all duration-150 max-h-[calc(100dvh-16px)] sm:max-h-[calc(100dvh-32px)] max-sm:h-[100dvh] max-sm:max-h-[100dvh] max-sm:rounded-none max-sm:border-0 ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Fixed Header */}
        <div
          data-testid="modal-header"
          className={`shrink-0 px-4 py-3 sm:px-6 sm:py-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3 ${headerClassName}`}
        >
          <div className="flex items-center gap-3 min-w-0">
            {icon && <div className="shrink-0 text-indigo-600 dark:text-indigo-400">{icon}</div>}
            <div className="min-w-0">
              <h2
                id={titleId}
                data-testid="modal-title"
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate leading-tight"
              >
                {title}
              </h2>
              {subtitle && (
                <p
                  id={subtitleId}
                  data-testid="modal-subtitle"
                  className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate leading-normal"
                >
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            data-testid="modal-close-btn"
            onClick={handleClose}
            aria-label="Close dialog"
            className="shrink-0 p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div
          ref={bodyRef}
          data-testid="modal-body"
          className={`flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4 focus:outline-none ${bodyClassName}`}
        >
          {children}
        </div>

        {/* Fixed Footer */}
        {(footer || onSave) && (
          <div
            data-testid="modal-footer"
            className={`shrink-0 px-4 py-3 sm:px-6 sm:py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/90 backdrop-blur-xs flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 ${footerClassName}`}
          >
            {footer ? (
              footer
            ) : (
              <>
                {/* Left: Validation summary */}
                <div className="flex-1 min-w-0">
                  {validationSummary && (
                    <div
                      role="alert"
                      data-testid="modal-validation-summary"
                      className="flex items-center gap-1.5 text-xs text-rose-600 dark:text-rose-400 font-medium"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span className="truncate">{validationSummary}</span>
                    </div>
                  )}
                </div>

                {/* Right: Actions */}
                <div className="flex items-center justify-end gap-2.5 shrink-0">
                  <button
                    type="button"
                    data-testid="modal-cancel-btn"
                    onClick={handleClose}
                    disabled={isSaving}
                    className="px-4 py-2 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition"
                  >
                    {cancelLabel}
                  </button>
                  <button
                    type={onSave ? 'button' : 'submit'}
                    data-testid="modal-save-btn"
                    onClick={onSave}
                    disabled={saveDisabled || isSaving}
                    className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white text-xs font-bold rounded-xl shadow-xs disabled:opacity-50 transition flex items-center gap-1.5"
                  >
                    {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{isSaving ? savingLabel : saveLabel}</span>
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
