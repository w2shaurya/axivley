/**
 * Shares Axivley's button sizing, disabled states and action styles across the workbench and
 * related controls.
 */

const control = "inline-flex min-h-11 items-center justify-center rounded-control px-3 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50";

export const buttonClass = `${control} border border-line text-ink hover:border-muted hover:bg-elevated`;

export const primaryButtonClass = `${control} primary-action`;
