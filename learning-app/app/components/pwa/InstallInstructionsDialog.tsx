"use client";

import { X } from "lucide-react";
import { useEffect, useId } from "react";

type InstallInstructionsDialogProps = {
  open: boolean;
  onClose: () => void;
};

const instructionGroups = [
  {
    title: "Android Chrome",
    steps: ["Open Growvelt in Chrome.", "Tap the menu button.", "Choose Install app or Add to Home screen."],
  },
  {
    title: "Windows Chrome",
    steps: ["Open Growvelt in Chrome.", "Click the install icon in the address bar.", "Confirm Install."],
  },
  {
    title: "Microsoft Edge",
    steps: ["Open Growvelt in Edge.", "Click the Apps or install icon in the address bar.", "Choose Install this site as an app."],
  },
  {
    title: "macOS Chrome",
    steps: ["Open Growvelt in Chrome.", "Click the install icon in the address bar.", "Confirm Install."],
  },
  {
    title: "macOS Safari",
    steps: ["Open Growvelt in Safari.", "Choose File from the menu bar.", "Select Add to Dock if your Safari version supports it."],
  },
  {
    title: "iPhone and iPad Safari",
    steps: ["Open Growvelt in Safari.", "Tap Share.", "Choose Add to Home Screen, then tap Add."],
  },
];

export default function InstallInstructionsDialog({ open, onClose }: InstallInstructionsDialogProps) {
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    if (!open) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      aria-modal="true"
      className="fixed inset-0 z-[1200] flex items-end justify-center bg-black/55 px-3 py-3 backdrop-blur-sm sm:items-center sm:px-4 sm:py-4"
      role="dialog"
    >
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-2xl outline-none dark:border-white/10 dark:bg-slate-950">
        <header className="sticky top-0 z-10 flex shrink-0 items-start justify-between gap-3 border-b border-gray-200 bg-white/95 p-5 backdrop-blur dark:border-white/10 dark:bg-slate-950/95 sm:gap-4 sm:p-6">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-purple-700 dark:text-purple-300">
              Install Growvelt
            </p>
            <h2 id={titleId} className="mt-2 text-2xl font-black tracking-tight text-gray-950 dark:text-white">
              Add Growvelt to your device
            </h2>
            <p id={descriptionId} className="mt-2 max-w-2xl text-sm leading-6 text-gray-600 dark:text-gray-300">
              Installation depends on your browser. Use the steps below if your device does not show the native install prompt.
            </p>
          </div>

          <button
            aria-label="Close install instructions"
            className="inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full border border-purple-200 bg-purple-50 px-3 text-sm font-bold text-purple-900 transition hover:border-purple-300 hover:bg-purple-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 dark:border-purple-300/30 dark:bg-purple-400/10 dark:text-white dark:hover:bg-purple-400/20"
            type="button"
            onClick={onClose}
          >
            <span>Close</span>
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </header>

        <div className="min-h-0 overflow-y-auto p-5 sm:p-6">
          <div className="grid gap-3 sm:grid-cols-2">
            {instructionGroups.map((group) => (
              <section
                className="rounded-2xl border border-gray-200 bg-gray-50 p-4 dark:border-white/10 dark:bg-white/[0.04]"
                key={group.title}
              >
                <h3 className="text-sm font-bold text-gray-950 dark:text-white">{group.title}</h3>
                <ol className="mt-3 space-y-2 text-sm leading-6 text-gray-600 dark:text-gray-300">
                  {group.steps.map((step) => (
                    <li className="flex gap-2" key={step}>
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-purple-600" />
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </section>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
